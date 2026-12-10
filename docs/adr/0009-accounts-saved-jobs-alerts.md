# ADR 0009: Accounts, saved jobs and email alerts

- Status: accepted
- Date: 2026-12-10

## Sign-in: passwordless email links, built in-house

- **Why:** no passwords to store, reset or leak. The flow is small enough to audit, and it needs no extra service or third-party account.
- **Requesting a link** (`POST /api/auth/request`):
  - Limited to 5 requests per IP per 15 min, and to 3 links per address per 15 min.
  - The response is always the same, so it never reveals whether an account exists.
  - The token is 256 bits of randomness. Only its SHA-256 hash is stored, it expires after 15 min, and it works once.
- **Using a link:** `/auth/verify` shows a **Sign in** button that triggers a POST server action. This stops email scanners that prefetch links from using up the token. The post-login redirect only accepts same-site relative paths.
- **Sessions:**
  - The server keeps a `sessions` table that stores only the token hash, so sessions are revocable.
  - The cookie is HttpOnly and SameSite=Lax (Secure in production) and lasts 30 days. Signing out deletes the session row.
- **Admin role:** granted on each sign-in when the address is in `ADMIN_EMAILS`. This replaces the Phase 6 shared password. Every admin page, action and route checks the session user's role on the server.
- **CSRF:** every state-changing API request must come from the same origin (checked via `Origin` and `Sec-Fetch-Site`), on top of SameSite cookies. The only exception is the one-click unsubscribe endpoint, which is authorized by its signed token instead.
- **Static pages stay static:** pages remain ISR- and CDN-cached, and the signed-in state is fetched client-side from `/api/me` (marked private, no-store).

## Saved jobs

- A save toggle appears on every job, using optimistic updates that roll back on failure. Saves are capped at 500 per user. A saved job that closes stays listed as "No longer open".

## Alerts

- **What an alert can be:** a company, a search term or both, optionally limited to remote roles. A user can have up to 10, and creating an identical alert twice is deduplicated.
- **Daily digest:** the sync worker sends one email per user, at most once every 20 h per alert. It lists open jobs first seen since the alert's checkpoint, up to 15 per alert plus a count of the rest.
- **On send failure:** the checkpoint isn't advanced, so the next run retries.
- **Unsubscribing:** each alert has a "Stop this alert" link carrying an HMAC-signed token, so no sign-in is needed. The `List-Unsubscribe` and `List-Unsubscribe-Post` headers support RFC 8058 one-click unsubscribe. Every value in the email HTML is escaped.
- **Account deletion:** removes the user, which cascades to their sessions, saved jobs and alerts.

## Email transport

- Email goes over SMTP (`SMTP_URL`) using nodemailer. Locally and in CI, it goes to Mailpit, a free inbox running in Docker (UI at http://localhost:8025). The e2e tests read the real sign-in email from Mailpit's API.
- In production, `SMTP_URL` must be set (the app throws otherwise). Choosing a provider is deferred to deployment, and it must have a free tier.

## Found while testing

- **Forms submitted before hydration:** under load, a submit click could arrive before React attached its handlers. The browser then did a native GET, which would put the form fields (including the email) into the URL. Forms now use `method="post"`, and the submit button stays disabled until the page has hydrated.
