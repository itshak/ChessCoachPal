# Tasks
## 0. Review and schema gate
- [ ] Obtain product review of collection constructor, templates, membership and safe archive/restore semantics.
- [ ] Inventory current catalog, skill categories, relations, provider and evidence services, parity registry and schema lock; decide dedicated collection model and technical bounds.
- [ ] Obtain separately reviewed post-freeze ADR/change-control approval before any physical change; no baseline/manifest/lock edit beforehand.
- [ ] Implement only approved canonical schema/type/manifest/lock change under designated schema authority; independent synthetic fresh boot, structural comparison, RLS/composite FK/grants and restore evidence.
## 1. Shared services
- [ ] Implement bounded tree/search, path resolution, stable IDs, sibling ordering, rename/move/revision, cycle/concurrency prevention.
- [ ] Implement unique material membership, multi-collection placement, all/uncategorized queries, subtree archive/restore with impact preview and safe conflicts.
- [ ] Implement optional localized editable starter structures, preview/apply, skip, atomic replay, no duplicates or fake records.
- [ ] Implement non-writing categorization suggestions, explicit existing-target placement, ambiguous/missing-path clarification, bounded bulk preview/commit; never block lesson recording.
- [ ] Implement export/import of organization and stable links, preserve evidence, test reimport and existing uncategorized materials.
## 2. UX and parity
- [ ] Implement Library/Lichess views, tree and search, breadcrumbs, accessible collection controls and material detail presentation; preserve all existing provider features.
- [ ] Implement desktop/tablet/mobile, keyboard, RTL, English/Hebrew/Russian, empty/large/deep library states and no drag-only controls.
- [ ] Add shared input schemas and services, ccp_* registry/dispatcher/tools/list, permissions and real authenticated browser/delegated MCP E2E for every new operation and field; bounded response tests.
## 3. Acceptance
- [ ] Test duplicate labels in distinct branches, ambiguous names, root/child moves, concurrent cycles, stale/replayed request, cross-tenant probes, membership dedup, archives/restores, template conflicts, imports and no implicit teaching/provider writes.
- [ ] Run OpenSpec strict validation, typecheck, unit, integration, E2E/parity, security, Compose, backup/restore, pre1 final-cutover audit and exact-head required checks.
- [ ] Verify merged evidence and update canonical specs/status; archive only when accepted. Real ChatGPT/Claude and final live transition remain separate operator gates. No implementation or release implied by proposal.

## 0a. Agent 4 documentation review (before gate)
- [x] Read proposal and inspect pinned main baseline, manifest, lock, typed contract excerpts, relevant services, ADR-0020 and settlement comparison; document findings and recommended shape.
- [x] Draft proposed change-control decision, contracts and acceptance plan in review package (not a permit).
- [ ] Run actual OpenSpec strict validation and record exact candidate evidence; do not claim pass from document inspection.
- [ ] Operator approve proposed domain/physical approach and designate single schema owner; reconcile stale #223 before candidate work.
- [ ] Review exact successor separately under ADR-0020; no protected files modified by this proposal.

## 0b. Follow-up review
- [x] Compare #223 settlement function text and fixture blob against main and verify ADR-0035 corrected candidate ancestry; recommend operator disposition.
- [x] Clarify restore conflict resolution, SQL-authoritative name normalization, token/replay boundaries and active-only interactive import; full restore remains separate.
- [ ] Verify exact ICU normalization behavior and canonical backup/restore integration on approved isolated candidate.
- [ ] Run strict OpenSpec CLI on reviewed head; previous CI runs do not run that command.

## Candidate checkpoint — 2026-11-28
- [x] Operator authorized isolated schema development, reconciled obsolete settlement branch with main.
- [ ] Verify the initial physical candidate (four relations, typed rows, normalized sibling uniqueness, owner lock, receipts, create/add/remove) in disposable PostgreSQL; complete remaining guarded mutation functions, portable backup, import and concurrency/restore coverage before exact successor permit. Do not mark the whole change implemented.

## Consolidated implementation checkpoint
- [x] Implement candidate SQL domain, shared services, localized templates, signed review/cursor contracts and mounted web/MCP operations.
- [x] Integrate candidate collection navigation, selection, material placements and management/review controls into existing responsive materials catalog; preserve existing provider/evidence areas.
- [ ] Verify exact candidate UI, browser parity, localization and boundary/performance evidence. Visual bulk, file import and descendant rename controls are implemented; typed JSON remains an optional advanced escape hatch.
- [ ] Independent exact successor review and protected-base permit, then all green checks, canonical specs/status and archive. No completion claim until these gates pass.

- [x] Wire maximum-capacity disposable SQL performance and rejection proof to E2E workflow; run still required.
- [x] Add localized UI creation/read-back and desktop/mobile browser acceptance assertions; run still required.

## Consolidated candidate correction
- [x] Capacity proof at eae2096: 2,000 collections, 100,000 placements, 12 depth, 250 siblings and per-material 100 placement limits, including +1 rejection; five-second statement budget passed (E2E 46195512649, job 141135746963). Backup/restore and security passed; UI build failed two strict translation-key types.
- [x] Correct both translation-key types, finish reviewed descendant rename picker, target sibling selection, cumulative import mappings, refresh and scoped inspector request guards; extend real browser archive/cancel/restore and tablet acceptance.
- [x] Wire pinned strict OpenSpec validation to independent candidate verification; execution not yet verified.

## Exact approved successor checkpoint — 2026-11-29

- [x] Independent exact-source technical review, catalog comparison, SQL security/restore and candidate runtime evidence passed (see [source acceptance checkpoint](SOURCE_ACCEPTANCE.md)).
- [x] Separately reviewed ADR-0038 permit landed on main through #276 after its own green checks.
- [ ] Verify activated exact lock and final integrated protected checks, reconcile remaining acceptance items and archive after merge evidence.
