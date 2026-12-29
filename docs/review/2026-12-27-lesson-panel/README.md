# Calendar lesson controls

Authenticated Chromium screenshots with disposable records. The earlier build was 280458ff. The [week](week.png) had a single upcoming lesson highlighted and no dashed edges. The selected lesson retains its own focus treatment. Projections require an explicit booking confirmation.

| Workflow | Before | After |
| --- | --- | --- |
| Add a lesson | [Desktop](before-add1728.png) | [Desktop](after-add1728.png) |
| Projected lesson | [Desktop](before-panel1728.png) | [Desktop](after-panel1728.png) |
| Completed lesson | [Desktop](before-done1728.png) | [Desktop](after-done1728.png) |
| Projected lesson | [Mobile](before-panel390.png) | [Mobile](after-panel390.png) |

## What was checked

- The test opens the creation form with Enter and checks text contrast, control height and horizontal fit at 125% text. The primary color pairs give 7.81 to 1 in dark mode and 8.18 to 1 in light mode. See [English](en-add.png), [Hebrew RTL](he-add.png) and [Russian](ru-add.png).
- With one private draft in the editor, hold the next lesson's notes request. The selected panel appears and no textarea is mounted. On release, only the second learner's empty editor is available. No private draft was submitted.
- Web creation with a workplace across the date line, immutable lesson time zones, explicit booking, MCP replay and make-up booking passed. The mobile attendance journey used a newly created lesson and tested all five decision options.
- A separate historical demo row in the seed uses a non-RFC session identifier. Its attendance request returns 400 and the panel returns to Overview. No changes were made to fixture history or identifier validation.
- One optimized local run measured click to the first animation frame containing the requested control. The add form appeared in 8 ms, the overview in 11 ms and the selected attendance tab in 7 ms. The calendar was already loaded. Attendance data arrived separately with HTTP 200. These samples exclude sign-in and document navigation.
- No native screen reader or production testing.
- The signed secondary workflow passed for event, lesson, invoice and scoped portal screens. The local run used temporary copies of the test and its portal helper with localhost port 3000 changed to the preview origin on port 47832. The original helper received 403 from the origin guard. All assertions and the guard were retained.
