# Online ratings: verified source and open activation gates

**Status:** Active. The website and delegated MCP offer teacher-reviewed, on-demand Lichess and Chess.com evidence. Automatic refresh is not enabled. Leave the composite acceptance tasks open.

The [scheduled worker proposal](../schedule-online-rating-sync-worker/proposal.md) tracks the runtime wiring and synthetic scheduler acceptance as a separate implementation slice. Live activation remains a separate decision.

## Merged evidence

- [#166](https://github.com/itshak/ChessCoachPal/pull/166) extracted the shared transport. [#167](https://github.com/itshak/ChessCoachPal/pull/167) bounded streamed response bytes at 80,000, including when Content-Length is missing or inaccurate, under one ten-second deadline. The tests use synthetic data.
- [ADR-0029](../../../docs/adr/0029-manual-online-rating-confirmation-source-review.md) was approved in [#168](https://github.com/itshak/ChessCoachPal/pull/168) and activated as preproduction schema source in [#169](https://github.com/itshak/ChessCoachPal/pull/169). Exact source-only V8 matched two fresh PG17.12 candidates and an independent checksum-sealed empty-target logical SQL/Auth/Storage restore (Format 3 `f7f2b77d630745aa5d447db90f7410b0149b597954be0446938a97d995c61ac5`); the restore verified private synthetic object bytes, sealed request claims, receipt replay and advancing sequence. This is not a live migration or physical-cluster recovery.
- [#170](https://github.com/itshak/ChessCoachPal/pull/170) adopted the protected source in the existing confirmed manual website/MCP flow. Fresh confirmation checks the exact owned active student, saved handle and current binding epoch at commit; already committed exact requests, including retained legacy digests, replay without another provider request. This explicit one-shot confirmation grants no durable permission. Signed synthetic proof exercises stale binding, replay, and independent read-back; the same reviewed evidence never changes 1–10 strength.
- [#171](https://github.com/itshak/ChessCoachPal/pull/171) filters to Lichess and Chess.com before counting and pagination. FIDE/national evidence remains separate. Signed coverage includes mixed and tied ordering, pagination, official evidence retention, other-owner denial, and the Hebrew and Russian website history regions.

## Unwired worker and remaining gates

[#172](https://github.com/itshak/ChessCoachPal/pull/172) merged the separate source-only single-lease worker at `6319638dbfa0de6d6c0c211652874b38363fa24e`. The corrected head `4ee8e04` passed [CI](https://github.com/itshak/ChessCoachPal/actions/runs/45417608231), [backup/restore smoke](https://github.com/itshak/ChessCoachPal/actions/runs/45417604775), [security](https://github.com/itshak/ChessCoachPal/actions/runs/45417604260), [Compose](https://github.com/itshak/ChessCoachPal/actions/runs/45417603914) and [E2E](https://github.com/itshak/ChessCoachPal/actions/runs/45417604064). Native unit tests and the disposable canonical RPC fixture exercise default-off, temporary provider failure, pause and revocation before or during egress. No provider request leaves the test. It is default-deny: no runtime caller, automatic queue discovery, provider access, route or scheduler. The disposable fixture is not a production admission adapter. Pause/revocation can stop work before dispatch and canonical finalize rejects stale evidence; a process-side gate cannot recall a sent GET or cancel finalization already dispatched to the database. Before future wiring, exclude unsupported backfill before claiming so it does not consume attempts.

The existing compound foreign keys support one owner-scoped job → consent and student read, but neither job nor consent has a registry foreign key. Current provider kind/active requires a separate read or separately reviewed authority; do not call multi-query admission atomic or an egress barrier. The existing claim/finalize routines mutate lease or attempt state and are not a fresh read-only admission check.

## Durable permission, recurring runner and read status

- [#233](https://github.com/itshak/ChessCoachPal/pull/233) proves default-off durable per-student/provider/handle permission, explicit signed website/MCP enable and revocation, and one initial queued refresh for the reviewed binding. [#237](https://github.com/itshak/ChessCoachPal/pull/237) adopts the protected preproduction provider-budget schema. [#238](https://github.com/itshak/ChessCoachPal/pull/238) attaches one attempt to that reservation authority.
- [#239](https://github.com/itshak/ChessCoachPal/pull/239) proves a bounded, explicitly allowed recurring runner against isolated PostgREST with synthetic transport: eligible active account selection, cadence, no overlap and no duplicate second-pass work. No runtime invokes it.
- [#240](https://github.com/itshak/ChessCoachPal/pull/240) proves owner-scoped current-permission freshness while retaining former bindings as history. [#241](https://github.com/itshak/ChessCoachPal/pull/241) adds the latest queue outcome separately from the last known observation, excludes historic backfills and old consent, and verifies signed website/MCP agreement and revocation on disposable data. The exact #241 hosted [browser run](https://github.com/itshak/ChessCoachPal/actions/runs/45850552566) passed 466 cases plus three repeats. Neither status nor observation claims verified account ownership.

Still open: a registered, operator-controlled runtime, coordinated outbound limits with other provider paths or an approved isolation policy, any optional history retrieval and separately attributable history persistence, provider policy/privacy acceptance, and separately authorized private-beta reconciliation, operator restore/cutover and rollout. The detached parser accepts only supplied history bytes; it proves neither provider access nor cache completeness. No live providers, external communications, release, deployment, or archive are approved by this source record.

### In-process operator invocation contract

An unregistered server-only adapter limits an explicitly confirmed invocation
to one provider and one bounded batch. It requires a deployment-trusted
capability callback, not a request field or teacher credential, and defaults
to disabled. The immutable reviewed bounds are rechecked through the existing
batch and worker gates; existing queue, retry and database quotas remain the
authority. The adapter contains no invocation endpoint, schedule, deployment
credentials, or default network transport. Unit coverage checks invalid scope,
missing/failed capability, both provider scopes, and revocation of subsequent
work. The loopback PostgREST fixture checks permit-off, exact provider isolation,
read-back of the stored outcome and no repeat send using a synthetic transport.
Runtime registration, trusted capability provisioning, coordinated
provider egress and live rollout are separate gates.
