# Schedule the online rating sync worker

## Why

ChessCoachPal already has public Lichess and Chess.com adapters, per-learner consent, a durable queue, provider budgets and a bounded TypeScript runner. No deployed scheduler calls that runner. This change supplies the missing execution boundary without putting external fetches on the website or MCP request path.

## What changes

- Package a short-lived TypeScript worker command in the same repository and release as ChessCoachPal. Register it with the operator-managed scheduler as a separate process, with no public endpoint, always-on daemon or web-server timer.
- Reuse the existing Postgres queue and authority, server-only provider adapters, and shared website/MCP rating services. Coordinate manual and automatic requests under the same provider policy and limits without converting one-shot confirmation into recurring consent.
- Start with roughly daily, current-rating snapshots for eligible, opted-in learners. Run bounded batches under a provider-specific cadence; keep runtime and providers disabled by default. Demonstrate the actual worker command on isolated staging with fake providers before requesting any live pilot.

## Scope and dependencies

This is an execution slice of the [existing online rating sync change](../2026-11-18-automate-online-rating-sync/proposal.md) and [its merged source](../2026-11-18-automate-online-rating-sync/IMPLEMENTATION_PROGRESS.md). It reuses [ADR-0037](../../../docs/adr/0037-online-rating-budget-cadence-source-review.md) and the [provider boundaries](../../../docs/RATING_PROVIDER_BOUNDARIES.md). It does not supersede the parent contract or close its remaining acceptance tasks.

**Affected capability:** `online-rating-sync-runtime`. No GUI redesign, new teacher-facing operation, database migration, new queue, Rust service, FIDE/national import, or historical backfill. This proposal does not authorize live network calls, provider enablement, production scheduler activation, or deployment.
