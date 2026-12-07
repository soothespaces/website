"use client";

import Link from "next/link";
import { useId, useRef, useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { ErrorNote } from "@/components/ui/error-note";
import { FieldHint, Input, Label } from "@/components/ui/field";
import { TrashIcon } from "@/components/ui/icons";
import { deleteAccount } from "@/features/account/actions";
import { clearClientState } from "@/features/account/client-state";
import {
  ACCOUNT_DELETED_HREF,
  DELETE_CONFIRM_WORD,
  DELETE_FAILURE_MESSAGES,
  confirmationMatches,
  type DeleteAccountFailure,
  type DeleteAccountResult,
} from "@/features/account/delete-account";
import { loginHref } from "@/lib/auth/paths";
import { useSession } from "@/lib/auth/use-session";
import { ROUTES } from "@/lib/site";

// The last section of /settings, for signed-in users only. What it deletes
// and keeps is public.delete_my_account() (migration 20261207130000).
export function DeleteAccountSection() {
  const { user } = useSession();
  const email = user?.email ?? null;

  return (
    <section aria-labelledby="delete-account-heading" className="flex flex-col items-start gap-4">
      <div className="flex flex-col gap-2">
        <h2 id="delete-account-heading" className="text-xl">
          Delete account
        </h2>
        <p className="text-muted-foreground">
          Removes your account for good. You can sign in again later with the same Google account,
          and you&apos;ll start fresh, like someone new.
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="text-base">What&apos;s deleted</h3>
        <ul className="flex list-disc flex-col gap-1 pl-5 [overflow-wrap:anywhere]">
          <li>Your account{email ? ` (${email})` : ""} and its sign-in</li>
          <li>Preferences saved to your account, including how you like to study</li>
          <li>Places saved to Your spots, and your check-in history there</li>
          <li>Preferences and prompts this browser remembers</li>
        </ul>
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="text-base">What stays</h3>
        <p>
          Your past check-ins stay in the anonymous totals everyone sees, so those totals don&apos;t
          change. Your account id is removed from them, so the app no longer links them to you.
        </p>
      </div>

      <DeleteAccountDialog email={email} />
    </section>
  );
}

function DeleteAccountDialog({ email }: { email: string | null }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [failure, setFailure] = useState<DeleteAccountFailure | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [pending, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const hintId = useId();
  const busy = pending || leaving;

  function onOpenChange(next: boolean) {
    // Stay open while deleting, so the result has somewhere to show.
    if (busy) return;
    setOpen(next);
    if (!next) {
      setText("");
      setInvalid(false);
      setFailure(null);
    }
  }

  // Submit and Try again both come through here, so the typed word is
  // checked every time, including after it was edited following a failure.
  function confirmAndDelete() {
    if (busy) return;
    if (!confirmationMatches(text)) {
      setFailure(null);
      setInvalid(true);
      inputRef.current?.focus();
      return;
    }
    setFailure(null);
    startTransition(async () => {
      let result: DeleteAccountResult;
      try {
        result = await deleteAccount();
      } catch {
        result = { ok: false, reason: "failed" };
      }
      if (!result.ok) {
        setFailure(result.reason);
        return;
      }
      setLeaving(true);
      clearClientState();
      // A full load, not a client navigation: nothing from this session
      // (settings in memory, cached favorites) carries over.
      window.location.replace(ACCOUNT_DELETED_HREF);
    });
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    confirmAndDelete();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <TrashIcon />
          Delete account…
        </Button>
      </DialogTrigger>
      <DialogContent
        role="alertdialog"
        // Like ConfirmDialog: a stray click outside never dismisses it.
        onInteractOutside={(event) => event.preventDefault()}
        onEscapeKeyDown={(event) => {
          if (busy) event.preventDefault();
        }}
      >
        <DialogTitle>Delete your account?</DialogTitle>
        <DialogDescription className="[overflow-wrap:anywhere]">
          {email ? `This deletes ${email}` : "This deletes your account"}, its saved preferences and
          Your spots. Your check-ins stay in the anonymous totals. This can&apos;t be undone.
        </DialogDescription>

        <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
          <div className="flex flex-col gap-2">
            <Label htmlFor={inputId}>
              Type <span className="font-semibold">{DELETE_CONFIRM_WORD}</span> to confirm
            </Label>
            <Input
              ref={inputRef}
              id={inputId}
              name="confirm"
              value={text}
              onChange={(event) => {
                setText(event.target.value);
                if (invalid) setInvalid(false);
              }}
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              readOnly={busy}
              aria-invalid={invalid || undefined}
              aria-describedby={hintId}
            />
            <FieldHint id={hintId} error={invalid}>
              {invalid
                ? `Type “${DELETE_CONFIRM_WORD}” to delete your account, or choose Cancel.`
                : "You'll be signed out on this device."}
            </FieldHint>
          </div>

          {failure === "signed-out" ? (
            <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
              <p className="min-w-0">{DELETE_FAILURE_MESSAGES[failure]}</p>
              <Button asChild variant="outline" size="sm">
                <Link href={loginHref(ROUTES.accountPreferences)}>Sign in</Link>
              </Button>
            </div>
          ) : failure ? (
            <ErrorNote message={DELETE_FAILURE_MESSAGES[failure]} onRetry={confirmAndDelete} />
          ) : null}

          <p role="status" className="sr-only">
            {busy ? "Deleting your account…" : ""}
          </p>

          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline" aria-disabled={busy || undefined} className="aria-disabled:opacity-40">
                Cancel
              </Button>
            </DialogClose>
            <Button
              type="submit"
              variant="destructive"
              aria-disabled={busy || undefined}
              className="aria-disabled:opacity-40"
            >
              <TrashIcon />
              {busy ? "Deleting…" : "Delete account"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
