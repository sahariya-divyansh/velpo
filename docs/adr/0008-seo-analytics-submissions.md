# ADR 0008: SEO, analytics, and submissions with admin review

- Status: accepted
- Date: 2026-12-10

## SEO

- **Sitemap and robots:**
  - `sitemap.xml` covers the home page, `/submit`, `/privacy` and every company page, with `lastModified` taken from company and job updates. It is revalidated hourly.
  - `robots.txt` disallows `/admin`, `/api/` and `/report`.
- **Metadata:** `metadataBase` comes from `SITE_URL`. Each page has a canonical URL, Open Graph and Twitter tags, and the site has a generated social card (`opengraph-image.tsx`).
- **Structured data:** company pages embed schema.org `Organization` JSON-LD (name, URL, founding year, postal address, coordinates). The JSON is escaped so it cannot break out of its script element. `JobPosting` is deliberately left out: Google requires full posting details, and we only link to postings hosted elsewhere.
- **Crawlable rows:** home-page company rows are real `<a href="/companies/…">` links. A plain click selects the company in place, and a modifier-click opens the page.

## Analytics

- **First-party and cookieless.** `POST /api/events` records:
  - an event name, one of `page_view`, `company_view`, `job_click`, `search` or `submission`;
  - an optional company slug or search term;
  - the referrer's host only.
- **Nothing identifying is stored:** no IP, user agent, ID or cookie. If the browser sends Do Not Track or Global Privacy Control, nothing is recorded, checked both in the browser and on the server.
- **Retention:** events older than 400 days are deleted after each sync. Admins see 30-day totals, top companies, top searches and top referrers.
- **Why not a third-party service:** a self-hosted table needs no signup or extra cost, and it guarantees that no personal data leaves the site, so no consent banner is needed. The [privacy page](../../src/app/privacy/page.tsx) describes exactly what is kept.

## Submissions and admin review

- **Public forms:** `/submit` (new startup, which requires at least one https source link) and `/report?company=…` (correction).
- **Spam and abuse protection:**
  - Requests go through `POST /api/submissions`, limited to 5 per IP per hour, JSON only, 8 KB at most.
  - A honeypot field catches bots, which still see a success message.
  - A repeat of the same sender and payload within 24 h is dropped as a duplicate.
  - The sender's IP is stored only as an HMAC.
- **Nothing is applied automatically.** An editor opens the submission, checks the values against sources, and publishes through a form. The published record is validated with the same `CompanyInput` schema as the seed data, so addresses and valuations still require https sources and an as-of date. Coordinates come from Nominatim or are entered by hand, and must fall inside San Francisco.
- **Every decision is audited.** Approve, reject and spam are transactional, and each change writes `audit_log` rows with the company record before and after.
- **Admin auth** (temporary, until accounts in phase 7):
  - One `ADMIN_PASSWORD`, compared in constant time. Login is limited to 5 attempts per 15 min per IP.
  - The session is a stateless HMAC-signed, expiring token (8 h) in an HttpOnly, SameSite=Strict cookie.
  - Every admin page, server action and admin API route checks the session on the server. Next.js server actions also check the request origin, which blocks cross-site form posts.
- **Seed versus admin edits:** `pnpm db:seed` is now insert-only, so it never reverts edits made in the app. `--force` resets everything to `data/companies.json`. `GET /api/admin/export` downloads the current companies in seed format, so approved changes can be committed back to the repository.

## Tests

- Unit tests cover session tokens (expiry, tampering, wrong secret) and submission validation.
- Integration tests cover:
  - submission validation, the rate limit, the honeypot and deduplication;
  - approval with its audit rows, and a sourceless valuation being refused with no changes made;
  - a submission being reviewed only once, and re-seeding preserving admin edits;
  - anonymous events and the Do Not Track check;
  - the admin export requiring a session.
- E2E tests cover robots and sitemap, canonical URL, Open Graph and JSON-LD, crawlable rows, the report flow, inline validation errors, and admin protection, sign-in and rejection.
