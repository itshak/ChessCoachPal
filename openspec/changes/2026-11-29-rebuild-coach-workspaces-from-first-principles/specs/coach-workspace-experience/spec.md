## ADDED Requirements

### Requirement: Every user-facing screen SHALL have an intentional workflow-first design
The product SHALL maintain a reviewed inventory of all user-facing routes and their nested states, define each screen's primary decision, visible information, conditional information, secondary actions and focused editors, and implement the agent-reviewed design with actual production components. It SHALL preserve essential information, accessible discovery and supported domain capabilities while eliminating redundant presentation and simultaneously displayed irrelevant forms.

#### Scenario: A coach opens an empty or populated student directory
- **WHEN** the teacher opens Students without choosing creation
- **THEN** the directory SHALL show a compact empty state or scannable roster, with Add student as an explicit action, not a permanently mounted creation form.
- **AND** selecting a learner SHALL present relevant identity, progress and lesson evidence in a readable inspector with contextual edit actions, not every legacy editor.

#### Scenario: The teacher opens Materials
- **WHEN** the teacher enters the Materials workspace
- **THEN** the default view SHALL present the canonical library and meaningful collection navigation, with selected material detail when applicable.
- **AND** provider connections, bulk changes, templates, imports, publication and evidence tools SHALL have discoverable purposeful destinations and SHALL NOT appear as a wall of simultaneously mounted forms.

#### Scenario: Home is quiet or busy
- **WHEN** the coach has no lessons today, a future next lesson, or many upcoming lessons
- **THEN** Home SHALL adapt to the actual next lesson, agenda and actionable exceptions, and quiet reviews SHALL remain accessible without dominating the main reading surface.
- **AND** unavailable or stale evidence SHALL NOT be presented as zero or empty.

### Requirement: The application shell SHALL communicate workplace context prominently
The shared teacher shell SHALL render a prominent, readable, centered workplace selector in its own topbar region, separate from small trailing utility controls. It SHALL support the existing persisted scope contract, All Workplaces and authorized owned selections, safe pending/error/stale states and responsive reflow. It SHALL NOT conflate workplace selection with authorization, group identity or rewriting historical attribution.

#### Scenario: Desktop and mobile workplace switching
- **WHEN** a teacher views the shell on desktop, tablet or phone, including long localized workplace names
- **THEN** the selected context SHALL remain readily legible and reachable with keyboard and touch, centered in the available workspace header where space permits, without overlap or clipping.
- **AND** switching SHALL reuse the existing authenticated context service, reflect the confirmed selection, preserve historical attribution and handle stale/error/draft states explicitly.

### Requirement: Record workspaces SHALL use adaptive read-first master detail
Record-oriented pages SHALL use a cohesive desktop navigation, master and contextual inspector composition, tablet master/detail and dedicated mobile detail. Selection SHALL preserve list/filter/scroll state and accessible navigation; a focused editor SHALL be explicitly invoked. Focused settings, legal, auth, analytical views and empty states SHALL use an intentional layout without a meaningless empty inspector.

#### Scenario: A record is selected and edited
- **WHEN** a coach selects a student, lesson, calendar item, material, contact, event, report or invoice
- **THEN** the record SHALL be readable in a domain-specific detail surface and the master context SHALL remain available or restorable.
- **AND** selecting, viewing or opening an editor SHALL NOT itself mutate business data; explicit reviewed operations SHALL retain their existing validation and confirmation.

### Requirement: Minimal presentation SHALL preserve evidence and business functionality
The UI SHALL prioritize essential coaching decisions, use progressive disclosure for infrequent controls, and preserve source, scope, relevant status, privacy, permission, stale/error and irreversible-impact information. Every relocated or retired presentation entry point SHALL have a documented operation disposition and reachable successor unless removal is separately approved. Existing shared domain services, MCP parity and frozen schema authority SHALL remain binding.

#### Scenario: A secondary operation is moved
- **WHEN** an existing import, bulk edit, provider connection, settings override, payment allocation or grant is removed from a default page
- **THEN** its supported operation SHALL remain discoverable through a labeled contextual action or focused destination and SHALL use equivalent authorization, typed validation, confirmations and receipts.
- **AND** signed browser and delegated MCP tests SHALL demonstrate unchanged persisted semantics without a schema or parity bypass.

### Requirement: Visual acceptance SHALL be independent of functional integration
The redesign SHALL NOT be declared complete based solely on merged code, component presence or functional CI. Each inventoried screen SHALL have an agent-reviewed page-specific design, actual production-build visual and interaction evidence on desktop, tablet and mobile, relevant localized/light/dark and state variants, and a recorded acceptance disposition. Unresolved agent-observed visual defects or missing screen evidence SHALL block deployment. Human review SHALL occur only on the deployed website; unresolved owner feedback or absent final owner acceptance SHALL block final redesign acceptance and archive, not an otherwise agent-verified deployment.

#### Scenario: Functional tests pass but a legacy screen remains
- **WHEN** automated business tests pass but a screen retains rejected legacy form walls, incorrect layout or an unverified design
- **THEN** the redesign SHALL remain incomplete and the page SHALL be corrected and reviewed before final visual acceptance.
- **AND** the evidence SHALL distinguish prototype, production-component preview, merged source, deployed build and actual user/client acceptance.

### Requirement: Autonomous execution with a mandatory schema decision exception
Agents SHALL complete all redesign batches, previews, implementation, evidence, technical verification and normal v0.2.2 deployment without intermediate human visual approval. The existing database SHALL remain frozen by default. When a genuine schema need is discovered, agents SHALL stop implementation, document the concrete workflow, alternatives, recommended change, rationale, security/data/MCP implications, migration/recovery and tests, and obtain explicit owner approval before schema-changing implementation. Approved changes SHALL follow ADR-0019/0020 and operator migration procedures. No waiver of security, business-action confirmations, parity, or technical release gates is implied.

#### Scenario: A required UI workflow needs unavailable persistent data
- **WHEN** existing canonical services and schema cannot support a required workflow correctly
- **THEN** the agent SHALL stop implementation and present the reason and alternatives for an explicit owner schema decision rather than silently omit functionality or fabricate data.
- **AND** the lock SHALL remain unchanged until the reviewed change-control process authorizes an exact successor.

#### Scenario: An agent completes a visual batch
- **WHEN** agent visual and technical verification passes for a batch
- **THEN** implementation SHALL continue without an owner review checkpoint; the owner SHALL review only the deployed website after all batches pass.
