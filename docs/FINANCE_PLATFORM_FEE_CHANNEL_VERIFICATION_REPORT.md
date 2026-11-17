# SchoolOS v2 — Finance Phase 2E: Final Technical Reconciliation & Provider Evidence Specification

**Document Reference:** `docs/FINANCE_PLATFORM_FEE_CHANNEL_VERIFICATION_REPORT.md`  
**Milestone:** Finance Commercial Architecture Finalization / Post-Stage 2 Acceptance Gate  
**Repository:** `C:\Users\gbemi\OneDrive\Desktop\schoolOS-v2`  
**Current Baseline Checkpoint:** `f91eed89e24b1b8578d09571f08ef34b99179666` (`f91eed8`)  
**Parent Checkpoints:** `3c93d70`, `25cb161`, `193aa04`, `5c06d09`, `3b386f7`, `2c6757a`, `8b41238`, `56a4193`  
**Branch:** `main`  
**Test Database:** `schoolos_v2_test` (81 tables, 39 applied migrations)  
**Frozen Baseline:** `schoolos_v2_dev` (strictly preserved at 21 tables)  
**Preserved Untracked Artifact:** `docs/ATTENDANCE_PARITY_AND_ARCHITECTURE_DESIGN.md` intact  

---

## 1. Executive Summary & Authorization Scope

This specification provides the **final, evidence-grounded technical reconciliation** of the SchoolOS ₦1,000 termly platform fee collection architecture, resolving all prior assumptions regarding provider session expiry, API idempotency headers, Monnify card charging endpoints, cardholder legal entity vs personal proprietor funding sources, and corporate ledger database status.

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

The idempotency model for Paystack `POST /transaction/charge_authorization` is classified into three distinct technical dimensions:

### 3.1 Provider Capability
- **Unique Transaction References:** Paystack accepts a client-generated `reference` string in the request body.
- **Duplicate-Reference Protection:** If a request is submitted with a `reference` that has already been successfully processed or is currently in flight, Paystack rejects the transaction with a duplicate reference error (`Duplicate Transaction Reference`).
- **No Documented API Idempotency Header:** Paystack does **NOT** document a universal `Idempotency-Key` or `idempotency-key` HTTP header with a 24-hour response caching guarantee for `/transaction/charge_authorization`. Claims of an HTTP header guarantee are **formally retracted**.

### 3.2 Application Safeguard
1. **Pre-Dispatch Reference Persistence:** Before sending HTTP bytes, SchoolOS immutably persists the client-generated `reference` in `fin_platform_fee_allocations` (`status: RESERVED_CREATED`).
2. **Post-Timeout Safe Query Protocol:** If an HTTP timeout (e.g. 504) or network socket drop occurs, the application **MUST NOT** generate a new reference and **MUST NOT** blindly resubmit `charge_authorization`.
3. **Authoritative Verification Query:** The application queries:
   `GET https://api.paystack.co/transaction/verify/:reference`
   using the client-persisted reference. If verified successful, T+0 ledger entries are posted; if verified failed, the decline is recorded.

### 3.3 Residual Risk
> [!WARNING]
> **NO EXACTLY-ONCE GUARANTEE CLAIMED.**  
> Paystack's duplicate reference protection prevents accidental duplicate submissions of the *same* reference, but does not constitute a formal distributed exactly-once guarantee. If a network drop occurs before Paystack's ingestion proxy logs the reference, or if replication lag causes `/transaction/verify/:ref` to return 404, an immediate re-submission with a new reference carries duplicate-debit risk.  
> **Mitigation:** The persisted reference is reused on all queries and retries; single 404s trigger exponential backoff sweeps across 2 hours; no new debit is attempted while a previous transaction outcome remains unresolved.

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
   > Whether Monnify requires the newer two-stage `POST /api/v1/merchant/cards/charge` or continues to support the flat `POST /api/v1/merchant/cards/charge-card-token` cannot be assumed from documentation alone. They are NOT interchangeable. Written confirmation from Monnify Integration Support (`integration-support@monnify.com`) and sandbox testing are mandatory prerequisites before Phase 2E implementation.

---

## 5. Corrected Commercial & Accounting Design: Cardholder Funding Sources

### 5.1 The Corrected 1:1:1 Dynamic Partial Recovery Invariant
$$\text{One Child Assessment} \iff \text{One Distinct Provider Charge / Allocation} \iff \text{One Unique Idempotency Reference}$$
$$\text{FallbackChargeAmount} = \text{assessment.outstandingAmount}$$
- **Assessed ₦1,000, Recovered ₦0:** Fallback charges **₦1,000.00**.
- **Assessed ₦1,000, Previously Recovered ₦600 via Split:** Fallback charges **₦400.00**.
- **Assessed ₦1,000, Fully Recovered ₦1,000:** Fallback charges **₦0.00 (Skipped)**.
- **Unresolved Prior Transaction (`RESERVED` / `PENDING` / `UNKNOWN`):** Fallback charges **₦0.00 (Strictly Blocked)**.

---

### 5.2 Cardholder Ownership & Source-of-Funds Accounting Alternatives

A saved card on file may be funded from distinct legal sources. The accounting treatment on the school's general ledger must reflect the **actual source of funds**, rather than blindly assuming a deduction from the school's operating bank account.

```
                                  [SAVED CARD DEBITED]
                                           │
         ┌─────────────────────────────────┴─────────────────────────────────┐
         ▼                                                                   ▼
   [SCHOOL-OWNED CARD]                                             [PROPRIETOR/DIRECTOR CARD]
 (School Legal Entity)                                           (Personal Bank / Credit Card)
         │                                                                   │
   ┌─────┴─────────────────┐                                           ┌─────┴─────────────────┐
   ▼                       ▼                                           ▼                       ▼
[Debit Card]        [Credit Card]                                   [Debit Card]        [Credit Card]
Source: School Bank  Source: Corporate Line                         Source: Personal     Source: Personal
Account (GL 1010)   Liability (GL 2015)                             Checking Account    Credit Card Line
   │                       │                                           │                       │
   ▼                       ▼                                           ▼                       ▼
Cr 1010 Bank        Cr 2015 Card Liab                               Cr 2110 Director    Cr 2110 Director
(School Cash Drawn) (Revolving Debt)                                Advance Payable     Advance Payable
                                                                    (School Cash Unmoved)(School Cash Unmoved)
```

> [!NOTE]
> **ACCOUNTING DESIGN DISCLAIMER:**  
> The journal entries below represent **accounting design alternatives** pending reconciliation against actual provider settlement statements, cardholder statements, chargeback mechanics, and qualified statutory accounting review. Corporate ledger database tables do not exist in the SchoolOS codebase and remain **DESIGN ONLY — NOT IMPLEMENTED**.

```
CHART OF ACCOUNTS DEFINITIONS:
School Tenant General Ledger:
  1010 School Operating Bank Account          (Asset, Normal: DEBIT)
  1015 Gateway Clearing Account               (Asset, Normal: DEBIT)
  1200 Student Accounts Receivable            (Asset, Normal: DEBIT)
  1310 Platform Credit Asset (Due from AGY)   (Asset, Normal: DEBIT)
  2015 Corporate Credit Card Liability        (Liability, Normal: CREDIT)
  2060 SchoolOS Platform Fee Payable          (Liability, Normal: CREDIT)
  2110 Due to Director / Owner Advance Payable(Liability, Normal: CREDIT)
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

---

### 5.3 Detailed Side-by-Side Journals Across Cardholder Types

#### Category 1: School-Owned Debit Card (Commercial Checking Account)
- **Source of Funds:** Commercial checking account owned by the school legal entity (`1010 School Operating Bank Account`).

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
     (Bank credits school operating account; platform fee payable re-opens)
   SchoolOS Corporate Books (Design Only):
     Dr 1200-P School Accounts Receivable              ₦400.00
     Dr 5050-P Chargeback & Gateway Dispute Expense       ₦50.00
       Cr 1010-P Platform Corporate Bank Account         ₦450.00
     (Processor claws back gross charge + dispute fee from SchoolOS bank)
```

---

#### Category 2: School-Owned Corporate Credit Card (Commercial Credit Facility)
- **Source of Funds:** Revolving corporate credit line issued to the school entity (`2015 Corporate Credit Card Liability`). School operating cash is NOT drawn at T+0.

```
1. ORIGINAL T+0 CORPORATE CREDIT CARD CHARGE (₦400 Outstanding):
   School Tenant Books:
     Dr 2060 SchoolOS Platform Fee Payable             ₦400.00
       Cr 2015 Corporate Credit Card Liability           ₦400.00
   SchoolOS Corporate Books (Design Only):
     Dr 1015-P Gateway & Card Clearing Account         ₦400.00
       Cr 1200-P School Accounts Receivable              ₦400.00

2. EXACT PRE-SETTLEMENT CLERICAL REVERSAL:
   School Tenant Books:
     Dr 2015 Corporate Credit Card Liability           ₦400.00
       Cr 2060 SchoolOS Platform Fee Payable             ₦400.00
   SchoolOS Corporate Books (Design Only):
     Dr 1200-P School Accounts Receivable              ₦400.00
       Cr 1015-P Gateway & Card Clearing Account         ₦400.00

3. EXACT POST-SETTLEMENT CHARGEBACK:
   School Tenant Books:
     Dr 2015 Corporate Credit Card Liability           ₦400.00
       Cr 2060 SchoolOS Platform Fee Payable             ₦400.00
     (Card issuer reverses charge on statement; platform fee payable re-opens)
   SchoolOS Corporate Books (Design Only):
     Dr 1200-P School Accounts Receivable              ₦400.00
     Dr 5050-P Chargeback & Gateway Dispute Expense       ₦50.00
       Cr 1010-P Platform Corporate Bank Account         ₦450.00
```

---

#### Category 3: Proprietor / Director Personal Debit Card (Owner Advance on Behalf of School)
- **Source of Funds:** Personal checking account of the Proprietor or Director. **The school's bank cash did NOT move.**
- **Accounting Characterization:** Payment by the owner on behalf of the school constitutes an **Owner Advance / Reimbursement Obligation** (`2110 Due to Director / Owner Advance Payable`) or an equity contribution, per school governance records.

```
1. ORIGINAL T+0 PROPRIETOR PERSONAL DEBIT CARD CHARGE (₦400 Outstanding):
   School Tenant Books:
     Dr 2060 SchoolOS Platform Fee Payable             ₦400.00
       Cr 2110 Due to Director / Owner Advance Payable   ₦400.00
     (Vendor debt to SchoolOS cleared; school recognizes debt to reimburse owner)
   SchoolOS Corporate Books (Design Only):
     Dr 1015-P Gateway & Card Clearing Account         ₦400.00
       Cr 1200-P School Accounts Receivable              ₦400.00

2. SUBSEQUENT REIMBURSEMENT OF PROPRIETOR BY SCHOOL (Separate Treasury Event):
   School Tenant Books:
     Dr 2110 Due to Director / Owner Advance Payable   ₦400.00
       Cr 1010 School Operating Bank Account             ₦400.00

3. EXACT PRE-SETTLEMENT CLERICAL REVERSAL:
   School Tenant Books:
     Dr 2110 Due to Director / Owner Advance Payable   ₦400.00
       Cr 2060 SchoolOS Platform Fee Payable             ₦400.00
     (Reimbursement obligation extinguished; software payable reopens.
      School operating bank cash is completely untouched!)
   SchoolOS Corporate Books (Design Only):
     Dr 1200-P School Accounts Receivable              ₦400.00
       Cr 1015-P Gateway & Card Clearing Account         ₦400.00

4. EXACT POST-SETTLEMENT CHARGEBACK:
   School Tenant Books:
     Dr 2110 Due to Director / Owner Advance Payable   ₦400.00
       Cr 2060 SchoolOS Platform Fee Payable             ₦400.00
     (Note: Personal card issuer credits the PROPRIETOR'S personal bank account.
      The school does not receive cash; the school's reimbursement debt to the
      proprietor is extinguished, and platform fee payable to SchoolOS re-opens.)
   SchoolOS Corporate Books (Design Only):
     Dr 1200-P School Accounts Receivable              ₦400.00
     Dr 5050-P Chargeback & Gateway Dispute Expense       ₦50.00
       Cr 1010-P Platform Corporate Bank Account         ₦450.00
```

---

#### Category 4: Proprietor / Director Personal Credit Card
- **Source of Funds:** Personal revolving credit facility of the Proprietor or Director. It is NOT the school's corporate liability.

```
1. ORIGINAL T+0 PROPRIETOR PERSONAL CREDIT CARD CHARGE (₦400 Outstanding):
   School Tenant Books:
     Dr 2060 SchoolOS Platform Fee Payable             ₦400.00
       Cr 2110 Due to Director / Owner Advance Payable   ₦400.00
   SchoolOS Corporate Books (Design Only):
     Dr 1015-P Gateway & Card Clearing Account         ₦400.00
       Cr 1200-P School Accounts Receivable              ₦400.00

2. EXACT POST-SETTLEMENT CHARGEBACK:
   School Tenant Books:
     Dr 2110 Due to Director / Owner Advance Payable   ₦400.00
       Cr 2060 SchoolOS Platform Fee Payable             ₦400.00
     (Personal credit card issuer reverses charge on proprietor's personal statement.
      School reimbursement liability extinguished; SchoolOS platform payable reopens.)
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

Before any implementation code or database migrations can be authorized:
1. **Monnify Written Endpoint Clarification:** Obtain written confirmation from Monnify Support (`integration-support@monnify.com`) on whether `POST /api/v1/merchant/cards/charge` (two-stage) or `POST /api/v1/merchant/cards/charge-card-token` (flat) is the active production rail.
2. **Monnify Recurring Billing Merchant Activation:** Formal compliance verification and approval from Monnify Risk Operations.
3. **Paystack Payment Session Timeout Audit:** Execute `GET /integration/payment_session_timeout` on the production Paystack integration key to verify the exact active timeout window.
4. **Owner Policy Determinations:** Formal Project Owner decision on the 6 unresolved policy choices (Grace Period Duration, Suspension Scope, Processing Fee Absorption, Student Withdrawal Credit Policy, Retry Cadence, Card Brand Enforcement).
5. **Auditor & Legal TOS Review:** Legal sign-off on the cardholder mandate consent agreement and Terms of Service refund clauses; statutory audit sign-off on straight-line SaaS revenue recognition.

---

## 8. Verification Sign-Off & Explicit Stop Condition

- **Git Commit:** Synchronized to current Git commit.
- **Parent Commit:** `f91eed89e24b1b8578d09571f08ef34b99179666` (`f91eed8`)
- **Working Tree:** Pristine (untracked `docs/ATTENDANCE_PARITY_AND_ARCHITECTURE_DESIGN.md` preserved).
- **Execution State:** **STRICTLY STOPPED.** No saved-card fallback implementation has been started, corporate GL has not been created, Finance Phase 2F has not been started, Portal Stage 3 is not commenced, and the agent awaits explicit Project Owner review and authorization.
