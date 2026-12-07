"use client";

import { useSyncExternalStore } from "react";

// Whether, and how, this browser can install Soothe Spaces.
//
// Chromium fires beforeinstallprompt once the app is installable. Calling
// preventDefault() on it keeps Chrome's own install banner from popping up
// on phones (we don't nag); the event is kept so the Install button in
// Preferences can show the browser's install dialog later. The listener is
// added when this module first loads, which is on every page because the
// site header renders <ServiceWorkerRegistration />.
//
// Safari has no install event: iOS installs from Share → Add to Home Screen,
// and Safari on a Mac from File → Add to Dock, so those get a written hint.

export type InstallState =
  | "prompt" // Chromium, installable: show the Install button
  | "ios" // iPhone or iPad: Share → Add to Home Screen
  | "mac-safari" // Safari 17+ on a Mac: File → Add to Dock
  | "installed" // running as the installed app, or installed just now
  | "unavailable"; // already installed, unsupported, or not yet known

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installedNow = false;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    installedNow = true;
    emit();
  });
}

function isStandalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function isIos() {
  const ua = navigator.userAgent;
  // iPadOS reports itself as a Mac; a touch screen gives it away.
  return /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

function isMacSafari() {
  const ua = navigator.userAgent;
  const version = Number(ua.match(/Version\/(\d+)/)?.[1] ?? 0);
  return (
    /Macintosh/.test(ua) &&
    navigator.maxTouchPoints <= 1 &&
    /Safari\//.test(ua) &&
    !/Chrome|Chromium|CriOS|Edg|Firefox|FxiOS|OPR/.test(ua) &&
    version >= 17
  );
}

function getSnapshot(): InstallState {
  if (installedNow || isStandalone()) return "installed";
  if (deferredPrompt) return "prompt";
  if (isIos()) return "ios";
  if (isMacSafari()) return "mac-safari";
  return "unavailable";
}

function getServerSnapshot(): InstallState {
  return "unavailable";
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const standalone = window.matchMedia("(display-mode: standalone)");
  standalone.addEventListener("change", listener);
  return () => {
    listeners.delete(listener);
    standalone.removeEventListener("change", listener);
  };
}

export function useInstallState(): InstallState {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/**
 * Shows the browser's install dialog. Resolves to whether the person
 * installed. The browser allows one dialog per event, so the button goes
 * away afterwards until Chrome offers the app again.
 */
export async function promptInstall(): Promise<"accepted" | "dismissed" | "unavailable"> {
  const event = deferredPrompt;
  if (!event) return "unavailable";
  deferredPrompt = null;
  await event.prompt();
  const { outcome } = await event.userChoice;
  if (outcome === "accepted") installedNow = true;
  emit();
  return outcome;
}
