## 1. Admission and baseline

See [registry and differential evidence](../../../docs/review/2026-12-29-convergence/README.md#native-dependency-evidence).

- [x] Refresh origin/main in the existing owner Mac PR #303 worktree and coordinate with active feature owners; read AGENTS, schema and privacy ADRs. Reconfirm direct call sites and lock baseline.
- [x] Capture current synthetic valid/invalid behavior, expected FEN and counts; verify actual npm archive checksum and public types.

## 2. Migration
- [x] Pin exact registry 0.10.0 manifest and lock; verify single resolved engine, migrate native Board and checked moves, named side constant, and PGN tree traversal. Use GigaBoard 1.10.2 and PgnVault 0.4.1. No engine shim.
- [x] Retain strict learning/puzzle admission and resource ceilings. Implement deterministic old/new differential regressions for white/black start, numbering, suffix, castling, en-passant, promotions, illegal/null, RAV, malformed inputs and gate boundaries. Exercise learning/material service and MCP parity.
- [ ] If blocked by shared library semantics, report upstream issue with minimal synthetic reproducer; resolve through a qualified registry upgrade rather than downstream workaround.

## 3. Source qualification
- [ ] Run complete hosted CI, npm ci, single-engine check, parity/security/locked schema guards and synthetic E2E on exact candidate; document unwaived failures or intentional tightening.
- [ ] Record source acceptance and related OpenSpec checks, submit scoped integration PR; no deployment or new version/tag without separate approval.
