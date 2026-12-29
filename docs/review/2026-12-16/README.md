# Study import review

Playwright Chromium on aiserver rendered the real LichessStudyImportPanel, Ark controls, localized messages and styles in isolation. A synthetic preview supplied 40 chapters with mixed actions. No provider or database was connected. These captures measure the component after one Preview click, before scrolling, at a height of 810 CSS pixels. Before uses b271f45.

| Fixture | Before | After | Apply button top, px |
| --- | --- | --- | --- |
| English dark 1100, 16px | [before](before-en.png) | [after](after-en.png) | 1285 → 477 |
| Hebrew RTL light 375, 20px | [before](before-he.png) | [after](after-he.png) | 1606 → 519 |
| Russian dark 390, 20px | [before](before-ru.png) | [after](after-ru.png) | 2487 → 595 |

Focus moved from the document body to the scrollable chapter list in all three configurations. No horizontal page overflow. Full workspace, native screen readers, braille and physical mobile keyboard acceptance remain separate.

## Lessons and Students

Same Chromium fixtures and viewports as above. Screenshots in this folder use the pattern workspace-before-language.png and workspace-after-language.png. The name editor used an isolated Next router context. No saves were simulated in these captures.

| Workflow | English | Hebrew | Russian |
| --- | --- | --- | --- |
| Lesson after explicit Space on Present | [before](lesson-before-en.png) / [after](lesson-after-en.png) | [before](lesson-before-he.png) / [after](lesson-after-he.png) | [before](lesson-before-ru.png) / [after](lesson-after-ru.png) |
| Journal after reveal and Enter on Edit | [before](journal-before-en.png) / [after](journal-after-en.png) | [before](journal-before-he.png) / [after](journal-after-he.png) | [before](journal-before-ru.png) / [after](journal-after-ru.png) |
| Name at rest before, Enter to edit after | [before](identity-before-en.png) / [after](identity-after-en.png) | [before](identity-before-he.png) / [after](identity-after-he.png) | [before](identity-before-ru.png) / [after](identity-after-ru.png) |

Verified unmarked initial attendance and explicit selection. Journal Enter focused the editor and Escape restored the original record button. Inline rename followed the same focus path in each locale. No page overflow at tested widths. No native VoiceOver, NVDA, JAWS, braille or physical mobile keyboard test.

[Candidate run 49890456518](https://github.com/itshak/ChessCoachPal/actions/runs/49890456518) at 4119683 passed 11 signed browser and delegated MCP tests using fresh disposable Supabase and a loopback provider. This includes mixed Web/MCP import reuse, refresh and stale review refusal, independent reads of both content revisions, cancellation and rescheduling of private handover, and a 31-note journal correction with focus restoration. Later presentation and inline identity changes require their own run.

Lessons keep the branch's Ark native select event adapter. PR 299 changes that adapter and its consumers together. Resolve the corresponding attendance and material selectors when adopting that PR, preserving the busy guards, revision checks and keyboard tests here. No registration changes.

The journal uses each existing source's paging contract and merges the known chronological prefix in the client. Ordinary lesson notes are read in ID batches with an explicit partial indication past 5,000 rows. Existing skills history also retains its service limit. Offset-based provider histories are not a transactionally frozen snapshot during concurrent inserts.

## Actual app lesson detail on the Mac

Chrome ran the authenticated Next.js app with fresh, isolated Supabase services on aiserver over loopback forwarding, candidate disabled. The synthetic teacher created a learner and an elapsed 60-minute lesson through the owner-scoped API. The time uses the lesson timezone. No attendance or completion was inferred.

| Viewport | Before | After |
| --- | --- | --- |
| 1440 × 950 | [Before](app-lesson-before-1440.png) | [After](app-lesson-after-1440.png) |
| 390 × 950 | [Before](app-lesson-before-390.png) | [After](app-lesson-after-390.png) |

The new clock occupied one line. Both page widths matched their viewport. The empty notes row kept the explicit private reveal and edit controls. Reveal and hide worked with an empty private history. The populated private-note contract is exercised separately by parity-session-completion. Development builds include the Next.js development badge.

The signed student profile parity scenario passed in local Chrome against this same baseline, including Escape restoration, Web rename, delegated readback, preservation of aliases and a conflicting delegated rename with the unsaved Web draft retained.

## Full lesson preparation workspace

Signed-in Playwright Chromium with the same synthetic teacher, upcoming four-person group and two planned materials, on the isolated baseline. The before capture uses an archive of 7fcb88a5. Both versions use the actual Next.js dashboard route.

| Size | Before | After |
| --- | --- | --- |
| Desktop 1728 × 989 | [Before](planner-before-1728.png) | [After](planner-after-1728.png) |
| Mobile 390 × 989 | [Before](planner-before-390.png) | [After](planner-after-390.png) |

The desktop keeps the existing navigation rail. Roster, previous and current notes share one pane. Planned items and the searchable library share the other. One click expands a learner or opens the material breakdown. One plus action adds a session association. Removing it requires a separate confirmation. No assignment, attendance, teaching claim, mastery or message is implied. Coverage counts distinct roster members with nonvoid taught or completed evidence from the lesson workplace through the last eligible civil date. The history read stops at 1,000 workplace claims and explicitly indicates partial results. Previous lesson lookup follows the last completed session for the same workplace and group or single direct learner. Ad hoc matching and automated suggestions are deferred.

Local authenticated tests passed the roster scope and 2-of-3 coverage check, including a different-workplace negative control. They also passed material association creation in both directions, same-request replay, confirmed removal, private notes saved from the browser and read through delegated MCP, redaction, stale-edit rejection with draft retention and reload. Mobile Hebrew light and Russian dark desktop checks at enlarged text verified no horizontal page overflow. The developer tools badge is visible in development builds.
