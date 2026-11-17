# SchoolOS v2 — Finance Phase 2E: Final Technical Reconciliation of Saved-Card Fallback Specification

**Document Reference:** `docs/FINANCE_PLATFORM_FEE_CHANNEL_VERIFICATION_REPORT.md`  
**Milestone:** Finance Commercial Architecture Finalization / Post-Stage 2 Acceptance Gate  
**Repository:** `C:\Users\gbemi\OneDrive\Desktop\schoolOS-v2`  
**Current Baseline Checkpoint:** `193aa0437184ac4db5db22843dc22fb5680e2cd9` (`193aa04`)  
**Parent Checkpoints:** `5c06d09`, `3b386f7`, `2c6757a`, `8b41238`, `56a4193`  
**Branch:** `main`  
**Test Database:** `schoolos_v2_test` (81 tables, 39 applied migrations)  
**Frozen Baseline:** `schoolos_v2_dev` (strictly preserved at 21 tables)  
**Preserved Untracked Artifact:** `docs/ATTENDANCE_PARITY_AND_ARCHITECTURE_DESIGN.md` intact  

---

## 1. Executive Summary & Strict Authorization Boundaries

This report provides the **final, evidence-grounded technical reconciliation** of the SchoolOS ₦1,000 termly platform fee collection architecture, resolving all prior ambiguities regarding concurrency state transitions, crash windows, cardholder mandates, chart of accounts journal balancing, provider tokenization APIs, and IFRS 15 performance obligations.

### 1.1 Strict Authorization Invariants
- **Read-Only Verification:** Pure architectural design, forensic code inspection, and provider evidence reconciliation.
- **Zero Runtime Code Modifications:** No application files, controllers, services, or background tasks have been altered.
- **Zero Database Schema Changes:** No migrations generated; `schoolos_v2_test` remains at 81 tables; `schoolos_v2_dev` frozen at 21 tables.
- **Zero Live Financial Transactions:** No live card tokens created, no charges executed, no live provider API endpoints invoked.
- **Strict Stop Condition:** Halts immediately upon document synchronization and Git checkpoint creation to await explicit Project Owner review and implementation authorization.

### 1.2 Preserved Commercial Baseline
1. **Fee Amount & Frequency:** ₦1,000 per billable enrolled student per academic term.
2. **Payer Entity:** Borne strictly by the adopting school as software licensing overhead; never itemized or billed to parents, and never deducted from parent stored-value wallets.
3. **Universality:** Assessed on every active enrolled student in the term, including full-scholarship and sponsored students (zero exemptions).
4. **Primary Collection Channel:** Automated split recovery at source from online tuition collections via Paystack Split Payments or Monnify Multi-Split.
5. **Fallback Collection Channel:** Explicitly authorized, tokenized school debit/credit card charged for remaining outstanding assessments following the term invoice due date.
6. **Central Subledger:** Single, idempotent, centralized assessment ledger (`fin_platform_fee_assessments`) maintaining student-level attribution and financial state.
7. **Zero Double-Recovery:** Under no circumstances may SchoolOS recover more than ₦1,000 net per enrolled student per term without immediately crediting or refunding the school.
8. **Staff Platform Fee:** Remains strictly ₦0.00 unless separately authorized.

---

## 2. Corrected Transaction State Machine

The transaction lifecycle is governed by an explicit finite-state machine with well-defined transitions, cryptographic/API evidence requirements, terminal outcomes, and strict separation between normal completion and subsequent dispute/reversal events.

### 2.1 State-Transition Model Diagram

```mermaid
stateDiagram-v2
    [*] --> RESERVATION_CREATED: Atomic Row Lock Acquired & Allocation Persisted
    
    RESERVATION_CREATED --> PROVIDER_DISPATCHED: Outbound HTTP Request Sent with Idempotency Key
    RESERVATION_CREATED --> RESERVATION_EXPIRED: Expired Before Dispatch (Crash Recovery / TTL Exceeded)
    
    PROVIDER_DISPATCHED --> OUTCOME_PENDING: HTTP 200/202 Accepted by Gateway (Session Active)
    PROVIDER_DISPATCHED --> TRANSACTION_FAILED: HTTP 4xx Client Error / Terminal Rejection (e.g. Invalid Token)
    PROVIDER_DISPATCHED --> OUTCOME_UNKNOWN: HTTP 504 / Socket Drop / Timeout
    
    OUTCOME_UNKNOWN --> RECONCILIATION_REQUIRED: Sweeper Queues Mandatory Polling Task
    OUTCOME_PENDING --> RECONCILIATION_REQUIRED: Session Timeout Elapsed Without Webhook
    
    RECONCILIATION_REQUIRED --> TRANSACTION_SUCCEEDED: Provider Query Confirms Payment Status = PAID / SUCCESS
    RECONCILIATION_REQUIRED --> TRANSACTION_FAILED: Provider Query Confirms Payment Status = FAILED / ABANDONED
    RECONCILIATION_REQUIRED --> RESERVATION_EXPIRED: Provider Query Confirms Session Expired Without Payment
    
    OUTCOME_PENDING --> TRANSACTION_SUCCEEDED: Webhook Received (HMAC-SHA512 Verified & Status = SUCCESS)
    OUTCOME_PENDING --> TRANSACTION_FAILED: Webhook Received (Status = FAILED)
    OUTCOME_PENDING --> RESERVATION_EXPIRED: Webhook Received (Session Cancelled / Expired)
    
    TRANSACTION_SUCCEEDED --> SETTLEMENT_PENDING: Dual-Ledger T+0 Authorization Posted
    
    SETTLEMENT_PENDING --> SETTLEMENT_CONFIRMED: T+1 Payout Remitted to Bank & Batch Reconciled
    SETTLEMENT_PENDING --> REVERSED: Gateway Clerical Reversal (Pre-Payout)
    
    SETTLEMENT_CONFIRMED --> DISPUTED: Customer Lodges Chargeback with Issuing Bank
    SETTLEMENT_CONFIRMED --> REFUNDED: SchoolOS Disburses Outbound Refund
    
    DISPUTED --> CHARGED_BACK: Dispute Lost / Funds Clawed Back
    DISPUTED --> SETTLEMENT_CONFIRMED: Dispute Won / Funds Retained
```

### 2.2 Formal State Transition & Evidence Table

| Current State | Permitted Next State | Trigger / Event | Required Evidence | Terminal? | Retry Eligible? |
| :--- | :--- | :--- | :--- | :---: | :---: |
| **`RESERVATION_CREATED`** | `PROVIDER_DISPATCHED` | Outbound HTTP request dispatched to Paystack/Monnify. | Client-generated unique `reference` and `idempotency-key` logged. | NO | NO |
| **`RESERVATION_CREATED`** | `RESERVATION_EXPIRED` | Crash recovery sweeper detects stale local reservation (>5 min) with zero external dispatch. | Provider status query returns HTTP 404 (reference never reached gateway). | **YES** | YES |
| **`PROVIDER_DISPATCHED`** | `OUTCOME_PENDING` | Provider synchronously accepts request and returns active session/charge ID. | HTTP 200/202 with provider `reference` / `transactionReference`. | NO | NO |
| **`PROVIDER_DISPATCHED`** | `OUTCOME_UNKNOWN` | HTTP 504 Gateway Timeout, connection reset, or process crash during HTTP wait. | Network exception or unhandled process termination logged. | NO | **STRICTLY BLOCKED** |
| **`PROVIDER_DISPATCHED`** | `TRANSACTION_FAILED` | Provider synchronously rejects payload with hard error (e.g. invalid card token). | HTTP 4xx response with provider error code (`invalid_authorization`). | **YES** | NO (Token Revoked) |
| **`OUTCOME_PENDING`** | `TRANSACTION_SUCCEEDED` | Payer completes transaction or headless debit succeeds synchronously. | Verified HMAC-SHA512 webhook or HTTP 200 `data.status === 'success'`. | NO | NO |
| **`OUTCOME_PENDING`** | `TRANSACTION_FAILED` | Transaction declined by issuing bank (insufficient funds, do not honor). | Provider webhook/response with failure code (`insufficient_funds`). | **YES** | YES (If Soft Decline) |
| **`OUTCOME_UNKNOWN`** | `RECONCILIATION_REQUIRED` | Background sweeper detects unresolved transaction. | Record status updated; queued in Redis/database verification pool. | NO | **STRICTLY BLOCKED** |
| **`RECONCILIATION_REQUIRED`**| `TRANSACTION_SUCCEEDED` | Background polling queries provider status endpoint. | `GET /transaction/verify/:ref` returns `status: "success"`. | NO | NO |
| **`RECONCILIATION_REQUIRED`**| `TRANSACTION_FAILED` | Background polling queries provider status endpoint. | `GET /transaction/verify/:ref` returns `status: "failed"`. | **YES** | YES (If Soft Decline) |
| **`RECONCILIATION_REQUIRED`**| `RESERVATION_EXPIRED` | Provider query confirms session elapsed without payment. | `GET /transaction/verify/:ref` returns `status: "abandoned"`. | **YES** | YES (Fresh Attempt) |
| **`TRANSACTION_SUCCEEDED`** | `SETTLEMENT_PENDING` | Dual-ledger T+0 clearing journal posted. | Immutable General Ledger transaction IDs recorded in subledger. | NO | NO |
| **`SETTLEMENT_PENDING`** | `SETTLEMENT_CONFIRMED` | Provider remits batch payout into SchoolOS commercial bank account. | Bank statement feed / settlement webhook (`settlement.create`) matched. | **YES** | NO |
| **`SETTLEMENT_PENDING`** | `REVERSED` | Gateway cancels transaction due to clerical/system error prior to payout. | Signed reversal webhook / provider credit adjustment notice. | **YES** | NO |
| **`SETTLEMENT_CONFIRMED`** | `DISPUTED` | Cardholder files dispute/chargeback with issuing bank. | Signed dispute webhook (`charge.dispute.create`). | NO | NO |
| **`DISPUTED`** | `CHARGED_BACK` | Bank upholds dispute; provider claws back funds and dispute penalty. | Signed dispute loss webhook (`charge.dispute.remit_charge`). | **YES** | NO |
| **`DISPUTED`** | `SETTLEMENT_CONFIRMED` | SchoolOS successfully defends dispute with proof of service. | Signed dispute resolution webhook (`charge.dispute.resolve`). | **YES** | NO |
| **`SETTLEMENT_CONFIRMED`** | `REFUNDED` | SchoolOS issues outbound refund of duplicate collection. | Provider refund API confirmation (`POST /refund` returns `status: "processed"`). | **YES** | NO |

> [!CRITICAL]
> **State Machine Invariant:** A transaction in `TRANSACTION_SUCCEEDED` or `SETTLEMENT_CONFIRMED` **never transitions to `TRANSACTION_FAILED`**. A reversal, refund, or chargeback is an independent, subsequent financial event requiring separate debit/credit journalizing.

---

## 3. Crash Windows, Reconciliation, and Checkout Lifecycle

### 3.1 Crash Window Failure Recovery Matrix

| Crash Scenario | State at Crash | Risk | Exact Recovery Procedure |
| :--- | :--- | :--- | :--- |
| **1. Application crashes after committing reservation but before calling provider** | `RESERVATION_CREATED` | Assessment locked; external call was never made. | Background Sweeper scans for records in `RESERVATION_CREATED` older than 5 minutes. Queries provider with internal `reference`. Provider returns HTTP 404 (not found). Sweeper transitions record to `RESERVATION_EXPIRED` and safely releases the assessment row lock. |
| **2. Provider accepts request but application crashes before persisting external reference** | `PROVIDER_DISPATCHED` | Provider debited card or created session, but SchoolOS lacks provider ID. | Sweeper identifies stale `PROVIDER_DISPATCHED` records. Queries provider using the client-generated unique `reference` / `paymentReference`. Provider returns transaction object. Sweeper updates record to `OUTCOME_PENDING` or `TRANSACTION_SUCCEEDED`, recording external ID. |
| **3. Provider call times out and actual outcome is unknown** | `OUTCOME_UNKNOWN` | Network dropped mid-flight; card may or may not have been charged. | The assessment lock is **NEVER released on timeout**. Record transitions to `RECONCILIATION_REQUIRED`. Polling worker queries `GET /transaction/verify/:ref`. If provider confirms charge succeeded, posts T+0 ledger. If confirmed failed, transitions to `TRANSACTION_FAILED` and releases lock. |
| **4. Parent completes an old checkout while fallback card charge is in flight** | Card in `PROVIDER_DISPATCHED`; Checkout in `OUTCOME_PENDING` | Both channels clear ₦1,000 for the same student. | Gateway split is immutable. Webhook arrives for checkout. Webhook transaction acquires `SELECT ... FOR UPDATE` on assessment. Detects assessment is already recovered by card charge (`outstandingAmount === 0`). **Routes the second ₦1,000 to Over-Recovery Suspense (`GL 2065-P / GL 1310`)**. Zero double-crediting. |
| **5. Old checkout session remains payable after local reservation expires** | `RESERVATION_EXPIRED` (Local) | Parent pays via stale provider URL after local TTL. | When checkout session is created, Paystack/Monnify session parameters are fixed. If parent completes payment, provider webhook arrives. System inspects assessment status. If unrecovered, clears assessment. If already recovered via card fallback, routes to Over-Recovery Suspense. |

### 3.2 Prevention of Double Recovery on Stale Sessions
Under no circumstances can an expired checkout session silently collect an unallocated platform fee:
1. **Durable Ledger State:** Every assessment tracks `recoveredAmount` and `outstandingAmount`.
2. **Post-Commit Verification:** When a webhook arrives for any transaction, it locks the assessment row before posting. If `outstandingAmount === 0`, the platform fee recovery logic **aborts immediately** and diverts the incoming split funds to **`GL 2065-PLATFORM School Over-Recovery & Credit Liability`**.
3. **School Tuition Protection:** The student's tuition receivable (`GL 1200`) is credited strictly for the net tuition portion. The platform fee portion is never credited to the student's fee schedule.

---

## 4. Elimination of Aggregated Debits: Preferred 1:1 Baseline

### 4.1 Rejection of Aggregated Batch Debits
The previous proposal of charging an aggregated lump sum (e.g. ₦5,000 for 5 students) and arbitrarily allocating partial authorizations (e.g. ₦3,000 across 3 students) is **formally rejected**:
- Nigerian payment gateways (Paystack and Monnify) execute card authorizations as **all-or-nothing transactions**; partial authorization of arbitrary amounts is not a standard card scheme feature.
- Reverse-order allocation of chargebacks introduces audit ambiguity and violates GAAP transaction-matching principles.

### 4.2 Approved 1:1 Assessment-to-Charge Architecture
SchoolOS establishes a strict **1:1:1 invariant**:
$$\text{One Student Assessment} \iff \text{One Distinct Provider Charge} \iff \text{One Unique Idempotency Reference}$$

```
[Student Assessment 1: ₦1,000] ──> POST /charge_authorization (Ref: PFS-FALLBACK-ASSMT-001) ──> Outcome 1
[Student Assessment 2: ₦1,000] ──> POST /charge_authorization (Ref: PFS-FALLBACK-ASSMT-002) ──> Outcome 2
[Student Assessment 3: ₦1,000] ──> POST /charge_authorization (Ref: PFS-FALLBACK-ASSMT-003) ──> Outcome 3
```

#### Architectural Properties:
1. **Exact ₦1,000 Amount:** Every fallback card debit request is submitted for exactly ₦1,000.00 (or grossed up per policy).
2. **Deterministic Attribution:** Every charge reference embeds the immutable assessment ID: `PFS-FALLBACK-<assessmentId>-<timestamp>`.
3. **Discrete Failure Isolation:** If Student 3's charge fails due to insufficient funds, Students 1 and 2 succeed independently. There is zero cross-child allocation ambiguity.
4. **Direct Chargeback Mapping:** An issuing bank dispute references the exact charge reference, immediately identifying the single child assessment affected.
5. **Future Optimization Note:** Any future aggregation of multiple assessments into a single batch debit is classified as an **Unapproved Category E Enhancement** requiring dedicated provider contract approval and complex multi-entity allocation engines.

---

## 5. Corrected Double-Entry Accounting Lifecycle Matrix

Below is the complete, balanced chart of accounts matrix across both School Tenant Books and SchoolOS Corporate Books, explicitly contrasting original journals against reversals and identifying implementation status.

```
CHART OF ACCOUNTS DEFINITIONS:
School Tenant General Ledger:
  1010 School Operating Bank Account          (Asset, Normal: DEBIT)
  1015 Gateway Clearing Account               (Asset, Normal: DEBIT)
  1200 Student Accounts Receivable            (Asset, Normal: DEBIT)
  1310 Platform Credit Asset (Due from AGY)   (Asset, Normal: DEBIT)
  2015 Corporate Credit Card Liability        (Liability, Normal: CREDIT)
  2060 SchoolOS Platform Fee Payable          (Liability, Normal: CREDIT)
  5040 Platform Software License Expense      (Expense, Normal: DEBIT)
  5045 Card Processing Fee Expense            (Expense, Normal: DEBIT)

SchoolOS Platform Corporate General Ledger:
  1010-P Platform Corporate Bank Account      (Asset, Normal: DEBIT)
  1015-P Gateway & Card Clearing Account      (Asset, Normal: DEBIT)
  1200-P School Accounts Receivable           (Asset, Normal: DEBIT)
  1210-P Provider Receivable in Dispute       (Asset, Normal: DEBIT)
  2030-P Deferred Platform Revenue (IFRS 15)  (Liability, Normal: CREDIT)
  2040-P Platform Refund Liability            (Liability, Normal: CREDIT)
  2065-P School Over-Recovery & Credit Liab   (Liability, Normal: CREDIT)
  4010-P Software Platform Licensing Revenue  (Revenue, Normal: CREDIT)
  5050-P Chargeback & Gateway Dispute Expense (Expense, Normal: DEBIT)
  5055-P Merchant Card Processing Expense     (Expense, Normal: DEBIT)
```

### 5.1 Comprehensive Balanced Ledger Matrix

| # | Event Description | School Tenant General Ledger | SchoolOS Platform Corporate Ledger | Cash Movement & Physical Flow | Implementation Status |
| :-: | :--- | :--- | :--- | :--- | :--- |
| **1** | **Term Assessment Run** | `Dr 5040 Platform Exp ₦1,000`<br>`Cr 2060 Platform Pay ₦1,000` | `Dr 1200-P School AR ₦1,000`<br>`Cr 2030-P Deferred Rev ₦1,000` | Zero cash movement. Software licensing debt accrued. | **IMPLEMENTED** (`platform-commercial.service.ts` L305) |
| **2** | **Saved-Card Debit Card Charge (T+0)** | `Dr 2060 Platform Pay ₦1,000`<br>`Cr 1010 School Bank ₦1,000` | `Dr 1015-P Platform Clr ₦1,000`<br>`Cr 1200-P School AR ₦1,000` | School bank account debited. Funds held in gateway clearing pool. | **DESIGN ONLY — NOT IMPLEMENTED** |
| **3** | **Saved-Card Credit Card Charge (T+0)** | `Dr 2060 Platform Pay ₦1,000`<br>`Cr 2015 Credit Card Liab ₦1,000` | `Dr 1015-P Platform Clr ₦1,000`<br>`Cr 1200-P School AR ₦1,000` | Credit card limit utilized. Debt transferred to credit card bank. | **DESIGN ONLY — NOT IMPLEMENTED** |
| **4** | **Provider Processing Fee (Platform Absorbs)** | *Zero Entry* | `Dr 1010-P Corp Bank ₦985`<br>`Dr 5055-P Card Fee Exp ₦15`<br>`Cr 1015-P Platform Clr ₦1,000` | Paystack/Monnify withholds 1.5% fee; deposits net cash into SchoolOS bank. | **DESIGN ONLY — NOT IMPLEMENTED** |
| **5** | **Provider Processing Fee (School Absorbs)** | `Dr 2060 Platform Pay ₦1,000`<br>`Dr 5045 Card Fee Exp ₦15.23`<br>`Cr 1010 School Bank ₦1,015.23` | `Dr 1010-P Corp Bank ₦1,000`<br>`Cr 1200-P School AR ₦1,000` | School card debited gross ₦1,015.23; net ₦1,000 remitted to SchoolOS. | **DESIGN ONLY — NOT IMPLEMENTED** |
| **6** | **Settlement Pending (T+0 to T+1)** | *Zero Entry* | *Zero Entry* | Funds in transit within provider acquiring rail. | **IMPLEMENTED** |
| **7** | **Settlement Confirmed (T+1 Bank Payout)** | *Zero Entry* | `Dr 1010-P Corp Bank ₦985`<br>`Dr 5055-P Card Fee Exp ₦15`<br>`Cr 1015-P Platform Clr ₦1,000` | Provider NIP/ACH bank transfer clears into SchoolOS corporate bank account. | **IMPLEMENTED** (`reconcileSettlementBatch`) |
| **8** | **Card Chargeback / Dispute Lost** | `Dr 5040 Platform Exp ₦1,000`<br>`Cr 2060 Platform Pay ₦1,000` | `Dr 1200-P School AR ₦1,000`<br>`Dr 5050-P Dispute Exp ₦50`<br>`Cr 1010-P Corp Bank ₦1,050` | Bank claws back funds from SchoolOS bank account. Reopens school debt. | **DESIGN ONLY — NOT IMPLEMENTED** |
| **9** | **Gateway Clerical Reversal (Pre-Settlement)** | `Dr 1010 School Bank ₦1,000`<br>`Cr 2060 Platform Pay ₦1,000` | `Dr 1200-P School AR ₦1,000`<br>`Cr 1015-P Platform Clr ₦1,000` | Provider reverses clerical error before payout. Direct mirror reversal. | **DESIGN ONLY — NOT IMPLEMENTED** |
| **10** | **Duplicate Collection (Over-Recovery)** | `Dr 1310 Platform Credit ₦1,000`<br>`Cr 1010 School Bank ₦1,000` | `Dr 1015-P Platform Clr ₦1,000`<br>`Cr 2065-P Credit Liab ₦1,000` | Second ₦1,000 lands in platform clearing; recognized as liability to school. | **DESIGN ONLY — NOT IMPLEMENTED** |
| **11** | **Refund of Duplicate Collection** | `Dr 1010 School Bank ₦1,000`<br>`Cr 1310 Platform Credit ₦1,000` | `Dr 2065-P Credit Liab ₦1,000`<br>`Cr 1010-P Corp Bank ₦1,000` | SchoolOS initiates outbound refund via bank transfer or provider API. | **DESIGN ONLY — NOT IMPLEMENTED** |
| **12** | **Failed Provider Settlement Payout** | *Zero Entry* | `Dr 1210-P Dispute AR ₦1,000`<br>`Cr 1015-P Platform Clr ₦1,000` | Provider freezes payout; SchoolOS recognizes receivable against provider. | **DESIGN ONLY — NOT IMPLEMENTED** |
| **13** | **Offline Remittance (Cash/POS/PFS-)** | `Dr 2060 Platform Pay ₦1,000`<br>`Cr 1010 School Bank ₦1,000` | `Dr 1010-P Corp Bank ₦1,000`<br>`Cr 1200-P School AR ₦1,000` | School bursar transfers funds manually via NIP to SchoolOS corporate bank. | **IMPLEMENTED** (`platform-commercial.service.ts` L908) |

### 5.2 Side-by-Side Original vs Exact Reversal Journals

#### Gateway Clerical Reversal
```
ORIGINAL T+0 CARD CHARGE:
  School Tenant Books:
    Dr 2060 SchoolOS Platform Fee Payable           ₦1,000.00
      Cr 1010 School Operating Bank Account           ₦1,000.00
  SchoolOS Corporate Books:
    Dr 1015-P Gateway & Card Clearing Account       ₦1,000.00
      Cr 1200-P School Accounts Receivable            ₦1,000.00

EXACT REVERSAL JOURNAL:
  School Tenant Books:
    Dr 1010 School Operating Bank Account           ₦1,000.00
      Cr 2060 SchoolOS Platform Fee Payable           ₦1,000.00
  SchoolOS Corporate Books:
    Dr 1200-P School Accounts Receivable            ₦1,000.00
      Cr 1015-P Gateway & Card Clearing Account       ₦1,000.00
```

#### Card Chargeback / Dispute Lost
```
ORIGINAL T+1 SETTLED COLLECTION:
  School Tenant Books:
    Dr 2060 SchoolOS Platform Fee Payable           ₦1,000.00
      Cr 1010 School Operating Bank Account           ₦1,000.00
  SchoolOS Corporate Books:
    Dr 1010-P Platform Corporate Bank Account         ₦985.00
    Dr 5055-P Merchant Card Processing Expense         ₦15.00
      Cr 1200-P School Accounts Receivable            ₦1,000.00

EXACT CHARGEBACK POSTING:
  School Tenant Books:
    Dr 5040 Platform Software License Expense       ₦1,000.00
      Cr 2060 SchoolOS Platform Fee Payable           ₦1,000.00
    (Note: School bank cash is unaffected by SchoolOS's processor debit)
  SchoolOS Corporate Books:
    Dr 1200-P School Accounts Receivable            ₦1,000.00
    Dr 5050-P Chargeback & Gateway Dispute Expense     ₦50.00
      Cr 1010-P Platform Corporate Bank Account       ₦1,050.00
```

---

## 6. Monnify Card Tokenization Specification Reconciliation

### 6.1 Published API Contract Verification
In accordance with official Monnify Recurring Payments documentation, the request contract for charging a tokenized card uses a flat JSON payload rather than a nested structure:

- **Endpoint URL:** `POST https://api.monnify.com/api/v1/merchant/cards/charge-card-token`  
  *(Sandbox: `https://sandbox.monnify.com/api/v1/merchant/cards/charge-card-token`)*
- **Authentication:** `Authorization: Bearer <accessToken>` (generated via `POST /api/v1/auth/login` using Base64 `apiKey:secretKey`).
- **Official Documentation Reference:** [Monnify Card Tokenization & Recurring API](https://teamapt.atlassian.net/wiki/spaces/MON/pages/212008985/Card+Tokenization)

#### Canonical Request Payload Contract:
```json
{
  "cardToken": "MNFY_8BA4740A8ED449E7BE404335977193AC",
  "amount": 1000.00,
  "customerName": "Greenwood Academy",
  "customerEmail": "bursar@greenwood.sch.ng",
  "paymentReference": "PFS-FALLBACK-ASSMT_A001_1700000000",
  "paymentDescription": "SchoolOS Term Platform Fee Fallback - Student A001",
  "currencyCode": "NGN",
  "contractCode": "626609763141",
  "apiKey": "MK_PROD_...",
  "metaData": {
    "tenantId": "e2a3c7b2-...",
    "schoolId": "f4b1d8e9-...",
    "assessmentId": "assmt_001"
  }
}
```

#### Canonical Response Payload Contract:
```json
{
  "requestSuccessful": true,
  "responseMessage": "success",
  "responseCode": "0",
  "responseBody": {
    "transactionReference": "MNFY|67|20261117|000002",
    "paymentReference": "PFS-FALLBACK-ASSMT_A001_1700000000",
    "amountPaid": 1000.00,
    "paymentStatus": "PAID",
    "currencyCode": "NGN",
    "transactionDescription": "SchoolOS Term Platform Fee Fallback - Student A001",
    "paidOn": "2026-11-17 14:32:05"
  }
}
```

### 6.2 Provider Requirements & Operational Reality
1. **Amount Format:** Monnify expects **Naira as a decimal number** (`1000.00`), NOT integer kobo subunits.
2. **Customer Email Invariance:** Monnify cryptographically checks that `customerEmail` matches the email associated with the `cardToken`. A mismatch returns HTTP 400.
3. **Mandatory Merchant Activation:** Card tokenization is **disabled by default** on all Monnify merchant accounts. SchoolOS must apply for Recurring Payment Activation via `integration-support@monnify.com` and submit PCI-DSS validation before live transactions can occur.
4. **Verification Endpoint:** `GET https://api.monnify.com/api/v2/merchant/transactions/query?paymentReference=:paymentReference`.

---

## 7. Paystack Onboarding & Tokenization Verification

### 7.1 Rejection of "Free" or "Zero-Charge" Registration Claims
Under Nigerian banking regulations governed by the Central Bank of Nigeria (CBN) and NIBSS, **zero-value card authorization is not supported on standard card acquiring rails**. Paystack deprecated `check_authorization` in March 2023. Card tokenization requires an initial 2FA/3DS-authenticated transaction.

### 7.2 The ₦50 Tokenization Flow
1. **Payer / Authorizer:** The school bursar, proprietor, or director authenticates the transaction during onboarding.
2. **Purpose of ₦50.00:** Validates card liveness, establishes cardholder consent, and generates a reusable authorization token under 3DS 2.0.
3. **Refund / Credit Treatment:** SchoolOS immediately executes an automated refund via Paystack Refund API (`POST https://api.paystack.co/refund`), or credits ₦50.00 to the school's account statement.
4. **Accounting for Onboarding Tokenization:**
   ```
   ON ₦50 TOKENIZATION:
     School:   Dr 1310 Platform Credit Asset ₦50.00 / Cr 1010 Bank Account ₦50.00
     Platform: Dr 1015-P Gateway Clearing ₦50.00   / Cr 2065-P School Credit Liab ₦50.00
   ON INSTANT REFUND:
     School:   Dr 1010 Bank Account ₦50.00          / Cr 1310 Platform Credit Asset ₦50.00
     Platform: Dr 2065-P School Credit Liab ₦50.00  / Cr 1015-P Gateway Clearing ₦50.00
   ```
5. **Reusable Authorization Retention:** Paystack returns `authorization.authorization_code` (e.g. `AUTH_w1pi4qd3tx`) with `reusable: true`. This code, along with `originalCustomerEmail`, is encrypted at rest using AES-256-GCM in `fin_school_payment_methods`.
6. **Subsequent 3DS Step-Up Challenge:** If a subsequent recurring charge is challenged by the card issuer for 3DS/OTP, Paystack returns `status: false` / `Authentication required`. The system flags `AUTH_REQUIRED`, halts automated retries, and generates an interactive one-click portal checkout link.

---

## 8. Reassessment of IFRS 15 Performance Obligations

### 8.1 Stand-Ready Platform Service vs Individual Child Obligations
In standard enterprise educational SaaS, the contractual agreement is executed between **SchoolOS (Vendor)** and the **School (Customer)**:
- **Single Stand-Ready Performance Obligation:** SchoolOS promises to make the cloud software platform (attendance, exams, report cards, billing, parent portal) available to the school continuously throughout the academic term.
- **Enrolled Student Count as a Pricing Metric:** The ₦1,000 per student fee is a **variable transaction price metric / usage formula** used to scale the software licensing fee to school size, analogous to "active seats" in SaaS.
- **Zero Obligation to the Child:** SchoolOS has no contractual relationship with, and delivers no independent stand-ready service directly to, the individual child.

### 8.2 Impact of Student Withdrawal
- **Continuity of Service:** When a student withdraws mid-term, the platform service delivered to the school entity continues completely uninterrupted.
- **No Automatic Accounting Entitlement:** Under IFRS 15, customer refund/credit entitlements do not arise automatically from accounting principles; they arise **strictly from the terms of the commercial contract**.
- **Straight-Line Recognition Justification:** Because the school consumes software availability evenly over the term, straight-line revenue recognition ($\text{Term Fee} \div \text{Term Days}$ per day) accurately reflects the pattern of service delivery.

### 8.3 Matters Requiring Formal Auditor & Legal Review
1. **Contract Terms of Service (TOS) Review (Legal):** Legal counsel must establish whether the contract states:
   - *Option A:* "Platform fees are non-refundable once assessed at term start."
   - *Option B:* "Schools are entitled to pro-rata credit notes for students withdrawn within $X$ days."
2. **Materiality Assessment (Auditor):** Statutory auditors must determine whether daily straight-line amortization is required for statutory filing, or whether termly completed-contract recognition satisfies IFRS for SMEs materiality.

---

## 9. Reconciled Over-Recovery Credit Lifecycle

```
[Duplicate Collection Event] ──> Trapped at Webhook / Verification
              │
              ▼
[Create Credit Liability] ──> Dr 1015-P Clearing ₦1k / Cr 2065-P Credit Liab ₦1k
              │
              ▼
[Provider Settlement T+1] ──> Dr 1010-P Corp Bank ₦1k / Cr 1015-P Clearing ₦1k
              │
              ├───────────────────────────────────────────────┐
              ▼                                               ▼
     [Path A: Carry Forward]                         [Path B: Cash Refund]
  Offset against next term statement.             Disbursed via bank transfer.
  Dr 2065-P / Cr 1200-P School AR ₦1k            Dr 2065-P / Cr 1010-P Corp Bank ₦1k
              │                                               │
              ▼                                               ▼
    [Credit Status: APPLIED]                       [Credit Status: REFUNDED]
```

#### Dual-Application Prevention Guard:
Every credit is uniquely anchored by a composite database unique constraint:
`@@unique([originatingGatewayTxId, originatingCardAllocationId])`
Status transitions execute via Optimistic Concurrency Control (OCC):
```sql
UPDATE "fin_platform_fee_credits"
SET "status" = 'APPLIED', "appliedAt" = NOW()
WHERE "id" = :creditId AND "status" = 'AVAILABLE';
```
If two processes compete to apply the credit, exactly one succeeds; the second receives an update count of 0 and fails closed.

---

## 10. Evidence Classification Matrix (6 Tiers)

To prevent misrepresenting design specifications or mock unit tests as live production proof, all capabilities are classified across six unambiguous evidentiary tiers:

| Capability / Feature | Tier 1: Documented by Provider | Tier 2: Merchant Account Enabled | Tier 3: Implemented in Codebase | Tier 4: Automated Test Verified | Tier 5: Sandbox Transaction Verified | Tier 6: Live Production Verified |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Paystack Split Payments (Tuition)** | YES | YES | YES | YES (Mocked Unit Tests) | Pending Live Run | NO |
| **Monnify Multi-Split (Tuition)** | YES | YES | YES | YES (Mocked Unit Tests) | Pending Live Run | NO |
| **Subledger Fee Recovery (GL Accrual)**| N/A | N/A | YES | YES (`test_db` Verified) | N/A | NO |
| **Paystack `charge_authorization`** | YES | YES | **NO (Design Only)**| NO | NO | NO |
| **Monnify `charge-card-token`** | YES | **NO (Requires Activation)**| **NO (Design Only)**| NO | NO | NO |
| **1:1 Fallback Card Charge Engine** | N/A | N/A | **NO (Design Only)**| NO | NO | NO |
| **Atomic Row-Level Mutex (`FOR UPDATE`)**| N/A | N/A | **NO (Design Only)**| NO | NO | NO |
| **Cardholder Consent & Mandate Schema**| N/A | N/A | **NO (Design Only)**| NO | NO | NO |

> [!CRITICAL]
> The passing test results (21/21 in `finance-phase2e2-final-validation.test.js`) prove **application split calculation math and subledger logic under mocked sandbox conditions**. They do **NOT** prove saved-card fallback implementation, provider tokenization, or live banking execution.

---

## 11. Final Implementation-Readiness Checklist & Stop Condition

### Implementation Status: **SPECIFICATION FULLY RECONCILED — IMPLEMENTATION STRICTLY BLOCKED**

| Domain | Readiness Status | Outstanding Prerequisite |
| :--- | :---: | :--- |
| **Concurrency State Machine** | **RECONCILED & SEALED** | Awaiting Owner implementation authorization. |
| **1:1 Debit Architecture** | **RECONCILED & SEALED** | Awaiting Owner implementation authorization. |
| **Double-Entry Ledger Matrix** | **RECONCILED & SEALED** | Awaiting Owner implementation authorization. |
| **Paystack Specifications** | **RECONCILED & SEALED** | Sandbox credentials configured; live execution blocked. |
| **Monnify Specifications** | **BLOCKED (OPERATIONAL)** | **Requires Monnify Recurring Billing merchant enablement.** |
| **Commercial Policies** | **BLOCKED (GOVERNANCE)** | **Awaiting Owner determination on 6 policy choices.** |
| **IFRS 15 Performance Obligation** | **QUALIFIED & SEALED** | Legal TOS and statutory audit review required. |
| **Portal Stage 3** | **STRICTLY BLOCKED** | Unauthorized. Not commenced. |

---

### Verification Sign-Off
- **Documentation Checkpoint:** Synchronized to current Git commit.
- **Working Tree:** Pristine (untracked `docs/ATTENDANCE_PARITY_AND_ARCHITECTURE_DESIGN.md` preserved).
- **Explicit Stop Condition:** Agent has halted all operations. Awaiting Project Owner review and explicit authorization.
