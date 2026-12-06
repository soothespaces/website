"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { promptInstall, useInstallState } from "./install-state";

// "Install the app" in Preferences. It only appears where installing works:
// a button in Chrome and Edge, written steps on iPhone, iPad and Safari on a
// Mac, and nothing in browsers that can't install or once the app is
// installed. No banner, no reminder.
export function InstallAppSection() {
  const state = useInstallState();
  // Kept after the dialog closes, so the section doesn't vanish mid-sentence.
  const [message, setMessage] = useState("");

  if (state === "unavailable" && !message) return null;
  if (state === "installed" && !message) return null;

  async function install() {
    const outcome = await promptInstall();
    if (outcome === "accepted") {
      setMessage("Installed. Open Soothe Spaces from your home screen or app list.");
    } else if (outcome === "dismissed") {
      setMessage("Not installed. You can install it later from your browser's menu.");
    }
  }

  return (
    <section aria-labelledby="install-heading" className="flex flex-col items-start gap-3">
      <h2 id="install-heading" className="text-xl">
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
      <p role="status" className="text-sm empty:hidden">
        {message}
      </p>
    </section>
  );
}
