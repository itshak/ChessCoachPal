# Production workspace visual review

Purpose: judge the actual authenticated production build, not the design-lab
prototype or only static components. Use GitHub-hosted CI for the first baseline;
all other development stays in an isolated checkout on aiserver per AGENTS.md.
No production user, secrets, records, browser session, service worker cache or
live database is used. Synthetic screenshots only.

## Run and inspect

Open Actions → Production workspace visual review → Run workflow on the review
branch (or use the automatic PR run). The workflow starts a fresh disposable
Supabase with canonical seed, checks schema, builds Next production, starts the
actual application, signs into Chromium using the synthetic teacher, and captures
both viewport and full-page PNGs. It also creates a genuinely empty synthetic
teacher and exercises immediate Lessons/Settings navigation, including a dwell
longer than the existing cache target.

Download the artifact named workspace-visual-review from the run, e.g. on
aiserver:
`gh run download RUN_ID --repo itshak/ChessCoachPal -n workspace-visual-review -D /path/to/isolated/review/evidence`

Review images themselves, not just the manifest. Use matching profiles and
fixtures in before/after review. Five baseline configurations cover English,
Russian, Hebrew RTL, desktop, tablet, phone, dark and light (not a full Cartesian
product). All 13 top-level teacher routes are captured; selected deep views,
seeded student/lesson details and six empty account routes are included. The
existing adaptive Home/Calendar review workflow supplies richer scheduled-lesson
and preparation-inspector fixtures. Expand fixtures and screen inventory for
additional states before claiming complete screen acceptance.

The manifest gives route labels, viewport, word count, overflow, document height,
loading state and screenshot file names. Counts are signals, not optimization
targets: don't delete necessary warnings to reduce a metric. Browser errors and
missing capture artifacts fail the review; existing visible design defects are
reported, not automatically accepted. Inspect screenshots for clipping, stale
content, responsive behavior, duplicate headings, and useful information
hierarchy. The screenshots are supplemental; mandatory parity, E2E, schema,
security, accessibility, recovery and release checks remain unchanged.

## Navigation diagnosis

Current v0.3.1 uses a 30-second in-memory full-prefetch target; only dashboard,
schedule and students warm automatically. Lessons and Settings rely on intent
prefetch and can miss on immediate clicks, especially touch, or after expiry.
WorkspaceViews intentionally unmounts inactive sections; client-side queries can
repeat on remount even when the outer route is cached. The previous benchmark
allowed 1.5s hover, so it cannot certify instant click/tap behavior. The new
diagnostic records actual anchor activation without hover, rapid revisits and
after expiry, including RSC and API request counts, visible route loading frames
and accidental full reloads. It is diagnostic, not a claim that the cause of the
owner's Safari session has been reproduced.

Keep private records in owner/scope-bound tab memory only. Improve prioritized
background warming, preserve readable last-known snapshots while revalidating,
and invalidate affected snapshots after writes, scope/locale changes and
sign-out. Measure mobile/touch, WebKit/Safari where supported, slow network,
expiry, post-MCP edits and immediate repeated routes before accepting a fix.
Avoid unconditional indefinite caching, caching secrets or concealing errors.

## Reviewer workflow

See [WORKSPACE_REVIEWER_AGENT.md](WORKSPACE_REVIEWER_AGENT.md). Maintain a review
ledger with route/state, before screenshot, issue, proposed change, implementation,
after screenshot, parity and accessibility evidence, owner decision and open
issues. A green capture workflow is not a visual approval. Do not deploy a
redesign until the owner approves the actual screenshots and required CI passes.

## Navigation and Stats review expansion

Follow [WORKSPACE_INFORMATION_ARCHITECTURE.md](WORKSPACE_INFORMATION_ARCHITECTURE.md).
Add actual shell and menu screenshots in all locales, label line-count and
clipping assertions at the supported widths, semantic icon uniqueness, keyboard
and advanced destination reachability checks, and synthetic Stats fixtures
(empty/populated/partial) before accepting the redesigned navigation. The first
baseline capture workflow is not yet these full acceptance tests.
