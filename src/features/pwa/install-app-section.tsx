"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { promptInstall, useInstallState } from "./install-state";

// "Install the app" in Preferences. It only appears where installing works:
// a button in Chrome and Edge, written steps on iPhone, iPad and Safari on a
// Mac, and nothing in browsers that can't install or once the app is
// installed. No banner, no reminder.
export function InstallAppSection() {
  const state = useInstallState();
  // Set when the Install button is pressed. The button goes away once the
  // browser's dialog closes (each prompt can be shown once), but the section
  // stays, so focus has somewhere to go and the status region keeps its
  // place in the page and gets announced.
  const [prompted, setPrompted] = useState(false);
  const [message, setMessage] = useState("");
  const headingRef = useRef<HTMLHeadingElement>(null);

  if (!prompted && (state === "unavailable" || state === "installed")) return null;

  async function install() {
    setPrompted(true);
    let outcome: Awaited<ReturnType<typeof promptInstall>>;
    try {
      outcome = await promptInstall();
    } catch {
      outcome = "unavailable";
    }
    setMessage(
      outcome === "accepted"
        ? "Installed. Open Soothe Spaces from your home screen or app list."
        : outcome === "dismissed"
          ? "Not installed. You can install it later from your browser's menu."
          : "Your browser couldn't install the app just now. You can try from its menu.",
    );
    // The button that had focus is gone; keep the reader in this section.
    headingRef.current?.focus();
  }

  return (
    <section aria-labelledby="install-heading" className="flex flex-col items-start gap-3">
      <h2 id="install-heading" ref={headingRef} tabIndex={-1} className="text-xl">
        Install the app
      </h2>
      <p className="text-muted-foreground">
        Soothe Spaces can live on your home screen and open straight to the map in its own
        window. Parts of the map you&apos;ve already looked at still show when you&apos;re offline.
      </p>
      {state === "prompt" ? (
        <Button variant="outline" onClick={install}>
          Install Soothe Spaces
        </Button>
      ) : null}
      {state === "ios" ? (
        <p>
          Tap <span className="font-medium">Share</span>, then{" "}
          <span className="font-medium">Add to Home Screen</span>.
        </p>
      ) : null}
      {state === "mac-safari" ? (
        <p>
          In Safari&apos;s menu bar, choose <span className="font-medium">File</span>, then{" "}
          <span className="font-medium">Add to Dock</span>.
        </p>
      ) : null}
      {/* Rendered while empty (visually hidden, still in the accessibility
          tree) so screen readers announce the message when it arrives. */}
      <p role="status" className="text-sm empty:sr-only">
        {message}
      </p>
    </section>
  );
}
