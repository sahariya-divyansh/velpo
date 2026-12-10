import { db, sqlClient } from "@/db/client";
import { randomToken, sha256 } from "@/lib/tokens";
import { consumeLogin } from "@/services/auth";

/** Signs in through the real token-consume path (minus the email). Returns the session cookie value. */
export async function signInAs(email: string): Promise<string> {
  const token = randomToken();
  await sqlClient()`
    insert into login_tokens (token_hash, email, next, expires_at)
    values (${sha256(token)}, ${email}, '/account', now() + interval '15 minutes')`;
  const r = await consumeLogin(db(), token);
  if (!r) throw new Error("sign-in failed");
  return r.sessionToken;
}
