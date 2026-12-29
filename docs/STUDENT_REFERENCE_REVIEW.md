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

## Third reference slice — owner corrections
The V2 label/value blocks, generic provider icons, always-open editing forms and strength selection menu were rejected. Replace them with a shared direct-manipulation segmented dial (hover previews without writing, ring tap or drag-release commits one change; center drag, pointer capture, cancellation, keyboard arrows/Home/End/Delete, reduced motion); no popup for strength. The website uses the same guarded profile mutation and rolls back the optimistic display on error. Use actual provider marks beside the rating, only a recorded time control as visible supporting text. Legacy general ratings have no invented time control; clarify it in the accessible name/tooltip. Alias editing belongs in profile edit; aliases remain searchable but are not a competing roster/header label. The seven synthetic preview sections now use visual read-first cards, timeline, provider rows, skill rings and on-demand editing. Full production secondary-section redesign remains outstanding; canonical data/privacy semantics remain unchanged. Local browser checks exercised actual mouse hover/drag/release, touch tap, keyboard, both provider marks, Hebrew alias save/reopen, time-control editing and all seven tabs, no JS errors or external requests. No schema changes.
Provider marks: Lichess silhouette from https://github.com/lichess-org/lila/blob/master/public/logo/lichess.svg; Chess.com flat pawn silhouette from https://commons.wikimedia.org/wiki/File:Chesscom_logo_pawn_flat.svg (tinted green in UI). Marks identify the data providers, not endorsement; preserve attribution and confirm applicable brand terms before release.

## Fourth reference slice — teaching memory and explicit editing
Idle dials never alter the displayed value on hover. Click enters a visible edit state, then choose a ring position or drag; first-gesture drag also works. Escape or outside click cancels. The same segmented red-to-green instrument is used for overall 1–10 strength and canonical 1–5 skills. Skills remain append-only assessments; clearing recorded history is not supported. The current radar never plots missing skills as zero, and only draws complete polygons. Historical comparison is explicitly labeled previous assessment; rating trends remain provider/time-control-specific, use dated stored snapshots in production, and never extrapolate.
Auto is a browser-only proposal in the preview: preserve manual overall strength, opt in explicitly, derive round(1 + (mean(latest skill ratings)-1)*9/4) only when all configured dimensions have been assessed, no fabricated values for missing skills. Equal weights are the provisional UX choice, not a validated chess-strength measure. Production persistence requires owner-approved schema/contract successor (strength_mode manual/auto; separate retained manual strength; derived value and coverage/source in canonical read contract, no historical backfill). Do not change the 1–5 assessment scale or average online ratings.
Overview prioritizes the latest recorded completed session, explicitly scoped learner notes, material evidence and assignment review/active work before the generic upcoming card. Full lesson link goes to existing canonical lesson route. Material records are grouped by current library collection paths (multiple placements may repeat a card, but evidence counts are not duplicated); missing membership data must be shown unavailable rather than assigned an invented topic. Bounded preview rows link to full paginated Materials and homework tools. Synthetic review provides richer illustrative topic labels, material and learner-note editors, dated rating examples and skill comparison; no synthetic data is used in production. No database changes.


### Owner correction: unified 1–10 scale
The owner selected 1–10 for skills as well as overall strength. This supersedes the proposed 1–5 preview and normalized-average formula above. The synthetic reference now uses ten-step individual dials, ten-step radar axes, history comparisons and a rounded arithmetic mean for Auto. Manual strength is retained independently; incomplete skills do not produce an automatic grade. The production schema is still frozen at 1–5 pending the reviewed successor described in the associated scale proposal. Do not ship a misleading 1–10 display over a 1–5 write API.

### Automatic grade precision
Auto derives the unrounded mean of all current assessed skills, displayed to one locale-aware decimal place (e.g. 6.2). Manual strength and individual skills remain integer 1–10. The ring represents partial segments for fractional Auto values. The previous rounded-integer Auto proposal is superseded.

## Fifth slice — keyboard-first navigation
The owner made keyboard-first workspace navigation mandatory. See ADR-0041 and the OpenSpec keyboard acceptance gate. Students and shared shell/section components implement the first slice; native AT and every other screen still require acceptance.

### Inline lesson/material inspection
Lesson, material and assignment reading now expands in context in the synthetic reference instead of opening a modal. A record header remains the focus origin; Enter opens and focuses its named region, Escape closes the innermost editor or record and restores the trigger. Notes are read-first, with an explicit pencil action and local Save/Cancel. The production overview uses shared Ark disclosures; the full production history/collection card redesign remains a separate acceptance task.

### Owner correction: compact editing surfaces
The preview uses shared checkmark and X actions instead of visible Save/Cancel/Close labels, polished modal header and spacing, focus restoration, reduced-motion support. Lesson/material/assignment readers expand inline, note editing opens in place. Essential labels and validation errors stay readable. Production shared record-dialog close and student profile actions use the same icon contract; legacy editors across other screens still require an audit.

### Inline identity editing
Owner direction: the header pencil edits name, optional alias, level, workplace and group membership in place. Read-first header shows recorded alias and group chips as well as workplace. More opens a compact menu; Student information is the secondary full read view, with its own full edit state. Saving or cancelling the inline editor restores focus to the header pencil. Full edit does not require reopening the profile after save. Preview membership changes remain synthetic; production membership transitions must use canonical dated, reviewed operations, not overwrite relationships.

Owner correction: compact overlays no longer have a visible title bar or divider; accessible dialog names remain. Header identity editing stays in place, full info remains under More.

Finance hourly rate, contact details, coach notes and goals now edit inline in the synthetic review. Zero and unset are distinct; the demo rate is ILS. Do not map this synthetic rate to an invented production field or bypass canonical finance controls.

### Stable journal editing and rating source switcher
All synthetic learner, material, coach and goal notes share the same journal surface. Read and edit modes use identical text layout and dimensions; the edit state overlays a transparent textarea on an invisible sizing mirror and swaps only the toolbar icons. Escape cancels, Ctrl/Cmd+Enter saves, and focus returns to the edit trigger. The single-provider rating preview uses a provider switcher, one time-control chart and inline account editing; custom tracks are synthetic and explicitly coach-recorded, not provider ratings.

### Stable identity editing and record drill-through
The header keeps its name, alias, avatar and membership line in their reading geometry; the name and alias become editable in their original text slots. Level and membership choices open from an anchored local control. Student evidence links address the exact lesson or material by record identity. The synthetic catalog includes all referenced materials, illustrative board previews and a return path to the originating expanded student record. Production deep links use the owner-scoped existing catalog lookup and canonical lesson route, including material records outside the first catalog page. No new schema.

Finance tiles share a fixed-geometry editor with corner pencil, check and cancel; the amount can also activate edit. Credit is an illustrative monetary value in the synthetic preview only. Production credit remains a ledger/package adjustment requiring unit, scope, expected balance, reason and canonical review; do not overwrite a computed balance.

### Rating account identity
The source selector now includes the current account identity, with a pencil that replaces only the handle/ID text with an inline field. Account changes clear stale synthetic provider observations, and Escape restores the original value and focus. FIDE shows a registered-name fixture only for its matching synthetic ID; the production federation contract currently stores ID and rating evidence, not a provider-returned registered name, and does not automate FIDE retrieval. Never substitute the student's local name for that external identity.

### Simplified skills overview
The radar chart is the visual summary; editable skill gauges are the sole numeric readout. The duplicate radar legend and synthetic previous/current bar list are removed. Changes are shown beside each gauge, with a previous-assessment overlay on the radar; actual production longitudinal history remains available under a disclosure. Wide layouts pair the radar with the gauges; narrow layouts stack them. The production assessment scale is still the existing 1–5 contract; the preview uses the proposed 1–10 scale. No schema or rating conversions in this slice.

The progress note is explicitly Training goals (existing chessGoals, not a progress observation). Preview uses the shared journal; production goals use the same read/edit layout and canonical profile patch, with errors and audit history preserved. Keyboard dial arrows now modify a draft after explicit activation, Enter commits and Escape cancels rather than saving an intermediate value.

### Student journal
Primary Journal consolidates goals, general private notes, dated lesson observations and student-specific material evidence by source identity. Contacts, Finance and Reports are secondary destinations. Material cards link only to the canonical material. Source privacy and immutable material evidence are preserved: production journal is a reading projection for dated notes, with editing via their canonical record; synthetic entries edit in place. Existing 100 lesson-note cap is disclosed; material evidence paginates. No new schema or generic note table.

Journal also includes the existing dated skill assessment note field (not inferred from ratings). General private notes and current goals remain separate from observations. Material and skill evidence stays immutable in production; direct correction/append requires the canonical reviewed operation.

### Skill history
Rename the visible Progress tab to Skills while preserving the old fragment. A single shared skill selector displays a dated, fixed-scale chart with week/month/year/all-time ranges. The existing append-only skill_assessments records already store assessed_on, created_at, rating and note; no schema change is required for this history. Preview uses explicit synthetic historical assessments plus new edits. Production remains 1–5 until a separately reviewed 1–10 migration is implemented; do not silently reinterpret historical ratings.

New-student creation is the first editable roster row below the stationary search/filter toolbar, with icon-only cancel/commit. The same order applies in production and the synthetic preview.

Lessons lists only sessions at the top level. Inside an expanded lesson (including Last lesson on Overview), retain the material evidence for that exact student and session, including individual notes and links. No separate Materials section after the lesson list. Materials and Journal provide the cross-lesson views. Production training plans are under Skills.

Remove duplicate tab headings; rating provider chooser is an anchored menu with only selected provider visible. FIDE mark sourced from https://www.fide.com/wp-content/uploads/FIDE-Blue-3.png (provider identification, not affiliation). Shared SVG chart now supports direct pointer crosshair/value and keyboard point navigation, with fixed plot geometry even with no observations.

Secondary section navigation: selecting Contacts, Finance or Reports reveals exactly one ordinary active tab immediately before the permanent ellipsis. Selecting a primary tab hides the temporary tab; switching secondary destinations replaces it. Keep the ellipsis itself neutral, always available, and keyboard accessible. No duplicate heading within Reports.

Full student information uses the same avatar picker and identity state as the profile header and directory. Closing the picker restores focus to its invoking avatar without closing full information. Synthetic identity only; no student image persistence migration in this slice.

### Journal stream (owner review)
Current training goals belong in Skills. Replacing nonempty goals contributes their prior text to the dated Skills journal, without creating duplicates on no-op saves. Journal is a chronological stream with a top-right add note control, All/Lessons/Materials/Skills/Notes filters, Enter to append and Shift+Enter for newlines; Escape cancels. Lesson/material links first open the exact student-scoped disclosure; the existing disclosure links open the canonical workspace. Preview-only notes use synthetic local state. Production needs independently persisted private note entries (not a concatenated teacher_notes string), reviewed ownership/RLS, append/idempotency and MCP/web parity; preserve existing undated teacher_notes as legacy content. Workplace/group administration remains in Coaching Management; preview Settings currently supports workplace appearance and default-name customization, not full organization CRUD.
Production goal history already exists in student_chess_profile_history via the chess_goals change trigger. Journal should project nonempty previous_value from those events, using their replacement timestamps, including changes through MCP; do not write a second goal-history table. Direct private notes need durable per-note identities and creation timestamps, and must not enter family-shared reports by default.

### Owner approval and next workspace
2026-12-14: owner accepts Students visual direction. Lessons is the first downstream reference, followed by Materials. Keep Workplaces and Groups secondary (More or workplace selector); future management supports group creation and membership assignment, including drag/drop and equivalent keyboard controls, never implicit removal from other groups. This approval is visual, not production release or schema-change approval.

Lessons preview uses the same directory/inspector proportions, localized search and period filter, shared inline notes/disclosures and student identity. Session title and objective edits, participant-specific notes, material evidence notes and attendance selections are synthetic state shared across the applicable preview surfaces. Full capture and canonical production session operations still require review; no inference of attendance from scheduled participation. Do not claim production parity, schema changes or native screen-reader acceptance.

Lesson inspector refinement: align drill-through actions to logical end; separate clock and duration icons and keep duration unit inline. Attendance options show distinct semantic icons with localized text and accessible selection state. Session-wide private note, feedback draft and next preparation focus are optional behind an additional-notes disclosure near lesson content, not three permanent bottom cards. Preview never sends or shares feedback; canonical private and explicit-sharing semantics remain required. Only learner-scoped observations populate the student journal automatically.

Lesson header now edits synthetic date/time/duration and workplace/group, with explicit reason and confirmation for schedule/context changes; group changes preserve existing session roster and attendance. Completed corrections remain historical; scheduled cancellation retains the record, rather than deleting evidence. Preview cancellation does not trigger billing or notices. Unrecorded attendance remains neutral, with a bulk mark-present action for unrecorded learners only. Production requires canonical guarded reschedule/correction/cancellation and roster review, not blind field writes.

Attendance refinement approved: large status icons are primary, short secondary captions for Present/Late/Absent, and a neutral icon-only reset to Not recorded with a tooltip and accessible name. No status is inferred by default.

Lesson closure: past time is not completion. Preview marks past1 awaiting recording and other historical fixtures explicitly completed; fixed synthetic clock at anchor noon. Guided recording drafts per-learner attendance, general observations and material evidence notes; explicit completion requires every frozen participant marked, optional notes, and preserves previously marked attendance. Home alert is derived from unfinished lessons, not dismissible. Next lesson handover follows exact workplace/group or one-person ungrouped relationship, to first noncancelled uncompleted subsequent session; acknowledgment references source text, no destructive copy. All three session notes are directly visible again, feedback remains private draft. Production must use canonical revision-checked lesson.observe and material evidence operations, and durable handover acknowledgment/assignment; prototype does not implement finance, notifications, or production schema.

2026-12-14: owner accepts Lessons visual direction, with icon-only next-student action. Persistence requirements consolidated in openspec/changes/2026-12-14-reconcile-approved-workspace-persistence; schema and production acceptance remain separate.

Materials reference preview: compact collection path browser, search within branch, All/Uncategorized, nested collection create/rename, inline material create/title/description, multiple explicit placements with confirmed removal, large board and FEN shape editor, distinct student/lesson/collection counts and linked teaching evidence. Canonical library already supports collection tree, placements, reviewed moves/archive/restore/templates/import. Preview board editor validates shape only; legal position validation, richer PGN/study/document media, provider imports, bulk operations, template UI and production persistence are outstanding.

Finder-style Materials review: root/default shows direct folders and unplaced materials only; folders list immediate subfolders and directly placed materials, never descendant materials by default. All and Uncategorized are compact explicit virtual views; search within root/library or selected subtree returns deduplicated material results with full paths. Parent/back action and breadcrumbs preserve keyboard context; no unrelated material inspector on folder-only navigation. This is presentation over the existing collection membership/read contracts, not a new folder schema.

Material content review: actual Gigaboard 1.9.0 backed by GigaChess 0.7.0 in the isolated preview. PGN legality validation across branches, move controls/flip, local board exploration, optional solution text and HTTPS source links. Lichess icon opens a clearly synthetic study/chapter browser and optional local chapter URL + PGN import; duplicate chapter identifiers are blocked. No live provider read, token or remote write. Production typed puzzle solution/game PGN/source URL/chapter identity already exist; chapter snapshots, version-aware refresh and engine upgrade compatibility require the reviewed OpenSpec integration.

### Production implementation started (2026-12-14)
Owner authorized necessary source/schema/backend changes and requested Materials including Lichess first, then Lessons and Students. Real Materials page now uses the existing owner-scoped collection/material read contracts for direct-child Finder browsing, root/uncategorized views and recursive title search; existing reviewed collection writes and material editors are retained. Stored games and puzzles use Gigaboard with canonical GigaChess 0.5.0 replay validation (Gigaboard internally uses 0.7.0, FEN strings are the boundary). Connected Lichess study/chapter browser uses existing signed-in metadata reads, not synthetic fixtures. It explicitly does not import PGN snapshots yet. Added production E2E assertions for folder navigation and OAuth chapter browsing and unit tests for replay and view mapping. No live database accessed or changed.


### Unified production journal — 2026-12-15
The schema-candidate dated private-note editor now supplies cards to the existing source-aware journal timeline instead of rendering a second list. The same All/Lessons/Materials/Skills/Private notes filters govern the loaded sources; dates use recorded civil dates (private-note instants are converted with the teacher timezone), with exact instants used only to order private notes within a date. The explicit private-note reveal is preserved. Existing note edit/history/void actions, pagination, source links and legacy notes remain intact; Enter saves a note and Shift+Enter inserts a newline. No new business mutation, schema change or provider activity. The stream sorts loaded pages, not an unbounded server-side merged cursor. Historical goal projection, stable-geometry editing, visual acceptance and hosted browser evidence remain outstanding.


### Historical training goals — 2026-12-15
The current training-goals editor now lives in Skills. The unified Journal projects nonempty previous goal values from the existing owner-scoped, paginated chess-profile history endpoint, using each event's recorded replacement instant in the teacher timezone. This includes MCP edits; the canonical history trigger already excludes unchanged values. The Skills journal filter includes these historical cards; links return to Skills. First-time goal creation does not invent a past goal; separate replacements of the same text remain distinct by event ID. No new persistence, API or MCP operation is needed. The general profile audit disclosure remains accessible in Skills. Older history pages load independently; full cross-source cursor/visual acceptance remains open.


### Canonical skill scale — inactive construction, 2026-12-15
The candidate uses a single converted 1–10 assessment stream with original 1–5 grades retained, and accepts new integer grades on the same reviewed website/MCP operation. Current gauges, radar and selected history points share the runtime scale, with explicit conversion provenance. No new assessment table or historical teacher observation is invented. All applicable views retain their existing baseline behavior until exact successor approval; automatic strength remains a separate slice. See the candidate README for migration, receipt and recovery gates.


### Manual and automatic strength — inactive construction
The header strength instrument exposes explicit Manual/Auto modes in the composed candidate. Auto derives the mean of all latest configured skill assessments, with coverage and a locale-formatted decimal; missing skills leave it unknown. Manual remains independently retained and restored when selected. Website and MCP profile edits use the same reviewed revision and canonical history; profile, roster and progress reads expose the calculation basis. No provider rating influences it.


### Custom manual rating sources — inactive construction
Student-specific named points sources and dated observations now have persistent canonical candidate storage and shared website/MCP operations. The 0–4000 integer range follows the approved prototype; no verified provider identity or strength is implied. The Ratings tab renders a separate custom-source selector, inline add/record controls and paged history using the shared trend. Consolidation with official provider navigation and final visual acceptance remain open.
