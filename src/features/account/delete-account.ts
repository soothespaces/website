// Shared by the "Delete account" Server Action and its dialog.

export type DeleteAccountFailure = "signed-out" | "unavailable" | "failed";

export type DeleteAccountResult = { ok: true } | { ok: false; reason: DeleteAccountFailure };

/** Typed into the dialog to confirm. Case and surrounding spaces don't matter. */
export const DELETE_CONFIRM_WORD = "delete";

export function confirmationMatches(input: string): boolean {
  return input.trim().toLowerCase() === DELETE_CONFIRM_WORD;
}

/**
 * What a failed `delete_my_account` call means for the person.
 *
 * - PGRST202: PostgREST has no such function. The migration isn't on this
 *   database yet (Vercel previews share production's database, which only
 *   gets it when the migration merges to main). 42883 is the same from
 *   Postgres directly.
 * - PT401: delete_my_account() found no signed-in user (the session ended).
 *   Anything else, including a 42501 permission error, is a failure.
 */
export function deleteFailureReason(error: { code?: string | null } | null | undefined): DeleteAccountFailure {
  const code = error?.code ?? "";
  if (code === "PGRST202" || code === "42883") return "unavailable";
  if (code === "PT401") return "signed-out";
  return "failed";
}

export const DELETE_FAILURE_MESSAGES: Record<DeleteAccountFailure, string> = {
  "signed-out": "You're signed out, so nothing was deleted. Sign in again to delete your account.",
  unavailable:
    "Deleting accounts isn't available on this version of the site yet. Nothing was deleted.",
  failed: "Couldn't delete your account. Check your connection and try again.",
};

/** Where to go after deleting. The landing page shows a confirmation for it. */
export const ACCOUNT_DELETED_PARAM = "account";
export const ACCOUNT_DELETED_VALUE = "deleted";
export const ACCOUNT_DELETED_HREF = `/?${ACCOUNT_DELETED_PARAM}=${ACCOUNT_DELETED_VALUE}`;

export function isAccountDeletedSearch(search: string): boolean {
  return new URLSearchParams(search).get(ACCOUNT_DELETED_PARAM) === ACCOUNT_DELETED_VALUE;
}

/** The same search string without the confirmation flag, so a reload doesn't repeat it. */
export function withoutAccountDeleted(search: string): string {
  const params = new URLSearchParams(search);
  params.delete(ACCOUNT_DELETED_PARAM);
  const rest = params.toString();
  return rest ? `?${rest}` : "";
}
