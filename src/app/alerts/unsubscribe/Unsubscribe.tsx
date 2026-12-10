"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { confirmUnsubscribe, type FormState } from "@/app/account/actions";

export function Unsubscribe({ token }: { token: string }) {
  const [submitted, setSubmitted] = useState(false);
  const [state, action, pending] = useActionState<FormState, FormData>(async (prev, form) => {
    const r = await confirmUnsubscribe(prev, form);
    setSubmitted(true);
    return r;
  }, { error: null });

  if (submitted && !state.error) {
    return (
      <p className="notice" role="status">
        Done. You won’t get emails for this alert. <Link href="/account">Manage other alerts</Link>
      </p>
    );
  }
  return (
    <form className="form" action={action}>
      <input type="hidden" name="token" value={token} />
      <p>You’ll stop getting emails for this alert. Other alerts aren’t affected.</p>
      {state.error && <p className="notice" role="alert">{state.error}</p>}
      <button type="submit" className="btn btn--solid" disabled={pending || !token}>{pending ? "Stopping…" : "Stop alert"}</button>
    </form>
  );
}
