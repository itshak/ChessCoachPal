# Design: mixed-mode attendance and financial contract reconciliation

**Status:** Candidate logical design for review. Exact physical DDL remains blocked on post-freeze approval and full inventory.

## 1. Domain boundaries

Keep these facts separate:

| Domain | Canonical fact | Must not be confused with |
| --- | --- | --- |
| Coach compensation | Expected/approved amount the workplace or payer owes the coach | Student attendance, invoice receipt, cash received |
| Student payment arrangement | Agreed basis on which a student/payer is charged | Payment method |
| Payment transaction | Money actually received and its source/method | Expected earnings or a credit balance |
| Credit package | Purchased entitlement and its terms | Cash held or coach earnings already earned |
| Credit redemption | Application of a specified amount of entitlement to one participant in one lesson | An ordinary unpaid invoice |
| Lesson occurrence | One instructor teaching event and its total duration | Number of students or their separate attendance channels |
| Participant attendance | One student's status, channel and attended duration | Session's overall venue or instructor duration |

## 2. Mixed delivery and attendance

### Session-level fields

The session may have a default `delivery_mode`:
- `in_person`
- `video`
- `telephone`
- `hybrid`
- `other`
- `unspecified`

The existing session `location` remains the occurrence's location/context snapshot. It must not be repurposed to encode each student's channel. A hybrid session can have a physical venue and a video/telephone option simultaneously.

### Participant-level fields

Each frozen participant attendance row records:
- existing attendance `status` (present, late, absent, excused and any already-supported status);
- nullable `delivery_mode` for actual attendance (`in_person`, `video`, `telephone`, `other`);
- optional provider label for video/telephone only when explicitly supplied (e.g. Zoom, Teams, phone);
- optional actual attended minutes, bounded by the lesson's verified elapsed duration;
- optional participant-specific location note only where the actual location differs and is intentionally recorded.

Rules:
- An absent or excused participant has no actual delivery mode and zero attended minutes.
- Present/late participants require a delivery mode when the lesson is closed; a draft may remain incomplete.
- A session's default mode is a prefill, never proof of actual attendance channel.
- Changing the participant channel does not change the student's permanent profile or future lesson defaults.
- The frozen roster and actual attendance are distinct; scheduled participants are not automatically present.
- A group of five may record two in person, one video, one telephone and one absent without creating five lesson occurrences.
- Participant-specific attended minutes do not multiply coach duration. Coach hourly earnings use the one canonical session's verified instructor duration.

## 3. Location defaults and historical snapshots

Resolve a suggested lesson location using this precedence:
1. explicit location on the lesson occurrence;
2. group-specific default for a group session;
3. student-specific default for an individual lesson;
4. workplace default;
5. unspecified.

Where a group includes participants with different actual channels or locations, preserve the session venue and each participant's actual attendance context separately. The effective location and delivery values used for a completed occurrence are snapshots. Later edits to workplace, group or student defaults must not rewrite completed lessons.

Candidate location kinds: named venue/address, online meeting, telephone, student's home, coach's home, other/custom, unspecified. Store only the minimum location/meeting data required for the teacher workflow; do not expose private meeting URLs or addresses to other participants by default. Exact normalized physical location structure and privacy classification must be finalized during the schema inventory.

## 4. Compensation and payment arrangements

Reuse `compensation_agreements` and the canonical financial ledger. Verify current fields and code before proposing a physical change.

Required behavior:
- Agreement scopes can resolve from workplace default to group/student-specific agreement to exact-session override, with a deterministic documented precedence and effective dates.
- Existing models remain `hourly`, `per_session`, `per_student` and `fixed_period` unless inventory demonstrates an approved missing requirement.
- `fixed_period` salary is recorded once for the complete salary period (currently documented as a full calendar month); do not allocate or invent per-lesson salary amounts.
- Hybrid base-plus-extra arrangements must be represented as explicitly itemized agreement components or another reviewed normalized design; do not encode executable formulas in arbitrary JSON. If not already supported, include this in the single schema amendment.
- Payment arrangement (per lesson, prepaid package, monthly/term/course fee, free/scholarship/custom) is distinct from payment method (cash, bank transfer, card, Bit/PayBox or other).
- Each agreement and posted obligation carries currency. Mixed-currency totals are never added without an explicit conversion source/rate and reporting policy.
- No expected amount becomes received money without an explicit payment record.

## 5. Credit packages and no-double-charge

Reuse `credit_packages`, `credit_redemptions` and `credit_adjustment_events`; no parallel balance table.

The final package contract must represent:
- credit quantity and unit semantics (lesson, group seat, duration block or monetary credit);
- price, currency, funded/partially funded/unpaid state and explicit payment linkage;
- eligible workplace/group/student and lesson types;
- effective/expiry dates and cancellation/late-cancellation policy;
- deduction amount/rule for the actual session type and participant;
- append-only redemption, adjustment, refund/reversal and transfer evidence.

A group session may consume one credit per eligible attending participant, while a collectively paid workplace agreement may create one coach earning instead. A lesson paid by a credit redemption must not also create a duplicate outstanding participant charge for the same service. A package purchase receipt is not automatically recognized as all coach earnings at purchase time.

Archived learners may retain unused credits on hold under the existing temporal lifecycle rules; they cannot redeem until explicitly reactivated and eligible. Refund, transfer, forfeiture and expiry are separate audited operations, never silent balance edits.

## 6. Canonical schema amendment boundary

All new persisted fields/tables/constraints/indexes/RLS/grants/types/backup-manifest entries required by §§2–5 must be designed and applied together in the single canonical fresh-install baseline. No feature migration, compatibility view, shadow table or dual writer.

Before any DDL:
- inspect actual canonical SQL and lock from the exact base commit;
- cross-reference existing fields, triggers, constraints, RPCs, service contracts and all active OpenSpec proposals;
- classify each candidate requirement as already supported, missing-but-derivable, or truly requiring new persisted state;
- prefer no new column when the required fact is already durably and unambiguously represented;
- record every new field's owner, nullability, allowed values, temporal semantics, write path, RLS, indexes, backup behavior and deletion/erasure behavior.

## 7. Test ordering and schema freeze

Do not run the full test suite against an incomplete schema candidate. First construct the entire candidate baseline and types, then run:
- fresh PostgreSQL bootstrap and schema inventory/manifest checks;
- RLS, tenant FK, grants, SECURITY DEFINER, default ACL and direct-RPC bypass tests;
- concurrent/idempotent attendance, compensation, payment and credit operations;
- schema/type/unit/integration/browser/MCP parity;
- clean Compose boot, backup/export/import and independent restore on synthetic data;
- strict security, lint, typecheck and full project tests.

After schema tests pass, implement services/UI/MCP and run all relevant suites again. Freeze the exact accepted baseline with an independently reviewed checksum/lock. Schema freeze is a source control gate, not permission to wipe or migrate a live database.

## 8. Compatibility and cutover

No backward compatibility is required for unsupported pre-v1 contracts. Remove obsolete models/routes only when their replacements have passed parity/security acceptance. Do not remove unrelated supported functionality or third-party notices.

A clean rebuild/reimport is an accepted pre-v1 cutover option under ADR-0017, but requires a separate target-specific approval, verified off-host backup, successful restore rehearsal, Auth/Storage/portal/finance reconciliation and explicit retain/discard manifest. The existing invite-only beta is a real deployed environment; "not GA" does not mean it contains no data. No database reset is authorized by this design document.
