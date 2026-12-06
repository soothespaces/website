import type { Metadata } from "next";
import { ContentPage } from "@/components/content-page";
import { Button } from "@/components/ui/button";
import { ROUTES } from "@/lib/site";
import { TryAgainButton } from "./try-again-button";

// The service worker (public/sw.js) stores this page when it installs and
// shows it for any page that can't load offline and wasn't saved before. It
// is often shown at another page's address, so Try again reloads that page.
export const metadata: Metadata = {
  title: "You're offline",
  robots: { index: false, follow: false },
};

export default function OfflinePage() {
  return (
    <ContentPage
      title="You're offline"
      intro="Soothe Spaces can't reach the internet right now."
    >
      <p>
        Parts of the map you&apos;ve already looked at still open on this device. Busyness,
        check-ins and anything new will load once you&apos;re connected again.
      </p>
      <div className="flex flex-wrap gap-3">
        <TryAgainButton />
        <Button asChild variant="outline">
          {/* A plain link, so it's a full page load, which the service
              worker can answer from its saved copy of the map. */}
          <a href={ROUTES.map}>Open the map</a>
        </Button>
      </div>
    </ContentPage>
  );
}
