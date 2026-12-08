# ADR-0039: Independent Web, MCP and Supabase deployments

**Status:** Accepted architectural decision (owner confirmed 2026-11-29); implementation and live acceptance pending.
**Related:** ADR-0003/0007, ADR-0008 (supersede only combined runtime), ADR-0017/0018/0019/0020/0038.
**Implementation:** [OpenSpec](../../openspec/changes/2026-11-29-decouple-web-mcp-and-infrastructure-deployments/proposal.md).

## Context
v0.2.1 combines Next.js Web/SSR/API with MCP/OAuth and all Supabase infrastructure in a single Coolify resource. UI releases interrupt the primary MCP runtime. Auth templates and release gates depend on combined app. Private repo future favors conserving CI minutes. GUI redesign proceeds in parallel.

## Decision
1. One monorepo. Preserve full-stack Next.js on Node, shared canonical TypeScript domain services and Supabase; independent standalone TypeScript MCP runtime. No full business API rewrite, broad repository restructure, or duplicate authority.
2. Prefer Bun for new MCP and future workers subject to measured compatibility/security/resource/lifecycle verification; supported Node LTS fallback with rationale. No whole-repo runtime or package-manager migration. Pin one production runtime and retain npm lockfile.
3. Three independently managed Coolify resources for Web, MCP and Supabase. Preserve current data, account, volume identities and keys; no schema changes or reset. Infrastructure-owned Auth templates; default-off jobs unchanged.
4. Prefer https://chesscoachpal.com/mcp direct proxy routing including OAuth/discovery, never through Web. Dedicated mcp.chesscoachpal.com/mcp acceptable if installed proxy evidence warrants and secure auth is proven. No unnecessary old URL compatibility. Supabase API host unchanged.
5. Server-local Docker builds by default, opt-in remote builds optional. Exact tested release SHA, restricted private-repo access, selective dependency-aware release and rollback, per-component actual version/image/runtime/contract manifest, one product SemVer. Required CI not waived.
6. Implement and verify actual authorized Coolify setup via aiserver sudo/API/CLI; no user routine setup. Prove Web/MCP independent restart/redeploy and operation, including data preservation and rollback. Respect recovery policy and safety constraints. Coordinate with GUI agent, no unaccepted GUI deployment.

## Consequences
Two application processes share source and one canonical data model, not one runtime. Independent deploys require compatibility checks for shared contract changes and separate health/rollback. Single-host infra remains a common failure domain; no HA claim. Existing ADR-0008 Supabase choice and security/tenant policies remain binding. This decision does not certify implementation or operational acceptance, authorize data loss or new provider activity.


## 2026-12-07 owner clarification — automatic application releases

The owner explicitly requires automatic frontend (Web) and backend (MCP)
deployment after exact published-release acceptance, without routine human
approval. The database and the coupled Supabase infrastructure resource are
**never** automatically deployed, restarted, migrated, reset or rebound by
this release workflow. Infrastructure changes still use a separate authorized
operator procedure. This supersedes the per-release manual coordination
requirement for application-only releases with independently verified mixed
runtime compatibility, not the schema, recovery, tenancy or rollback gates.

- A single affected application deploys independently; documentation and
  version-only changes do not needlessly restart runtimes.
- If both are affected, the release workflow reads actual deployed revisions
  from the existing restricted status command. It rehearses exact old Web /
  new MCP and new Web / old MCP on the unchanged canonical schema, then the
  exact candidate pair, using signed isolated synthetic operations. The
  automatic order is MCP then Web. If the second deploy fails and rolls back,
  the surviving mixed pair was tested. The first failure stops dispatch.
- The server checks unchanged schema lock bytes and baseline/manifest source
  against all actual components, exact release ancestry, fresh attestation,
  local rollback images, and authenticated GitHub Actions job evidence bound
  to the exact target and three starting SHAs, workflow, run and attempt.
  A caller-supplied boolean is not evidence. Failed/skipped/stale checks or
  changes to the starting revisions refuse automatic shared rollout.
- A one-time root-owned policy activation
  (`automatic_mixed_releases: true`) requires accepted independent
  infrastructure, installed reviewed controls, and verified live rollback.
  The previous frozen-combined mode is not sufficient for activation.
  The old explicit reviewed order remains available for exceptional
  operator-controlled application rollouts; no schema mismatch can use it.

This decision is not proof that the new controls or v0.3.0 cutover are live.
