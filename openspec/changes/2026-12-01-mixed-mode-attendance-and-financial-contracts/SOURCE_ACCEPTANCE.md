# Source acceptance — canonical coaching schema successor

**Status: source integrated and accepted; live release/cutover tracked separately.** 2026-12-07 (Asia/Jerusalem).

- Owner approved the exact ADR-0040 successor. Approval-only [#293](https://github.com/itshak/ChessCoachPal/pull/293) merged as `7a3b080cb3814ba25c8eb9f46868f478c243ede8` before lock activation.
- [Activation #292](https://github.com/itshak/ChessCoachPal/pull/292) merged as `b082d6a7f4a7970ba0c14337c1eda05ebeb36d6b`. Its Git tree equals the green PR head `d72f18726b4b7dd07401763c24576ba470a23d5b` exactly. The independently reviewed accepted source and predecessor ancestry are preserved.
- Active lock SHA-256: `069a51a4576c6c9bcdca7c8735b8cc70b4fa556806e665887bacf124ec6f4edd`.
- Canonical baseline SHA-256: `9347ef4316e63bba04a33c18126405e40de69b3e14bd0b4325275357c60b9957`.
- Transition manifest SHA-256: `004055eb1fe0c845250a84a03b3936a7f88a1c39abbc3ab3538264d42efc2486`.

See [ADR-0040](../../../docs/adr/0040-coaching-schema-successor-source-review.md) for independent critical findings, least-privilege corrections and the explicit dispositions of the 21 retired predecessor required objects. The historical draft evidence is not the active schema authority.

## Final exact-head hosted evidence

| Check | Result |
| --- | --- |
| [Source CI, Docker and Compose](https://github.com/itshak/ChessCoachPal/actions/runs/47709070866) | Passed |
| [Source regression](https://github.com/itshak/ChessCoachPal/actions/runs/47709070893/job/146270260004) | 681 unit tests passed, one isolated HTTP test skipped here |
| [Activated targeted acceptance](https://github.com/itshak/ChessCoachPal/actions/runs/47709070893/job/146270260371) | 126 focused unit tests; actual signed HTTP test; 167 browser tests; independent SQL and Storage restore passed |
| [Activated full regression](https://github.com/itshak/ChessCoachPal/actions/runs/47709070893/job/146270260365) | 495/495 browser tests |
| [Full E2E](https://github.com/itshak/ChessCoachPal/actions/runs/47709070905/job/146270260128) | 495/495 plus 3/3 isolated scheduling repetitions |
| [Independent signed Web/MCP](https://github.com/itshak/ChessCoachPal/actions/runs/47709070830) | Passed |
| [M5 independent recovery](https://github.com/itshak/ChessCoachPal/actions/runs/47709070823) | Passed |
| [Self-host Compose](https://github.com/itshak/ChessCoachPal/actions/runs/47709070886) | Passed |
| [Security history](https://github.com/itshak/ChessCoachPal/actions/runs/47709070877) | Passed |
| [Adaptive Home/Calendar](https://github.com/itshak/ChessCoachPal/actions/runs/47709070865) | Passed |
| [Design lab](https://github.com/itshak/ChessCoachPal/actions/runs/47709071004) | Passed |

Strict parity: 138 complete teacher-business route families, zero partial or missing; 346 MCP tools; 46 gateway actions, 62 canonical workflows, 93 behavioral checks. The activated catalog verifier confirms 132 physical public tables and 461 required object names. This is automated synthetic source acceptance, not real-account or real-client certification.

## Remaining operational and documentation work

Release preparation is separately tracked by [#294](https://github.com/itshak/ChessCoachPal/pull/294). Do not merge documentation ahead of that release branch without coordinating its exact-head verification.

Complete canonical OpenSpec delta reconciliation and archive this change in a separate source-only follow-up; preserve the candidate evidence and update all executable references to its archived path together. Do not mark unrelated parent feature proposals or actual client acceptance complete on the basis of this record.

The old deployment remains authoritative until the exact release, off-host recovery proof, approved data-retention scope and target-specific cutover gates are satisfied. Never infer production data deletion permission from this source decision.
