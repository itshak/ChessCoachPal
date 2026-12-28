# Adopt GigaChess 0.9.0 native chess rules

## Why
ChessCoachPal main (`b856e673266278b1a3c96ad9bbb8fedce243c125`) currently pins GigaChess 0.5.0. ForcePly now publishes 0.9.0, with qualified native Board96/moves2 and compatibility performance. The direct native API changed since 0.5.0: this is a deliberate source migration, not a dependency-only bump. Preserve the application's existing strict learning-material admission boundary, not just successful compilation.

## What changes
- Pin registry `gigachess = 0.9.0` in npm manifest and lock with exact integrity, no duplicate engine or compatibility shims.
- Migrate the two existing runtime imports in `lib/chess-pgn-review.ts` (PGN legality) and `lib/lichess-puzzles.ts` (position and continuation admission) to the native API.
- Preserve rejection of malformed/illegal moves, invalid FEN, null moves, invalid setup/variants, incomplete continuations and resource limits; review all consumers and record any explicit change in canonical FEN representation.
- Extend synthetic unit and service/MCP parity regressions; verify complete hosted CI on a clean isolated branch.

## Impact and boundaries
No DDL, migrations, persisted material format change, private data, infrastructure change, live Lichess or production deployment. ADR-0017/0019/0038 and current source freeze remain authoritative. Integrate after the active feature owner coordinates base revision; do not disrupt current worktrees. This is source acceptance only, not new app version/publication approval. PgnVault remains the intended PGN document authority for native consumers; a Node/browser binding is not currently a published dependency, so use GigaChess's existing documented PGN tree API here instead of inventing a second parser or an unapproved runtime.
