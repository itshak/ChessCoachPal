# Release acceptance ledger · 29 December 2026

**HOLD for merge and production.** The release target is v0.4.0-rc.1. No tag, activation, data change or deployment is part of this review. Use the [current PR checks](https://github.com/itshak/ChessCoachPal/pull/303/checks) only for the SHA displayed by GitHub. Historical results below cannot qualify a later commit.

## Integration

Main b856e673 stays at v0.3.1. The working line is #303, ux/student-reference-20261213, stacked on #302. The #302 head is already an ancestor. Keep a single candidate and review its total diff against main before integration.

| Input | Disposition |
|---|---|
| #297 | Both patches applied, including password setup before issuing an invitation and an isolated workplace test. Real SMTP delivery remains outside synthetic acceptance. |
| #299 | Integrated the time zone selector and profile changes from 973dc7f. The second patch conflicts with current lesson, material and profile components. Preserve the reviewed UI and reconcile remaining selectors individually. |
| #295 | Historical source evidence for ADR-0040. Its release coordination text predates this stack. No activation inferred. |
| #288 and #287 | Git patch comparison matches both residual commits on each branch. No further schema merge. |
| ForcePly | Reused the native migration proposal. The published pair supersedes its older 0.9 target. |

## Evidence by boundary

| Boundary | Evidence and remaining limits |
|---|---|
| Source | Next 16.5.3, PapaParse 5.7.2, es-toolkit 1.54.0, ws 8.23.4, sharp's semver 7.8.6. Full and production npm audits returned zero. Lock SHA-256 67bc3d904ad9f38f165203ff89d27a26729b5115d2f9516e691cc4e8eca27091. GigaBoard 1.10.2 resolves the single GigaChess 0.10.0. PgnVault 0.4.1 owns server-side splitting and headers. Native checked moves and variation replay remain shared. |
| Active baseline | Learner identity, scoped roster, lessons, attendance, assignments, board replay and evidence use existing services. Keep 1–5 skill writes distinct from strength and dated ratings. Missing evidence is unavailable. The synthetic seed uses IDs rejected by strict UUID validation. Use generated learners to verify successful reads. |
| Disposable DB | Local PostgreSQL 17, private sockets and synthetic platform fixtures. Run the [rehearsal](../../../openspec/changes/2026-12-14-reconcile-approved-workspace-persistence/schema-candidate/run-lichess-synthetic.sh) with Bash. Twelve markers passed, including real import contention, handover recovery, draft and multi-material checks, skills, strength, custom ratings, journal and independent Lichess restore. The second cluster proves the study export scope only. |
| Inactive candidate | The [eight construction inputs](../../../openspec/changes/2026-12-14-reconcile-approved-workspace-persistence/schema-candidate/README.md) require CI and loopback. No changes to the lock, canonical SQL, RLS or activation gate. The rating scheduler requires explicit startup, live grants and injected transport. No automatic production registration. |
| Hosted checkpoint | At 5ae8f77b, [CI](https://github.com/itshak/ChessCoachPal/actions/runs/52460279840), [history](https://github.com/itshak/ChessCoachPal/actions/runs/52460279847), [candidate DB](https://github.com/itshak/ChessCoachPal/actions/runs/52460279837), [independent runtimes](https://github.com/itshak/ChessCoachPal/actions/runs/52460279911), [Compose](https://github.com/itshak/ChessCoachPal/actions/runs/52460279939) and [restore](https://github.com/itshak/ChessCoachPal/actions/runs/52460279832) passed. Repeat every gate on the release SHA. |
| Production and owner | No owner visual signoff, native screen-reader qualification, actual connector discovery, signed release manifests, independent off-host recovery or target-specific operator approval recorded here. |

## Screen review and measurement

Signed synthetic learner [before](profile-before.png) at 57dd41b4 and [after](profile-after.png) at 5ae8f77b. The second [visual run](https://github.com/itshak/ChessCoachPal/actions/runs/52460279848) recorded 89 populated and 12 empty views without marked loaders or document overflow. The compact row keeps the rating destinations and assessment control. The repeated unavailable notice visible here prompted a subsequent correction. The [Russian sign-in before](login-before.png) overflowed by 108 CSS pixels at 320 px with root text doubled. The [rebuilt form](login-after.png) at f9c3b66a fit in both Chromium and WebKit. The public checks also covered Hebrew RTL at 390 px and 125% and English at 1024 and 1440 px.

The dedicated visual workflow measures selected identity, enabled matching name, focused editor and completed evidence separately. Each browser runs five fresh contexts with a same-context repeat. Report nearest-rank p50 and p95 with raw values. Resource Timing measures completed entries through those boundaries. A route heading, a cached identity, or the first evidence section cannot certify every deferred panel.

## Successor review and cutover

The locked SQL SHA-256 is 9347ef4316e63bba04a33c18126405e40de69b3e14bd0b4325275357c60b9957. The lock-file SHA-256 is 069a51a4576c6c9bcdca7c8735b8cc70b4fa556806e665887bacf124ec6f4edd. The construction inputs below are in application order, excluding fixture data. They are insufficient for activation under ADR-0020.

~~~
58756d1042e1acb6ad99478248610fd1b74863f82eabcb4f4d118c901fd50bdc  lichess-study-import.sql
66b7d3cc345dbce37fe9bb1a81da98c2a285ea5d2d7f7b8519292efbb3188bbe  lesson-handover.sql
b6d90eb8c6370a8a0e3ebd94c6ca6903108442e2765e47c522a1f6d574d056d0  lesson-recording-draft.sql
ef6bac502a60bd42a9f9f208758aa84d8e35c8ff44f1ccb05f0da6d792078c81  lesson-multiple-materials.sql
70214f266baa4b6295839de8e4b1b7e0acd119ef5b77c57937b75b65f566d4c9  student-journal.sql
3a08592963a53f56b69c6b3601435508477dec792a5a86d722b174630dc1555f  skill-scale.sql
f7446a50aae8fd09621cbd7963e52de14204a6d5c3e59beaa7f2c94b4618d1cc  student-strength.sql
1d87c964f528354ccbf4b8ef3d451274220a9b1fd7b0764ce5776a7259b4565b  student-custom-ratings.sql
~~~

1. Preserve custom and unidentified historical skill names. The baseline stores UUID, teacher, name, order and creation time without a canonical seed marker. New defaults now carry stable teacher-scoped UUIDs. Previously unattributed names must stay literal unless independently attested. Derive no identity from English spelling. Retain original grade and recorded scale on conversion. Exclude private journal text from publication.
2. Before requesting approval, reconcile one complete successor baseline and lock diff, generated types, grants, policies, storage, scoped Web/MCP contracts and recovery inventory. Verify a clean install and one chosen reimport on an independent restored copy. Compare owner counts, participant and evidence relationships, balances, private content boundaries, permissions, checksums and receipts. Preserve isolated evidence for rollback. No approval is requested against partial inputs.
3. Follow the [transition runbook](../../SCHEMA_TRANSITION_RUNBOOK.md) and [deployment controls](../../COOLIFY_DEPLOYMENT.md). Require exact green checks, reproducible image digests and backed-up prior artifacts. Obtain separate target approval before pausing writes or touching live state. Verify a final snapshot and its independent restore before the single authorized transition. Keep the old instance isolated and recoverable.
4. Validate both runtimes, tenant denial, portal permissions and the full teacher journey before reopening writes. On any mismatch stop, retain failure evidence, and restore the previous matched runtime and database snapshot under operator control. Reconcile any post-switch writes before reverting traffic. Do not run feature SQL against the live database.

## Engineering decisions

| Decision | Alternative considered | Evidence and consequence |
|---|---|---|
| Keep #303 and selectively apply fixes | Merge the older Ark branch wholesale | That branch changes over a hundred files and conflicts with later lesson and material views. Its time zone fix applied independently. |
| Use a stable namespaced UUID for each new teacher default | Guess from label and order or extend frozen tables | Teacher and immutable key determine the ID. The exact synthetic seed IDs are known separately. A changed label or unknown ID stays literal. Same-name custom records have distinct UUIDs. No new columns. |
| Prefer a compact strength action and direct provider links | Display an empty chart and repeated placeholder numbers | The synthetic profile keeps its four keyboard destinations. Rating values of zero remain distinct from missing ratings. |
| Share board admission and replay across Web, MCP and the visual lab | Keep an independent preview parser | Replayed FEN, comments and variants on the matched study samples yielded identical digests. Local Bun runs showed an initial WASM cost and lower warm timings on longer studies. |
| Use the current event timestamp for recording a review rating | Freeze the displayed time when mounting the profile | A later save was filtered out on the first hosted run. Using a single instant for save and display passed the 34-test lab suite locally. |
| Give ongoing editing priority over page-entry focus | Always focus the inspector in the next frame | The first WebKit run missed restoration. Skip delayed pane focus on interaction, active child controls or modal ownership. Check the focused element before and after Escape. |
| Keep primary actions in the existing workspace | Add more page-specific controls | The lesson title no longer repeats a third link. Consecutive same-day entries share a date only within one zone. Overflowing sections remain reachable in More. |
| Prepare v0.4.0-rc.1 | Ship an immediate v0.3 patch | The integrated workspace, authentication and engine changes need qualification together. Version preparation writes only source metadata. Main triggers the release workflow and stays protected. |

Run `npm ci`, `npm run release:validate -- 0.4.0-rc.1`, `npm run release:check`, `npm run pre1:final-cutover:audit` and all required PR workflows on the same revision. Follow [the release guide](../../RELEASING.md) only after qualification. Do not reuse an unpublished tag or promote a branch preview.

## Native dependency evidence

The source comparison used 57dd41b4 and the checked Board96 path introduced in f23ffa09. The API in the current GigaChess declarations exports Board96 as Board. Parsing produces a packed move word, and checked play is required before accepting it. The preview now imports the same replay module. The PgnVault binding and its WASM are present in both rehearsal packages.

| npm archive | SHA-256 from the downloaded registry tarball |
|---|---|
| gigachess 0.10.0 | 87786237a9375c7a58ed2db523228b35c0a9231b1ee01ae771b145fcf168a5b0 |
| gigaboard 1.10.2 | 91dab995531ce9e0b18e035a3c1feaf26c53fa18ce2642d6aab681da24f22066 |
| pgnvault 0.4.1 | aec788267b39414a10e6d9485ad3920287eb2e9cfc9032cd497d9a1ae568c0e3 |

Each tarball matched its npm integrity and the lockfile. The production tree resolved one GigaChess identity. The old and new helpers produced identical admission decisions, score digests, ending positions and ply counts across 19 game cases and five black-start continuations. The admission boundary accepts 150,000 characters, 8,192 plies and 12 nested branches and rejects one beyond each. Both releases tolerate an inaccurate check suffix on a legal move. Replay derives SAN from the position. The [regressions](../../../lib/material-replay.test.ts) cover canonical display, special moves, numbering, alternative lines, nulls and the limits. Study output digests matched at 1, 16 and 64 chapters.

The synthetic lesson and material tests on [the candidate schema](https://github.com/itshak/ChessCoachPal/actions/runs/52526873899) and [independent Web and MCP](https://github.com/itshak/ChessCoachPal/actions/runs/52526873997) passed at da8bf954. These scoped receipts do not certify all workflows at that revision. The notification poll now pauses on page exit after a WebKit error traced to the initial background read. The native language selector retains its keyboard behavior and uses explicit sizing because WebKit's default widget rendered as little as 22 px high.
