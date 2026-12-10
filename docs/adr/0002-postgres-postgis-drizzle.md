# ADR 0002: Postgres + PostGIS with Drizzle migrations

- Status: accepted
- Date: 2026-12-10

## Decision

- Use Postgres 17 with PostGIS for locations (`geometry(point, 4326)` with a GiST index) and pg_trgm for fuzzy name and title search.
- Use Drizzle ORM for typed queries. Migrations are SQL files in `drizzle/`, generated and then reviewed. The extensions migration is hand-written.
- Put constraints in the database (checks, unique natural keys, FKs) as well as in Zod, so that bad data cannot get in by any path.

## Notes

- drizzle-kit 0.31 leaves the SRID out of the generated `geometry(point)` DDL. `0001_init.sql` was edited by hand to `geometry(point, 4326)`. Check this after every new geometry column.
- TypeScript is pinned to 5.9 because typescript-eslint does not support TS 7 yet.
