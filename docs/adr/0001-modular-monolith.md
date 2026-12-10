# ADR 0001: Modular monolith with a separate ingestion worker

- Status: accepted
- Date: 2026-12-10

## Context

The target is 1,000 concurrent users with p95 under 500 ms, and the team is one developer. Job ingestion is bursty and calls third-party APIs that can be slow or fail.

## Decision

- Run one Next.js codebase, layered as domain → repositories → services → api/ui.
- Run ingestion as a separate worker process from the same codebase, so slow ATS calls never share resources with web requests.
- Do not use microservices.

## Consequences

- There is one deploy and one schema, and refactoring is simple.
- The worker can be scaled or scheduled on its own, for example by GitHub Actions every 6 hours.
- Layer boundaries depend on convention and review, because nothing at the network level enforces them.
