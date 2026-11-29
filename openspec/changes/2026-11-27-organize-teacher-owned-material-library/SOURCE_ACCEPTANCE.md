# Exact material-library source acceptance checkpoint

2026-11-29 — [ADR-0038](../../../docs/adr/0038-material-library-source-review.md) was independently reviewed and its approval-only [PR #276](https://github.com/itshak/ChessCoachPal/pull/276) merged at 672ac24e6f0be36e7cc6da0a25d01918a608a9c7. The reviewed implementation source is ccda73f632ae85b9237ba2d7907f3bae38c32baa, not the approval commit. The successor lock in this integration pins that source and the two exact digests; no DDL or manifest bytes have changed since review. The original source ancestry and separately approved base are preserved.

## Completed candidate evidence

- [Independent technical decision](https://github.com/itshak/ChessCoachPal/pull/276#issuecomment-7248471098): exact Git hashes, independently recomputed materialized catalog delta of 242 differences, zero unrelated changes, private signing-key privileges and restore-only existing routine change.
- [Catalog comparison](https://github.com/itshak/ChessCoachPal/actions/runs/46206516960/job/141170364260), [candidate source checks](https://github.com/itshak/ChessCoachPal/actions/runs/46206516960/job/141170364286): strict OpenSpec, typecheck, parity, 683 unit tests across 94 files.
- [E2E](https://github.com/itshak/ChessCoachPal/actions/runs/46206516946): 480 browser tests and 3 service-worker tests, authenticated SQL and race/erasure, synthetic capacity limits and five-second budgets. [Restore](https://github.com/itshak/ChessCoachPal/actions/runs/46206517009), [security](https://github.com/itshak/ChessCoachPal/actions/runs/46206516964), [Compose](https://github.com/itshak/ChessCoachPal/actions/runs/46206516943) and Docker passed. Candidate protected freeze rejection was intentional before permit.
- [Approval CI](https://github.com/itshak/ChessCoachPal/actions/runs/46228910515), [approval E2E](https://github.com/itshak/ChessCoachPal/actions/runs/46228910532), [restore](https://github.com/itshak/ChessCoachPal/actions/runs/46228910615), [security](https://github.com/itshak/ChessCoachPal/actions/runs/46228910504) and [Compose](https://github.com/itshak/ChessCoachPal/actions/runs/46228910541) passed on the approval tree after isolated onboarding test fix #277.

## Remaining gate

Final integrated protected CI, exact-head E2E/restore/security/Compose and merge verification remain required. The canonical specification has been synchronized for review; archive only after acceptance, without inventing completion of unverified acceptance scenarios. Independent review limitations are recorded in ADR-0038. Actual ChatGPT/Claude clients, assistive technology where not tested, and operator-authorized production cutover remain separate. No production access, deployment, release or provider activation.
