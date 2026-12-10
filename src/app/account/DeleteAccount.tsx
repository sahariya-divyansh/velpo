"use client";

import { useActionState } from "react";
import { removeAccount, type FormState } from "./actions";

export function DeleteAccount() {
  const [state, action, pending] = useActionState<FormState, FormData>(removeAccount, { error: null });
  return (
    <form className="form form--inline" action={action}>
      <label className="field">
        <span>Type “delete” to confirm</span>
        <input name="confirm" autoComplete="off" />
      </label>
      <button type="submit" className="btn" disabled={pending}>Delete account</button>
      {state.error && <p className="notice" role="alert">{state.error}</p>}
    </form>
  );
}
