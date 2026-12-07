import { Suspense } from "react";
import { ServiceWorkerRegistration } from "@/features/pwa/service-worker";
import { UserMenu } from "./auth/user-menu";
import { HeaderFrame } from "./header-frame";

export function SiteHeader() {
  return (
    <>
      <HeaderFrame
        account={
          // UserMenu reads the URL (for ?next=), which needs a Suspense
          // boundary so static pages can still prerender.
          <Suspense fallback={<div className="h-9 w-20" aria-hidden />}>
            <UserMenu />
          </Suspense>
        }
      />
      {/* Renders nothing. The header is on every page, so this registers
          the offline service worker and listens for the install prompt
          without another component in the root layout. */}
      <ServiceWorkerRegistration />
    </>
  );
}
