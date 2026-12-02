## ADDED Requirements

### Requirement: Typed optional teaching context and actual occurrence snapshots
The system SHALL resolve independent optional location, delivery and duration defaults from explicit occurrence, recurrence, applicable group or student/context, workplace, then unspecified, with explicit inherit versus clear semantics. It SHALL distinguish planned and actual instructor time/location/delivery and retain observed/unknown provenance on the canonical session.

#### Scenario: Defaults change after teaching
- **WHEN** a workplace, group or student default is changed after a lesson was recorded
- **THEN** completed occurrence context and original attribution SHALL remain unchanged and an explicit correction SHALL be revisioned and audited.

#### Scenario: Private and group recurrence
- **WHEN** one private series and one group series are created with different defaults
- **THEN** each occurrence SHALL use its canonical series and civil-date identity, one frozen roster and one instructor duration; changing future slots SHALL NOT rewrite past occurrences.

#### Scenario: Missing information
- **WHEN** a teacher records a lesson without knowing its venue or exact actual duration
- **THEN** ordinary capture SHALL remain available, the missing value SHALL be represented as unknown, and duration-dependent financial posting SHALL require confirmation.

### Requirement: Independent mixed-mode participant attendance
The system SHALL preserve existing per-participant attendance decisions and separately record actual in-person, video, telephone, other, mixed or unknown delivery mode and optional actual attended minutes. A default SHALL NOT constitute evidence.

#### Scenario: Hybrid group
- **WHEN** two students attend in person, one by video, one by telephone and one is absent
- **THEN** exactly one occurrence, one instructor duration and five frozen participant decisions SHALL persist.
- **AND** each actual channel SHALL be independently readable; absence SHALL have no channel and zero attended minutes.

#### Scenario: Partial attendance or cancellation
- **WHEN** a learner arrives late, leaves early, or cancels
- **THEN** actual attendance minutes/status and cancellation evidence SHALL be recorded independently of instructor time and billability; impossible combinations SHALL be rejected.

### Requirement: Effective and independent coaching and payment terms
The system SHALL support effective-dated workplace, group, private student/series and exact occurrence compensation with deterministic role-specific precedence, including hourly, per-session, per-eligible-student, fixed period, explicit hybrid, revenue share and unpaid terms. Student payment arrangement and payer SHALL be resolved separately from coach compensation and actual payment method.

#### Scenario: Salary and extras
- **WHEN** a coach has a monthly salary and explicitly agreed hourly extras
- **THEN** the salary SHALL post once for its approved period and qualifying extras SHALL be evaluated once per canonical occurrence; ordinary salary lessons SHALL NOT be multiplied or automatically billed to pupils.

#### Scenario: Group or student override
- **WHEN** an exact or qualifying group/private agreement overrides a workplace default
- **THEN** the selected agreement revision and calculation basis SHALL be snapshotted; ambiguous or missing terms SHALL block financial posting, not lesson capture.

#### Scenario: Revenue share or waiver
- **WHEN** a percentage contract lacks a verified revenue basis or a learner has an explicit waived arrangement
- **THEN** the first SHALL require review without posting and the second SHALL not create a debt; neither SHALL fabricate received money.

#### Scenario: Period and course payment
- **WHEN** a payer owes a fixed monthly or course fee covering multiple lessons
- **THEN** exactly one approved obligation for the defined period/scope SHALL represent that fee and included lessons SHALL NOT generate duplicate charges.

### Requirement: One monetary authority and no duplicate receivable
The system SHALL use canonical obligations, receipts, allocations and reversals as sole monetary authority. Invoice documents SHALL reference that authority and SHALL NOT create a second charge or receipt. Expected earnings, approved obligations, paid allocations, received money and prepaid entitlement SHALL remain distinguishable.

#### Scenario: Private student pays the coach
- **WHEN** a participant's approved lesson charge is also the coach's earning for that same service
- **THEN** one receivable and one received payment SHALL be counted, not two financial obligations or duplicated income.

#### Scenario: Concurrent invoice and native approval
- **WHEN** invoice generation and native approval attempt to charge the same participant service concurrently
- **THEN** a single logical obligation or valid coverage decision SHALL win and the other request SHALL return replay or conflict without duplicate money.

#### Scenario: Currency and manual receipt
- **WHEN** the coach records bank transfer, cash, card or wallet money in a currency
- **THEN** the exact confirmed receipt and method SHALL be recorded once; allocations SHALL require matching currency and counterparty and reports SHALL NOT sum incompatible currencies.

### Requirement: Auditable flexible prepaid entitlement
The system SHALL distinguish package funding from available units and represent lesson-count, group-seat, duration-block and monetary-credit quantities with explicit scope, unit, deduction and expiry terms. It SHALL record redemption, return, grant, forfeiture, transfer and refund as auditable idempotent events.

#### Scenario: Sent but unpaid package
- **WHEN** a package purchase document is issued but its required payment is missing or partial
- **THEN** funding and pending entitlement SHALL be visible independently and the package SHALL NOT silently become redeemable.

#### Scenario: Several eligible packages
- **WHEN** a learner has multiple eligible packages
- **THEN** the system SHALL resolve a teacher-selected package or explicitly saved selection policy and show exact deduction/remaining balance before approved spending.

#### Scenario: Fully or partially credit-funded lesson
- **WHEN** a valid entitlement covers a participant's whole service or an explicitly approved monetary portion
- **THEN** full coverage SHALL create no duplicate debt, or partial coverage SHALL create at most one exact residual charge, atomically linked to the redemption.
- **AND** a separately owed workplace coach earning SHALL not be erased solely due to a learner credit.

#### Scenario: Return, refund and archival
- **WHEN** a redemption is returned, a refund is recorded or a learner is archived
- **THEN** original redemption and funding evidence SHALL be retained, the balance SHALL derive from signed ledger events, refunds SHALL reference the same package's actual funding and cannot exceed eligible remaining value, and archival SHALL hold credits without first redemption, refund or forfeiture by inference.

### Requirement: Shared authorized transactions and historical privacy
The system SHALL use one typed shared website/MCP domain path with tenant authorization, exact revision, confirmation for consequential actions, idempotency, bounded inputs and independent readback. It SHALL preserve private addresses, meeting links, financial details, protected history and consent.

#### Scenario: Stale correction or foreign reference
- **WHEN** two clients race to correct financially settled attendance or a foreign package/location/payer is referenced
- **THEN** authorization and current revision/coverage SHALL be checked in the same transaction, invalid writes SHALL leave all records unchanged, and a finance-affecting correction SHALL require reviewed reversal/reapproval.

### Requirement: Complete schema before implementation and reviewed freeze
The system SHALL use one reviewed fresh-install schema successor containing every approved persisted requirement, no backward compatibility or competing migration, with schema-dependent tests only after the complete candidate is assembled. Feature implementation SHALL target that candidate and freeze activation SHALL follow ADR-0019/0020.

#### Scenario: A later physical gap is discovered
- **WHEN** a feature implementation discovers a missing persisted requirement before acceptance
- **THEN** work SHALL return to the sole coordinated schema review and repeat full candidate verification rather than adding a separate migration.

#### Scenario: Deployed beta rebuild
- **WHEN** an operator elects to discard pre-GA development data and rebuild
- **THEN** the clean target SHALL be separately authorized, independently backed up/restored and verified before cutover; source acceptance SHALL NOT imply live deletion authority.
