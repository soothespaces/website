"use client";

import { useTheme } from "next-themes";
import { usePathname } from "next/navigation";
import {
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useSession } from "@/lib/auth/use-session";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { loadAccountSettings, saveAccountSettings } from "./account";
import { planAccountLoad, recordChanges, type VisitChanges } from "./onboarding";
import {
  applyDisplayAttributes,
  DEFAULT_SETTINGS,
  readStoredSettings,
  writeStoredSettings,
  SETTINGS_STORAGE_KEY,
  type Settings,
  type StudyPreferences,
  type ThemeSetting,
} from "./model";

export type SettingsPersistence =
  | "pending"
  | "device"
  | "device-error"
  | "account"
  | "account-error";

type SettingsContextValue = {
  settings: Settings;
  /** False until stored values are read. Selection UI waits for this. */
  ready: boolean;
  /** False while the session is still loading, so the sign-in prompt doesn't flash. */
  signedIn: boolean;
  /** This account's first sign-in (or an unfinished tour): open the welcome tour. */
  onboardingDue: boolean;
  persistence: SettingsPersistence;
  update: (patch: Partial<Settings>) => void;
  updateStudy: (patch: Partial<StudyPreferences>) => void;
};

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function useSettings(): SettingsContextValue {
  const value = useContext(SettingsContext);
  if (!value) {
    throw new Error("useSettings must be used within SettingsProvider");
  }
  return value;
}

// The study block of settings: local for guests, `user_settings.settings` once signed in.
export function useStudyPreferences() {
  const { settings, ready, updateStudy } = useSettings();
  return { study: settings.study, ready, updateStudy };
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { setTheme } = useTheme();
  const { user, loading: sessionLoading } = useSession();
  const userId = user?.id ?? null;

  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [ready, setReady] = useState(false);
  const [deviceWriteFailed, setDeviceWriteFailed] = useState(false);
  // Tied to a user id so a sign-in doesn't briefly show the previous account's status.
  const [accountSync, setAccountSync] = useState<{
    userId: string;
    status: "account" | "account-error" | "device-error";
  } | null>(null);
  // The account whose row asked for the welcome tour on this visit.
  const [onboardingFor, setOnboardingFor] = useState<string | null>(null);

  const settingsRef = useRef(settings);
  const extrasRef = useRef<Record<string, unknown>>({});
  // Changes made before the account's row was read, laid over it once it is.
  const visitChanges = useRef<VisitChanges | null>(null);
  // The account whose row has been read and merged on this visit. Until then
  // changes stay on this device, so they can't overwrite the account.
  const accountLoadedFor = useRef<string | null>(null);
  const saveSeq = useRef(0);
  const hydrated = useRef(false);

  const applyTheme = useEffectEvent((theme: ThemeSetting) => {
    setTheme(theme);
  });

  const persistence: SettingsPersistence =
    !ready || sessionLoading
      ? "pending"
      : !userId
        ? deviceWriteFailed
          ? "device-error"
          : "device"
        : !accountSync || accountSync.userId !== userId
          ? "pending"
          : accountSync.status;

  // Re-apply after React's dev remount clears <html> attributes the boot
  // script set. Reading storage once keeps a styleguide preview intact
  // until the next navigation.
  useLayoutEffect(() => {
    if (!hydrated.current) {
      hydrated.current = true;
      const stored = readStoredSettings();
      extrasRef.current = stored.extras;
      settingsRef.current = stored.settings;
      setSettings(stored.settings);
      setReady(true);
    }
    applyDisplayAttributes(settingsRef.current, extrasRef.current);
    applyTheme(settingsRef.current.theme);
  }, [pathname]);

  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (event.key !== SETTINGS_STORAGE_KEY) return;
      const stored = readStoredSettings();
      extrasRef.current = stored.extras;
      settingsRef.current = stored.settings;
      setSettings(stored.settings);
      applyDisplayAttributes(stored.settings, stored.extras);
      applyTheme(stored.settings.theme);
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  useEffect(() => {
    if (!ready || sessionLoading || !userId || !getSupabaseEnv()) return;

    let cancelled = false;
    void (async () => {
      let savedLocal = true;
      try {
        const remote = await loadAccountSettings(userId);
        if (cancelled) return;
        // A non-empty account row wins, except for fields changed in this
        // visit before it arrived. An empty row takes the device copy, which
        // is what the sign-in prompt promises, and opens the welcome tour.
        const plan = planAccountLoad(
          remote,
          { settings: settingsRef.current, extras: extrasRef.current },
          visitChanges.current,
        );
        visitChanges.current = null;
        accountLoadedFor.current = userId;
        extrasRef.current = plan.extras;
        settingsRef.current = plan.settings;
        setSettings(plan.settings);
        if (plan.showOnboarding) setOnboardingFor(userId);
        savedLocal = writeStoredSettings(plan.settings, plan.extras);
        applyDisplayAttributes(plan.settings, plan.extras);
        applyTheme(plan.settings.theme);
        if (plan.saveToAccount) {
          if (!savedLocal) throw new Error("Could not write local settings");
          await saveAccountSettings(userId, plan.settings, plan.extras);
        }
        if (!cancelled) setAccountSync({ userId, status: "account" });
      } catch {
        if (!cancelled) {
          setAccountSync({
            userId,
            status: savedLocal ? "account-error" : "device-error",
          });
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [ready, sessionLoading, userId]);

  function apply(patch: Partial<Settings>, studyPatch?: Partial<StudyPreferences>) {
    const next = { ...settingsRef.current, ...patch };
    settingsRef.current = next;
    visitChanges.current = recordChanges(visitChanges.current, patch, studyPatch);
    const saved = writeStoredSettings(next, extrasRef.current);
    applyDisplayAttributes(next, extrasRef.current);
    if (patch.theme !== undefined) setTheme(next.theme);
    setSettings(next);

    const id = user?.id;
    if (!id) {
      setDeviceWriteFailed(!saved);
      return;
    }
    // The account's row hasn't been read yet (or couldn't be): keep this on
    // the device. The load lays these changes over the account's copy and
    // saves that, instead of this device's whole document replacing it.
    if (accountLoadedFor.current !== id) return;

    const request = ++saveSeq.current;
    void saveAccountSettings(id, next, extrasRef.current)
      .then(() => {
        if (saveSeq.current === request) setAccountSync({ userId: id, status: "account" });
      })
      .catch(() => {
        if (saveSeq.current !== request) return;
        setAccountSync({ userId: id, status: saved ? "account-error" : "device-error" });
      });
  }

  function update(patch: Partial<Settings>) {
    apply(patch);
  }

  // Merges against the ref so two changes in one turn both stick.
  function updateStudy(patch: Partial<StudyPreferences>) {
    apply({ study: { ...settingsRef.current.study, ...patch } }, patch);
  }

  return (
    <SettingsContext.Provider
      value={{
        settings,
        ready,
        signedIn: userId !== null,
        // Stays true until the tour is finished or closed on this account.
        onboardingDue: userId !== null && onboardingFor === userId && settings.onboarding === "pending",
        persistence,
        update,
        updateStudy,
      }}
    >
      {children}
    </SettingsContext.Provider>
  );
}
