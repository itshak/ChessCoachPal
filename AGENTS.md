# ChessCoachPal — mandatory coding-agent instructions

## Development hosts

**Local Mac Codex sessions.** When the owner works in Codex running locally on their Mac, use that Mac directly for ChessCoachPal development, including repository access, edits, dependency installation, code generation, builds, debugging, disposable databases, tests and browser previews. No aiserver connection or separate host exception is required. Preserve existing local changes and use isolated development resources.

**Other sessions.** Use an isolated non-production checkout and development resources on `aiserver` unless the cloud exception below applies. Verify the target hostname before running remote commands. GitHub may be used for source control, review and configured hosted CI workflows.

**Special notice for Antigravity cloud agents:** Owner-authorized Antigravity cloud agents executing inside their isolated cloud VM / cloud workspace are explicitly allowed to perform ChessCoachPal development, review, builds, tests and disposable database verification directly in that cloud environment and on GitHub without using `aiserver`. All other standing rules still apply without exception: never use the owner's Mac or any personal computer, and keep all work strictly separate from live Coolify services, production volumes, credentials and databases.

Outside the owner's local Mac Codex sessions, never use personal computers for development or as a fallback. If an authorized host is unavailable, report the specific blocker. Remote Desktop Commander remains test-only. Local Mac development uses native local tools.

Keep development separate from live Coolify services, production volumes, credentials and databases. Do not change the running deployment until the required release and cutover checks pass.

ChessCoachPal is **MCP/Plugin-first**; the website is a secondary viewer/editor and trusted sensitive-credential/approval surface. The current student, teaching, financial and material domain model MUST be shared by both interfaces. Follow [ADR-0003](docs/adr/0003-mcp-website-business-parity.md) and [ADR-0007](docs/adr/0007-mcp-supabase-contract-and-release-evidence.md).

**Schema frozen (ADR-0019, 2026-11-22):** [consolidated final schema and Freemium OpenSpec](openspec/changes/archive/2026-11-21-consolidate-final-preproduction-saas-schema/proposal.md) completed the planned preproduction SQL, TypeScript, access and regression work. [The checked-in lock](scripts/schema-freeze-lock.json) protects the canonical baseline and manifest; unexpected schema needs must follow ADR-0019 change control. The older 2026-11-19 schema freeze was superseded *without being completed*. Downstream active proposals own functionality only; do not independently add DDL. See [the historical source crosswalk](docs/FINAL_SCHEMA_REQUIREMENTS_CROSSWALK_2026-11-21.md) and [planned acceptance matrix](docs/FINAL_SCHEMA_ACCEPTANCE_MATRIX_2026-11-21.md). No separate production cutover is authorized.

**Read before working on any MCP, Supabase, student, report or release change:**
- [Accepted architecture and active OpenSpec proposals](openspec/changes/README.md) — product decisions are accepted, implementation is pending; follow dependencies and deferrals.
- [MCP and Supabase failure-mode playbook](docs/MCP_SUPABASE_RELIABILITY_PLAYBOOK.md) — portable investigation, correct/incorrect patterns, security advisors, CI acceptance.
- [Pre-v1 schema policy](docs/adr/0001-pre1-breaking-changes.md) and [single-final-cutover and no-compatibility policy](docs/adr/0017-pre-v1-single-final-cutover-no-compatibility.md) — keep one canonical baseline; do not alter it through normal changes after freeze. Do not incrementally upgrade the real pre-v1 deployment per feature or ship backward-compatibility adapters. At final acceptance use either one approved source-to-target data transformation or a clean baseline plus verified export/reimport. A real reset requires separate target-specific operator approval and tested backup/recovery.
- [Final-cutover operator runbook](docs/SCHEMA_TRANSITION_RUNBOOK.md) — distinguish historical synthetic migration fixtures from the one future approved live cutover; never infer production authorization from passing CI.
- [Live MCP contracts](docs/AI_CONNECTORS.md) and [parity registry](scripts/mcp-website-parity.json) — code/tool catalogue, not old proposal tables.
- [OpenSpec parity requirements](openspec/specs/teacher-mcp-parity/spec.md) and [security requirements](openspec/specs/chess-only-security/spec.md).

**Implementation rules:**
1. Use the SAME canonical root-object typed input schema and owner-scoped service for website and MCP; test exact tool name, `tools/list`, dispatcher forwarding of EVERY field, persistence, independent read-back and replay. A connector tool count is not client discoverability.
2. Preserve OAuth scopes, tenant RLS and safe `SECURITY DEFINER` grants. Do not expose raw SQL, service secrets, family credentials or private child data via a model.
3. Model the domain precisely: name+alias may identify one learner but must not double-count a roster; skill grades and strength differ from platform rating snapshots; dated history and voided evidence must remain auditable; date/timezone and note replacement must be explicit.
4. Add the same-PR [MCP parity registry](scripts/mcp-website-parity.json) delta and real authenticated browser↔delegated MCP E2E for all changed teacher UI/API business operations.
5. Prove the final fresh-install baseline and candidate **single final cutover or clean reimport** on an isolated restored copy, RLS permissions, CI/typecheck, strict parity, E2E, security, Compose and backup/restore. **Never merge or deploy with red required checks**; verify merged SHA and deployment readiness. No intermediate real-database migrations or legacy compatibility layers.
6. Document any true client-side acceptance separately: tested Claude Desktop does not certify ChatGPT; actual-client ToolSearch differs from the MCP tool registry.

Final pre-v1 acceptance MUST run `npm run pre1:final-cutover:audit` with zero violations, **in addition** to ordinary schema/parity checks. CI runs this source audit and the strict final schema inventory on the checkout. Passing these checks does not replace independent database comparison, behavioral acceptance, or operator cutover evidence. Do not weaken or skip the gate to archive an OpenSpec.

## aiserver — persistent deployment and recovery access

For authorized ChessCoachPal server work, reuse the existing root-owned credential
files on **aiserver**. Never request credentials again merely because an agent
or conversation has changed.

| Purpose | Canonical server path |
| --- | --- |
| Coolify administrative setup and repair | `/etc/chesscoachpal-secrets/coolify-setup.token` |
| Private Cloudflare R2 backup access | `/etc/chesscoachpal-secrets/r2.env` |

The directory must be root-owned mode 0700; both files must be root-owned
regular files mode 0600. Verify existence, permissions and authorized API
access without exposing values. The R2 file contains AWS_ACCESS_KEY_ID,
AWS_SECRET_ACCESS_KEY, R2_ENDPOINT and R2_BUCKET; the expected bucket is
chesscoachpal-backups. Use a supported S3 client directly on the server,
not model messages or GitHub as a backup transfer path.

Use the Coolify setup credential only for explicit administrative
provisioning and repair of ChessCoachPal resources. Do not use its broader
permissions for ordinary release automation; keep the restricted release
identity and component allowlist described in ADR-0039 and the deployment
runbook. Never touch other projects just because a credential permits it.
Never copy credential values into source, CI, documentation, logs, chat,
container images or public URLs. On expiry or authentication failure, report
the precise failed permission and request rotation only if necessary.
Keep recovery encryption keys independently recoverable; bucket access alone
does not establish recoverability. Do not weaken existing cutover gates.

Keep upstream MIT attribution and obey current ChessCoachPal proprietary licensing; see [legal notices](THIRD_PARTY_NOTICES.md).

## Mandatory keyboard-first UI contract
Every new or modified UI must follow [ADR-0041](docs/adr/0041-keyboard-first-workspace-navigation.md). Keyboard-only and assistive-technology navigation are release requirements; preserve focus origins, test real sequential and arrow navigation, and never equate mouse or screenshot tests with accessibility acceptance.

## Mandatory visual economy

Maintain the [canonical UI route inventory](docs/UI_ROUTE_INVENTORY.md) and its machine-readable source `docs/UI_ROUTE_INVENTORY.json` for every page and user-facing state. New or removed app/page.tsx routes require the matching inventory update; `node scripts/ui-route-inventory.mjs --write` regenerates the human-readable table, and CI checks coverage. A shared shell or CSS change is **partial**, not complete redesign or verification. Only mark VERIFIED with exact route/state visual, functionality, responsive, locale/theme, keyboard and accessibility evidence (and explicit adjudication of real-device limits). Follow the [production design system](docs/PRODUCTION_DESIGN_SYSTEM.md) rather than creating a one-off component or new token set.
Use recognizable accessible icons for unambiguous compact actions (checkmark saves, X cancels/closes, pencil edits); do not repeat their labels visibly. Localized accessible names and tooltips, keyboard operation and visible focus are mandatory. Keep essential input labels, meaningful records, errors and risky-action confirmation language. Read-only lesson/material inspection expands inline; editing controls appear only on demand. Apply across every redesigned screen, with no icon-only ambiguity.

Reserve stable scrollbar gutters at the page and independent vertical scroll containers. Tab changes, filtering, and inline expansion must not change the width or horizontal position of persistent navigation, headers, or metric instruments. Verify short-to-long-to-short content with classic (space-consuming) scrollbars, not only overlay scrollbars.

Compact self-explanatory editors must not render a visible dialog title bar, redundant heading, or header divider. Keep the dialog's localized semantic accessible title visually hidden; use the content's identity or recognizable icon and a corner close action. Preserve essential field labels and meaningful risk/error explanations. Prefer inline editing and anchored menus to modals.

Simple scalar, contact and note changes must edit the original widget in place, with explicit commit and cancel, rather than open a new overlay. Preserve its unit/currency, distinguish unknown from zero, and keep focus on the invoking control after save/cancel. Complex multi-record, risky or externally consequential transitions retain required review.

Read-to-edit transitions must preserve the original content position, typography, line wrapping and surface dimensions when the value is unchanged. Journal notes (including material-specific notes) must use one shared in-place editing treatment, not an inset form or a second copy of the note.
