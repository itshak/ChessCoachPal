# Decouple Web, MCP and infrastructure deployments

**Status:** Owner-approved architecture, 2026-11-29; implementation and live acceptance pending.
**Priority:** P0 operational robustness, parallel with GUI redesign #280.
**Baseline:** deployed v0.2.1 at `b08745edf4f2bcfacaa25534cd36f57e23aabaf0`.
**Authority:** [ADR-0039](../../../docs/adr/0039-independent-web-mcp-infrastructure-deployments.md); supersedes only the combined-runtime portion of ADR-0008. Preserve ADR-0003/0007 parity, ADR-0018 operator-only SaaS and ADR-0038 frozen schema.

## Why
The current Coolify Compose application includes Next.js website/SSR/browser API/MCP/OAuth in one runtime plus PostgreSQL, Auth, REST, Storage, gateway and migration. UI releases replace the MCP process and can affect infrastructure; Auth templates depend on Web. The release gate assumes one resource and public GitHub access. Independent lifecycles protect our primary AI-client workflow and enable component rollback.

## Approved outcome
- One monorepo, current full-stack Next.js website stays at its existing root on Node.js. No SPA conversion, central HTTP business API rewrite, bulk file moves, second database or duplicate business implementation.
- Independent TypeScript MCP service, **Bun preferred**, with a minimal HTTP adapter; use Node.js LTS only if measured compatibility/reliability or maintenance blocker justifies it. Evaluate Bun.serve or a small portable Fetch adapter before adding framework dependencies. Existing npm package-lock and web build stay authoritative. Future workers prefer Bun subject to their own compatibility review; no new enabled workers.
- Three independent Coolify resources: Web, MCP and Supabase Infrastructure. Default builds on aiserver/Coolify from exact verified source; GitHub/GHCR builds strictly optional opt-in, not required and no mandatory registry. Retain required CI. One product SemVer with truthful per-component source/image/contract manifest and independent rollback.
- Preferred endpoint **https://chesscoachpal.com/mcp** using direct Coolify proxy path routing, never through Web; route discovery and OAuth independently. Use https://mcp.chesscoachpal.com/mcp only if actual installed proxy makes same-host routing unreliable, with documented secure authorization solution; no legacy aliases. Keep https://api.chesscoachpal.com for Supabase.
- Agent performs actual Coolify/host setup via authorized sudo on aiserver and supported CLI/API, DNS/TLS as necessary, secrets privately, private Git access, routing, release automation, live verification and rollback. Instructions alone do not satisfy acceptance. Owner authorizes scoped implementation/live topology cutover after green required checks and safe preservation preflight; not unrelated changes or publication of unaccepted GUI work.
- Preserve existing active v021 database/config/storage volumes, account, all records and credentials. No schema changes, reset or migration. Previous target-specific backup waiver is not a general waiver. Follow recovery policy; if genuinely blocked, do not destroy data or bypass tool restrictions.
- Separate branch/PR and narrow ownership in parallel with [GUI #280](https://github.com/itshak/ChessCoachPal/pull/280). No page, layout, visual or broad package restructure. Coordinate minimal shared adapter, lockfile, CI, consent, connector link and docs changes. Deploy only exact accepted release source; coordinate infrastructure-only release/version if necessary, not premature v0.2.2 GUI publication.

## Deliverables
[Design](design.md), [runtime evaluation](runtime-evaluation.md), [operations](operations.md), [acceptance](acceptance.md), [tasks](tasks.md), formal spec delta, ADR. Checked-in repeatable nonsecret setup, actual deployment evidence, updated hosting/connectors/release docs. Archive only after verified live separation, not merely green source checks.

## Non-goals
No new product features, DDL, SDK upgrade for its own sake, whole-repo Bun migration, mandatory registry, always-on duplicate staging, paid infrastructure service, provider activation, multi-host HA or zero-downtime guarantee. Real native ChatGPT/Claude tests remain distinct; signed delegated test clients and actual live endpoint/isolation verification mandatory.
