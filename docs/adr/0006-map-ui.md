# ADR 0006: Map UI, search and company pages

- Status: accepted
- Date: 2026-12-10

## Decisions

- **Basemap:** MapLibre GL with the OpenFreeMap "positron" style. It is free, needs no API key, and has a quiet grey palette that keeps the orange pins prominent.
- **Clustering:** MapLibre clusters the points itself, using the `/api/map` GeoJSON that the CDN caches. Cluster counts sum `openJobs`. Pin size scales with the square root of a company's open jobs. A grey pin means no jobs are tracked for that company.
- **MapLibre worker:** v6 ships its web worker as a separate ES module, which the bundler cannot inline. `scripts/copy-maplibre-worker.mjs` copies it to `public/vendor/maplibre/` on install, dev and build, and the app calls `setWorkerUrl` to point at it.
- **Rendering:**
  - The home page is ISR (revalidated every 300 s and on demand after each sync). The company list is server-rendered for crawlers and slow devices.
  - The map loads on the client only.
  - Company pages under `/companies/[slug]` are ISR (revalidated hourly). They are prebuilt when the database is reachable at build time, and otherwise generated on the first request.
- **State lives in the URL:** `?company=slug`, so links to a selected company can be shared.
- **Search:**
  - An ARIA combobox fetches suggestions with a 120 ms debounce and cancels outdated requests.
  - Picking a company opens its detail. Picking a job title, or pressing Enter, searches roles.
  - Escape only closes the suggestions, because a native search input would otherwise clear the text.
- **Honest labels:**
  - "Valuation undisclosed" when there is no sourced figure, and "Public company" for listed companies.
  - "Jobs not tracked" when a company has no public job board, so the UI never shows a misleading "0 jobs".
  - Each valuation and each address links to its source.

## Design

- **Palette:** fog `#E7ECEE`, paper `#F7F9FA`, ink `#14233A`, slate `#5B6B7C`, bridge orange `#E5481F` (map pins only) and bay `#1E6A73` (links).
- **Type:** Schibsted Grotesk throughout, with lining figures. Its tabular figures widen commas and decimal points, so they are used only in the valuation history table.
- **Layout:**
  - Desktop: a 400 px panel with dense company rows (not cards) beside a full-bleed map.
  - Mobile (820 px and below): a sticky map at 45 dvh with the panel scrolling below it. Gestures on the map are cooperative, so scrolling the page doesn't pan the map.
- **Accessibility:** visible keyboard focus, pressed states on filter chips, and reduced-motion preferences respected.

## Tests

- Playwright runs on Desktop Chrome and on a Pixel 7. It covers server-rendered rows, the map canvas, autocomplete leading to a sourced valuation, keyboard search with "Show more", filters, the Undisclosed label, horizontal overflow, the ISR company page and its 404.
