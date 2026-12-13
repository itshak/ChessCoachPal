# Reconcile approved coach workspaces with canonical persistence

**Status:** Proposed, owner-approved visual direction only (Students and Lessons, 2026-12-14). Schema implementation NOT authorized. Materials preview is under review.

## Why
The approved Students/Lessons preview exposes genuine gaps between the frozen domain and the interaction design. Track them together; do not turn synthetic state into a second backend. Parent: 2026-11-29-rebuild-coach-workspaces-from-first-principles. Coordinate with 2026-12-01-mixed-mode-attendance-and-financial-contracts, daily/professional coaching, rating sync, federation, contacts and the source-accepted material library. ADR-0019/0020 and exact lock review govern any DDL. No SQL or lock modification in this proposal.

## Outcomes
- Preserve the canonical student identity, teaching occurrence, frozen roster, individual attendance, material evidence and financial authority across both web and MCP.
- Add only genuinely missing durable concepts after exact schema review; all preview edits become real service operations or explicit unavailable states.
- Support continuous lesson inspection, guided closure, persistent handover, chronological student journal, personalized identity and coherent library organization.
- Materials starts with teacher-owned optional nested collections, search, uncategorized and multiple placements. Existing catalog and library services remain the authority.

## Acceptance boundaries
Visual approval is not implementation acceptance, schema permission, live deployment or cutover. No real records in prototype. No new schema owner in parallel: consolidate the reviewed delta with the active schema successor, or obtain a separate exact successor ADR if required. The design matrix is a candidate, not final DDL. Apply no migration without explicit review and separately authorized live cutover. See design.md and tasks.md.
