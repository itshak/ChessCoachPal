# Interaction quality and the student inspector — owner direction

This extends WORKSPACE_REVIEWER_AGENT.md and WORKSPACE_INFORMATION_ARCHITECTURE.md.
The owner supplied production screenshots of the current Add Student modal and
student inspector (2026-12-13). The screenshots are private review context;
do not commit them or copy real records into test fixtures.

## Reference: Streaks, not a replica

Study the actual iPhone and Mac product and public screenshots:
- https://streaks.app/
- https://streaks.app/press/
- https://apps.apple.com/us/app/streaks/id963034692?platform=mac

Extract its interaction principles: a readable surface dominated by meaningful
visual objects, recognizable icons, little explanatory copy, obvious direct
actions, immediate feedback, and advanced configuration revealed only when
needed. Apply these principles to coaching rather than copying colors,
artwork, circle layouts, or habit-tracking mechanics. Preserve ChessCoachPal's
approved professional identity, dark/light theme, accessibility, Ark UI and
canonical records. Do not turn student management into a game that scores
children; delight is for the coach and comes from efficient real work.

## Three-column student workspace is the reference flow

Retain and refine the existing sidebar, student directory, and primary record
inspector. The inspector is the central reading surface, not a nested admin
console. Make it readable at a glance, using a clear student name and a small
number of prominent meaningful values, history and next actions. Avoid a
persistent horizontal strip of seven long tabs, redundant links and repeated
navigation or empty fields. Group detail into a few readable sections and
contextual drill-downs. Preserve discoverability through clear short labels,
icons with accessible names and predictable placement.

Example first-view hierarchy (validate actual screenshots, not a fixed mockup):
- Student name, compact active/archived state if useful, and contextual actions.
- Next lesson / most recent lesson, actual progress or ratings if known and
  relevant, recent topics/materials or notes; do not fabricate achievements.
- A short timeline or compact summaries linking to the relevant detailed
  history, chess profile, contact and financial records. Only show metrics
  that answer a coach question; do not imply unknown means zero.
- Missing optional information does not dominate the profile; offer an
  obvious Add details or contextual edit action. Keep contact, birth date,
  accounts, rating sources and personal notes accessible, with privacy.
- Financial terms, package creation, inheritance, pagination and advanced
  policy settings belong in purposeful drill-downs or contextual editors,
  not the default student reading surface. Show only meaningful current
  summary (if applicable). Where an exact student is selected, do not ask
  the coach to choose that student again; preserve explicit scope if needed.
- Archive/delete are secondary contextual actions, not visually competing
  with the student's identity. Retain confirmations and recovery policy.

Use large readable values, concise section titles, calm spacing and direct
actions. Do not make an empty profile a wall of Unknown or Add buttons;
design a single coherent onboarding/empty state. Do not use unlabeled
ambiguous icons. Avoid hiding essential context, warnings, provenance or
financial/evidence distinctions just to remove text.

### Student creation

Always show a clear + Student action in the directory header, including
populated and empty directories. On desktop, activate a single inline name
row (Excel-like), focus it, Enter to submit and Escape to cancel. Use the
existing canonical create operation; handle duplicates/ambiguity, capacity,
network failure and idempotency honestly. On success immediately insert and
select the new row and open its actual student inspector, without a modal,
full page navigation or reloading the directory. Optional details can be
added/edited right there. Make an additional new row easy to start (including
a keyboard path) without unexpectedly shifting focus or discarding a draft.
Define mobile equivalent as a compact name input then profile with a clear
return to list. No fake optimistic success; optional details do not block
creation. Never default unknown birthday to today. Keep accessible labels
even when visually concise; don't repeat "(optional)" on every field.

### Interaction budgets for all common operations

Treat clicks/taps, keyboard actions, required fields, screens/dialogs,
confirmations, elapsed time and visible loading as measurable UX evidence.
Measure same starting state/task/fixture on baseline and redesigned app;
separate data-entry from navigation overhead, desktop keyboard from touch,
and required domain decisions from avoidable interface steps. Count actual
actions and record errors/recovery, not just happy-path intentions.
Examples: name-only student create (+, name, Enter); rename in context; lesson
creation with appropriate defaults; direct attendance change and efficient
reviewed group attendance; edit a note; contextual material assignment.
Measure both first-time discovery and repeated use; do not sacrifice
accessibility, accuracy, required approvals, tenant safety or draft protection.
Use Playwright events/assertions and actual before/after screenshots. Maintain
an interaction-efficiency ledger with baseline, target, observed result and
remaining justified friction. A common task needing unnecessary modal or
navigation is a UX defect.

The student directory and inspector together are the first reference slice
for this pattern. Present actual empty/new/populated student screenshots,
before and after, plus task recordings/metrics, EN/RU/HE, desktop and mobile.
Obtain owner visual approval before propagating the chosen pattern across
Home, Lessons, Calendar, Materials, Stats and secondary administration.
No production deployment or schema change in this review.

Owner visual acceptance of Students was recorded on 2026-12-14. Start propagation with Lessons, then Materials; this is not approval of production persistence or the release. Keep Workplaces and Groups in secondary management, accessible via More and the workplace selector, not primary sidebar destinations. Future group enrollment must support drag-and-drop and an equivalent keyboard-accessible assign action. A drop adds the intended membership, never silently removes another.
