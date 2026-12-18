# Workspace preview — synthetic design review

Owner requested a navigable Vercel review environment on 2026-12-13.

- Stable review URL: https://chesscoachpal-workspace-preview.vercel.app
- Vercel project: chesscoachpal-workspace-preview, itshaks-projects. All-deployment Vercel authentication remains enabled.
- First ready build: https://chesscoachpal-workspace-preview-c4thwlxeb-itshaks-projects.vercel.app (dpl_8Wqv19MXAQTYTVYi81bdwkyWT8Mz), source f6a3299.
- Existing production website, original design-lab Vercel project and schema unchanged.
- Although Vercel assigned the isolated project's default/production alias, this project contains only a synthetic static website. It is not a ChessCoachPal production deployment.

## Repeatable release of a review candidate

On the authorized development host, from the exact review commit:
1. Run `node scripts/export-workspace-preview.mjs /path/to/new-isolated-export`. The export includes only allowlisted design-lab source, synthetic fixtures, static configuration and an isolated manifest. Do not export the repo root or any credentials.
2. Run npm install (or npm ci with the previous matching generated lock) in that export and npm run build. Validate the build and the interaction tests.
3. Use the existing authenticated Vercel integration to deploy only the allowlisted static preview source and lock to the dedicated project. Never deploy the production app to this project. Keep the stable preview alias updated after a successful candidate; record exact source SHA and deployment ID.
4. Keep Vercel Authentication and noindex. No production DB, auth, MCP, mail, payments, cron, API calls or secrets. Browser changes reset on refresh.

The initial deployment used the authorized Vercel connector and verified READY. Automatic push-triggered deployment has NOT been configured: the existing repository disables Vercel Git deployments, and the new preview project is file-deployed rather than Git-linked. Avoid changing root vercel.json. A dedicated reviewed static-export CI pipeline with a narrowly scoped Vercel credential, or a separately linked synthetic-only export repository, is a future improvement. Until then publish a new review deployment for each meaningful UX batch, using the same stable project URL.

## First evidence

Vite 8 failed locally with illegal instruction; Vite 7.3.1 (original design-lab version) built successfully on aiserver (358 modules, 492 KiB dist). Chromium local static-build interaction checks passed: preset student icon, name-only create and select, valid synthetic PNG center crop, workplace icon, trainer icon, light theme and mobile detail (390×844); no page errors, external requests or horizontal overflow. The first synthetic PNG test fixture was invalid, replaced by a browser-generated valid canvas image. Actual desktop screenshot visually inspected. These are local preview checks, not authenticated production app or full Vercel browser acceptance. Existing production PR #303 review gates remain.
