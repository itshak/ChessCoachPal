## ADDED Requirements

### Requirement: Web, MCP and infrastructure SHALL deploy independently
ChessCoachPal SHALL retain one repository, a full-stack Next.js website, independent TypeScript MCP runtime and separately managed Supabase infrastructure. Both application runtimes SHALL use the same canonical domain implementation and data. MCP SHALL NOT require Web for already authorized calls or refresh; routine application deployment SHALL NOT restart or migrate persistent infrastructure.

#### Scenario: Web is stopped or redeployed
- **WHEN** a delegated client reads and commits a reviewed lesson in an isolated acceptance tenant while Web is stopped or redeployed
- **THEN** MCP SHALL succeed with independently verified persistence and correct authorization.
- **AND** MCP and infrastructure container identities and start times SHALL remain unchanged.

#### Scenario: MCP is stopped or redeployed
- **WHEN** a teacher performs ordinary website reads and writes while MCP is stopped or redeployed
- **THEN** Web SHALL continue functioning without restarting Web or infrastructure.

### Requirement: Standalone runtime selection SHALL be validated
Bun SHALL be the preferred candidate for MCP and future workers where compatible. The implementation SHALL evaluate actual dependency, protocol, authorization, cryptography, resource and lifecycle behavior against the existing supported Node runtime before selecting a pinned production runtime. Shared code SHALL remain runtime-compatible and the website runtime and npm lockfile SHALL NOT be migrated as a side effect. Node LTS MAY be selected with documented material compatibility or operational rationale.

#### Scenario: Bun candidate is evaluated
- **WHEN** the agent runs the standalone candidate with realistic signed synthetic requests and compatibility tests
- **THEN** selection SHALL depend on correctness, security and measured resource/performance evidence rather than generic benchmark claims.
- **AND** a failed required test SHALL be corrected or the candidate SHALL fall back to supported Node without weakening the shared contract.

### Requirement: MCP public routing and delegated authorization SHALL be independent
The conventional HTTPS /mcp endpoint SHALL route directly to MCP through the infrastructure proxy, preferably on chesscoachpal.com, with verified OAuth/discovery, secure consent and existing scoped authorization. A dedicated hostname MAY be chosen with installed-proxy evidence and secure authorization design. Web SHALL NOT serve as mandatory reverse proxy; obsolete aliases SHALL NOT be required.

#### Scenario: Authorized MCP client uses endpoint while Web is unavailable
- **WHEN** a client invokes a tool or refreshes its grant
- **THEN** direct routing and authorization SHALL work without Web and unauthorized access SHALL fail closed.
- **AND** metadata SHALL name the actual resource and issuer; new browser sign-in MAY require Web.

### Requirement: Selective releases SHALL be exact and cost-conscious
Local Docker builds SHALL be default, remote image builds MAY be opt-in. Releases SHALL validate exact published source, conservatively determine affected components from actual deployed sources and shared dependencies, record truthful component image/runtime/contract versions and support independent health-gated rollback. Private repository access SHALL use restricted credentials. Infrastructure changes SHALL require explicit approval.

#### Scenario: A UI-only change is released
- **WHEN** the tested release changes only web presentation
- **THEN** only Web SHALL deploy, with MCP and Supabase unchanged.
- **AND** shared contract changes SHALL select all affected components or reviewed coordinated rollout.

### Requirement: Actual deployment SHALL preserve data and demonstrate independence
The agent SHALL configure real independent Coolify resources, networking, HTTPS, credentials, health, release and rollback on the authorized host, preserve all existing data/Auth/Storage/volumes and schema, and serve Auth templates independently of Web. Source and live evidence SHALL be required before archive; instructions alone SHALL NOT constitute acceptance.

#### Scenario: Existing topology is split
- **WHEN** the approved cutover changes resource ownership
- **THEN** exactly one writer SHALL use each existing persistent volume, with account and record preservation verified.
- **AND** actual independent deployment and rollback SHALL be demonstrated safely without unrelated project changes.
