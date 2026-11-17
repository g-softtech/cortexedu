# SchoolOS v2 — Finance Phase 2E: Saved-Card Fallback Design Correction & Final Owner-Approval Specification

**Document Reference:** `docs/FINANCE_PLATFORM_FEE_CHANNEL_VERIFICATION_REPORT.md`  
**Milestone:** Finance Commercial Architecture Finalization / Post-Stage 2 Acceptance Gate  
**Repository:** `C:\Users\gbemi\OneDrive\Desktop\schoolOS-v2`  
**Baseline Checkpoint:** `3b386f77faf872fd7e68bd3f1d4cc34b312dfb54` (`3b386f7`)  
**Parent Checkpoints:** `2c6757a` (Dual-Ledger Audit), `8b41238` (Initial Verification), `56a4193` (Stage 2 Security Hardening)  
**Branch:** `main`  
**Test Database:** `schoolos_v2_test` (81 tables, 39 applied migrations)  
**Frozen Baseline:** `schoolos_v2_dev` (strictly preserved at 21 tables)  

---

## 1. Executive Summary & Approved Commercial Policy

The agreed SchoolOS commercial policy governs the licensing of the SchoolOS operating platform to educational institutions:
- **Rate & Unit:** ₦1,000 per enrolled child per academic term.
- **Payer:** Borne strictly by the adopting school as operational software overhead; never billed to the parent, itemized on student fee schedules, or deducted from family stored-value wallets.
- **Applicability:** Assessed on every active enrolled student in the term, including full scholarship and sponsored students (zero exemptions).
- **Approved Primary Collection:** Recovered automatically from tuition collections at source via Paystack Split Payments or Monnify Multi-Split.
- **Approved Fallback Collection Direction:** Automatically charged against a reusable corporate debit card explicitly authorized and tokenized by the school during onboarding for the remaining outstanding balance.
- **Fallback Manual Remittance:** Termly platform fee statement (`PFS-`) remitted via corporate bank transfer if card charging is unavailable or exhausted.
- **Separation:** Kept strictly separate from payment provider processing charges and student tuition receivables.

---

## 2. Corrected Gateway / Card Reservation Architecture

### 2.1 The Immutability of Gateway Split Instructions
The previous draft proposed that if a gateway tuition payment webhook arrives while a card charge reservation is active, the system could "skip platform-fee recovery and send 100% to the school." 

**Correction & Technical Reality:**
In Paystack and Monnify, split instructions are **immutable once the transaction is initialized**:
1. When a parent opens a checkout modal, SchoolOS calls `POST https://api.paystack.co/transaction/initialize` or `POST /api/v1/merchant/transactions/init-transaction`.
2. The initialization payload binds the split instructions on the gateway's servers (`pstPayload.subaccount`, `pstPayload.transaction_charge = 100000`, `pstPayload.bearer = 'subaccount'`).
3. When the parent completes the payment, the gateway's clearing engine automatically executes the split. Paystack deposits ₦1,000 into SchoolOS's master account and settles the net tuition to the school subaccount.
4. When the webhook arrives at SchoolOS, the split has **already physically occurred at the banking level**. The backend cannot retroactively alter or cancel the split instruction.

Therefore, the system architecture must guarantee data integrity without assuming that an existing provider split can be dynamically redirected or cancelled at webhook time.

---

### 2.2 Concurrency Scenarios & Safe Interlocking Mechanics

To guarantee zero duplicate recovery across both channels, the system implements a **Two-Way Interlocking Lease Architecture**:

```
+----------------------------------------------------------------------------------------------------+
|                                    COLLECTION PHASING WINDOWS                                      |
+----------------------------------------------------------------------------------------------------+
|  Phase 1: Active Tuition Window (Weeks 1 - 4)                                                      |
|  - Online parent payments split-recover platform fees at source.                                   |
|  - Saved-card fallback engine is DORMANT during this window.                                       |
+----------------------------------------------------------------------------------------------------+
|  Phase 2: Fallback Reconciliation Checkpoint (Term Due Date at 23:59:59)                           |
|  - Central assessment ledger reconciles all confirmed split recoveries.                            |
|  - Identifies remaining unrecovered student liabilities.                                           |
+----------------------------------------------------------------------------------------------------+
|  Phase 3: Fallback Card Debit Execution (Post-Due Date)                                            |
|  - Active checkout sessions are inspected.                                                         |
|  - Outstanding fees are locked with atomic reservation leases.                                     |
|  - Saved card is charged for unreserved liabilities only.                                          |
+----------------------------------------------------------------------------------------------------+
```

#### Detailed Scenario Resolution Matrix

| # | Concurrency Scenario | Safe Interlocking Resolution Mechanism | Resulting Financial State |
| :-: | :--- | :--- | :--- |
| **A** | **Tuition checkout initialized BEFORE card reservation exists** | When parent initializes checkout, the assessment is assigned an active checkout lease (`activeCheckoutRef = PST-NNNN`, `activeCheckoutExpiresAt = NOW() + 2 hours`). When the card scheduler runs, it queries `outstandingAmount - activeCheckoutClaims`. It **cannot** include this student in the card debit amount while the checkout session is live. | Prevents card debit from charging a fee currently being paid online by a parent. |
| **B** | **Card debit reserved BEFORE tuition checkout initialized** | When the card scheduler initiates a debit, it sets `isReservedForCard = TRUE` and `cardReservationExpiresAt = NOW() + 1 hour`. If a parent opens a checkout during this hour, `payment-gateway.service.ts` detects the reservation and initializes the checkout with `recoverablePlatformFee = 0`. The gateway checkout is created with **0 platform fee deduction**, routing 100% of net tuition to the school. | Prevents gateway checkout from baking in a ₦1,000 split while a card charge is in flight. |
| **C** | **Gateway payment succeeds while card debit is pending** | If a parent pays on a pre-existing checkout while a card charge is in-flight: The gateway split deposits ₦1,000 to SchoolOS. In the webhook, `recoverPlatformFeeFromCollection` checks if card debit is pending. If card debit is still pending, the webhook marks the assessment as `RECOVERED_VIA_GATEWAY` and decrements `outstandingAmount` to ₦0. When the card debit response arrives: see Scenario E. | Gateway split takes precedence. |
| **D** | **Card debit succeeds while gateway payment is pending** | The card debit confirms first, marking the assessment `RECOVERED_VIA_CARD` (outstanding ₦0.00). When the late gateway webhook arrives, the split has already occurred at the bank. The webhook handler detects `outstandingAmount === 0`. The system routes the unexpected ₦1,000 to **Over-Recovery Suspense** (`GL 2065-PLATFORM Credit Liability` / `GL 1310 Prepaid Asset on School Books`). | The school is immediately credited with ₦1,000, automatically offsetting the next term or refunded. Zero financial leakage. |
| **E** | **Both payment methods report success almost simultaneously** | The database transaction (`tx`) executes with `SELECT ... FOR UPDATE` row locks. Whichever transaction commits first clears the assessment. The second transaction detects that `outstandingAmount` is already ₦0 and automatically records the second ₦1,000 into **Over-Recovery Suspense** (`GL 2065-PLATFORM`). | Mathematical balance preserved; school is credited for the over-recovery; no negative liability. |
| **F** | **Card provider times out but may still complete charge** | If the HTTP call to `charge_authorization` times out or returns HTTP 504: The system transitions the card debit record to `DEBIT_UNCERTAIN` and **RETAINS** the reservation lock for 24 hours. The scheduler will **NOT** retry charging and will not release the students until a background Verification Worker queries `GET /transaction/verify/:reference`. | Prevents duplicate card debits during gateway network drops. |
| **G** | **Reservation expires while provider is processing** | The reservation lease is set to 60 minutes. Standard provider timeouts occur within 30–60 seconds. If an uncertain transaction remains unresolved after 60 minutes, the background Verification Worker forces a status check against the provider before any reservation can be expired or released. | No stale lease release without explicit provider verification. |
| **H** | **Webhook arrives after card charge has already succeeded** | The assessment is already `FULLY_RECOVERED`. The gateway split arrives with ₦1,000. Handled via **Over-Recovery Suspense** (`GL 2065-PLATFORM` / `GL 1310`). | Automatic credit note generated for the school. |
| **I** | **Provider split is fixed and cannot be altered post-initialization** | Fully respected by architecture: The system never attempts to alter provider splits in-flight. It controls checkout initialization payloads (Scenario B) and handles unavoidable double-settlement via formal double-entry over-recovery liability accounts (Scenario D & E). | 100% compliant with provider API immutability. |

---

### 2.3 Assessment & Card Debit State Machine

```mermaid
stateDiagram-v2
    [*] --> ASSESSED: Term Inception (₦1,000 Outstanding)
    
    ASSESSED --> CHECKOUT_ACTIVE: Parent Opens Gateway Checkout
    CHECKOUT_ACTIVE --> ASSESSED: Checkout Expired / Abandoned (Lease Released)
    CHECKOUT_ACTIVE --> FULLY_RECOVERED_GATEWAY: Gateway Webhook charge.success (₦1k Recovered at Source)
    CHECKOUT_ACTIVE --> PARTIALLY_RECOVERED_GATEWAY: Partial Tuition Webhook (e.g. ₦400 Recovered, ₦600 Outstanding)
    
    PARTIALLY_RECOVERED_GATEWAY --> CARD_RESERVED: Term Due Date Checkpoint (₦600 Locked)
    ASSESSED --> CARD_RESERVED: Term Due Date Checkpoint (₦1k Locked)
    
    CARD_RESERVED --> CARD_CHARGING: Outbound charge_authorization Dispatched
    
    CARD_CHARGING --> FULLY_RECOVERED_CARD: HTTP 200 (status: "success")
    CARD_CHARGING --> CARD_DECLINED_SOFT: Soft Decline (Insufficient Funds / Timeout)
    CARD_CHARGING --> CARD_DECLINED_HARD: Hard Decline (Card Expired / Stolen / Revoked)
    CARD_CHARGING --> CARD_UNCERTAIN: Network Drop / HTTP 504 Timeout
    
    CARD_UNCERTAIN --> FULLY_RECOVERED_CARD: Background Query Verifies Success
    CARD_UNCERTAIN --> CARD_DECLINED_SOFT: Background Query Verifies Failure
    
    CARD_DECLINED_SOFT --> CARD_RESERVED: Retry Scheduled (+24 Hours, max 3 attempts)
    CARD_DECLINED_HARD --> UNRECOVERED_STATEMENT: Retries Halt; Statement PFS- Issued
    CARD_DECLINED_SOFT --> UNRECOVERED_STATEMENT: 3 Attempts Exhausted; Statement PFS- Issued
    
    FULLY_RECOVERED_CARD --> OVER_RECOVERY_SUSPENSE: Late Gateway Split Webhook Arrives
    OVER_RECOVERY_SUSPENSE --> CREDITED_NEXT_TERM: Automatic Offset against Next Term
```

---

## 3. Complete Saved-Card Accounting Lifecycle

### 3.1 Required Chart of Accounts Definitions

To maintain strict GAAP/IFRS separation between School Books and SchoolOS Corporate Books, the following accounts are formally defined:

| Entity | Account Code | Canonical Account Name | Category | Normal Balance | Purpose |
| :--- | :---: | :--- | :---: | :---: | :--- |
| **School** | **1010** | School Operating Bank | ASSET | DEBIT | School's commercial operating bank account. |
| **School** | **1015** | Payment Gateway Clearing / In-Transit | ASSET | DEBIT | In-transit tuition funds collected via online gateways awaiting T+1 payout. |
| **School** | **1200** | Student Accounts Receivable | ASSET | DEBIT | Outstanding tuition invoiced to students/parents. |
| **School** | **1310** | Due from SchoolOS / Platform Credit Asset | ASSET | DEBIT | Prepaid platform fees, withdrawal credits, or over-recovery credits due from SchoolOS. |
| **School** | **2060** | SchoolOS Platform Fee Payable | LIABILITY | CREDIT | Accrued platform software licensing liability owed to SchoolOS. |
| **School** | **5040** | Platform & Software Licensing Expense | EXPENSE | DEBIT | Operating expense for school operating software. |
| **School** | **5045** | Gateway & Card Processing Expense | EXPENSE | DEBIT | Bank/gateway charges borne by the school for card debits (if configured). |
| **Platform**| **1010-P**| Platform Corporate Operating Bank | ASSET | DEBIT | SchoolOS corporate commercial operating bank account. |
| **Platform**| **1015-P**| Gateway & Card Clearing Account | ASSET | DEBIT | Platform fees collected via split or card debit in transit from Paystack/Monnify. |
| **Platform**| **1200-P**| School Accounts Receivable | ASSET | DEBIT | Outstanding software licensing fees assessed against adopting schools. |
| **Platform**| **2030-P**| Deferred Software Platform Revenue (IFRS 15)| LIABILITY | CREDIT | Unearned software licensing fees to be recognized ratably over the academic term. |
| **Platform**| **2065-P**| School Over-Recovery & Credit Liability | LIABILITY | CREDIT | Funds over-collected or credited to schools awaiting future term offset or refund. |
| **Platform**| **4010-P**| Software Platform Licensing Revenue | REVENUE | CREDIT | Earned SaaS platform licensing revenue. |
| **Platform**| **5050-P**| Chargeback & Gateway Dispute Expense | EXPENSE | DEBIT | Losses arising from customer card disputes and chargeback clawbacks. |
| **Platform**| **5055-P**| Merchant Card Processing Fee Expense | EXPENSE | DEBIT | Provider fees deducted by Paystack/Monnify on card fallback transactions. |

---

### 3.2 Exact Double-Entry Postings Across All 11 Card Lifecycle Scenarios

#### 1. Card Tokenization / Initial Authorization
- **Action:** School binds corporate card during onboarding via 3DS card verification. Nominal ₦100 pre-authorization charge is authorized and immediately voided/refunded.
- **School Books:** Zero entry (or temporary: `Dr 1015 Clearing ₦100` / `Cr 1010 Bank ₦100`, reversed upon void).
- **SchoolOS Corporate Books:** Zero financial entry. Provider token (`AUTH_xxxx`) persisted in `fin_school_payment_methods`.

#### 2. Successful Card Debit Confirmation (T+0 Authorization & Debit)
- **Action:** Outbound `charge_authorization` succeeds with HTTP 200 (`data.status === 'success'`).
- **Trigger:** Card charge execution worker receives confirmed provider response.
- **School General Ledger Entries:**
  - `Dr 2060 SchoolOS Platform Fee Payable`: ₦600.00 *(Liability: School debt cleared)*
  - `Cr 1010 School Operating Bank`: ₦600.00 *(Asset: Funds debited from school card account)*
- **SchoolOS Corporate General Ledger Entries:**
  - `Dr 1015-PLATFORM Gateway & Card Clearing`: ₦600.00 *(Asset: Cash in transit from gateway)*
  - `Cr 1200-PLATFORM School Accounts Receivable`: ₦600.00 *(Asset: School receivable cleared)*
- *Verification Rule:* `GL 2060` is debited **only** after synchronous HTTP 200 success with verified `data.status === 'success'`.

#### 3. Confirmed Card Settlement (T+1 Bank Payout)
- **Action:** Paystack/Monnify deposits card proceeds into SchoolOS's corporate bank account.
- **School General Ledger:** Zero entry (school card account was debited at T+0).
- **SchoolOS Corporate General Ledger Entries:**
  - `Dr 1010-PLATFORM Platform Corporate Operating Bank`: ₦591.00 *(Net cash received)*
  - `Dr 5055-PLATFORM Merchant Card Processing Fee Expense`: ₦9.00 *(Provider fee: 1.5%)*
  - `Cr 1015-PLATFORM Gateway & Card Clearing`: ₦600.00 *(Clearing account zeroed out)*

#### 4. Provider Processing Charges Allocation
- **Policy Decision Required (See Section 7):**
  - **Option A (SchoolOS Absorbs — Recommended):** Shown in Step 3 above. SchoolOS absorbs ₦9.00 processing charge as merchant collection cost (`Dr 5055-PLATFORM`). School pays exact ₦600.00 debt.
  - **Option B (School Bears Processing Fee):** Card is grossed up to ₦609.14 ($600 / 0.985$).
    * School Books: `Dr 2060 Payable ₦600.00`, `Dr 5045 Card Processing Expense ₦9.14` / `Cr 1010 Bank ₦609.14`.
    * SchoolOS Books: `Dr 1015-PLATFORM Clearing ₦600.00` / `Cr 1200-PLATFORM School AR ₦600.00`.

#### 5. Failed Debit (Soft Decline — e.g. Insufficient Funds)
- **Action:** Gateway returns HTTP 400 with `data.status === 'failed'`, `gateway_response: 'Insufficient Funds'`.
- **School Books:** **Zero Entry.** `GL 2060` remains un-cleared at ₦600.00 credit balance.
- **SchoolOS Corporate Books:** **Zero Entry.** `1200-PLATFORM` remains un-cleared at ₦600.00 debit balance.
- **Subledger Action:** Card transaction marked `FAILED_SOFT`; assessment lease released; Attempt 2 scheduled for +24 hours.

#### 6. Declined Debit (Hard Decline — e.g. Card Expired / Stolen / Revoked)
- **Action:** Gateway returns `gateway_response: 'Card Expired'` or `token_revoked`.
- **School Books:** **Zero Entry.**
- **SchoolOS Corporate Books:** **Zero Entry.**
- **Subledger Action:** Card token marked `INACTIVE_HARD_DECLINED`; automated retries **HALTED** immediately; urgent notification dispatched to school.

#### 7. Timeout or Uncertain Debit
- **Action:** Outbound HTTP request drops or returns HTTP 504 Gateway Timeout.
- **School Books:** **Zero Entry.**
- **SchoolOS Corporate Books:** **Zero Entry.**
- **Subledger Action:** Transaction transitioned to `PENDING_VERIFICATION`; reservation lease locked for 24 hours; automated Background Verification Worker queries `GET /transaction/verify/:reference` before any ledger lines can be posted or leases released.

#### 8. Duplicate Debit (Over-Recovery Race Condition)
- **Action:** Both tuition gateway split and card fallback clear ₦1,000 for the same student.
- **School General Ledger Entries:**
  - `Dr 1015 Payment Gateway Clearing`: ₦49,000.00 *(Tuition net)*
  - `Dr 2060 Platform Fee Payable`: ₦1,000.00 *(Primary split clearing)*
  - `Cr 1200 Student Accounts Receivable`: ₦50,000.00 *(Invoice settled)*
  - *Second (Card Debit) Posting:*
  - `Dr 1310 Due from SchoolOS / Platform Credit Asset`: ₦1,000.00 *(Over-collection recognized as school asset)*
  - `Cr 1010 School Operating Bank`: ₦1,000.00 *(Card debit outflow)*
- **SchoolOS Corporate General Ledger Entries:**
  - `Dr 1015-PLATFORM Gateway Clearing`: ₦1,000.00 *(Tuition split)*
  - `Cr 1200-PLATFORM School Accounts Receivable`: ₦1,000.00 *(Clears receivable)*
  - *Second (Card Debit) Posting:*
  - `Dr 1015-PLATFORM Card Clearing`: ₦1,000.00 *(Card debit cash)*
  - `Cr 2065-PLATFORM School Over-Recovery & Credit Liability`: ₦1,000.00 *(Liability owed to school)*
- *Balance Proof:* Both ledgers perfectly balanced; school holds ₦1,000 asset; SchoolOS holds ₦1,000 liability.

#### 9. Card Refund
- **Action:** SchoolOS refunds an over-collected card charge via Paystack/Monnify refund API (`POST /refund`).
- **School General Ledger Entries:**
  - `Dr 1010 School Operating Bank`: ₦1,000.00 *(Cash returned to school bank)*
  - `Cr 1310 Due from SchoolOS / Platform Credit Asset`: ₦1,000.00 *(Credit asset cleared)*
- **SchoolOS Corporate General Ledger Entries:**
  - `Dr 2065-PLATFORM School Over-Recovery & Credit Liability`: ₦1,000.00 *(Liability extinguished)*
  - `Cr 1010-PLATFORM Platform Corporate Operating Bank`: ₦1,000.00 *(Cash disbursed)*

#### 10. Card Chargeback / Bank Dispute
- **Action:** School disputes card charge through issuing bank. Gateway claws back funds plus dispute penalty.
- **School General Ledger Entries:**
  - `Dr 1010 School Operating Bank`: ₦1,000.00 *(Bank credits school account)*
  - `Cr 2060 SchoolOS Platform Fee Payable`: ₦1,000.00 *(Platform debt re-established)*
- **SchoolOS Corporate General Ledger Entries:**
  - `Dr 1200-PLATFORM School Accounts Receivable`: ₦1,000.00 *(Re-opens school receivable)*
  - `Dr 5050-PLATFORM Chargeback & Gateway Dispute Expense`: ₦50.00 *(Dispute fee)*
  - `Cr 1010-PLATFORM Platform Corporate Operating Bank`: ₦1,050.00 *(Clawed back by gateway)*

#### 11. Reversal After Previously Successful Debit
- **Action:** Gateway clerical error reversal (same treatment as chargeback without dispute penalty).
- **School Books:** `Dr 1010 Bank ₦1,000` / `Cr 2060 Payable ₦1,000`.
- **SchoolOS Corporate Books:** `Dr 1200-PLATFORM School AR ₦1,000` / `Cr 1010-PLATFORM Bank ₦1,000`.

---

## 4. Reconciled IFRS 15 Revenue Recognition and Credits

### 4.1 Core IFRS 15 SaaS Principles
Under **IFRS 15 (Revenue from Contracts with Customers)**, SchoolOS delivers cloud software services continuously across a defined academic term (typically 90 days). Revenue cannot be recognized upfront on Day 1. It must be recognized ratably over time as the performance obligation is satisfied.

```
Time Horizon: Academic Term (90 Days)
Day 0: Term Inception / Enrollment Billing
├── SchoolOS Books: Dr 1200-P School AR ₦1,000 / Cr 2030-P Deferred Revenue ₦1,000 (0% Earned)
│
Day 1 - 90: Daily Ratable Revenue Amortization (₦11.11 per student per day)
├── Daily Entry: Dr 2030-P Deferred Revenue ₦11.11 / Cr 4010-P License Revenue ₦11.11
│
Day 90: Term Closeout
└── 100% of Performance Obligation Satisfied (₦1,000 Earned Revenue; Deferred Revenue = ₦0.00)
```

---

### 4.2 Exact Student Withdrawal Accounting Matrix

| Withdrawal Scenario | Service Delivery Status | Revenue Recognition Treatment | School Books Journal Entries | SchoolOS Corporate Books Journal Entries |
| :--- | :--- | :--- | :--- | :--- |
| **A. Withdrawal Before Service Delivery (Day 0–7)** | 0% service delivered; within add/drop window. | **100% Reversal of Deferred Revenue.** No revenue earned. | *If unrecovered:*<br/>`Dr 2060 Payable ₦1,000`<br/>`Cr 5040 Expense ₦1,000`<br/>*If recovered:*<br/>`Dr 1310 Prepaid Asset ₦1,000`<br/>`Cr 5040 Expense ₦1,000` | `Dr 2030-PLATFORM Deferred Revenue ₦1,000`<br/>`Cr 1200-PLATFORM School AR ₦1,000`<br/>*(or `Cr 2065-P Credit Liab` if recovered)* |
| **B. Withdrawal After Partial Service (e.g. Day 30 of 90)** | 33.3% service delivered ($30/90$). | **Pro-Rata Split:**<br/>- Earned: ₦333.33 (retained).<br/>- Unearned: ₦666.67 (credited). | *If recovered:*<br/>`Dr 1310 Prepaid Asset ₦666.67`<br/>`Cr 5040 Expense ₦666.67`<br/>*(₦333.33 remains in expense)* | `Dr 2030-PLATFORM Deferred Revenue ₦666.67`<br/>`Cr 2065-PLATFORM School Credit Liab ₦666.67`<br/>*(Earned ₦333.33 recognized in 4010-P)* |
| **C. Full Withdrawal After Term Completed (Day 90+)** | 100% service delivered. | **100% Revenue Earned.** Zero reversal of deferred revenue. | Zero entry. No refund or credit is legally or accounting-wise due. | Zero entry. Performance obligation was fully discharged. |
| **D. Credit Balance Applied to Subsequent Term** | Credit held on account from prior term withdrawal. | **Settlement of New Receivable via Credit Offset.** | `Dr 2060 Platform Fee Payable ₦X`<br/>`Cr 1310 Due from SchoolOS ₦X` | `Dr 2065-PLATFORM School Credit Liab ₦X`<br/>`Cr 1200-PLATFORM School AR ₦X` |

#### Existing Implementation Gap:
The current codebase ([`platform-commercial.service.ts` lines 434–615](file:///C:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/apps/api/src/modules/finance/services/platform-commercial.service.ts#L434-L615)) implements a **binary withdrawal treatment**:
- State 1 (Unrecovered): Cancels 100% of payable.
- State 3 (Recovered): Credits 100% of assessment regardless of when the student withdrew.
**Explicit Gap Recorded:** Daily pro-rata amortization (Scenario B) requires a daily revenue-recognition background worker and pro-rata calculation engine. This is categorized as **Category E (Future Enhancement)**.

---

## 5. Official Provider Documentation & Merchant Dependencies

### 5.1 Paystack Technical Verification

| Capability / Feature | Official Provider Documentation Reference | Documented Provider Behavior | Implementation & Testing Reality |
| :--- | :--- | :--- | :--- |
| **Reusable Authorizations (`charge_authorization`)** | [Paystack Recurring Charges API](https://paystack.com/docs/payments/recurring-charges/) | Endpoint: `POST https://api.paystack.co/transaction/charge_authorization`. Requires `authorization_code`, `email`, `amount`. Returns synchronous status (`success`, `failed`, `timeout`). | **Category C:** Documented by Paystack; unbuilt in SchoolOS codebase. Requires Paystack Registered Business account. |
| **Supported Card Schemes & MIT Rules** | [Paystack Card Brand Coverage](https://paystack.com/docs/payments/payment-methods/#cards) | Mastercard and Visa support off-session merchant-initiated transactions (MIT) without OTP. Verve cards frequently mandate 2FA/OTP step-up unless enrolled in tokenized direct debit bank rails. | **Operational Reality:** Verve school cards carry recurring charge failure risks; Mastercard/Visa corporate cards required. |
| **Idempotency & Duplicate Prevention** | [Paystack API Reference: Idempotency](https://paystack.com/docs/api/#idempotency) | Paystack supports `idempotency-key` request header. Submitting duplicate key returns original transaction without re-charging. | **Category C:** Documented; to be incorporated into Phase 2E card scheduler. |
| **Split Payment Limits & Zero-Net Rules** | [Paystack Split Payments Documentation](https://paystack.com/docs/payments/split-payments/) | `transaction_charge` cannot exceed total `amount`. When `bearer: 'subaccount'`, $(A - Y) \ge F$. If subaccount share < fee, Paystack returns `HTTP 400 Bad Request`. | **Category A & B:** Implemented in `payment-gateway.service.ts` L410–430; verified in test 1.5. Micro-instalment live risk identified. |

---

### 5.2 Monnify Technical Verification

| Capability / Feature | Official Provider Documentation Reference | Documented Provider Behavior | Implementation & Testing Reality |
| :--- | :--- | :--- | :--- |
| **Card Tokenization (`charge-token`)** | [Monnify Card Tokenization API](https://teamapt.atlassian.net/wiki/spaces/MON/pages/212008985/Card+Tokenization) | Endpoint: `POST /api/v1/merchant/cards/charge-token`. Request payload requires `cardToken`, `transactionReference`, `amount`, `customerEmail`. | **Category C:** Supported in official Monnify documentation. Requires explicit merchant activation by Monnify operations. |
| **Recurring Billing Activation** | [Monnify Merchant Onboarding](https://teamapt.atlassian.net/wiki/spaces/MON/pages/212008985/Card+Tokenization#Merchant-Requirements) | Feature is not enabled by default. SchoolOS must apply for Recurring Payment Activation and submit PCI-DSS compliance verification. | **Category D:** Production external operational prerequisite. |
| **Multi-Split Limits & Allocation Rules** | [Monnify Multi-Split Payment](https://teamapt.atlassian.net/wiki/spaces/MON/pages/212009028/Multi-Split+Payment) | `incomeSplitConfig` array must sum to `100%` or exact transaction amount. Every recipient `splitAmount` must be $> 0$. Minimum transaction: ₦20 (Card), ₦50 (Transfer). | **Category A & B:** Implemented in `payment-gateway.service.ts` L432–478; verified in test 1.6. |

---

### 5.3 Five-Tier Evidence Separation Summary

1. **Officially Documented Provider Capability:** Paystack `charge_authorization`, Monnify `charge-token`, Paystack Split Payments, Monnify Multi-Split.
2. **Merchant Activation Requirement:** Paystack Registered Business live status; Monnify recurring billing feature approval & PCI compliance.
3. **Application Implementation (Codebase):** Split payment payload construction, HMAC-SHA512/SHA-512 webhook verifiers, GL posting engines, subledger fee recovery.
4. **Automated Mock-Test Evidence:** `finance-phase2e2-final-validation.test.js` (21/21 PASS), proving application math, database locking, and double-entry balancing under mocked sandbox conditions.
5. **Actual Sandbox / Live Provider Evidence:** Split initialization verified in test sandbox; **live HTTP recurring card debits and micro-split edge cases remain to be validated on live provider networks upon Phase 2E authorization**.

---

## 6. Provider-Specific Decline Classification & Retry Engine

Universal error handling is rejected. The engine implements provider-specific error mapping:

```
+----------------------------------------------------------------------------------------------------+
|                                    DECLINE CLASSIFICATION MATRIX                                   |
+----------------------------------------------------------------------------------------------------+
|  Category 1: RETRYABLE SOFT DECLINES (Eligible for 3-Attempt Schedule)                             |
|  - Paystack: 'insufficient_funds', 'issuer_or_switch_inoperative', 'gateway_timeout',              |
|              'transaction_timed_out', 'system_error'                                               |
|  - Monnify:  'INSUFFICIENT_FUNDS', 'SYSTEM_ERROR', 'GATEWAY_TIMEOUT', 'COMMUNICATION_ERROR'        |
|  - Action:   Retain reservation lease; schedule Attempt 2 (+24h) or Attempt 3 (+48h).               |
+----------------------------------------------------------------------------------------------------+
|  Category 2: AUTHENTICATION REQUIRED (Step-Up Challenge Required)                                  |
|  - Paystack: 'authentication_required', 'otp_required', '3ds_required'                             |
|  - Monnify:  'OTP_REQUIRED', '2FA_REQUIRED'                                                        |
|  - Action:   HALT automated retries immediately. Out-of-band off-session retry impossible.          |
|              Dispatch instant portal notification to Bursar to authorize checkout session.         |
+----------------------------------------------------------------------------------------------------+
|  Category 3: HARD DECLINES (Permanent Failures — Retries HALT Immediately)                         |
|  - Paystack: 'card_expired', 'lost_or_stolen_card', 'pickup_card', 'do_not_honor',                 |
|              'suspected_fraud', 'invalid_authorization', 'token_revoked'                           |
|  - Monnify:  'EXPIRED_CARD', 'INVALID_CARD', 'BLOCKED_CARD', 'FRAUD_SUSPECTED'                     |
|  - Action:   Mark token 'INACTIVE_HARD_DECLINED'; cancel card reservation;                         |
|              issue Termly Statement PFS- immediately for manual bank remittance.                   |
+----------------------------------------------------------------------------------------------------+
|  Category 4: UNKNOWN / UNCERTAIN RESPONSES                                                          |
|  - Paystack: HTTP 500, HTTP 502, HTTP 504, Connection Reset                                        |
|  - Monnify:  HTTP 500, 'PENDING', Null Response Body                                               |
|  - Action:   Mark 'PENDING_VERIFICATION'; retain reservation for 24h; Background Worker             |
|              queries GET /transaction/verify/:reference before retrying or releasing lease.        |
+----------------------------------------------------------------------------------------------------+
```

---

## 7. Separation of Approved Architecture vs. Unresolved Policy Decisions

### 7.1 Formally Approved Architecture (Baseline Contract)
1. **Primary Collection:** Paystack & Monnify split settlements at source from online tuition payments.
2. **Fallback Collection:** Authorized reusable corporate school card debits for remaining balances.
3. **Single Central Subledger:** `fin_platform_fee_assessments` and `fin_platform_fee_statements` maintain single source of truth across both channels.
4. **Commercial Invariant:** ₦1,000 per student per term, borne by school, never billed to parent, parent wallets immune.
5. **Security Invariant:** Zero raw card credential storage; PCI-compliant tokens only; mandatory 3DS on initial authorization.
6. **Integrity Invariant:** Two-way reservation interlocking prevents duplicate recovery without assuming provider splits can be rewritten.

---

### 7.2 Unresolved Policy Decisions (Submitted for Owner Approval)

The following operational and commercial proposals are **NOT approved policy** and are explicitly submitted for Owner determination:

#### Decision 1: Grace Period Duration
- **Proposal:** 14 calendar days following the 3rd failed card attempt before administrative suspension.
- **Options for Owner:**
  - *Option 1A (Recommended):* 14 calendar days.
  - *Option 1B:* 7 calendar days (stricter cash-flow enforcement).
  - *Option 1C:* 30 calendar days (maximum leniency for public/faith-based schools).

#### Decision 2: Scope of Administrative Suspension
- **Proposal:** During suspension, core educational and safety tools remain open, while administrative publishing features are paused:
  - *Preserved:* Student attendance tracking, emergency contact lookups, financial ledger viewing, receipt printing, subledger audit scorecards, inbound tuition collection (so gateway splits can recover debt!), and fee remittance portal.
  - *Restricted:* Batch report card publishing, live CBT exam publishing, new student admissions/enrollments.
- **Question for Owner:** Confirm whether the list of preserved vs restricted services aligns with corporate operational policy.

#### Decision 3: Card Processing Fee Absorption
- **Question for Owner:** Who bears the 1.5% gateway charge on fallback saved-card debits?
  - *Option 3A (Recommended):* SchoolOS absorbs the 1.5% fee (~₦15 per student) as a cost of debt collection. School card is billed exact ₦1,000 debt.
  - *Option 3B:* School is grossed up and charged ₦1,015.23, bearing the processing charge.

#### Decision 4: Student Withdrawal Pro-Rata Credit Policy
- **Question for Owner:** Should student withdrawals be credited pro-rata based on elapsed term days (IFRS 15 pro-rata), or remain binary (100% credit if withdrawn during term, 0% after term close)?
  - *Option 4A:* Retain current binary policy (100% credit note for recovered students).
  - *Option 4B:* Implement daily pro-rata ratable amortization (Day 30 of 90 = 33% earned, 67% credit).

---

## 8. Final Audit Verdict & Closing Answers

### 1. What Can Safely Be Considered Technically Closed?
- Platform-fee assessment (₦1,000/student), versioning, and RBAC lockout.
- Primary fee recovery from tuition collections via Paystack Split Payments and Monnify Multi-Split.
- Transparent gross-up fee calculation protecting schools from gateway processing charges.
- Subledger-to-GL double-entry accrual, bank payout reconciliation, and withdrawal credit adjustments.
- Offline payment handling (Cash, POS, Direct Transfer) with rolling balances and manual statement remittance.
- All 9 Subledger-to-GL reconciliation controls verified at ₦0.00 variance.

### 2. What Remains an Accounting or Settlement Defect?
- **Zero Calculation Defects:** The general ledger balances and financial arithmetic are 100% verified.
- **Identified Architectural Gaps (Classified as Category E):**
  1. Lack of gateway dispute/chargeback webhook ingestion (currently requires manual journal entry).
  2. Micro-instalment risk (< ₦1,500) where provider rules may reject zero-net subaccount allocations.

### 3. What Requires a Future Implementation Phase?
- Implementation of the **Saved-Card Fallback Engine** (token storage schema, 3-attempt scheduler, retry logic, and atomic reservation mutex).
- Gateway dispute, reversal, and automated settlement webhook ingestion.

### 4. Is Saved-Card Fallback Feasible for Both Providers?
**YES, FEASIBLE WITH DOCUMENTED DEPENDENCIES:**
- **Paystack:** Fully supported via `charge_authorization` for 3DS-authenticated Visa and Mastercard tokens; Verve cards carry OTP step-up risk.
- **Monnify:** Supported via `charge-token`, subject to merchant recurring-billing activation.

### 5. Recommended Implementation Sequence and Dependencies
1. **Dependency:** Owner review and decision on the 4 unresolved policy choices (Section 7.2).
2. **Phase 2E.6:** Card Tokenization Schema (`fin_school_payment_methods`) and binding verification modal.
3. **Phase 2E.7:** Atomic Reservation Mutex on `fin_platform_fee_assessments` and Active Checkout Interlock.
4. **Phase 2E.8:** Off-Session Charge Scheduler with 3-attempt retry policy and decline classifier.
5. **Phase 2E.9:** Controlled suspension guard, notification dispatches, and dispute ingestion.

---

## 9. Verification Sign-Off

- **Stage 2 Portal Status:** Formally confirmed and sealed for owner review (Checkpoints `b675669` and `56a4193`).
- **Finance Commercial Platform-Fee Verification:** **FORMALLY RECONCILED, FULLY SPECIFIED, AND SEALED.**
- **Next Authorized Step:** Awaiting Owner review and formal Stage 3 authorization.
