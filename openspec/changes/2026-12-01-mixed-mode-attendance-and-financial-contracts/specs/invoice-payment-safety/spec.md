## MODIFIED Requirements

### Requirement: Draft manual payments SHALL preserve privacy and money
A teacher SHALL be able to record real-world manual partial or full payments on an existing saved invoice while it is still draft, through the same confirmed teacher-scoped services used by website and authenticated MCP. The payment SHALL be a canonical received payment and allocation to the linked obligation(s), never a second independent invoice-payment ledger. The operation SHALL never email or reveal the invoice to a contact. The teacher's visible edits SHALL be saved before accepting a payment; an unsuccessful save SHALL prevent recording funds.

#### Scenario: Partial draft payment and stable replay
- **WHEN** the teacher records partial payment on a saved draft
- **THEN** the invoice remains draft and private, and both surfaces show the same canonical payment receipt, remaining balance, owner and idempotent replay.

#### Scenario: Settling an unsent draft
- **WHEN** the invoice balance is paid in full without sending
- **THEN** it may be marked paid, but recipient visibility still requires a separately recorded sent timestamp and authorized resource scope.

### Requirement: Invoice money SHALL have transaction-level accounting guards
The canonical writer SHALL serialize owner-scoped invoice/document, linked obligation, allocation and receipt changes and prevent the draft subtotal from being edited or regenerated below net recorded payments. A draft/void with existing funds or prepaid packages SHALL NOT be silently deleted. Manual payment correction SHALL use immutable allocation/payment/obligation reversals rather than physical deletion, preserve historical sent state, reject unverified provider refund, and prevent used prepaid-credit loss.

#### Scenario: Paid-floor and correction
- **WHEN** an edit, regeneration or direct SQL write reduces a draft below net funds received
- **THEN** the whole operation SHALL be rejected with original invoice and ledger unchanged.
- **AND WHEN** a mistaken manual payment is corrected through authorized reversals
- **THEN** the invoice SHALL reopen as draft if never sent, or sent if it was sent, without erasing original receipt evidence.

### Requirement: Sending SHALL reconcile an exact paid balance
The shared send path SHALL verify the current document revision and canonical net allocated balance under database locks before claiming a draft for delivery. It SHALL not email a stale PDF or issue an incorrect Stripe Checkout. PDF, preview and delivery content SHALL present correct total, already paid and balance due; independently verified provider events SHALL enter the same monetary authority without duplicate receipts.

#### Scenario: Send versus concurrent payment
- **WHEN** a payment is recorded after the invoice preview was assembled
- **THEN** the send claim SHALL fail without mailing the stale balance; a successful partial-invoice send SHALL offer payment of only the outstanding amount.
