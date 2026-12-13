# Student reference redesign — review checkpoint 2026-12-13

Status: first implementation slice; NOT visually accepted and NOT released. Production base b856e67; screenshot harness dependency PR #302 at ba06fec. PR #299 owns shared Ark controls, and must be reconciled before final reference acceptance.

## Visual and interaction audit
Baseline: https://github.com/itshak/ChessCoachPal/actions/runs/49116330391, artifact workspace-visual-review, desktop-en-dark-student-overview-viewport.png. Inspected actual browser screenshot: three-column shell is present, directory rows show competing age/level information, the selected state lacks a create action, missing chess ratings appear as three repeated Unknown values, destructive actions sit next to identity, and seven tabs wrap. The first slice addresses the directory and creation only. The inspector remains a known review blocker.

Reference principles: Streaks (https://streaks.app/, Mac and iPhone product screenshots) — large purposeful visual indicators, direct manipulation, short labels, calm surfaces, recognizable silhouettes and immediate feedback. Do not copy brand assets or imply an unrelated metric is a streak.

## Interaction ledger
| Task | Baseline source-derived path | Candidate path | Evidence |
|---|---|---|---|
| Create name-only student | Open dialog, type name, submit | Header plus, type name, Enter | Browser test and screenshot instrumentation added; candidate measurement pending |
| Create while selected | Return to directory before opening dialog | Header plus on desktop directory | Browser regression added |
| Cancel dirty name | Confirmation | Confirmation; Escape and Cancel | Browser regression updated |
| Duplicate active or archived identity | No identity preflight in create dialog | Exact name/alias lookup, explicit separate-record confirmation | Shared website/MCP contract; archived parity test added |
| Select record | Directory link | Directory link; selection after successful create | Browser regression added |

No fabricated baseline timings. Candidate measurements distinguish pointer activation, fill, Enter, and submit-to-visible-record latency. When workplace scope excludes an unenrolled new record, preserve the scope and explain why the selected student is outside its roster. Creation never implies enrollment. Same-name students are legal; preflight is not an atomic uniqueness guarantee.

## Candidate semantic icon catalogue (not approved)
| Concept | Distinct silhouette | Where |
|---|---|---|
| Home | House | Sidebar |
| Calendar | Calendar grid | Sidebar, scheduled events |
| Lessons | Notebook | Sidebar, lesson count |
| Students | Two people | Sidebar |
| Materials | Book | Sidebar |
| Contacts | Address card | Secondary |
| Events | Trophy | Secondary |
| Stats | Chart | Sidebar |
| Finance | Wallet | Secondary |
| Connections | Plug | Secondary |
| Settings | Gear | Secondary |
| Create | Plus | Directory header (implemented) |
| Coach strength | Ten-segment dial | Student inspector |
| Online rating | Provider mark plus numeric value | Student inspector |

Icons must have accessible names where interactive; text labels remain where meaning is ambiguous. Use a single consistent stroke family; do not publish an unreviewed icon set or globally change shell icons before reference acceptance.

## Component and metric inventory
Implemented candidate: InlineStudentCreate (Ark Field + shared Button, explicit busy/error, focus, cancellation, idempotent retry); StudentDirectory (name-first rows, alias and archived context).
Pending: shared icon primitive, rating display with verified provider/time control, keyboard-operable strength gauge with atomic revision guard, lesson count with attendance/participation semantics, secondary action disclosure, responsive inspector, compact navigation. Never substitute zero for missing strength/rating; never infer lesson count from note count, payment or projected recurrence.

## Route / phase inventory
Students directory and detail first; all existing detail sections remain available. Home /dashboard, Calendar /schedule, Lessons /coaching, Materials /learning and Stats candidate follow explicit owner approval of full Students reference. Contacts, Events, Reports, Billing, Settings, Account, AI connections and Help are secondary review scope. Existing route contracts remain unchanged. No production deployment, schema modification, private data or private strategy in this branch.

## Acceptance outstanding
Actual after screenshots at desktop/tablet/mobile, dark/light and EN/RU/HE including RTL; complete inspector and gauge, complete keyboard and concurrency tests, visual comparison, all required CI gates, coordination with PR #299 and explicit owner approval before propagation. This checkpoint is not a claim of a complete phase.

## Second reference slice (2026-12-13)
Production candidate: initials in roster and inspector; larger identity; clickable ring with explicit save/cancel and revision-aware shared student profile service; two general coach-recorded rating shortcuts; completed canonical session records (not attendance, not imported total); quiet lifecycle disclosure; distinct tab icons, horizontal overflow scoped to the tab rail; reduced-motion support. Existing detail sections retained. The preview mirrors the design with synthetic editable Overview, Lessons, Ratings, Progress, Contacts, Finance and Reports sections, and localized personal workplace display with explicit custom-name override/reset. The prototype does not implement every production workflow. Private image persistence, system-name provenance, full responsive acceptance, and exact production browser/MCP verification remain outstanding. The reference must not propagate to other pages before owner approval.
