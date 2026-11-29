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
