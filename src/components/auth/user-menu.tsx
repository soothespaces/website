"use client";

import Link from "next/link";
import { usePathname, useSearchParams, useSelectedLayoutSegment } from "next/navigation";
import { DropdownMenu } from "radix-ui";
import { useRef } from "react";
import { loginHref } from "@/lib/auth/paths";
import { useSession } from "@/lib/auth/use-session";
import { panelHref } from "@/features/side-view/panel-route";
import { ROUTES } from "@/lib/site";
import { Button } from "@/components/ui/button";

// Header control: "Sign in" for guests, an account menu once signed in.
export function UserMenu() {
  const { user, loading } = useSession();
  const signOutForm = useRef<HTMLFormElement>(null);
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // The page actually rendered. The service worker serves the offline page
  // at other pages' addresses, so the pathname can't tell.
  const segment = useSelectedLayoutSegment();

  // Reserve the space so the header doesn't shift when the session loads.
  if (loading) return <div className="h-9 w-20" aria-hidden />;

  if (!user) {
    // Signing in needs the network, which the offline page doesn't have.
    if (pathname === "/login" || segment === "offline") return null;
    const query = searchParams.toString();
    return (
      <Button asChild variant="outline" size="sm" className="pointer-coarse:min-h-11">
        <Link href={loginHref(query ? `${pathname}?${query}` : pathname)}>Sign in</Link>
      </Button>
    );
  }

  const name =
    (user.user_metadata?.full_name as string | undefined) ?? user.email ?? "";
  const initial = (name.trim()[0] ?? "?").toUpperCase();

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        className="flex size-9 items-center justify-center rounded-full bg-primary pointer-coarse:size-11 font-medium text-primary-foreground"
        aria-label={`Account menu for ${name}`}
      >
        {initial}
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={8}
          className="z-50 min-w-56 rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-md"
        >
          <div className="px-3 py-2">
            <p className="font-medium">{name}</p>
            {name !== user.email && (
              <p className="text-sm text-muted-foreground">{user.email}</p>
            )}
          </div>
          <DropdownMenu.Separator className="my-1 h-px bg-border" />
          <DropdownMenu.Item asChild>
            <Link
              href={
                pathname === "/map"
                  ? panelHref("/map", { kind: "my-spots" }, new URLSearchParams(searchParams.toString()))
                  : "/map?panel=my-spots"
              }
              className="block rounded-sm px-3 py-2 outline-none data-[highlighted]:bg-accent data-[highlighted]:outline-2 data-[highlighted]:outline-solid data-[highlighted]:-outline-offset-2 data-[highlighted]:outline-ring"
            >
              Your spots
            </Link>
          </DropdownMenu.Item>
          <DropdownMenu.Item asChild>
            <Link
              href={ROUTES.accountPreferences}
              className="block rounded-sm px-3 py-2 outline-none data-[highlighted]:bg-accent data-[highlighted]:outline-2 data-[highlighted]:outline-solid data-[highlighted]:-outline-offset-2 data-[highlighted]:outline-ring"
            >
              Account preferences
            </Link>
          </DropdownMenu.Item>
          <DropdownMenu.Item
            onSelect={() => signOutForm.current?.requestSubmit()}
            className="w-full cursor-default rounded-sm px-3 py-2 text-left outline-none data-[highlighted]:bg-accent data-[highlighted]:outline-2 data-[highlighted]:outline-solid data-[highlighted]:-outline-offset-2 data-[highlighted]:outline-ring"
          >
            Sign out
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
      {/* Lives outside the menu: selecting an item closes the menu and
          unmounts its contents before a submit button's click could post,
          so a form inside the menu never submits. */}
      <form ref={signOutForm} action="/auth/signout" method="post" hidden />
    </DropdownMenu.Root>
  );
}
