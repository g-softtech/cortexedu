# SchoolOS v2 — Finance Phase 2E: Final Technical Reconciliation & Provider Evidence Specification

**Document Reference:** `docs/FINANCE_PLATFORM_FEE_CHANNEL_VERIFICATION_REPORT.md`  
**Milestone:** Finance Commercial Architecture Finalization / Post-Stage 2 Acceptance Gate  
**Repository:** `C:\Users\gbemi\OneDrive\Desktop\schoolOS-v2`  
**Current Baseline Checkpoint:** `3c93d703f5c6697dfa7db3176bc19e2fd0bda6aa` (`3c93d70`)  
**Parent Checkpoints:** `25cb161`, `193aa04`, `5c06d09`, `3b386f7`, `2c6757a`, `8b41238`, `56a4193`  
**Branch:** `main`  
**Test Database:** `schoolos_v2_test` (81 tables, 39 applied migrations)  
**Frozen Baseline:** `schoolos_v2_dev` (strictly preserved at 21 tables)  
**Preserved Untracked Artifact:** `docs/ATTENDANCE_PARITY_AND_ARCHITECTURE_DESIGN.md` intact  

---

## 1. Executive Summary & Authorization Scope

This specification provides the **final, evidence-grounded technical reconciliation** of the SchoolOS ₦1,000 termly platform fee collection architecture, resolving all prior assumptions regarding provider session expiry, API idempotency headers, Monnify card charging endpoints, debit vs credit card chargeback mechanics, and corporate ledger database status.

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

## 2. Provider Checkout Holding-Window Evidence

### 2.1 Provider Session Cancellation Limitation
Neither Paystack nor Monnify provides an API endpoint to programmatically cancel or close an in-flight, uncompleted checkout session:
- **Paystack:** Once initialized via `POST /transaction/initialize`, Paystack checkout sessions do NOT have a server-to-server cancellation endpoint (there is no `/transaction/cancel`).
- **Monnify:** Web checkout sessions initialized via `POST /api/v1/merchant/transactions/init-transaction` do NOT have an API cancellation endpoint.
- **Immutability Axiom:** Split instructions (`transaction_charge` on Paystack, `incomeSplitConfig` on Monnify) are fixed at session initialization. If a parent completes payment on an open checkout, the gateway clearing engine automatically deposits the platform fee into SchoolOS's master account.

### 2.2 Provider-Specific Expiry & Holding-Window Rules
The universal 150-minute assumption is formally replaced by a **provider-specific holding-window rule**:

$$\text{HoldingWindow} = \text{ActualConfiguredCheckoutExpiry} + \text{DocumentedSafetyBuffer}$$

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
        │    Identify Payment Gateway Provider:
        │               │
        │       ┌───────┴───────────────────────────────┐
        │       ▼                                       ▼
        │   [PAYSTACK]                              [MONNIFY]
        │   Fetch Timeout via API:                  Documented Hosted Checkout
        │   GET /integration/                       TTL = 40 minutes (2400s)
        │   payment_session_timeout                 Buffer = 20 minutes (1200s)
        │       │                                       │
        │   ┌───┴───────────────────────┐               │
        │   ▼                           ▼               ▼
        │ [Timeout > 0]             [Timeout = 0]   [Holding Window = 60 min]
        │ Holding Window =          Disabled/Unset:     │
        │ Timeout + 30 min Buffer   INDEFINITE HOLD     │
        │   │                           │               │
        │   └───────────┬───────────────┘               │
        │               │                               │
        │               ▼                               ▼
        │    Has the Provider-Specific Holding Window elapsed?
        │               │
        │        ┌──────┴──────┐
        │        ▼             ▼
        │      [NO]          [YES]
        │        │             │
        │        │             ▼
        │        │   Query Provider Status API:
        │        │   GET /transaction/verify/:ref (Paystack)
        │        │   GET /merchant/transactions/query (Monnify)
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

#### Paystack Holding-Window Rule:
1. **Dynamic Configuration Discovery:** SchoolOS queries Paystack's official Fetch Payment Session Timeout API:
   - Endpoint: `GET https://api.paystack.co/integration/payment_session_timeout`
   - Response: `{ status: true, message: "Payment session timeout retrieved", data: { payment_session_timeout: 1800 } }`
2. **Configured Timeout Active ($\text{Timeout} > 0$):**
   $$\text{HoldingWindow}_{\text{Paystack}} = \text{payment\_session\_timeout (seconds)} + 1800 \text{ seconds (30m buffer)}$$
   *(e.g., if configured at 30 minutes, Holding Window = 60 minutes; if configured at 120 minutes, Holding Window = 150 minutes).*
3. **Timeout Disabled ($\text{Timeout} = 0$):** If the merchant account has set the timeout to `0` (or if the configuration cannot be retrieved), the checkout session carries **NO automatic expiry**. It must be treated as **potentially payable indefinitely**.
4. **Authoritative Evidence Requirement:** The assessment lock may **ONLY** be released if `GET https://api.paystack.co/transaction/verify/:reference` explicitly returns terminal status (`status: "abandoned"` or `status: "failed"`). If status remains `pending` or ambiguous, the assessment remains **STRICTLY LOCKED** and fallback charging is **DEFERRED**.

#### Monnify Holding-Window Rule:
1. **Documented Expiry (Hosted Checkout):** Monnify's official developer documentation specifies that dynamic virtual account numbers and hosted `checkoutUrl` sessions generated via `/api/v1/merchant/transactions/init-transaction` carry a fixed validity window of **40 minutes (2400 seconds)**.
2. **Product-Specific Scope:** This 40-minute window applies strictly to Monnify Hosted Checkout / dynamic transfer checkouts; it does **NOT** apply to static reserved virtual accounts or direct API card charges.
3. **Monnify Holding Window:**
   $$\text{HoldingWindow}_{\text{Monnify}} = 2400 \text{ seconds (40 min)} + 1200 \text{ seconds (20 min buffer)} = 3600 \text{ seconds (60 minutes)}$$
4. **Authoritative Verification:** After 60 minutes have elapsed, the system queries `GET https://api.monnify.com/api/v2/merchant/transactions/query?paymentReference=:paymentReference`. Only if Monnify confirms status `EXPIRED` or `FAILED` is the allocation marked `RESERVATION_EXPIRED` and the lock released.

---

## 3. Paystack Idempotency Claims Reconciliation

### 3.1 Idempotency Header vs Unique Reference
Forensic review of Paystack API documentation ([Paystack Recurring Charges API](https://paystack.com/docs/payments/recurring-charges/)) reveals:
- **No Documented HTTP `Idempotency-Key` Header:** Paystack does **NOT** document a universal `Idempotency-Key` or `idempotency-key` HTTP header with a 24-hour response caching guarantee for `POST /transaction/charge_authorization`. Claims of an HTTP header guarantee are **formally retracted**.
- **The Body `reference` Parameter:** Paystack's documented idempotency mechanism for `/transaction/charge_authorization` is the **client-supplied `reference` parameter** in the JSON request body.

### 3.2 Documented Paystack Retry & Verification Protocol
1. **Unique Reference Enforcement:** When submitting a charge authorization request:
   ```json
   {
     "authorization_code": "AUTH_w1pi4qd3tx",
     "email": "bursar@greenwood.sch.ng",
     "amount": 40000,
     "reference": "PFS-FALLBACK-ASSMT_A001_1700000000"
   }
   ```
   Paystack enforces that `reference` is unique across the merchant integration.
2. **Duplicate-Reference Behavior:** If a charge is submitted with a `reference` that has already been successfully processed or is currently processing, Paystack rejects the request with a duplicate reference error (`Duplicate Transaction Reference`).
3. **Safe Retry Protocol for Lost Responses (HTTP 504 / Network Drops):**
   - If an outbound call to `charge_authorization` drops or times out, the application **MUST NOT** generate a new reference.
   - The application **MUST NOT** blindly re-post `charge_authorization` with the same reference.
   - **Correct Safe Protocol:** Query Paystack's transaction verification endpoint:
     `GET https://api.paystack.co/transaction/verify/:reference`
     using the client-persisted reference.
   - If `verify` returns `status: "success"`, the charge succeeded; post T+0 ledger.
   - If `verify` returns `status: "failed"`, the charge failed; handle decline.
4. **Residual Uncertainty & 404 Handling:**
   - In distributed gateway clusters, a newly submitted transaction may take up to several minutes to replicate to the read-replicas queried by `/transaction/verify/:ref`.
   - **Strict Rule:** A 404 response from `/transaction/verify/:ref` is **NEVER treated as proof that the charge was not made**. It is treated as `OUTCOME_UNKNOWN`. The system must poll with exponential backoff across a 2-hour window before any operation can be considered dead.

---

## 4. Monnify Saved-Card Charge API Specification Reconciliation

Official developer documentation reveals **two distinct Monnify card charging architectures** across different versions of Monnify's API. Because SchoolOS has not yet performed live sandbox testing with Monnify merchant operations, this section presents both contracts and classifies the active production endpoint as **PROVIDER CONFIRMATION REQUIRED**.

### 4.1 Endpoint A: Newer Monnify Direct Card Charge API
- **Endpoint URL:** `POST https://api.monnify.com/api/v1/merchant/cards/charge`  
  *(Sandbox: `https://sandbox.monnify.com/api/v1/merchant/cards/charge`)*
- **Authentication:** `Authorization: Bearer <accessToken>` (via `POST /api/v1/auth/login`)
- **Two-Stage Execution Flow:**
  1. *Step 1 (Initialize):* Call `POST /api/v1/merchant/transactions/init-transaction` passing:
     ```json
     {
       "amount": 400.00,
       "customerName": "Greenwood Academy",
       "customerEmail": "bursar@greenwood.sch.ng",
       "paymentReference": "PFS-FALLBACK-ASSMT_A001_1700000000",
       "paymentDescription": "SchoolOS Term Platform Fee Fallback",
       "currencyCode": "NGN",
       "contractCode": "626609763141"
     }
     ```
     Returns a Monnify tracking reference: `transactionReference: "MNFY|67|20240701|000002"`.
  2. *Step 2 (Charge Token):* Call `POST /api/v1/merchant/cards/charge` passing:
     ```json
     {
       "transactionReference": "MNFY|67|20240701|000002",
       "collectionChannel": "API_NOTIFICATION",
       "card": {
         "cardToken": "MNFY_8BA4740A8ED449E7BE404335977193AC"
       }
     }
     ```

### 4.2 Endpoint B: Legacy / Dedicated Token Charge API
- **Endpoint URL:** `POST https://api.monnify.com/api/v1/merchant/cards/charge-card-token`
- **Authentication:** `Authorization: Bearer <accessToken>`
- **Single-Stage Flat Payload:**
  ```json
  {
    "cardToken": "MNFY_8BA4740A8ED449E7BE404335977193AC",
    "amount": 400.00,
    "customerName": "Greenwood Academy",
    "customerEmail": "bursar@greenwood.sch.ng",
    "paymentReference": "PFS-FALLBACK-ASSMT_A001_1700000000",
    "paymentDescription": "SchoolOS Term Platform Fee Fallback",
    "currencyCode": "NGN",
    "contractCode": "626609763141",
    "apiKey": "MK_PROD_...",
    "metaData": { "assessmentId": "assmt_001" }
  }
  ```

### 4.3 Monnify Technical Invariants & Critical Discrepancy Classification
1. **Amount Units:** Monnify represents amounts in **Naira decimal format** (e.g. `amount: 400.00`), NOT integer kobo minor units.
2. **Currency Code:** Must be explicitly set to `"NGN"`.
3. **Exact Partial Recovery Support:** Both endpoints support arbitrary decimal amounts, enabling exact partial recovery (e.g. ₦400.00).
4. **Token Retrieval:** The `cardToken` is generated after a successful card transaction and retrieved from `responseBody.cardDetails.cardToken` via `GET /api/v2/merchant/transactions/query`.
5. **Customer Email Invariance:** Monnify cryptographically validates that `customerEmail` matches the email associated with the token.
6. **Discrepancy Status:**
   > [!WARNING]
   > **CLASSIFICATION: PROVIDER CONFIRMATION REQUIRED.**  
   > Whether Monnify requires the newer two-stage `POST /api/v1/merchant/cards/charge` or continues to support the flat `POST /api/v1/merchant/cards/charge-card-token` cannot be assumed from documentation alone. Written confirmation from Monnify Integration Support (`integration-support@monnify.com`) and sandbox testing are mandatory prerequisites before Phase 2E implementation.

---

## 5. Corrected Commercial & Accounting Design

### 5.1 The Corrected 1:1:1 Dynamic Partial Recovery Invariant
The 1:1:1 invariant is:
$$\text{One Child Assessment} \iff \text{One Distinct Provider Charge / Allocation} \iff \text{One Unique Idempotency Reference}$$

$$\text{FallbackChargeAmount} = \text{assessment.outstandingAmount}$$

- **Assessed ₦1,000, Recovered ₦0:** Fallback charges **₦1,000.00**.
- **Assessed ₦1,000, Previously Recovered ₦600 via Split:** Fallback charges **₦400.00**.
- **Assessed ₦1,000, Fully Recovered ₦1,000:** Fallback charges **₦0.00 (Skipped)**.
- **Unresolved Prior Transaction (`RESERVED` / `PENDING` / `UNKNOWN`):** Fallback charges **₦0.00 (Strictly Blocked)**.

### 5.2 Corporate General Ledger Database Reality Check
- **Tenant General Ledger:** Implemented in PostgreSQL (`FinAccount`, `FinPayment`, `FinInvoice`) in `apps/api/src/modules/finance/services/platform-commercial.service.ts`.
- **SchoolOS Corporate General Ledger (`1010-P`, `1015-P`, `1200-P`, `2030-P`, `2065-P`):**  
  Forensic code inspection confirms that `recordPlatformFeeRemittance` (lines 902–915) returns corporate accounting entries as **plain JSON response metadata**. There are **NO database corporate multi-ledger tables in PostgreSQL**.  
  **All SchoolOS Corporate Ledger entries remain DESIGN ONLY — NOT IMPLEMENTED.**

> [!NOTE]
> **ACCOUNTING DESIGN DISCLAIMER:**  
> The journal entries below represent **accounting design specifications** pending reconciliation against actual provider settlement statements, cardholder statements, chargeback mechanics, and qualified statutory accounting review. Assumed provider cash flows are not live-verified facts.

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

SchoolOS Platform Corporate General Ledger (DESIGN ONLY — NOT IMPLEMENTED):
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

### 5.3 Balanced General Ledger Matrix

| # | Operational Event | School Tenant General Ledger | SchoolOS Platform Corporate Ledger (Design Only) | Physical Cash Movement | Implementation Reality |
| :-: | :--- | :--- | :--- | :--- | :--- |
| **1** | **Term Assessment Run** | `Dr 5040 Platform Exp ₦1,000`<br>`Cr 2060 Platform Pay ₦1,000` | `Dr 1200-P School AR ₦1,000`<br>`Cr 2030-P Deferred Rev ₦1,000` | Zero cash movement. Debt accrued. | **IMPLEMENTED (Tenant)**<br>*Corporate: Design Only* |
| **2** | **Partial Fallback Debit Card Charge (T+0)** | `Dr 2060 Platform Pay ₦400`<br>`Cr 1010 School Bank ₦400` | `Dr 1015-P Platform Clr ₦400`<br>`Cr 1200-P School AR ₦400` | School bank account debited ₦400. Funds in clearing pool. | **DESIGN ONLY — NOT IMPLEMENTED** |
| **3** | **Partial Fallback Credit Card Charge (T+0)**| `Dr 2060 Platform Pay ₦400`<br>`Cr 2015 Credit Card Liab ₦400` | `Dr 1015-P Platform Clr ₦400`<br>`Cr 1200-P School AR ₦400` | Corporate credit card limit utilized. Debt owed to card issuer. | **DESIGN ONLY — NOT IMPLEMENTED** |
| **4** | **Provider Processing Fee (Platform Absorbs)** | *Zero Entry* | `Dr 1010-P Corp Bank ₦394`<br>`Dr 5055-P Card Fee Exp ₦6`<br>`Cr 1015-P Platform Clr ₦400` | Gateway withholds 1.5% fee (₦6); deposits net cash (₦394). | **DESIGN ONLY — NOT IMPLEMENTED** |
| **5** | **Provider Processing Fee (School Absorbs)** | `Dr 2060 Platform Pay ₦400`<br>`Dr 5045 Card Fee Exp ₦6.09`<br>`Cr 1010 School Bank ₦406.09` | `Dr 1010-P Corp Bank ₦400`<br>`Cr 1200-P School AR ₦400` | School card debited gross ₦406.09; net ₦400 remitted. | **DESIGN ONLY — NOT IMPLEMENTED** |
| **6** | **Settlement Confirmed (T+1 Payout)** | *Zero Entry* | `Dr 1010-P Corp Bank ₦394`<br>`Dr 5055-P Card Fee Exp ₦6`<br>`Cr 1015-P Platform Clr ₦400` | Provider NIP/ACH bank transfer clears into SchoolOS bank. | **IMPLEMENTED (Batch)**<br>*Corporate: Design Only* |
| **7** | **Debit Card Chargeback Lost** | `Dr 1010 School Bank ₦400`<br>`Cr 2060 Platform Pay ₦400` | `Dr 1200-P School AR ₦400`<br>`Dr 5050-P Dispute Exp ₦50`<br>`Cr 1010-P Corp Bank ₦450` | Bank credits school account; claws back cash + fee from SchoolOS. | **DESIGN ONLY — NOT IMPLEMENTED** |
| **8** | **Credit Card Chargeback Lost** | `Dr 2015 Credit Card Liab ₦400`<br>`Cr 2060 Platform Pay ₦400` | `Dr 1200-P School AR ₦400`<br>`Dr 5050-P Dispute Exp ₦50`<br>`Cr 1010-P Corp Bank ₦450` | Issuer reverses card charge; claws back cash + fee from SchoolOS. | **DESIGN ONLY — NOT IMPLEMENTED** |
| **9** | **Gateway Clerical Reversal (Pre-Settlement)** | `Dr 1010 School Bank ₦400`<br>`Cr 2060 Platform Pay ₦400` | `Dr 1200-P School AR ₦400`<br>`Cr 1015-P Platform Clr ₦400` | Gateway cancels clerical error before payout. Mirror reversal. | **DESIGN ONLY — NOT IMPLEMENTED** |
| **10** | **Duplicate Collection (Over-Recovery)**| `Dr 1310 Platform Credit ₦1,000`<br>`Cr 1010 School Bank ₦1,000` | `Dr 1015-P Platform Clr ₦1,000`<br>`Cr 2065-P Credit Liab ₦1,000` | Second ₦1,000 clears in clearing; liability to school recorded. | **DESIGN ONLY — NOT IMPLEMENTED** |
| **11** | **Refund of Duplicate Collection** | `Dr 1010 School Bank ₦1,000`<br>`Cr 1310 Platform Credit ₦1,000` | `Dr 2065-P Credit Liab ₦1,000`<br>`Cr 1010-P Corp Bank ₦1,000` | SchoolOS disburses outbound refund via bank transfer. | **DESIGN ONLY — NOT IMPLEMENTED** |
| **12** | **Failed Provider Settlement Payout** | *Zero Entry* | `Dr 1210-P Dispute AR ₦400`<br>`Cr 1015-P Platform Clr ₦400` | Provider freezes payout; SchoolOS recognizes dispute receivable. | **DESIGN ONLY — NOT IMPLEMENTED** |
| **13** | **Offline Remittance (Cash/POS/PFS-)** | `Dr 2060 Platform Pay ₦1,000`<br>`Cr 1010 School Bank ₦1,000` | `Dr 1010-P Corp Bank ₦1,000`<br>`Cr 1200-P School AR ₦1,000` | School bursar transfers funds manually via NIP to SchoolOS. | **IMPLEMENTED (Tenant)**<br>*Corporate: Design Only* |

### 5.4 Side-by-Side Original vs Reversal Journals

#### Debit Card: Original vs Reversal vs Chargeback
```
1. ORIGINAL T+0 DEBIT CARD CHARGE (₦400 Outstanding):
   School Tenant Books:
     Dr 2060 SchoolOS Platform Fee Payable             ₦400.00
       Cr 1010 School Operating Bank Account             ₦400.00
   SchoolOS Corporate Books (Design Only):
     Dr 1015-P Gateway & Card Clearing Account         ₦400.00
       Cr 1200-P School Accounts Receivable              ₦400.00

2. EXACT PRE-SETTLEMENT CLERICAL REVERSAL:
   School Tenant Books:
     Dr 1010 School Operating Bank Account             ₦400.00
       Cr 2060 SchoolOS Platform Fee Payable             ₦400.00
   SchoolOS Corporate Books (Design Only):
     Dr 1200-P School Accounts Receivable              ₦400.00
       Cr 1015-P Gateway & Card Clearing Account         ₦400.00

3. EXACT POST-SETTLEMENT CHARGEBACK:
   School Tenant Books:
     Dr 1010 School Operating Bank Account             ₦400.00
       Cr 2060 SchoolOS Platform Fee Payable             ₦400.00
     (Bank credits school account; platform fee payable re-opens)
   SchoolOS Corporate Books (Design Only):
     Dr 1200-P School Accounts Receivable              ₦400.00
     Dr 5050-P Chargeback & Gateway Dispute Expense       ₦50.00
       Cr 1010-P Platform Corporate Bank Account         ₦450.00
     (Processor claws back gross charge + dispute fee from SchoolOS bank)
```

#### Credit Card: Original vs Reversal vs Chargeback
```
1. ORIGINAL T+0 CREDIT CARD CHARGE (₦400 Outstanding):
   School Tenant Books:
     Dr 2060 SchoolOS Platform Fee Payable             ₦400.00
       Cr 2015 Corporate Credit Card Liability           ₦400.00
   SchoolOS Corporate Books (Design Only):
     Dr 1015-P Gateway & Card Clearing Account         ₦400.00
       Cr 1200-P School Accounts Receivable              ₦400.00

2. EXACT POST-SETTLEMENT CHARGEBACK:
   School Tenant Books:
     Dr 2015 Corporate Credit Card Liability           ₦400.00
       Cr 2060 SchoolOS Platform Fee Payable             ₦400.00
     (Card issuer reverses card charge; platform fee payable re-opens)
   SchoolOS Corporate Books (Design Only):
     Dr 1200-P School Accounts Receivable              ₦400.00
     Dr 5050-P Chargeback & Gateway Dispute Expense       ₦50.00
       Cr 1010-P Platform Corporate Bank Account         ₦450.00
```

---

## 6. Six-Tier Evidence Classification Matrix

| Capability / Feature | Tier 1: Documented by Provider | Tier 2: Merchant Enabled | Tier 3: Implemented in Codebase | Tier 4: Automated Test Verified | Tier 5: Sandbox Verified | Tier 6: Live Production Verified |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Paystack Split Payments (Tuition)** | YES | YES | YES | YES (Mocked Unit Tests) | Pending Live Run | NO |
| **Monnify Multi-Split (Tuition)** | YES | YES | YES | YES (Mocked Unit Tests) | Pending Live Run | NO |
| **Subledger Fee Recovery (GL Accrual)**| N/A | N/A | YES | YES (`test_db` Verified) | N/A | NO |
| **Paystack `charge_authorization`** | YES | YES | **NO (Design Only)**| NO | NO | NO |
| **Monnify Card Charge API** | YES | **NO (Pending Activation)**| **NO (Design Only)**| NO | NO | NO |
| **1:1 Fallback Card Charge Engine** | N/A | N/A | **NO (Design Only)**| NO | NO | NO |
| **Atomic Row-Level Mutex (`FOR UPDATE`)**| N/A | N/A | **NO (Design Only)**| NO | NO | NO |
| **Cardholder Consent & Mandate Schema**| N/A | N/A | **NO (Design Only)**| NO | NO | NO |
| **SchoolOS Corporate General Ledger** | N/A | N/A | **NO (Design Only)**| NO | NO | NO |

> [!CRITICAL]
> The passing test results (21/21 in `finance-phase2e2-final-validation.test.js`) validate **application split calculation math and subledger logic under mocked sandbox conditions**. They do **NOT** prove saved-card fallback implementation, provider tokenization, or live banking execution.

---

## 7. Outstanding Prerequisites Before Any Saved-Card Implementation

Before any implementation code or schema migrations can be authorized:
1. **Monnify Written Endpoint Clarification:** Obtain written confirmation from Monnify Integration Support (`integration-support@monnify.com`) confirming whether `POST /api/v1/merchant/cards/charge` (two-stage) or `POST /api/v1/merchant/cards/charge-card-token` (flat) is the active production rail for tokenized card debits.
2. **Monnify Recurring Billing Merchant Activation:** Formal compliance verification and approval from Monnify Risk Operations.
3. **Paystack Payment Session Timeout Audit:** Execute `GET /integration/payment_session_timeout` on the production Paystack integration key to verify the exact active timeout window.
4. **Owner Policy Determinations:** Formal Project Owner decision on the 6 unresolved policy choices (Grace Period Duration, Suspension Scope, Processing Fee Absorption, Student Withdrawal Credit Policy, Retry Cadence, Card Brand Enforcement).
5. **Auditor & Legal TOS Review:** Legal sign-off on the cardholder mandate consent agreement and Terms of Service refund clauses; statutory audit sign-off on straight-line SaaS revenue recognition.

---

## 8. Verification Sign-Off & Explicit Stop Condition

- **Git Commit:** Synchronized to current Git commit.
- **Parent Commit:** `3c93d703f5c6697dfa7db3176bc19e2fd0bda6aa` (`3c93d70`)
- **Working Tree:** Pristine (untracked `docs/ATTENDANCE_PARITY_AND_ARCHITECTURE_DESIGN.md` preserved).
- **Execution State:** **STRICTLY STOPPED.** No saved-card fallback implementation has been started, corporate GL has not been created, Finance Phase 2F has not been started, Portal Stage 3 is not commenced, and the agent awaits explicit Project Owner review and authorization.
