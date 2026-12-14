# Lichess import persistence — inactive construction candidate

This SQL is NOT a migration. The baseline, schema lock and release path remain unchanged. The feature gate is restricted to CI with a loopback Supabase URL, and the candidate CI installs the SQL only after creating a fresh disposable baseline. Remove the gate only with the reviewed single successor and final activation.

## Implemented
- Exact owner/provider/study/chapter identity; private digest-keyed immutable PGN snapshot and content revision lookup.
- Explicit review with expiry, bounded provider input, exact existing revisions, library revision, connection digest and selected destination.
- Atomic canonical material creation/refresh/reuse, collection placement and receipt. Repeated confirmation returns the same receipt; archive conflicts must be resolved explicitly.
- Recovery inventory classifies snapshots and study/collection bindings for exact owner backup; ephemeral reviews and provider connection state are excluded from backup. Saved PGN uses a private field filtered from model JSON and CSV exports. The candidate-only backup parser requires the exact candidate table set.
- Web study/chapter import panel, exact saved-revision replay, and matching candidate-only delegated MCP preview/commit/replay metadata tools. Live replay on the baseline uses the existing provider connection, never raw PGN in MCP.

## Local acceptance
Fresh local PostgreSQL 17 synthetic cluster, exact locked baseline with minimal synthetic auth/storage platform fixtures: `LICHESS_CANDIDATE_SYNTHETIC_OK`. Checks private grants, two-chapter import, folder/membership/snapshot/receipt persistence, exact receipt replay, reuse without duplicate IDs, refresh retaining earlier revision, stale second-chapter transaction rollback, cross-owner rejection and connection revocation. Additional archive/expiry tests passed. A real two-session race demonstrated the second commit waiting on the teacher library lock and rejecting the stale review; the winner's receipt replayed, and canonical account erasure removed the synthetic owner's new relations. `LICHESS_IMPORT_RACE_OK`. The first hosted candidate run (3474481) installed the schema and passed the 40-chapter import, receipt and saved snapshot API assertions, but failed at the receipt's client-side drill-through. This change uses a normal navigation across the provider/library boundary and additionally requires the saved replay to load after disconnect. Direct synthetic checks of the actual TypeScript backup inventory gate and model JSON/CSV projection passed: authenticated browser exports retain private PGN, the model projections omit it and preserve ordinary teacher-authored games. Added unit regression coverage. Full browser acceptance of the corrected source and independent backup restoration remain pending.

Baseline SHA-256: `9347ef4316e63bba04a33c18126405e40de69b3e14bd0b4325275357c60b9957`

Inactive SQL SHA-256: `58756d1042e1acb6ad99478248610fd1b74863f82eabcb4f4d118c901fd50bdc`

## Required before activation
Dedicated fresh-Supabase candidate CI including synthetic OAuth, browser import, delegated MCP receipt replay, reused chapter and stored replay; actual client review; full CI rerun of the local concurrency/archive evidence; integration into single successor with generated row types, ownership/grant inventory, reviewed reconciliation of legacy duplicates, provider provenance negative/restore tests, independent exact export/restore readback, model-export privacy acceptance and erasure coverage, global expired private-review cleanup and retention policy. No production cutover before ADR-0020 exact-byte approval and separate restore/target authorization.
