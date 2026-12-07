"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { deleteFailureReason, type DeleteAccountResult } from "./delete-account";

// "Delete account" on /settings. public.delete_my_account() (migration
// 20261207130000) deletes the caller's own auth user, settings and favorites
// and keeps their check-ins with no user, all with the caller's session: the
// app never needs the Supabase secret key. Then this signs out the way
// /auth/signout does. The dialog clears browser storage and reloads.
export async function deleteAccount(): Promise<DeleteAccountResult> {
  if (!getSupabaseEnv()) return { ok: false, reason: "unavailable" };

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) return { ok: false, reason: "signed-out" };

  const { error } = await supabase.rpc("delete_my_account");
  if (error) {
    const reason = deleteFailureReason(error);
    if (reason === "failed") console.error("delete_my_account failed", error.code, error.message);
    return { ok: false, reason };
  }

  // The user is gone, so the auth server answers 403/404 here. supabase-js
  // treats that as signed out and clears the session cookies either way.
  await supabase.auth.signOut();

  // Belt and braces: drop any Supabase auth cookie still set (chunked
  // `sb-<project>-auth-token.N`, a leftover PKCE code verifier), so this
  // browser can't keep a token for a deleted user until it expires.
  const cookieStore = await cookies();
  for (const cookie of cookieStore.getAll()) {
    if (cookie.name.startsWith("sb-")) cookieStore.delete({ name: cookie.name, path: "/" });
  }

  revalidatePath("/", "layout");
  return { ok: true };
}
