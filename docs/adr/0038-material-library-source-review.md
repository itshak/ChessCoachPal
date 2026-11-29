# ADR-0038: Review exact teacher-owned material library successor

**Status: Accepted and activated in merged source.** Date: 2026-11-29. The [independent review decision](https://github.com/itshak/ChessCoachPal/pull/276#issuecomment-7248471098) accepts the technical evidence for the exact candidate below, within the documented review scope. This record transcribes that decision; it is not a new independent review by the implementation agent, a formal GitHub approval, or an already-landed permit. The separate approval-only PR #276 must pass its checks and final independent inspection before landing under [ADR-0020](0020-review-exact-preproduction-schema-successors.md). The earlier proposed c35e841 successor was rejected and is superseded.

## Requirement and decision

The teacher-owned material library OpenSpec requires optional hierarchical collections, many-to-many placements, reversible organization and preservation of canonical teaching evidence. The single fresh-install baseline adds four public owner-scoped relations (state, collections, memberships, immutable mutation receipts) and one private installation-local signing-key relation. Composite ownership, RLS, explicit RPC grants, normalized sibling uniqueness, bounded hierarchy and serialized revision checks protect records. Organization does not implicitly mutate lesson evidence or external providers. Explicitly mapped imports, atomic bulk restructuring, templates, export and populated restore preserve the reviewed relationships. The 24 named website/MCP operations share authorized domain logic; no mandatory starter collection or compatibility migration is introduced.

Accept the exact reviewed successor below for the narrow preproduction source transition, subject to final approval-only PR inspection and merge. Do not authorize any other schema bytes, active-lock change in this PR, deployment, production access or live cutover.

## Exact identity and checksums

- Candidate [`ccda73f632ae85b9237ba2d7907f3bae38c32baa`](https://github.com/itshak/ChessCoachPal/commit/ccda73f632ae85b9237ba2d7907f3bae38c32baa), tree `93bb10aefb4da6adf84d619428c97d3daa2fe79c`; tested synthetic merge `4a815a69219167f5ae15ac679db2eb90edfe6eef` has the same tree.
- Implementation [PR #275](https://github.com/itshak/ChessCoachPal/pull/275), protected base `05ff5492a6a59a44f481c4966adf96e57e1db709`, prior accepted source `7230fb806e44a5a4e866557fc9355ed108645ea1` retained in ancestry.
- SQL SHA-256 `19edeeb942d1979b01ec399218e03fc650b339d50f2f0c100dbc66fb9a218509`, Git blob `5f09145d2ab78955c9fa57f60b4c492d8feb29f8`.
- Manifest SHA-256 `7d74385745dfd17c4593b536f9182b9d0d92ca163bd5fb6ab8c66eb77c3a6ddd`, Git blob `fe760d4818a36abc23a1da0e58f1aba1de4cdec1`. Its baseline digest matches the SQL.
- Active lock Git blob `a897ce9cb5275cb5ec4ed46497b11b1051e92da1` and guard blob `f78746af90364792f1b08bac8787b3b54bea08ba` unchanged from protected base.
- All four SHA-256 digests independently recalculated by reviewer from exact Git objects; reproduction commands in [#275 evidence](https://github.com/itshak/ChessCoachPal/pull/275#issuecomment-7248145621).

## Independently verified materialized catalog delta

[Catalog job 141170364260](https://github.com/itshak/ChessCoachPal/actions/runs/46206516960/job/141170364260) installed pinned predecessor and candidate separately in disposable local environments with all six checked-in auth email assets; no external DB URL or production access. Both source checksums verified. [Metadata-only artifact 15287982079](https://github.com/itshak/ChessCoachPal/actions/runs/46206516960/artifacts/15287982079) was downloaded and all member hashes verified independently by the reviewer, who recomputed the complete Format 3 comparison in Python.

242 differences: 241 additions (5 relations, 27 columns, 26 constraints, 10 indexes, 3 policies, 51 functions — 23 public/28 private — and 119 grants), one changed existing function, zero removals and zero unrelated changes. The sole prior-object change is canonical restore `public.ccp_restore_canonical_chess_rows(p_tables jsonb)`, exactly two library prepare/apply insertions; other metadata unchanged.

RLS enabled on all five relations; private schema/table/function grants owner-only. New nonowner public grants are exactly 23 authenticated EXECUTE and three authenticated SELECT with owner policies. New public routines use SECURITY DEFINER with fixed empty search_path. Effective key ACL tests passed for anon, authenticated and service_role. The key is installation-local, not a portable teacher data object or public-required-object inventory entry; private catalog and ACL checks cover it separately. No secret bytes selected or published.

Artifact SHA-256:
- ZIP: `d4e005a0a63fbd745c43fb0739a255eddff2dbfeac947a282c1431672831518b`
- previous.json: `afb6434b4aef1cf69059708a79990690ec1b0780e782b403f266f050a832bd6e`
- candidate.json: `25b521802a47f9eb8c76e19c5354511c1351308cf9ae7d254709731b6e449d80`
- delta.json: `0d4f0e054f93b30d76e7afb867a30e6e33faa44a3a132ea1c8f893e11a9e5b39`

## Authorization review and P1 resolution

The earlier candidate allowed a direct authenticated SQL caller to use an unsigned impact digest for a fresh reviewed mutation, bypassing application-only expiry. It was rejected. The corrected source uses a private 32-byte installation key, database-issued HMAC over owner, operation, revision, impact digest, exact SQL payload and issuance timestamp, with database-clock ten-minute expiry enforced before state admission and after acquiring the owner lock. All six reviewed mutation families (move, archive, restore, template, restructure, mapped import) share that boundary and recompute the plan impact. The application envelope forwards the proof and cannot advertise later expiry. No service-role bypass, client clock, or raw impact digest authorization. Explicit confirmation still required; proof is not proof of human consent.

Exact current-owner receipt replay requires the original proof-inclusive request hash; it returns the immutable previously committed result without a fresh write, including after expiry or fresh-install key rotation. Unused expired or rotated-key proofs cannot create state. The independent review found the original P1 mechanism resolved and no new source-level schema defect in the reviewed scope.

## Completed exact-candidate verification

- [E2E 46206516946 / job 141170434126](https://github.com/itshak/ChessCoachPal/actions/runs/46206516946/job/141170434126): success; 480 browser smoke + 3 production service-worker tests, fresh schema/type contracts, SQL and concurrent owner mutation tests, repeated canonical scheduling isolation. 2,000 collections, 100,000 placements, depth 12, +1 rejected; unchanged five-second statement budget. Synthetic EXPLAIN ANALYZE times: descendant list 52.972 ms, export 960.158 ms, archive preview 19.433 ms, classification 111.005 ms, indexed probes 0.172/0.038 ms. Classification normalizes matching inputs once without changing eligibility, word boundaries, exclusions or ranking.
- [Candidate source job 141170364286](https://github.com/itshak/ChessCoachPal/actions/runs/46206516960/job/141170364286): source/parity, localization, typecheck, 683 unit tests across 94 files, strict OpenSpec passed.
- [Restore 46206517009 / job 141170364442](https://github.com/itshak/ChessCoachPal/actions/runs/46206517009/job/141170364442): deterministic clean installs, real lock wait, stale opposite move rejected, no partial receipt, owner erasure, exact populated rows and immutable authenticated replay including signed archive replay after restore; protected repeat refusal and Storage byte parity.
- [Docker and example/isolated Compose](https://github.com/itshak/ChessCoachPal/actions/runs/46206516960), [actual self-host Compose 46206516943](https://github.com/itshak/ChessCoachPal/actions/runs/46206516943), [reachable-history security 46206516964](https://github.com/itshak/ChessCoachPal/actions/runs/46206516964): passed; actions-history audit job skipped.
- [Protected job 141170364218](https://github.com/itshak/ChessCoachPal/actions/runs/46206516960/job/141170364218): earlier guards passed; expected rejection at unchanged post-freeze drift gate, subsequent steps skipped. This is not fully green protected CI. Final protected CI remains required after the separately approved permit and exact lock activation.

## Review limitations

The independent reviewer inspected exact source, actual CI logs, independently recomputed Git digests and the materialized catalog artifact; did not run a separate PostgreSQL instance. All six SQL mutation families explicitly reject unsigned and expired unused proofs. Forged and foreign-owner proof and actual expired successful replay tested through move; archive receipt replay through restore; unit forwarding/receipt-only behavior all six and authenticated E2E cross-transport replay. Shared validation supports the common boundary; not every adversarial permutation was independently exercised against each RPC via PostgREST. Evidence is not exhaustive, capacity timings are synthetic rather than a production SLA, and neither real ChatGPT/Claude client verification nor operator-controlled production cutover is certified. Review was independent AI reviewer commentary through owner's connection, not formal GitHub review approval. See the [recorded decision](https://github.com/itshak/ChessCoachPal/pull/276#issuecomment-7248471098).

## Exact permit

Previous complete lock SHA-256:
`1a88e370084906c32b26d44999418949650ee714a618705a6df253f8bd7fba12`

Successor complete lock SHA-256:
`507a28d48af1be4d553b2e154047b483bbcc8655d283799c8fd2ccfc9f7bc21c`

Successor lock bytes (two-space JSON indentation, final LF):
```json
{
  "version": 1,
  "acceptedSourceCommit": "ccda73f632ae85b9237ba2d7907f3bae38c32baa",
  "sha256": {
    "supabase/migrations/20261107000000_chesscoachpal_baseline.sql": "19edeeb942d1979b01ec399218e03fc650b339d50f2f0c100dbc66fb9a218509",
    "scripts/schema-transition-manifest.json": "7d74385745dfd17c4593b536f9182b9d0d92ca163bd5fb6ab8c66eb77c3a6ddd"
  }
}
```

The separate version-1 permit names ADR-0038 and these two complete lock digests only. This PR does not activate the lock.

## Completion record

Approval-only #276 merged at `672ac24e6f0be36e7cc6da0a25d01918a608a9c7`; the exact authorized lock transition and implementation #275 merged at `60775613a662b1aa640a840dee8f4f2dd8dd92c2` after all applicable final integrated checks passed. See [source acceptance](../../openspec/changes/archive/2026-11-27-organize-teacher-owned-material-library/SOURCE_ACCEPTANCE.md). The implementation tree matches the tested tree. This does not certify release or live cutover. The following is the historical procedure checklist.

## Remaining procedure

- [x] Independent technical schema review and exact digest/catalog/runtime evidence accepted for ccda73f.
- [x] Independent final inspection of the renewed approval-only diff and its own checks; merge #276 only after applicable requirements pass.
- [x] Integrate reviewed protected base into #275, preserve accepted-source ancestry (no squash/rebase removing either accepted source), activate exact lock bytes, retain unchanged guard.
- [ ] Complete canonical specs and archive only after acceptance requirements, run all protected final checks, merge implementation and verify merged source.
- [ ] Separate real-client and expressly authorized live cutover gates remain outside this decision.

No deployment, production database access, migration, release, branch protection change or guard bypass authorized.
