# Lesson delivery, participant attendance and financial semantics

## Requirements

### Requirement: One canonical occurrence supports mixed participant delivery modes

The system SHALL represent one canonical teaching session with a session-level default delivery mode and an independently recorded actual delivery mode for each participant.

#### Scenario: Mixed in-person, video, telephone and absent participants

- **WHEN** a group lesson has two students attending at the venue, one on Zoom, one by telephone and one absent
- **THEN** the system SHALL store one teaching session, one instructor duration and five frozen participants
- **AND** SHALL store each participant's actual attendance status and channel independently
- **AND** SHALL NOT create duplicate sessions or multiply instructor duration by participant count.

#### Scenario: Participant channel differs from session default

- **WHEN** a session default is video but one participant attends in person and another by telephone
- **THEN** each participant's actual channel SHALL override the default without changing their permanent student profile or future sessions.

### Requirement: Attendance status and channel remain distinct

The system SHALL distinguish attendance status from delivery mode.

#### Scenario: Absent participant

- **WHEN** a participant is marked absent or excused
- **THEN** the participant SHALL have no actual delivery mode and zero attended minutes.

#### Scenario: Late arrival or early departure

- **WHEN** a participant arrives late or leaves before the instructor ends the session
- **THEN** the participant's actual attended duration SHALL be recorded independently from the full instructor duration
- **AND** financial rules SHALL use the agreed billability policy rather than infer a charge or earning from raw attendance alone.

### Requirement: Historical location and delivery context are immutable snapshots

The system SHALL resolve optional location defaults from lesson override, group/student default and workplace default, then snapshot the effective context on the occurrence.

#### Scenario: Default location changes after a completed lesson

- **WHEN** a workplace, group or student default location changes
- **THEN** completed lesson location and participant delivery records SHALL remain unchanged.

#### Scenario: Mixed attendance at one venue

- **WHEN** some group participants attend at the physical venue and others remotely
- **THEN** the session venue and participant-specific actual delivery channel SHALL remain separately queryable.

### Requirement: Coach compensation and student payment are separate domains

The system SHALL preserve the distinction between coach earnings, participant charges, received money, package funding and credit redemptions.

#### Scenario: Fixed monthly salary

- **WHEN** a coach has a fixed monthly workplace salary
- **THEN** the salary SHALL be represented once for its agreed period
- **AND** SHALL NOT be fabricated as a separate per-lesson earning or payment receipt.

#### Scenario: Group coach earning

- **WHEN** an hourly or per-session coach agreement applies to a group lesson
- **THEN** the earning SHALL be calculated once from the canonical session and agreement
- **AND** SHALL NOT be multiplied by participant count unless the agreement explicitly uses per-student compensation.

#### Scenario: Student-specific payment arrangement

- **WHEN** a student has an individual billing arrangement or package
- **THEN** it SHALL be resolved independently from the workplace's coach compensation agreement and actual payment method.

### Requirement: Credits are an auditable entitlement ledger

The system SHALL represent package purchase/funding, redemption, adjustment, refund and transfer as distinct auditable events with idempotent writes.

#### Scenario: One credit per participant in a group lesson

- **WHEN** a package is configured for group-seat credits and three eligible students attend
- **THEN** the system SHALL redeem the configured number of credits for each eligible participant
- **AND** SHALL preserve one canonical teaching session.

#### Scenario: Credit-funded lesson

- **WHEN** a participant's charge is fully covered by a valid credit redemption
- **THEN** the same service SHALL NOT also create a duplicate unpaid participant charge.

#### Scenario: Package purchase versus coach earnings

- **WHEN** a student prepays for a package
- **THEN** the system SHALL record the actual receipt and funded entitlement separately
- **AND** SHALL NOT automatically recognize the entire package price as earned coach compensation.

### Requirement: Website and MCP parity

The system SHALL expose every supported teacher-owned field and operation through the same authenticated domain services to the website and MCP.

#### Scenario: Exact parity for mixed-mode attendance

- **WHEN** a teacher records or corrects a participant's attendance channel through either client
- **THEN** both clients SHALL persist and read back the same canonical fields, revision, audit history and idempotent result
- **AND** tenant authorization SHALL be enforced by the backend rather than client or tool visibility.
