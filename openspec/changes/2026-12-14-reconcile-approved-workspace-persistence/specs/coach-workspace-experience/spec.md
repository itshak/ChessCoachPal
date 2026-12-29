## ADDED Requirements

### Requirement: Approved coaching workflows use canonical durable records
The system SHALL use a single teacher-owned authority for each student, lesson, material and financial event and SHALL expose equivalent authenticated web and MCP behavior. New durable concepts SHALL be introduced only through approved exact schema change control.

#### Scenario: Student journal reflects source changes
- **WHEN** a coach appends a private note or replaces training goals or records lesson, material or skill evidence
- **THEN** the journal SHALL present independently dated private notes and source-referenced observations with exact record links and no duplicate evidence
- **AND** private notes SHALL not be shared without explicit authorized publication.

#### Scenario: Elapsed lesson is not completed
- **WHEN** a scheduled lesson's end has passed
- **THEN** the system SHALL surface awaiting-recording status until explicit completion or cancellation
- **AND** guided and direct recording SHALL require reviewed attendance for the frozen roster, preserve prior decisions and permit optional notes
- **AND** stale or failed completion SHALL not create duplicate financial consequences.

#### Scenario: Preparation follows the relationship
- **WHEN** a coach records a next-lesson note
- **THEN** the note SHALL appear for the next eligible matching group or individual relationship and remain pending through cancellation or rescheduling
- **AND** acknowledgement SHALL reference the exact source revision without altering historical evidence.

#### Scenario: Organize materials without duplicate records
- **WHEN** a coach creates a material or places it in several collections
- **THEN** the system SHALL preserve one material identity, optional classification and searchable uncategorized materials
- **AND** membership removal SHALL not remove the material or its evidence.

#### Scenario: Missing persistence requires review
- **WHEN** a required UI behavior cannot be represented safely by existing contracts
- **THEN** the implementation SHALL document the minimal schema delta and receive explicit exact-successor approval before changing the frozen baseline
- **AND** no synthetic value SHALL be represented as persisted production evidence.

### Requirement: One occurrence can have independently selected participants
The system SHALL schedule and record one teaching occurrence with a unique frozen roster independently of permanent group membership; the website and MCP SHALL use the same owner-scoped review and confirmed write semantics.

#### Scenario: A regular group has one guest
- **WHEN** a teacher selects a named group, reviews its dated members and adds an eligible nonmember for one occurrence
- **THEN** retain the group/series context and the original-date member pins, preserve one distinct guest participant without a group membership pin, and retain one common scheduled duration
- **AND** do not alter any permanent membership or future occurrence, infer attendance or post a charge.

#### Scenario: Selected independent learners meet together
- **WHEN** a teacher selects multiple eligible learners without a class
- **THEN** create exactly one ad hoc lesson without a fabricated group, with independently observable attendance and progress for every participant.

#### Scenario: Reviewed roster changes before confirmation
- **WHEN** a roster preview becomes stale, a learner is not owned or eligible, or a duplicate/invalid participant is supplied
- **THEN** fail without partial changes, explain review requirements and require confirmation against current evidence.

#### Scenario: Financial treatment of guests
- **WHEN** a group lesson includes a guest
- **THEN** no group-only liability, package, credit or collective-payer terms are applied implicitly to that guest, and instructor time is counted only once
- **AND** unresolved guest or group per-attendee terms SHALL block affected financial posting until explicitly reviewed, preserving teaching and attendance evidence.

#### Scenario: Edit or restore an occurrence
- **WHEN** the coach edits one occurrence or corrects historical evidence
- **THEN** preserve existing revision, attendance, evidence and financial posting safeguards, accurately preserve provenance during independent restore, and leave other occurrences and memberships unchanged.

#### Scenario: Combine existing compatible unstarted appointments
- **WHEN** a teacher reviews two or more owned compatible scheduled bookings, an anchor time and the resulting unique roster
- **THEN** atomically retain the named group anchor or create one independent shared occurrence, preserving other bookings as immutable superseded source records with an exact target link
- **AND** do not invent cancellations, attendance, notification, finance or transfer existing exact agreements; explicit existing domain evidence or incompatible contractual scope SHALL block consolidation for separate reconciliation
- **AND** effective schedule, feeds, portal, and report totals SHALL count one resulting lesson; authenticated history distinguishes superseded source bookings and links to the effective lesson.
