# ADR 0003: Mandatory provenance for valuations and addresses

- Status: accepted
- Date: 2026-12-10

## Decision

- `valuations.source_url` (https only) and `valuations.as_of` are `NOT NULL`. A company with no row shows "Undisclosed".
- `valuations.kind` tells apart a primary round, a tender offer, a secondary sale and an acquisition, because a tender price is not the same as a priced round.
- Each company has `address_source_url` and `geocode_source`.
- `companies.status` (private, public or acquired) is stored. Public companies show no private valuation. Brex (acquired by Capital One in 2026) keeps its acquisition price as its latest valuation.

## Known data caveats (December 2026)

- Some addresses come from directories (LinkedIn, PitchBook, CB Insights, Vault) rather than company-owned pages. The sources are recorded per row so they can be re-verified.
- Anthropic's latest figure ($965B, May 2026) comes from AP coverage. The February 2026 $380B round comes from Anthropic's own release.
- Discord has no sourced recent valuation, so it shows "Undisclosed".
- Lever: no SF startup in the seed currently posts on a public Lever board. The adapter will be built and tested against fixtures.
