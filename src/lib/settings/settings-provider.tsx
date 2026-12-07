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
import {
  GUEST,
  PENDING_STORAGE_KEY,
  accountLoaded,
  initialSync,
  localChange,
  readPending,
  sessionChanged,
  storageChanged,
  studyChange,
  writePending,
  type Actor,
  type SyncState,
} from "./sync";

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
  // Bumped to read the account's row again after a failed read.
  const [loadAttempt, setLoadAttempt] = useState(0);

  // This device's settings, which account (if any) they've been merged
  // with, and changes waiting for an account's row (see sync.ts).
  const syncRef = useRef<SyncState>(initialSync({ settings: DEFAULT_SETTINGS, extras: {} }));
  const saveSeq = useRef(0);
  const hydrated = useRef(false);
  // The user whose row couldn't be read, so the next change tries again.
  const loadFailedFor = useRef<string | null>(null);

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
      syncRef.current = initialSync(readStoredSettings(), readPending(window.localStorage));
      setSettings(syncRef.current.settings);
      setReady(true);
    }
    applyDisplayAttributes(syncRef.current.settings, syncRef.current.extras);
    applyTheme(syncRef.current.settings.theme);
  }, [pathname]);

  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (event.key === PENDING_STORAGE_KEY) {
        syncRef.current = { ...syncRef.current, pending: readPending(window.localStorage) };
        return;
      }
      // A null key is localStorage.clear() in another tab (Delete account).
      if (event.key !== SETTINGS_STORAGE_KEY && event.key !== null) return;
      const stored = readStoredSettings();
      syncRef.current = storageChanged(syncRef.current, stored);
      setSettings(stored.settings);
      applyDisplayAttributes(stored.settings, stored.extras);
      applyTheme(stored.settings.theme);
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  useEffect(() => {
    // Another account in this tab (auth-js follows sign-ins from other tabs)
    // must have its own row read before anything is uploaded for it.
    syncRef.current = sessionChanged(syncRef.current, userId);
    if (!ready || sessionLoading || !userId || !getSupabaseEnv()) return;

    let cancelled = false;
    void (async () => {
      try {
        const remote = await loadAccountSettings(userId);
        if (cancelled) return;
        loadFailedFor.current = null;
        // A non-empty account row wins, except for fields changed before it
        // arrived. An empty row takes the device copy, which is what the
        // sign-in prompt promises, and opens the welcome tour.
        const { state, plan } = accountLoaded(syncRef.current, userId, remote);
        syncRef.current = state;
        writePending(window.localStorage, null);
        setSettings(plan.settings);
        if (plan.showOnboarding) setOnboardingFor(userId);
        const savedLocal = writeStoredSettings(plan.settings, plan.extras);
        applyDisplayAttributes(plan.settings, plan.extras);
        applyTheme(plan.settings.theme);
        if (!plan.saveToAccount) {
          setAccountSync({ userId, status: "account" });
        } else if (!savedLocal) {
          setAccountSync({ userId, status: "device-error" });
        } else {
          await uploadSettings(userId, savedLocal, syncRef.current, saveSeq, (status) =>
            setAccountSync({ userId, status }),
          );
        }
      } catch {
        if (cancelled) return;
        // Changes stay on this device as pending (also in localStorage), and
        // the read is tried again on the next change, focus, or reconnect.
        loadFailedFor.current = userId;
        setAccountSync({ userId, status: "account-error" });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [ready, sessionLoading, userId, loadAttempt]);

  // After a failed read or save, try again when the window comes back or
  // the connection returns.
  const retry = useEffectEvent(() => {
    if (!userId || persistence !== "account-error") return;
    if (syncRef.current.loadedFor === userId) {
      void uploadSettings(userId, true, syncRef.current, saveSeq, (status) => setAccountSync({ userId, status }));
    }
    else setLoadAttempt((n) => n + 1);
  });
  useEffect(() => {
    const onRetry = () => retry();
    window.addEventListener("focus", onRetry);
    window.addEventListener("online", onRetry);
    return () => {
      window.removeEventListener("focus", onRetry);
      window.removeEventListener("online", onRetry);
    };
  }, []);

  function commit(result: { state: SyncState; upload: boolean }, themeChanged: boolean) {
    syncRef.current = result.state;
    const { settings: next, extras, pending } = result.state;
    const saved = writeStoredSettings(next, extras);
    writePending(window.localStorage, pending);
    applyDisplayAttributes(next, extras);
    if (themeChanged) setTheme(next.theme);
    setSettings(next);

    if (!userId) {
      setDeviceWriteFailed(!saved);
      return;
    }
    if (result.upload) {
      const id = userId;
      void uploadSettings(id, saved, result.state, saveSeq, (status) => setAccountSync({ userId: id, status }));
      return;
    }
    // Not read yet. If the last read failed, this change is a good moment to
    // try again; the read lays this change over the account's copy.
    if (loadFailedFor.current === userId) {
      loadFailedFor.current = null;
      setLoadAttempt((n) => n + 1);
    }
  }

  const actor: Actor = sessionLoading ? null : (userId ?? GUEST);

  function update(patch: Partial<Settings>) {
    commit(localChange(syncRef.current, actor, patch), patch.theme !== undefined);
  }

  // Merges against the current study block so two changes in one turn both
  // stick; only the fields that actually changed are recorded.
  function updateStudy(patch: Partial<StudyPreferences>) {
    commit(studyChange(syncRef.current, actor, patch), false);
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

// Uploads `state`'s settings for `id`. Every save takes a number, and only
// the latest may set the status, so a slow earlier save (including the one
// made when the row is read) can't report over a newer one.
function uploadSettings(
  id: string,
  savedLocal: boolean,
  state: SyncState,
  saveSeq: { current: number },
  report: (status: "account" | "account-error" | "device-error") => void,
): Promise<void> {
  const request = ++saveSeq.current;
  return saveAccountSettings(id, state.settings, state.extras)
    .then(() => {
      if (saveSeq.current === request) report("account");
    })
    .catch(() => {
      if (saveSeq.current === request) report(savedLocal ? "account-error" : "device-error");
    });
}
