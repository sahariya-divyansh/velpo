const MAILPIT = process.env.MAILPIT_URL ?? "http://localhost:8025";

/** Polls the local Mailpit inbox for the newest sign-in link sent to `email` and returns its path. */
export async function signInLinkFor(email: string, timeoutMs = 10_000): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}" subject:"sign-in"`)}&limit=1`);
    const list = (await res.json()) as { messages?: Array<{ ID: string }> };
    const id = list.messages?.[0]?.ID;
    if (id) {
      const msg = (await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json()) as { Text: string };
      const m = msg.Text.match(/https?:\/\/[^\s]+\/auth\/verify\?token=[A-Za-z0-9_-]+/);
      if (m) {
        const u = new URL(m[0]);
        return u.pathname + u.search;
      }
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`no sign-in email for ${email}`);
}

export async function clearInbox(): Promise<void> {
  await fetch(`${MAILPIT}/api/v1/messages`, { method: "DELETE" });
}
