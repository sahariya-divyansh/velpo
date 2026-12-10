"use client";

import Link from "next/link";
import { useActionState } from "react";
import { confirmSignIn, type FormState } from "@/app/account/actions";

export function ConfirmSignIn({ token }: { token: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(confirmSignIn, { error: null });
  if (state.error) {
    return (
      <>
        <p className="notice" role="alert">{state.error}</p>
        <p><Link href="/login">Get a new sign-in link</Link></p>
      </>
    );
  }
  return (
    <form className="form" action={action}>
      <input type="hidden" name="token" value={token} />
      <button type="submit" className="btn btn--solid" disabled={pending || !token}>
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
