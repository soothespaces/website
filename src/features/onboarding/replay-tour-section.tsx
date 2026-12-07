"use client";

import { Button } from "@/components/ui/button";
import { openTour } from "./tour-store";

// In Preferences, so the tour can be walked through again at any time.
export function ReplayTourSection() {
  return (
    <section aria-labelledby="welcome-tour-heading" className="flex flex-col items-start gap-3">
      <h2 id="welcome-tour-heading" className="text-xl">
        Welcome tour
      </h2>
      <p className="text-muted-foreground">
        Four short questions about the screen, sound, light and what you need nearby. Your current choices are filled in.
      </p>
      <Button variant="outline" onClick={() => openTour("replay")}>
        Show the welcome tour again
      </Button>
    </section>
  );
}
