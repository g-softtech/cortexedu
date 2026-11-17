# SchoolOS v2 — Finance Phase 2E: Final Technical Reconciliation & Closure Specification

**Document Reference:** `docs/FINANCE_PLATFORM_FEE_CHANNEL_VERIFICATION_REPORT.md`  
**Milestone:** Finance Commercial Architecture Finalization / Post-Stage 2 Acceptance Gate  
**Repository:** `C:\Users\gbemi\OneDrive\Desktop\schoolOS-v2`  
**Current Baseline Checkpoint:** `25cb1613090ce8e10517c67270a1b6c5873e2331` (`25cb161`)  
**Parent Checkpoints:** `193aa04`, `5c06d09`, `3b386f7`, `2c6757a`, `8b41238`, `56a4193`  
**Branch:** `main`  
**Test Database:** `schoolos_v2_test` (81 tables, 39 applied migrations)  
**Frozen Baseline:** `schoolos_v2_dev` (strictly preserved at 21 tables)  
**Preserved Untracked Artifact:** `docs/ATTENDANCE_PARITY_AND_ARCHITECTURE_DESIGN.md` intact  

---

## 1. Executive Summary & Authorization Scope

This specification provides the final, mathematically balanced, and forensically verified architectural design for the SchoolOS ₦1,000 termly platform fee collection.

### 1.1 Strict Authorization Invariants
- **Read-Only Verification:** Pure design specification, code trace, and provider documentation reconciliation.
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

## 2. Old Checkout Sessions, Split Immutability, and Fallback Safety

### 2.1 The Provider Checkout Cancellation Limitation
Investigation of official provider documentation for Paystack and Monnify reveals an essential architectural constraint:
- **Paystack:** The Transaction API (`https://api.paystack.co/transaction`) does **NOT** provide a programmatic server-to-server endpoint to cancel, expire, or close an initialized checkout session. Once initialized via `POST /transaction/initialize`, the checkout session remains alive on Paystack's edge servers until its natural validity TTL expires (Paystack standard window is 2 hours).
- **Monnify:** Web SDK and modal checkouts initialized via `POST /api/v1/merchant/transactions/init-transaction` do **NOT** have an API cancellation endpoint.
- **Split Immutability:** Split instructions (`transaction_charge` on Paystack, `incomeSplitConfig` on Monnify) are fixed at session initialization. If a parent completes payment on an old session, the gateway clearing engine automatically deposits the platform fee into SchoolOS's master account.

### 2.2 Conclusive Session Reconciliation & Safe Fallback Policy
Because an arbitrary local timeout is **not proof** that an external checkout session is dead, the system enforces the following strict fallback rules:

```
[Candidate Assessment for Fallback]
                │
                ▼
   Is there a prior checkout allocation?
                │
        ┌───────┴───────┐
        ▼               ▼
      [NO]            [YES]
        │               │
        │               ▼
        │    Has the Provider Holding Window (2h + 30m) elapsed?
        │               │
        │        ┌──────┴──────┐
        │        ▼             ▼
        │      [NO]          [YES]
        │        │             │
        │        │             ▼
        │        │   Query Provider Status API:
        │        │   GET /transaction/verify/:ref
        │        │             │
        │        │     ┌───────┴──────────────┐
        │        │     ▼                      ▼
        │        │  [PAID]             [ABANDONED/FAILED]
        │        │     │                      │
        │        │     ▼                      ▼
        │        │  Mark RECOVERED;    Mark RESERVATION_EXPIRED;
        │        │  ABORT FALLBACK.    Safely Release Lock.
        │        │                            │
        ▼        ▼                            ▼
  [DEFER FALLBACK CHARGE] ───────────> [PROCEED TO CARD FALLBACK]
  (Keep assessment locked)             (Charge outstanding balance)
```

1. **Strict Holding Window Requirement:** If an assessment has an initialized checkout session, saved-card fallback is **STRICTLY FORBIDDEN** from charging that assessment until the provider holding window has fully elapsed:
   $$\text{HoldingWindow} = \text{ProviderMaxSessionTTL (2 hours)} + \text{SafetyBuffer (30 minutes)} = 150 \text{ minutes}$$
2. **Conclusive Status Verification:** Before any fallback charge may execute on an assessment with an earlier checkout session:
   - The system must query `GET /transaction/verify/:ref` (Paystack) or `GET /api/v2/merchant/transactions/query` (Monnify).
   - If the provider returns `status: "success"` / `"PAID"`: The gateway split succeeded. Assessment is marked `FULLY_RECOVERED`; fallback charging is **ABORTED**.
   - If the provider returns `status: "abandoned"` / `"FAILED"` AND the 150-minute holding window has elapsed: The session is conclusively verified dead. The allocation is marked `RESERVATION_EXPIRED`, releasing the assessment lock for fallback charging.
   - If the provider returns `status: "pending"` OR the holding window has not elapsed: The assessment remains **STRICTLY LOCKED** and fallback charging is **DEFERRED** to the next scheduler run.
3. **Defense-in-Depth Over-Recovery Trapping:** If an anomalous payment on an expired session clears at the bank, the webhook handler detects `assessment.status === 'FULLY_RECOVERED'`, aborts fee recovery, and diverts the incoming split to **Over-Recovery Suspense (`GL 2065-P / GL 1310`)**.

---

## 3. Crash Recovery, Durable Dispatch Intent, and Idempotency

### 3.1 Five Distinct Crash & Failure Scenarios

```
                                 [LOCAL DATABASE]
                          fin_platform_fee_allocations
                                       │
                      (1) INSERT: RESERVATION_CREATED
                                       │
                     (2) INSERT: DURABLE_DISPATCH_INTENT
                         (reference, idempotencyKey, attempt=1)
                                       │
                       ┌───────────────┴───────────────┐
                       │                               │
                       ▼                               ▼
                 [CRASH WINDOW 1]                [CRASH WINDOW 2]
                 Crashed BEFORE                  Crashed DURING
                 HTTP Socket Send                HTTP Socket Wait
                       │                               │
                       ▼                               ▼
               [HTTP Dispatch]                  [HTTP Dispatch]
             Idempotency Header Sent          Response Dropped / 504
                       │                               │
                       └───────────────┬───────────────┘
                                       │
                                       ▼
                              [PROVIDER GATEWAY]
                                       │
                       ┌───────────────┴───────────────┐
                       │                               │
                       ▼                               ▼
                 [CRASH WINDOW 3]                [CRASH WINDOW 4]
                 Provider Accepted;              Verification Query
                 Local DB Update Crashed         Temporarily Returns 404
```

| Scenario | Local State at Crash | Risk | Reconciliation & Recovery Rule |
| :--- | :--- | :--- | :--- |
| **1. Reservation committed but provider request never dispatched** | `RESERVATION_CREATED`, `dispatchAttemptedAt: null` | Assessment locked; call never made. | Sweeper identifies stale record (>5 min). Queries provider with `reference`. Provider returns 404. Sweeper waits safety buffer (15m), re-queries. If consistently 404, marks `CANCELLED_BEFORE_DISPATCH` and releases lock. |
| **2. Provider request dispatched but response lost (HTTP drop / 504)** | `PROVIDER_DISPATCHED`, `idempotencyKey` logged | Outcome uncertain; card may be debited. | Caught by timeout handler or sweeper. Record transitions to `OUTCOME_UNKNOWN` $\rightarrow$ `RECONCILIATION_REQUIRED`. **Lock is NEVER released.** Polling sweeper queries provider using durable client reference. |
| **3. Provider accepted request but local status update crashed** | Provider processed charge; local DB shows `PROVIDER_DISPATCHED` | Desynchronization between DB and gateway. | Sweeper queries provider with client reference. Provider returns HTTP 200 with `status: "success"`. Sweeper idempotently writes `TRANSACTION_SUCCEEDED` and posts T+0 ledger journals. |
| **4. Provider verification temporarily returns 404 (Indexing lag)** | Record in `RECONCILIATION_REQUIRED` | Distributed gateway replication lag. | **A single 404 is NEVER treated as terminal failure!** Treated as `OUTCOME_UNKNOWN`. Sweeper applies exponential backoff (5m, 15m, 60m, 120m). Only after multiple consecutive 404s exceeding 2 hours is terminal failure recorded. |
| **5. Provider confirms terminal failure** | Provider returns `status: "failed"` | Permanent decline (e.g. invalid token). | Authoritative terminal evidence. Record transitions to `TRANSACTION_FAILED`. Assessment lock released (or retry scheduled if soft decline). |

### 3.2 Provider Idempotency Guarantees & Residual Risks
- **Paystack:** Supports `idempotency-key` HTTP header. Re-submitting the same key within 24 hours returns the original transaction object without re-charging.
- **Monnify:** Uses unique `paymentReference`. Submitting an existing reference returns a duplicate transaction error.
- **Residual Risk:** If a client crashes and generates a *new* reference upon restart instead of reusing the persisted reference, duplicate debits can occur.  
  **Mitigation:** The client-generated `reference` and `idempotencyKey` are immutably persisted in `fin_platform_fee_allocations` **BEFORE** dispatch and reused on all verification and retry attempts.

---

## 4. Corrected Partial Recovery: The 1:1:1 Dynamic Invariant

The 1:1:1 invariant is formally corrected:  
$$\text{One Child Assessment} \iff \text{One Distinct Provider Charge / Allocation} \iff \text{One Unique Idempotency Reference}$$

> [!IMPORTANT]
> The fallback charge amount is **dynamically calculated as `assessment.outstandingAmount`**, NEVER a hardcoded ₦1,000!

### Dynamic Calculation Examples

| Assessment Scenario | Assessed | Prior Gateway Recovered | Outstanding Amount | Fallback Card Charge Amount | Action & Ledger Result |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **Full Outstanding Liability** | ₦1,000.00 | ₦0.00 | **₦1,000.00** | **₦1,000.00** | Full fallback charge executed; clears remaining liability. |
| **Partial Gateway Recovery** | ₦1,000.00 | ₦600.00 (split from ₦15k fee) | **₦400.00** | **₦400.00** | Fallback charges exactly ₦400.00; clears remaining liability. |
| **Fully Recovered via Gateway**| ₦1,000.00 | ₦1,000.00 | **₦0.00** | **₦0.00 (Skipped)** | Zero charge generated. Assessment already `FULLY_RECOVERED`. |
| **Unresolved Prior Transaction**| ₦1,000.00 | ₦0.00 | **₦1,000.00** | **₦0.00 (Blocked)** | In-flight claim exists (`RESERVED` / `PENDING`). Blocked from new debits. |

---

## 5. Corrected Accounting: Rebuilt General Ledger Matrix

### 5.1 Codebase Trace & Corporate Ledger Reality
- **Tenant General Ledger:** Tracked in `FinAccount`, `FinPayment`, and `FinInvoice` within school tenant scope. Implemented in `apps/api/src/modules/finance/services/platform-commercial.service.ts`.
- **SchoolOS Corporate Ledger (`1010-P`, `1015-P`, `1200-P`, `2030-P`, `2065-P`):**  
  Forensic code inspection reveals that `recordPlatformFeeRemittance` (lines 902–915) returns corporate accounting lines as **plain JSON response metadata**. There is **NO** separate corporate multi-ledger database table in the current schema.  
  **All SchoolOS Corporate Ledger entries remain DESIGN ONLY — NOT IMPLEMENTED.**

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

SchoolOS Platform Corporate General Ledger (DESIGN ONLY):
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

### 5.2 Comprehensive Balanced Ledger Matrix

| # | Operational Event | School Tenant General Ledger | SchoolOS Platform Corporate Ledger | Physical Cash Flow | Implementation Reality |
| :-: | :--- | :--- | :--- | :--- | :--- |
| **1** | **Term Assessment Run** | `Dr 5040 Platform Exp ₦1,000`<br>`Cr 2060 Platform Pay ₦1,000` | `Dr 1200-P School AR ₦1,000`<br>`Cr 2030-P Deferred Rev ₦1,000` | Zero cash movement. Software licensing debt accrued. | **IMPLEMENTED (Tenant)**<br>*Corporate: Design Only* |
| **2** | **Saved-Card Debit Card Charge (T+0)** | `Dr 2060 Platform Pay ₦1,000`<br>`Cr 1010 School Bank ₦1,000` | `Dr 1015-P Platform Clr ₦1,000`<br>`Cr 1200-P School AR ₦1,000` | School bank account debited. Funds held in gateway clearing pool. | **DESIGN ONLY — NOT IMPLEMENTED** |
| **3** | **Saved-Card Credit Card Charge (T+0)**| `Dr 2060 Platform Pay ₦1,000`<br>`Cr 2015 Credit Card Liab ₦1,000` | `Dr 1015-P Platform Clr ₦1,000`<br>`Cr 1200-P School AR ₦1,000` | Corporate credit card limit utilized. Debt owed to card issuer. | **DESIGN ONLY — NOT IMPLEMENTED** |
| **4** | **Provider Fee (Platform Absorbs)** | *Zero Entry* | `Dr 1010-P Corp Bank ₦985`<br>`Dr 5055-P Card Fee Exp ₦15`<br>`Cr 1015-P Platform Clr ₦1,000` | Gateway withholds 1.5% fee; deposits net cash into SchoolOS bank. | **DESIGN ONLY — NOT IMPLEMENTED** |
| **5** | **Provider Fee (School Absorbs)** | `Dr 2060 Platform Pay ₦1,000`<br>`Dr 5045 Card Fee Exp ₦15.23`<br>`Cr 1010 School Bank ₦1,015.23` | `Dr 1010-P Corp Bank ₦1,000`<br>`Cr 1200-P School AR ₦1,000` | School card debited gross ₦1,015.23; net ₦1,000 remitted to SchoolOS. | **DESIGN ONLY — NOT IMPLEMENTED** |
| **6** | **Settlement Confirmed (T+1 Payout)** | *Zero Entry* | `Dr 1010-P Corp Bank ₦985`<br>`Dr 5055-P Card Fee Exp ₦15`<br>`Cr 1015-P Platform Clr ₦1,000` | Provider NIP/ACH bank transfer clears into SchoolOS corporate bank account. | **IMPLEMENTED (Batch)**<br>*Corporate: Design Only* |
| **7** | **Debit Card Chargeback Lost** | `Dr 1010 School Bank ₦1,000`<br>`Cr 2060 Platform Pay ₦1,000` | `Dr 1200-P School AR ₦1,000`<br>`Dr 5050-P Dispute Exp ₦50`<br>`Cr 1010-P Corp Bank ₦1,050` | Bank credits school account; claws back cash + fee from SchoolOS bank. | **DESIGN ONLY — NOT IMPLEMENTED** |
| **8** | **Credit Card Chargeback Lost** | `Dr 2015 Credit Card Liab ₦1,000`<br>`Cr 2060 Platform Pay ₦1,000` | `Dr 1200-P School AR ₦1,000`<br>`Dr 5050-P Dispute Exp ₦50`<br>`Cr 1010-P Corp Bank ₦1,050` | Issuer reverses card charge; claws back cash + fee from SchoolOS bank. | **DESIGN ONLY — NOT IMPLEMENTED** |
| **9** | **Gateway Clerical Reversal** | `Dr 1010 School Bank ₦1,000`<br>`Cr 2060 Platform Pay ₦1,000` | `Dr 1200-P School AR ₦1,000`<br>`Cr 1015-P Platform Clr ₦1,000` | Gateway cancels clerical error before payout. Mirror reversal. | **DESIGN ONLY — NOT IMPLEMENTED** |
| **10** | **Duplicate Collection (Over-Recovery)**| `Dr 1310 Platform Credit ₦1,000`<br>`Cr 1010 School Bank ₦1,000` | `Dr 1015-P Platform Clr ₦1,000`<br>`Cr 2065-P Credit Liab ₦1,000` | Second ₦1,000 clears in platform clearing; liability to school recorded. | **DESIGN ONLY — NOT IMPLEMENTED** |
| **11** | **Refund of Duplicate Collection** | `Dr 1010 School Bank ₦1,000`<br>`Cr 1310 Platform Credit ₦1,000` | `Dr 2065-P Credit Liab ₦1,000`<br>`Cr 1010-P Corp Bank ₦1,000` | SchoolOS disburses outbound refund via bank transfer or provider API. | **DESIGN ONLY — NOT IMPLEMENTED** |
| **12** | **Failed Provider Settlement Payout** | *Zero Entry* | `Dr 1210-P Dispute AR ₦1,000`<br>`Cr 1015-P Platform Clr ₦1,000` | Provider freezes payout; SchoolOS recognizes receivable against provider. | **DESIGN ONLY — NOT IMPLEMENTED** |
| **13** | **Offline Remittance (Cash/POS/PFS-)** | `Dr 2060 Platform Pay ₦1,000`<br>`Cr 1010 School Bank ₦1,000` | `Dr 1010-P Corp Bank ₦1,000`<br>`Cr 1200-P School AR ₦1,000` | School bursar transfers funds manually via NIP to SchoolOS corporate bank. | **IMPLEMENTED (Tenant)**<br>*Corporate: Design Only* |

### 5.3 Side-by-Side Original vs Reversal Journals

#### Debit Card: Original vs Reversal vs Chargeback
```
ORIGINAL T+0 DEBIT CARD CHARGE:
  School Tenant Books:
    Dr 2060 SchoolOS Platform Fee Payable           ₦1,000.00
      Cr 1010 School Operating Bank Account           ₦1,000.00
  SchoolOS Corporate Books (Design Only):
    Dr 1015-P Gateway & Card Clearing Account       ₦1,000.00
      Cr 1200-P School Accounts Receivable            ₦1,000.00

EXACT PRE-SETTLEMENT CLERICAL REVERSAL:
  School Tenant Books:
    Dr 1010 School Operating Bank Account           ₦1,000.00
      Cr 2060 SchoolOS Platform Fee Payable           ₦1,000.00
  SchoolOS Corporate Books (Design Only):
    Dr 1200-P School Accounts Receivable            ₦1,000.00
      Cr 1015-P Gateway & Card Clearing Account       ₦1,000.00

EXACT POST-SETTLEMENT CHARGEBACK:
  School Tenant Books:
    Dr 1010 School Operating Bank Account           ₦1,000.00
      Cr 2060 SchoolOS Platform Fee Payable           ₦1,000.00
  SchoolOS Corporate Books (Design Only):
    Dr 1200-P School Accounts Receivable            ₦1,000.00
    Dr 5050-P Chargeback & Gateway Dispute Expense     ₦50.00
      Cr 1010-P Platform Corporate Bank Account       ₦1,050.00
```

#### Credit Card: Original vs Reversal vs Chargeback
```
ORIGINAL T+0 CREDIT CARD CHARGE:
  School Tenant Books:
    Dr 2060 SchoolOS Platform Fee Payable           ₦1,000.00
      Cr 2015 Corporate Credit Card Liability         ₦1,000.00
  SchoolOS Corporate Books (Design Only):
    Dr 1015-P Gateway & Card Clearing Account       ₦1,000.00
      Cr 1200-P School Accounts Receivable            ₦1,000.00

EXACT POST-SETTLEMENT CHARGEBACK:
  School Tenant Books:
    Dr 2015 Corporate Credit Card Liability         ₦1,000.00
      Cr 2060 SchoolOS Platform Fee Payable           ₦1,000.00
  SchoolOS Corporate Books (Design Only):
    Dr 1200-P School Accounts Receivable            ₦1,000.00
    Dr 5050-P Chargeback & Gateway Dispute Expense     ₦50.00
      Cr 1010-P Platform Corporate Bank Account       ₦1,050.00
```

---

## 6. Monnify Card Tokenization API Specification Reconciliation

The official published contract for Monnify Card Tokenization ([Monnify Card Tokenization Guide](https://teamapt.atlassian.net/wiki/spaces/MON/pages/212008985/Card+Tokenization)) is confirmed as a **flat JSON payload**:

- **Endpoint URL:** `POST https://api.monnify.com/api/v1/merchant/cards/charge-card-token`
- **Authentication:** `Authorization: Bearer <accessToken>` (obtained via `POST /api/v1/auth/login`)
- **Published Request Contract:**
  ```json
  {
    "cardToken": "MNFY_8BA4740A8ED449E7BE404335977193AC",
    "amount": 400.00,
    "customerName": "Greenwood Academy",
    "customerEmail": "bursar@greenwood.sch.ng",
    "paymentReference": "PFS-FALLBACK-ASSMT_A001_1700000000",
    "paymentDescription": "SchoolOS Term Platform Fee Fallback - Assessment A001",
    "currencyCode": "NGN",
    "contractCode": "626609763141",
    "apiKey": "MK_PROD_...",
    "metaData": {
      "tenantId": "e2a3c7b2-...",
      "assessmentId": "assmt_001"
    }
  }
  ```
- **Published Response Contract:**
  ```json
  {
    "requestSuccessful": true,
    "responseMessage": "success",
    "responseCode": "0",
    "responseBody": {
      "transactionReference": "MNFY|67|20261117|000002",
      "paymentReference": "PFS-FALLBACK-ASSMT_A001_1700000000",
      "amountPaid": 400.00,
      "paymentStatus": "PAID",
      "currencyCode": "NGN",
      "paidOn": "2026-11-17 14:32:05"
    }
  }
  ```
- **Currency & Amount:** Naira decimal format (`400.00`), NOT kobo subunits.
- **Customer Email Matching:** `customerEmail` must match the email registered during token generation.
- **Merchant Activation Prerequisite:** Card tokenization is **disabled by default**. SchoolOS must apply for Recurring Payment Activation via `integration-support@monnify.com` and submit PCI-DSS validation before live transactions can occur.
- **Verification Endpoint:** `GET https://api.monnify.com/api/v2/merchant/transactions/query?paymentReference=:paymentReference`.

---

## 7. Paystack Onboarding & Tokenization Verification

- **Zero-Value Tokenization Rejection:** Under CBN/NIBSS regulations, zero-charge card authorization is not supported. `check_authorization` was deprecated in March 2023. Tokenization requires an initial 3DS-authenticated transaction.
- **The ₦50.00 Tokenization Flow:**
  - *Authorizer:* The school bursar, proprietor, or director authenticates via 3DS during onboarding.
  - *Purpose:* Validates card liveness and generates a reusable authorization token under 3DS 2.0.
  - *Treatment:* SchoolOS immediately executes an automated refund via `POST https://api.paystack.co/refund`, or credits ₦50.00 to the school's account statement.
  - *Accounting:*
    ```
    ON ₦50 CHARGE:
      School:   Dr 1310 Platform Credit Asset ₦50 / Cr 1010 Bank ₦50
      Platform: Dr 1015-P Clearing ₦50           / Cr 2065-P Credit Liab ₦50
    ON INSTANT REFUND:
      School:   Dr 1010 Bank ₦50                 / Cr 1310 Platform Credit Asset ₦50
      Platform: Dr 2065-P Credit Liab ₦50        / Cr 1015-P Clearing ₦50
    ```
- **Mandate Consent & Token Storage:** The cardholder signs an explicit online mandate. `authorization.authorization_code` and `originalCustomerEmail` are encrypted at rest using AES-256-GCM in `fin_school_payment_methods`.
- **Subsequent 3DS Step-Up Challenge:** If a card issuer challenges a recurring debit, Paystack returns `status: false` / `Authentication required`. The system flags `AUTH_REQUIRED`, halts automated headless retries, and sends an interactive portal checkout link.

---

## 8. Reassessment of IFRS 15 Performance Obligations

1. **Single Stand-Ready Service:** SchoolOS promises to make the cloud software platform continuously available to the school entity throughout the academic term. This is a **single stand-ready performance obligation to the school**.
2. **Pricing Metric vs Child Obligation:** The ₦1,000 per student fee is a **variable transaction price metric / usage scaling formula**, NOT distinct performance obligations to individual children.
3. **Student Withdrawal Impact:** A student withdrawal does not alter the platform service delivered to the school entity.
4. **Accounting Requirements vs Commercial Terms:** IFRS 15 does not mandate refund or credit cutoffs upon student withdrawal. Withdrawal credit entitlements are **commercial contract choices** governed by the Terms of Service (TOS), not accounting mandates.
5. **Matters Requiring Review:** Contract refund clauses require formal legal TOS review; daily straight-line amortization vs term-end recognition requires statutory auditor materiality sign-off.

---

## 9. Six-Tier Evidence Classification Matrix

| Capability / Feature | Tier 1: Documented by Provider | Tier 2: Merchant Enabled | Tier 3: Implemented in Codebase | Tier 4: Automated Test Verified | Tier 5: Sandbox Verified | Tier 6: Live Production Verified |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Paystack Split Payments (Tuition)** | YES | YES | YES | YES (Mocked Unit Tests) | Pending Live Run | NO |
| **Monnify Multi-Split (Tuition)** | YES | YES | YES | YES (Mocked Unit Tests) | Pending Live Run | NO |
| **Subledger Fee Recovery (GL Accrual)**| N/A | N/A | YES | YES (`test_db` Verified) | N/A | NO |
| **Paystack `charge_authorization`** | YES | YES | **NO (Design Only)**| NO | NO | NO |
| **Monnify `charge-card-token`** | YES | **NO (Pending Activation)**| **NO (Design Only)**| NO | NO | NO |
| **1:1 Fallback Card Charge Engine** | N/A | N/A | **NO (Design Only)**| NO | NO | NO |
| **Atomic Row-Level Mutex (`FOR UPDATE`)**| N/A | N/A | **NO (Design Only)**| NO | NO | NO |
| **Cardholder Consent & Mandate Schema**| N/A | N/A | **NO (Design Only)**| NO | NO | NO |
| **SchoolOS Corporate General Ledger** | N/A | N/A | **NO (Design Only)**| NO | NO | NO |

> [!CRITICAL]
> The passing test results (21/21 in `finance-phase2e2-final-validation.test.js`) validate **application split calculation math and subledger logic under mocked sandbox conditions**. They do **NOT** prove saved-card fallback implementation, provider tokenization, or live banking execution.

---

## 10. Deliverables & Explicit Stop Condition

- **Git Commit:** Synchronized to current Git commit.
- **Parent Commit:** `25cb1613090ce8e10517c67270a1b6c5873e2331` (`25cb161`)
- **Working Tree:** Pristine (untracked `docs/ATTENDANCE_PARITY_AND_ARCHITECTURE_DESIGN.md` preserved).
- **Execution State:** **STRICTLY STOPPED.** No saved-card fallback implementation has been started, Portal Stage 3 is not commenced, and the agent awaits explicit Project Owner review and authorization.
