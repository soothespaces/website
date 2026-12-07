"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { useToast } from "@/components/ui/toast";
import { isAccountDeletedSearch, withoutAccountDeleted } from "./delete-account";

// On the landing page after "Delete account" (/?account=deleted): says it
// worked, then drops the flag from the address so a reload doesn't repeat it.
// Reads location in an effect rather than useSearchParams, so the landing
// page stays static.
export function AccountDeletedToast() {
  const toast = useToast();
  const router = useRouter();
  const shown = useRef(false);

  useEffect(() => {
    if (shown.current || !isAccountDeletedSearch(window.location.search)) return;
    shown.current = true;
    toast({
      title: "Your account was deleted",
      description:
        "You're signed out, and this browser's saved preferences were cleared. Sign in any time to start fresh.",
      duration: 10_000,
      announce: "status",
    });
    const { pathname, search, hash } = window.location;
    router.replace(`${pathname}${withoutAccountDeleted(search)}${hash}`, { scroll: false });
  }, [toast, router]);

  return null;
}
