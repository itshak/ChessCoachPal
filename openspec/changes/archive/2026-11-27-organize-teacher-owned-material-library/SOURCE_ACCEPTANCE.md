# Material library source acceptance — 2026-11-29

[ADR-0038](../../../../docs/adr/0038-material-library-source-review.md) was independently reviewed; approval-only [#276](https://github.com/itshak/ChessCoachPal/pull/276) merged at 672ac24e6f0be36e7cc6da0a25d01918a608a9c7. The reviewed source is ccda73f632ae85b9237ba2d7907f3bae38c32baa. [Implementation #275](https://github.com/itshak/ChessCoachPal/pull/275) merged at [60775613](https://github.com/itshak/ChessCoachPal/commit/60775613a662b1aa640a840dee8f4f2dd8dd92c2), tree 182295d2be0a18025113c560c319f3658509f0bf, equal to the tested integration tree. Accepted-source and approved-base ancestry are preserved. The active lock pins exact SQL and manifest bytes; approved successor lock SHA-256 is 507a28d48af1be4d553b2e154047b483bbcc8655d283799c8fd2ccfc9f7bc21c.

## Verified evidence

- [Independent review](https://github.com/itshak/ChessCoachPal/pull/276#issuecomment-7248471098): exact hashes, independently recomputed materialized catalog delta (242 differences, zero unrelated changes), private signing-key ACL and restore-only change to an existing routine.
- [Original accepted candidate CI](https://github.com/itshak/ChessCoachPal/actions/runs/46206516960) and [E2E](https://github.com/itshak/ChessCoachPal/actions/runs/46206516946): source, catalog, strict OpenSpec, 683 unit tests, 480 browser and three service-worker tests, synthetic SQL/race/capacity verification. Candidate freeze rejection was intentional before approval.
- [Approval CI](https://github.com/itshak/ChessCoachPal/actions/runs/46228910515) and [E2E](https://github.com/itshak/ChessCoachPal/actions/runs/46228910532) passed after #277's isolated onboarding test correction.
- [Final integrated CI](https://github.com/itshak/ChessCoachPal/actions/runs/46231352070): exact ADR-0038 lock transition, pre1 audit, strict inventory/parity, typecheck, 683 unit tests, strict OpenSpec and materialized catalog comparison passed. [E2E](https://github.com/itshak/ChessCoachPal/actions/runs/46231352118): 480 browser tests and three service-worker tests, real lock contention, tenant erasure and maximum capacity. [Restore](https://github.com/itshak/ChessCoachPal/actions/runs/46231352078), [security](https://github.com/itshak/ChessCoachPal/actions/runs/46231352089), [Compose](https://github.com/itshak/ChessCoachPal/actions/runs/46231352108) and Docker passed. Actions-history audit skipped by workflow scope.

Canonical requirements: [material-library-organization](../../../specs/material-library-organization/spec.md).

## Acceptance boundary

Archive means accepted implemented source, not exhaustive proof of every planned matrix permutation. Preserve the historical proposal/design/matrix as regression design. Further direct-RPC proof/revocation/replay and concurrency permutations, Unicode/collation coverage where not separately demonstrated, full keyboard/assistive-technology and localized visual testing remain release-hardening follow-ups. Actual ChatGPT/Claude clients and separately authorized production cutover remain distinct. No production access, deployment, release or provider activation.
