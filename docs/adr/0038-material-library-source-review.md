# ADR-0038 (proposed): Review exact teacher-owned material library successor

**Status: Proposed — independent review required.** This draft is not an accepted decision or authorization to merge. Only after a separate reviewer verifies the evidence and approves this exact successor may the accompanying permit land on the protected base under [ADR-0020](0020-review-exact-preproduction-schema-successors.md). No baseline, manifest, active lock, guard, deployment, release or live data change is authorized by this draft.

## Requirement and scope

The teacher-owned material library OpenSpec requires a flexible optional collection hierarchy, many-to-many placements, and reversible organization that preserves teaching evidence and existing materials. The proposed single canonical baseline adds owner-scoped state, collections, memberships and immutable private mutation receipts; normalized sibling uniqueness, composite owner relationships, RLS and explicit RPC grants; owner-serialized revision checks, bounded hierarchy, atomic reviewed operations and receipt-only expired replay. There is no implicit lesson, evidence, or provider mutation from organization. Export/import and populated restore preserve the reviewed links; interactive imports explicitly map active destinations rather than silently overwrite. No new mandatory starter collections.

The candidate exposes 24 named operations through shared authorized website/MCP services, with reviewed mutations and read-only suggestions. The latest SQL performance change normalizes title, kind, collection phrase and context once; the same metadata eligibility, word boundary, exclusion and ranking semantics and five-second test budget are retained.

## Exact candidate and evidence for reviewer

- Candidate [`c35e84157857a135e768b4a5857d5b284a677e88`](https://github.com/itshak/ChessCoachPal/commit/c35e84157857a135e768b4a5857d5b284a677e88); parent `0e8069434505558193bcf245f0b61884a4e24986`; tree `a28189a74f7eac6133c244ef0c97edc3475cd9e1`. [Implementation PR #275](https://github.com/itshak/ChessCoachPal/pull/275) remains draft. Protected base at preparation: `05ff5492a6a59a44f481c4966adf96e57e1db709`.
- Prior accepted source `7230fb806e44a5a4e866557fc9355ed108645ea1` is an ancestor (GitHub comparison: 222 ahead, zero behind). Candidate and base active lock bytes are identical.
- Baseline SHA-256 `dcdd4709665d410d6fe23ffbff6c0a13ee70df88c292121333171caf1cb98a75`; manifest SHA-256 `95cbd5db83be9c3e7ce991188cc3e9f61fe2d0ea2784a012bfec6345aa7f8376`. Recomputed from exact Git objects; manifest's baseline digest matches.
- [E2E 46199870879](https://github.com/itshak/ChessCoachPal/actions/runs/46199870879/job/141149421314): passed fresh schema, declared row contract, SQL synthetic operations, concurrent owner mutations and 480 browser smoke plus three production service worker tests. Maximum capacity 2,000 collections, 100,000 placements, depth 12 and +1 rejection; unchanged five-second per-statement budget. EXPLAIN ANALYZE timings: descendant list 55.143 ms, export 927.309 ms, archive preview 18.342 ms, classification 102.640 ms, indexed probes 0.266/0.045 ms. Synthetic measurements, not production SLA.
- [Independent restore 46199870851](https://github.com/itshak/ChessCoachPal/actions/runs/46199870851/job/141149420904): two fresh clean installs compared public schema, RLS, roles and functions; deterministic baseline success, real lock wait and stale opposite move rejection, no partial receipt and owner erasure; populated second-DB restore exact rows and immutable authenticated replay, repeat refusal, Storage API input and mounted-file byte parity. This proves candidate-to-candidate convergence, not a separately reviewed predecessor-to-successor structural delta.
- [Candidate source evidence 141149421464](https://github.com/itshak/ChessCoachPal/actions/runs/46199870884/job/141149421464): source/parity, localization, typecheck, 94 unit files / 683 tests and strict OpenSpec passed. Docker and example Compose jobs passed; [security 46199870856](https://github.com/itshak/ChessCoachPal/actions/runs/46199870856) and [actual self-host Compose 46199870883](https://github.com/itshak/ChessCoachPal/actions/runs/46199870883) passed.
- [Protected CI 141149421496](https://github.com/itshak/ChessCoachPal/actions/runs/46199870884/job/141149421496) correctly failed at post-freeze schema drift lock. Earlier guards passed; later protected test steps were skipped. Do not call this fully green required CI.

## Proposed exact transition (not yet approved)

Previous complete lock SHA-256:
`1a88e370084906c32b26d44999418949650ee714a618705a6df253f8bd7fba12`

Proposed successor complete lock SHA-256:
`9f34489615b9fec0ba210d4ad3b1345df9763838631acfc67160232ce5462eaf`

Successor lock bytes (two-space JSON indentation, LF at end):
```json
{
  "version": 1,
  "acceptedSourceCommit": "c35e84157857a135e768b4a5857d5b284a677e88",
  "sha256": {
    "supabase/migrations/20261107000000_chesscoachpal_baseline.sql": "dcdd4709665d410d6fe23ffbff6c0a13ee70df88c292121333171caf1cb98a75",
    "scripts/schema-transition-manifest.json": "95cbd5db83be9c3e7ce991188cc3e9f61fe2d0ea2784a012bfec6345aa7f8376"
  }
}
```

## Independent review checklist

- [ ] Reviewer independently recompute exact hashes, confirm base and candidate ancestry and inspect the SQL/manifest structural delta against the accepted predecessor, including ACLs and owner isolation.
- [ ] Reviewer inspect exact fresh-install, concurrent, populated restore and source/behavior evidence and any remaining acceptance gaps; independently reproduce checks as needed.
- [ ] Record reviewer and decision explicitly; do not self-approve, or merge this proposal before independent acceptance.
- [ ] After approved permit lands separately, integrate that protected base in #275 and update the lock with exactly the reviewed bytes. Preserve both accepted-source ancestors (no squash or rebase of the accepted candidate). Retain the unmodified base guard.
- [ ] Complete canonical specs, archive and final all-green exact-head verification before merging implementation; verify merged source. Real client and separately authorized final live cutover remain distinct gates.
