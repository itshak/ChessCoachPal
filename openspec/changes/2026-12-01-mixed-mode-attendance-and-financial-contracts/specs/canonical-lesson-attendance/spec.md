## MODIFIED Requirements

### Requirement: Independent attendance and lifecycle
The system SHALL represent unmarked, present, late, absent, excused, student-cancelled and teacher-cancelled per participant, preserve cancellation notice and initiator and recorded policy evidence, and SHALL NOT conflate session completion with attendance. Actual delivery mode and optional attended duration SHALL be independent from attendance status and session planned/actual instructor time. Unknown observed information SHALL be represented honestly. An absent, excused or cancelled participant SHALL have no actual delivery channel and zero attended minutes; an unmarked participant has no attendance decision.

#### Scenario: Mixed group attendance
- **WHEN** a group session is completed with one present, one late and one absent student
- **THEN** the session is completed once, each student retains their distinct status and actual channel where known, and billing policies apply independently.

#### Scenario: Contact cancellation
- **WHEN** an explicitly authorized contact cancels one participant with an explicit notice timestamp
- **THEN** the authorized transaction records the single notice and policy outcome, does not delete the session, and retries do not duplicate cancellation messages.

#### Scenario: Mixed channels within one lesson
- **WHEN** students attend the same group session in person, by video and by telephone
- **THEN** one actual lesson and one instructor duration are recorded and the participant channels and attended minutes remain distinct.

### Requirement: Preserve professional evidence
Invoice documents and linked canonical obligations, prepaid credit events, authorized contact communications, learning materials, reports and historical corrections SHALL reference the canonical occurrence and, where student-specific, participant; a recurring edit SHALL NOT silently alter protected historical evidence. Location, actual duration, attendance channel, applied rate/coverage and cancellation evidence SHALL retain historical provenance. Financially meaningful correction SHALL require audited reversal/reapproval rather than rewriting posted records.

#### Scenario: Reschedule invoiced occurrence
- **WHEN** a recurring slot changes after an occurrence was invoiced
- **THEN** the invoiced occurrence remains auditable with its financial references and is not overwritten or deleted.
