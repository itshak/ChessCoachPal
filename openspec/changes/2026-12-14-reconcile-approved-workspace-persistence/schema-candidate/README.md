# Lichess import persistence — inactive construction candidate

This SQL is NOT a migration. The baseline, schema lock and release path remain unchanged. The feature gate is restricted to CI with a loopback Supabase URL, and the candidate CI installs the SQL only after creating a fresh disposable baseline. Remove the gate only with the reviewed single successor and final activation.

## Implemented
- Exact owner/provider/study/chapter identity; private digest-keyed immutable PGN snapshot and content revision lookup.
- Explicit review with expiry, bounded provider input, exact existing revisions, library revision, connection digest and selected destination.
- Atomic canonical material creation/refresh/reuse, collection placement and receipt. Repeated confirmation returns the same receipt; archive conflicts must be resolved explicitly.
- Web study/chapter import panel, exact saved-revision replay, and matching candidate-only delegated MCP preview/commit/replay metadata tools. Live replay on the baseline uses the existing provider connection, never raw PGN in MCP.

## Local acceptance
Fresh local PostgreSQL 17 synthetic cluster, exact locked baseline with minimal synthetic auth/storage platform fixtures: `LICHESS_CANDIDATE_SYNTHETIC_OK`. Checks private grants, two-chapter import, folder/membership/snapshot/receipt persistence, exact receipt replay, reuse without duplicate IDs, refresh retaining earlier revision, stale second-chapter transaction rollback, cross-owner rejection and connection revocation. This is not full Supabase or browser acceptance.

Baseline SHA-256: `9347ef4316e63bba04a33c18126405e40de69b3e14bd0b4325275357c60b9957`

Inactive SQL SHA-256: `1eed1ee92667f1f7e3c5f5bb01d591cde9bf742c65cc37d7458111a61e6079b7`

## Required before activation
Dedicated fresh-Supabase candidate CI including synthetic OAuth, browser import, delegated MCP receipt replay, reused chapter and stored replay; actual client review; concurrent competing writes/archived identities; integration into single successor with generated row types, ownership/grant inventory, reviewed reconciliation of legacy duplicates, provider provenance, export/restore and erasure coverage, global expired private-review cleanup and retention policy. No production cutover before ADR-0020 exact-byte approval and separate restore/target authorization.
