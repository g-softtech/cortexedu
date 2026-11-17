# SchoolOS v2 — Platform Billing & Collections Owner Approval Proposal

**Document Reference:** `docs/SCHOOL_OS_PLATFORM_BILLING_AND_COLLECTIONS_OWNER_APPROVAL_PROPOSAL.md`  
**Milestone:** Platform Commercial Architecture & Dual Financial Portals  
**Repository:** `C:\Users\gbemi\OneDrive\Desktop\schoolOS-v2`  
**Baseline Git Checkpoint:** `666c34fdafbac180f254f56c13e8238600389586` (`666c34f`)  
**Branch:** `main`  
**Status:** **PLANNING AND DESIGN PROPOSAL COMPLETE — STRICTLY PENDING OWNER REVIEW AND IMPLEMENTATION AUTHORIZATION**  
**Runtime Code Execution:** **ZERO APPLICATION RUNTIME CODE, DATABASE SCHEMA, OR MIGRATION MODIFICATIONS**  
**Safeguards Preserved:** `schoolos_v2_dev` frozen at 21 tables; untracked `docs/ATTENDANCE_PARITY_AND_ARCHITECTURE_DESIGN.md` preserved intact.

---

## 1. Executive Summary

This proposal presents the comprehensive, production-grade architectural specification for automated **SchoolOS Platform Billing and Collections**, alongside the unified designs for the **Platform Owner Portal** and the **School Owner Portal**.

SchoolOS licenses its multi-tenant educational operating system to primary and secondary schools under an institution-borne licensing model: **₦1,000 per enrolled child per academic term**. This proposal establishes a **Gateway-First Collection Engine** (automated split settlement from online parent tuition collections at source via Paystack Split Payments and Monnify Multi-Split) paired with an authorized **Saved-Card Fallback Engine** (automated recurring debit for remaining uncollected balances against an explicitly authorized school or proprietor card).

### Core Pillars of this Proposal
1. **Commercial Policy Preservation:** ₦1,000 per billable student per term borne by the school; parent wallets immune; zero staff fees; non-duplication across tuition instalments; non-tuition school policies defined.
2. **Deterministic Dynamic Collection Invariant:** 
   $$\text{One Child Assessment} \iff \text{One Distinct Recovery Allocation / Charge} \iff \text{One Unique Idempotency Reference}$$
   $$\text{Fallback Charge Amount} = \text{assessment.outstandingAmount}$$
3. **Provider-Specific Concurrency & Safety:** Eradication of arbitrary local timeouts; enforcement of dynamic Paystack session holding windows (`GET /integration/payment_session_timeout`) and Monnify 40-minute Hosted Checkout TTLs; durable pre-dispatch records preventing duplicate debits; trapping late checkout payments into Over-Recovery Suspense (`GL 2065-P / GL 1310`).
4. **Cardholder Funding Source Accounting:** Distinct balanced double-entry accounting for school-owned debit cards, school corporate credit cards, proprietor personal debit cards (Director Advances; school cash unmoved), and proprietor personal credit cards.
5. **Unified Dual Portals on a Single Shared Ledger:** Platform Owner Portal and School Owner Portal operate as role-based projections of a single, immutable, tenant-isolated subledger.
6. **Honest Implementation Classification:** Transparent labeling separating implemented subledger functionality from unbuilt corporate general ledgers and unbuilt saved-card charging engines.

---

## 2. Commercial Policy

The commercial baseline is locked and preserved across all billing operations:

| Policy Dimension | Specification | Implementation Status |
| :--- | :--- | :---: |
| **Pricing Rate & Unit** | **₦1,000.00 per enrolled child per academic term.** | `VERIFIED EXISTING` |
| **Payer Entity** | **Borne strictly by the adopting school** as operational software licensing overhead. It must never appear as an itemized parent fee or be deducted from family wallets. | `VERIFIED EXISTING` |
| **Universal Billability** | Assessed on every actively enrolled student in the term, including full-scholarship and sponsored students (zero student exemptions). | `VERIFIED EXISTING` |
| **Staff Accounts** | **₦0.00 fee.** Teacher, administrator, and staff accounts are included without surcharge. | `VERIFIED EXISTING` |
| **Recovery Frequency** | Assessed and recovered **once per child per term**. | `VERIFIED EXISTING` |
| **Multi-Instalment Protection** | When parents pay tuition in instalments, gateway recovery recovers fee once up to outstanding amount; subsequent instalments deduct ₦0 platform fee. | `VERIFIED EXISTING` |
| **Liability Persistence** | Any amount not recovered via gateway split remains an outstanding liability on the school's account statement (`PFS-`). | `VERIFIED EXISTING` |
| **Pricing Governance** | Configurable, authorized, effective-dated, versioned, and auditable in `fin_platform_commercial_policies`. No silent retroactive repricing. | `VERIFIED EXISTING` |
| **Financial Separation** | Platform fees are tracked separately from tuition receivables, gateway processing fees, and stored-value family wallets. | `VERIFIED EXISTING` |
| **Non-Tuition / Annual Schools** | Schools that charge zero tuition (e.g. philanthropic/free schools) or bill annually receive a direct termly platform fee statement (`PFS-`) payable via saved card fallback or direct corporate bank transfer. | `OWNER DECISION REQUIRED` |

---

## 3. Current Verified Capabilities

Forensic inspection of the SchoolOS v2 repository (`apps/api/src/modules/finance`) confirms the following operational capabilities:

1. **Policy Versioning & Auditing (`platform-commercial.service.ts` L35–172):** `FinPlatformCommercialPolicy` maintains versioned rates, minimum tuition thresholds, and emergency overrides, with full audit trails in `FinPlatformCommercialPolicyAudit`. (`VERIFIED EXISTING`)
2. **Term Assessment Engine (`platform-commercial.service.ts` L173–340):** `assessTermStudents` iterates active term enrollments, creates `FinPlatformFeeAssessment` rows (assessed ₦1,000, recovered ₦0, outstanding ₦1,000), and posts tenant GL accruals (`Dr 5040 Platform License Expense / Cr 2060 Platform Fee Payable`). (`VERIFIED EXISTING`)
3. **Gateway Split Payload Construction (`payment-gateway.service.ts` L410–478):**
   - Paystack: Dynamically sets `transaction_charge = Math.min(100000, recoverableFeeKobo)` and `bearer = 'subaccount'`. (`VERIFIED EXISTING`)
   - Monnify: Constructs `incomeSplitConfig` routing platform fee to platform subaccount and net tuition to school subaccount. (`VERIFIED EXISTING`)
4. **Primary Split Fee Recovery (`platform-commercial.service.ts` L341–396):** Webhook handler decrements `outstandingAmount`, increments `recoveredAmount`, marks assessment `FULLY_RECOVERED`, and clears tenant payable (`Dr 2060 / Dr 1015 / Cr 1200`). (`VERIFIED EXISTING`)
5. **Termly Statement Generation (`platform-commercial.service.ts` L622–708):** Compiles unrecovered assessments into `FinPlatformFeeStatement` (`PFS-YYYY-NNNNNN`) with billable student counts and net debt. (`VERIFIED EXISTING`)
6. **Manual Statement Remittance (`platform-commercial.service.ts` L709–919):** Records bank remittance for statement `PFS-`, clearing tenant payable (`Dr 2060 / Cr 1010`). (`VERIFIED EXISTING`)

---

## 4. Known Limitations and Architectural Gaps

1. **Static Dedicated Virtual Accounts (DVAs) Unsupported (`NOT IMPLEMENTED`):** While dynamic checkout virtual accounts support gateway splits, permanent dedicated NUBANs per student are not operational. Direct transfers to static NUBANs do not route platform fees.
2. **Offline Payment Non-Interceptibility (`VERIFIED EXISTING`):** Cash, physical POS cashier desks, and direct bank transfers to school bank accounts settle 100% of funds to the school; platform fees remain uncollected and accumulate on statement `PFS-`.
3. **Provider Checkout Split Immutability (`VERIFIED EXISTING`):** Once a checkout session is initialized on Paystack or Monnify, split instructions are locked. Webhooks cannot retroactively modify splits after customer payment.
4. **Absence of Provider Checkout Cancellation APIs (`VERIFIED EXISTING`):** Neither Paystack nor Monnify provides an API endpoint to programmatically cancel or close an in-flight, uncompleted checkout session before provider TTL expiry.
5. **Saved-Card Charging Engine Unbuilt (`NOT IMPLEMENTED`):** Automated recurring card charging, token storage schemas (`fin_school_payment_methods`), and 3-attempt retry schedulers are completely unbuilt.
6. **Corporate Multi-Ledger Database Tables Unbuilt (`NOT IMPLEMENTED`):** SchoolOS corporate accounts (`1010-P`, `1015-P`, `1200-P`, `2030-P`, `2065-P`) exist only as JSON response metadata in `recordPlatformFeeRemittance`; database corporate ledger tables do not exist in PostgreSQL.

---

## 5. Gateway-First Collection Design

### 5.1 Collection Phasing Windows
```
+----------------------------------------------------------------------------------------------------+
|                                    COLLECTION PHASING TIMELINE                                     |
+----------------------------------------------------------------------------------------------------+
|  Phase 1: Term Billing Inception (Day 1 of Academic Term)                                          |
|  - System executes assessTermStudents (Dr 5040 License Exp / Cr 2060 Payable on School Books).     |
|  - Outstanding liability established for 100% of enrolled students.                                |
+----------------------------------------------------------------------------------------------------+
|  Phase 2: Primary Gateway Tuition Window (Term Inception to Invoice Due Date)                     |
|  - Parents pay tuition online via Paystack / Monnify checkout modals.                              |
|  - Platform fees recovered at source via gateway split settlement.                                 |
|  - Saved-card fallback engine is STRICTLY DORMANT for active students during this window.         |
+----------------------------------------------------------------------------------------------------+
|  Phase 3: Fallback Reconciliation Checkpoint (Invoice Due Date at 23:59:59)                        |
|  - Central assessment ledger reconciles all confirmed split recoveries.                            |
|  - Identifies remaining unrecovered student liabilities (outstandingAmount > 0).                  |
|  - Compiles termly Platform Fee Statement (PFS-YYYY-NNNNNN).                                       |
+----------------------------------------------------------------------------------------------------+
|  Phase 4: Saved-Card Fallback Window (Post-Due Date)                                               |
|  - Executes off-session recurring debits against authorized school card tokens for exact debt.    |
|  - Enforces atomic mutex locking, holding-window safety, and dynamic partial calculations.         |
+----------------------------------------------------------------------------------------------------+
```

### 5.2 Distinguishing Payment Transaction Success from Actual Bank Settlement
| Stage | Financial Meaning | General Ledger Status | Cash Location |
| :--- | :--- | :--- | :--- |
| **Transaction Success (T+0)** | Payer authorized transaction; provider confirmed payment via webhook (`charge.success`). | `Dr 1015-P Clearing / Cr 1200-P School AR` posted. Assessment marked `FULLY_RECOVERED`. | Held in Paystack/Monnify clearing pool. **Not in SchoolOS bank.** |
| **Settlement Payout (T+1/T+2)** | Provider settlement engine transfers batch payout to SchoolOS corporate commercial bank account. | `Dr 1010-P Corp Bank / Cr 1015-P Clearing` posted. Batch matched to bank statement feed. | **Cash physically received in SchoolOS operating bank account.** |

---

## 6. Saved-Card Fallback Design

### 6.1 Cardholder Mandate, Ownership & Consent Model
A school cannot silently charge any arbitrary card. During onboarding, an authorized representative registers a card and executes a legally binding online mandate:

1. **Permitted Cardholder Categories:**
   - *School-Owned Corporate Card:* Issued by a commercial bank in the legal entity name of the school.
   - *Proprietor / Director Personal Card:* Personal card belonging to a verified owner/director, backed by an institutional board resolution authorizing the school to charge the card on behalf of the institution.
2. **Mandatory Mandate Record Fields:**
   `mandateId`, `tenantId`, `schoolId`, `cardholderName`, `cardholderRole` (`PROPRIETOR` / `BURSAR` / `DIRECTOR`), `cardholderEmail`, `cardholderPhone`, `purpose` ("Settlement of unpaid SchoolOS term software platform fees following invoice due date"), `billingFormula` ("Active Enrolled Students * ₦1,000.00 less prior gateway recoveries"), `billingFrequency` ("Once per academic term fallback window"), `authorizedAt`, `authorizerIp`, `authorizerUserAgent`, `tokenProvider` (`PAYSTACK` / `MONNIFY`), `maskedPan` (first 6, last 4), `cardBrand`, `cardExpiry`, `originalCustomerEmail`, `revocationTerms`.
3. **Card Replacement & Revocation:** Administrators can update cards via School Settings. Revoking a card without binding an alternative transitions the school to manual statement advance remittance.
4. **Security & PCI Compliance:** In compliance with PCI-DSS SAQ-A, **raw PAN, CVV, and PIN numbers are never handled or stored by SchoolOS**. Reusable authorization tokens are encrypted at rest using AES-256-GCM.

### 6.2 Dynamic Partial Recovery & Outstanding-Balance Invariant
The fallback engine charges **only the exact remaining liability**:
$$\text{FallbackChargeAmount} = \text{assessment.outstandingAmount}$$

- **Scenario A (Full Unrecovered Liability):** Student assessed ₦1,000, recovered ₦0 $\rightarrow$ Fallback charges **₦1,000.00**.
- **Scenario B (Partial Gateway Split Recovery):** Student assessed ₦1,000, parent paid ₦15,000 tuition instalment with ₦600 split recovery $\rightarrow$ Fallback charges **₦400.00**.
- **Scenario C (Fully Recovered via Gateway):** Gateway recovered ₦1,000, outstanding ₦0 $\rightarrow$ Fallback charges **₦0.00 (Skipped)**.
- **Scenario D (In-Flight Unresolved Transaction):** Outstanding ₦400, but allocation status is `RESERVED` or `PENDING` $\rightarrow$ Fallback charges **₦0.00 (Strictly Blocked)**.

### 6.3 Concurrency Control & Crash Windows
1. **Atomic DB Mutex:** Fallback charges acquire an exclusive row lock (`SELECT ... FOR UPDATE` on `fin_platform_fee_assessments`).
2. **Provider Holding-Window Safety:** Saved-card fallback is strictly barred from charging an assessment with an earlier checkout session until the provider holding window has fully elapsed:
   - Paystack: Holding Window = `payment_session_timeout` (from `GET /integration/payment_session_timeout`) + 1800s buffer. If `0` (disabled/unset), session carries NO automatic expiry and remains locked indefinitely until provider status query (`GET /transaction/verify/:ref`) explicitly returns terminal status (`abandoned` or `failed`).
   - Monnify: Holding Window = 40 minutes (2400s) + 20 min buffer = 60 minutes.
3. **Durable Intent & Idempotency:** Operation records are committed locally before dispatch. Single 404 responses from provider verification queries are NEVER treated as terminal failure due to gateway replication lag; exponential backoff sweeps across 2 hours required before recording terminal failure. Uncertain transactions (`OUTCOME_UNKNOWN`) are NEVER released on timeout, but flagged for mandatory polling (`RECONCILIATION_REQUIRED`).
4. **Trapping Over-Recoveries:** If an expired checkout session clears at the bank after a fallback card charge has succeeded, the webhook handler diverts the second payment to **`GL 2065-PLATFORM School Over-Recovery & Credit Liability`** on platform books and **`GL 1310 Platform Credit Asset`** on school books.

---

## 7. Platform Owner Portal Specification

The **Platform Owner Portal** provides multi-tenant, system-wide financial governance and operational control for the SchoolOS corporate executive and finance teams.

### 7.1 Primary Dashboard Views & Metrics
```
+----------------------------------------------------------------------------------------------------+
|                             SCHOOLOS PLATFORM OWNER FINANCIAL DASHBOARD                             |
+----------------------------------------------------------------------------------------------------+
|  Assessed Term Revenue (IFRS 15): ₦124,500,000.00   |  Total Billable Enrolled Students: 124,500   |
|  Total Adopting Schools Assessed: 312               |  Academic Term: 2026/2027 First Term         |
+----------------------------------------------------------------------------------------------------+
|  COLLECTION & SETTLEMENT PIPELINE BREAKDOWN:                                                       |
|  ├── Confirmed Bank Settlements (T+1 Cash Received):       ₦98,420,000.00  (79.05%)                |
|  ├── Provider Clearing In-Transit (T+0 Succeeded):          ₦14,230,000.00  (11.43%)                |
|  ├── Outstanding School Receivables (Uncollected):         ₦11,850,000.00  (9.52%)                 |
|  └── Over-Recovery Suspense Liabilities (GL 2065-P):            ₦180,000.00  (Credit Balance)        |
+----------------------------------------------------------------------------------------------------+
|  COLLECTION CHANNEL ATTRIBUTION:                                                                   |
|  ├── Paystack Split Settlements:  ₦62,150,000.00   |  Monnify Multi-Split:   ₦38,200,000.00        |
|  ├── Saved-Card Fallback Debits:  ₦11,800,000.00   |  Manual PFS- Bank Wire:   ₦500,000.00         |
+----------------------------------------------------------------------------------------------------+
|  OPERATIONAL EXCEPTION & ACTION QUEUES:                                                            |
|  [!] 14 Schools with Overdue Liabilities (>14 Days Post-Due Date) ── [Review Statements]          |
|  [!] 8 Schools Without Registered Payment Card ────────────────────── [Send Onboarding Reminder]  |
|  [!] 5 Card Debits in RECONCILIATION_REQUIRED (HTTP 504 Timeout) ──── [Trigger Verification Poll]  |
|  [!] 2 Active Chargeback Disputes Pending Evidence Submission ─────── [Inspect Processor Notice]   |
+----------------------------------------------------------------------------------------------------+
```

### 7.2 Functional Capabilities
1. **School-by-School Financial Ledger:** Drill-down view into any school's assessment history, billable student count, gateway recovery percentage, outstanding debt, and statement (`PFS-`) ledger.
2. **Settlement Batch Reconciliation:** Ingests Paystack and Monnify settlement feeds (`settlement.create`), reconciles gateway clearing (`1015-P`) against corporate bank statements (`1010-P`), and tracks deducted merchant fees (`5055-P`).
3. **Card Fallback Operations Center:** Real-time visibility into scheduled card fallback jobs, soft declines, hard declines, token revocations, and retry calendars.
4. **Over-Recovery & Suspense Management:** Dedicated queue for managing duplicate collections, approving carry-forward offsets against future terms, or triggering cash refunds via bank transfer.
5. **Downloadable Reporting:** Exportable statutory reports:
   - Termly Platform Revenue Accrual Report (IFRS 15).
   - School Accounts Receivable Aging Ledger (Current, 30, 60, 90+ days).
   - Gateway Fee Reconciliation & Clearing Variance Audit.
   - Bank Settlement Cash Inflow Schedule.

---

## 8. School Owner Portal Specification

The **School Owner Portal** provides a school administrator, bursar, or proprietor with complete, transparent, and self-service visibility into their school's platform fee liabilities and payment history.

### 8.1 Primary Dashboard Views & Metrics
```
+----------------------------------------------------------------------------------------------------+
|                               GREENWOOD ACADEMY — PLATFORM BILLING CENTER                           |
+----------------------------------------------------------------------------------------------------+
|  Term: 2026/2027 First Term                         |  Billable Enrolled Students: 450             |
|  Total Term Software Licensing Fee: ₦450,000.00     |  Rate: ₦1,000.00 / student / term            |
+----------------------------------------------------------------------------------------------------+
|  SETTLEMENT & BALANCE SUMMARY:                                                                     |
|  ├── Total Recovered via Gateway Splits:        ₦312,000.00  (From 340 Tuition Collections)        |
|  ├── Total Collected via Saved-Card Fallback:   ₦108,000.00  (From 108 Unrecovered Balances)       |
|  ├── Current Outstanding Platform Fee Balance:   ₦30,000.00  (30 Students Remaining)              |
|  └── Platform Credit Asset Balance (GL 1310):          ₦0.00  (No Over-Recoveries)                 |
+----------------------------------------------------------------------------------------------------+
|  PAYMENT METHOD ON FILE:                                                                           |
|  [Mastercard] •••• •••• •••• 1234 (Exp: 12/28) ── [Status: ACTIVE & AUTHORIZED]                   |
|  Mandate: MND-SCH-2026-0001 (Authorized by Chief O. Adeyemi, Proprietor on 2026-11-17)             |
|  [Update Payment Card]  |  [View Full Mandate Agreement]                                           |
+----------------------------------------------------------------------------------------------------+
|  STUDENT-LEVEL FEE RECOVERY AUDIT BREAKDOWN (Searchable & Filterable):                             |
|  Student Name         | Admission # | Assessed | Recovered | Balance | Recovery Channel & Ref      |
|  Adewale Babatunde    | GW-2024-001 | ₦1,000   | ₦1,000    | ₦0.00   | Gateway Split (PST-9482)    |
|  Chinedu Okonkwo      | GW-2024-042 | ₦1,000   | ₦600      | ₦400    | Gateway Split (MNF-1029)    |
|  Folashade Adeleke    | GW-2025-118 | ₦1,000   | ₦1,000    | ₦0.00   | Card Fallback (FALLBACK-01) |
|  Ibrahim Musa         | GW-2023-089 | ₦1,000   | ₦0.00     | ₦1,000  | Outstanding (PFS- Statement)|
+----------------------------------------------------------------------------------------------------+
|  DOWNLOADABLE DOCUMENTS:                                                                           |
|  [Download Official Statement: PFS-2026-000042 (PDF)]  |  [Download Official Tax Receipts (ZIP)]    |
+----------------------------------------------------------------------------------------------------+
```

### 8.2 Functional Capabilities
1. **Student-Level Auditability:** Complete breakdown proving exactly how the school's balance was calculated, showing every enrolled student, partial split recoveries, and card debits.
2. **Payment Method & Mandate Management:** Register, test (₦50 verification with instant refund), replace, or revoke authorized cards. Displays clear consent terms and billing cap formulas.
3. **One-Click Manual Remittance:** For outstanding balances, provides a secure checkout button allowing administrators to settle statement `PFS-` via online card payment or bank transfer.
4. **Document Generation:** Real-time generation of printable, tamper-evident PDF Platform Fee Statements (`PFS-`) and official payment receipts.
5. **Multi-School Administrative Switching:** Multi-school proprietors can toggle between their authorized schools without cross-tenant data leakage.

---

## 9. Shared Ledger and Reconciliation Architecture

Both portals derive their metrics from the **same single source of truth** in the database. There is zero duplicate financial truth across separate dashboard tables.

```
                                  [CENTRAL PLATFORM BILLING ENGINE]
                                                  │
                 ┌────────────────────────────────┴────────────────────────────────┐
                 ▼                                                                 ▼
   fin_platform_fee_assessments                                    fin_platform_fee_statements
   - tenantId, schoolId, academicTermId                           - statementNumber (PFS-YYYY-NNNNNN)
   - studentId, policyVersion                                     - billableStudentCount, totalAssessed
   - assessedAmount, recoveredAmount, outstandingAmount           - totalRecovered, totalOutstanding
                 │                                                                 │
                 └────────────────────────────────┬────────────────────────────────┘
                                                  │
                                                  ▼
                                    fin_platform_fee_allocations
                                    - assessmentId, channel (GATEWAY_SPLIT / SAVED_CARD)
                                    - reference (PST-..., MNF-..., FALLBACK-...)
                                    - allocatedAmount, status (RESERVED, PENDING, SUCCEEDED...)
                                    - settledAt, failureReason
                                                  │
                 ┌────────────────────────────────┴────────────────────────────────┐
                 ▼                                                                 ▼
   [Platform Owner Dashboard View]                                  [School Owner Dashboard View]
   Aggregates across ALL tenants/schools:                          Filters strictly by auth.schoolId:
   - SELECT SUM(assessedAmount)                                    - SELECT * FROM assessments
   - SELECT SUM(recoveredAmount)                                     WHERE schoolId = :schoolId
   - Group by channel & provider                                   - Single-school statement & audit breakdown
```

### Reconciled Entities & Invariants
1. `FinPlatformFeeAssessment`: Primary subledger atom. Maintains assessed, recovered, and outstanding amounts.
2. `FinPlatformFeeAllocation`: Tracks in-flight claims, split allocations, card debits, and provider references. Enforces OCC locking.
3. `FinPlatformFeeCredit`: Manages over-recovery suspense liabilities and withdrawal credit notes. Enforces `@@unique([originatingGatewayTxId, originatingCardAllocationId])` to prevent double-crediting.
4. `FinSchoolPaymentMethod`: Stores encrypted card tokens (`authorization_code`, `cardToken`), mandate consent metadata, and card expiry.

---

## 10. Accounting Treatment Across Funding Sources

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

### 10.1 Side-by-Side Balanced Journals Across Funding Sources (₦400 Example)

#### Category 1: School-Owned Debit Card (Commercial Checking Account)
```
1. T+0 SUCCESSFUL DEBIT:
   School Tenant:   Dr 2060 SchoolOS Platform Fee Payable           ₦400.00
                      Cr 1010 School Operating Bank Account           ₦400.00
   SchoolOS Corp:   Dr 1015-P Gateway & Card Clearing Account       ₦400.00
                      Cr 1200-P School Accounts Receivable            ₦400.00

2. T+1 SETTLEMENT PAYOUT (Platform Absorbs Fee):
   School Tenant:   *Zero Entry* (Cash deducted at T+0)
   SchoolOS Corp:   Dr 1010-P Platform Corporate Bank Account       ₦394.00
                    Dr 5055-P Merchant Card Processing Expense         ₦6.00
                      Cr 1015-P Gateway & Card Clearing Account       ₦400.00

3. CLERICAL REVERSAL (Pre-Settlement):
   School Tenant:   Dr 1010 School Operating Bank Account           ₦400.00
                      Cr 2060 SchoolOS Platform Fee Payable           ₦400.00
   SchoolOS Corp:   Dr 1200-P School Accounts Receivable            ₦400.00
                      Cr 1015-P Gateway & Card Clearing Account       ₦400.00

4. POST-SETTLEMENT CHARGEBACK LOST:
   School Tenant:   Dr 1010 School Operating Bank Account           ₦400.00
                      Cr 2060 SchoolOS Platform Fee Payable           ₦400.00
   SchoolOS Corp:   Dr 1200-P School Accounts Receivable            ₦400.00
                    Dr 5050-P Chargeback & Dispute Expense           ₦50.00
                      Cr 1010-P Platform Corporate Bank Account       ₦450.00
```

#### Category 2: School-Owned Corporate Credit Card (Revolving Line)
```
1. T+0 SUCCESSFUL CHARGE:
   School Tenant:   Dr 2060 SchoolOS Platform Fee Payable           ₦400.00
                      Cr 2015 Corporate Credit Card Liability         ₦400.00
   SchoolOS Corp:   Dr 1015-P Gateway & Card Clearing Account       ₦400.00
                      Cr 1200-P School Accounts Receivable            ₦400.00

2. POST-SETTLEMENT CHARGEBACK LOST:
   School Tenant:   Dr 2015 Corporate Credit Card Liability         ₦400.00
                      Cr 2060 SchoolOS Platform Fee Payable           ₦400.00
   SchoolOS Corp:   Dr 1200-P School Accounts Receivable            ₦400.00
                    Dr 5050-P Chargeback & Dispute Expense           ₦50.00
                      Cr 1010-P Platform Corporate Bank Account       ₦450.00
```

#### Category 3: Proprietor / Director Personal Debit Card (Owner Advance)
*Source of Funds: Proprietor's personal bank account. School bank cash is completely untouched.*
```
1. T+0 SUCCESSFUL CHARGE:
   School Tenant:   Dr 2060 SchoolOS Platform Fee Payable           ₦400.00
                      Cr 2110 Due to Director / Owner Advance Payable ₦400.00
     (School software debt cleared; school recognizes debt to reimburse owner)
   SchoolOS Corp:   Dr 1015-P Gateway & Card Clearing Account       ₦400.00
                      Cr 1200-P School Accounts Receivable            ₦400.00

2. PRE-SETTLEMENT CLERICAL REVERSAL:
   School Tenant:   Dr 2110 Due to Director / Owner Advance Payable ₦400.00
                      Cr 2060 SchoolOS Platform Fee Payable           ₦400.00
     (Reimbursement obligation extinguished; software payable re-opens.
      School operating bank cash is completely untouched!)
   SchoolOS Corp:   Dr 1200-P School Accounts Receivable            ₦400.00
                      Cr 1015-P Gateway & Card Clearing Account       ₦400.00

3. POST-SETTLEMENT CHARGEBACK LOST:
   School Tenant:   Dr 2110 Due to Director / Owner Advance Payable ₦400.00
                      Cr 2060 SchoolOS Platform Fee Payable           ₦400.00
     (Card issuer credits the PROPRIETOR'S personal bank account.
      School receives zero cash; director reimbursement debt extinguished;
      platform fee payable to SchoolOS re-opens.)
   SchoolOS Corp:   Dr 1200-P School Accounts Receivable            ₦400.00
                    Dr 5050-P Chargeback & Dispute Expense           ₦50.00
                      Cr 1010-P Platform Corporate Bank Account       ₦450.00
```

#### Category 4: Proprietor / Director Personal Credit Card
```
1. T+0 SUCCESSFUL CHARGE:
   School Tenant:   Dr 2060 SchoolOS Platform Fee Payable           ₦400.00
                      Cr 2110 Due to Director / Owner Advance Payable ₦400.00
   SchoolOS Corp:   Dr 1015-P Gateway & Card Clearing Account       ₦400.00
                      Cr 1200-P School Accounts Receivable            ₦400.00

2. POST-SETTLEMENT CHARGEBACK LOST:
   School Tenant:   Dr 2110 Due to Director / Owner Advance Payable ₦400.00
                      Cr 2060 SchoolOS Platform Fee Payable           ₦400.00
   SchoolOS Corp:   Dr 1200-P School Accounts Receivable            ₦400.00
                    Dr 5050-P Chargeback & Dispute Expense           ₦50.00
                      Cr 1010-P Platform Corporate Bank Account       ₦450.00
```

---

## 11. Notifications, Statements, and Receipts

### 11.1 Notification Event Matrix
All financial communications are multi-channel (In-App Portal Notification, Email, WhatsApp Business API):

| # | Event Trigger | Recipient Roles | Notification Subject / Content Summary | False Settlement Guard |
| :-: | :--- | :--- | :--- | :--- |
| **1** | **Term Assessment Run** | School Admin, Bursar, Proprietor | "Term Platform Fee Assessed: ₦[Total] for [Count] Students" | States fee is accrued; due by invoice due date. |
| **2** | **Gateway Split Recovery** | School Bursar | "Tuition Split Recovery: ₦[Amount] platform fee settled for [Student]" | Explicitly cites transaction ref; confirms subledger recovery. |
| **3** | **Card Fallback Succeeded** | Bursar, Cardholder | "Platform Fee Fallback Debit Successful: ₦[Amount] debited from [Card]" | Confirms payment authorization; cites mandate MND-. |
| **4** | **Card Fallback Soft Decline** | Bursar, Cardholder | "Payment Notice: Fallback debit of ₦[Amount] declined (Insufficient Funds)" | Informs that Attempt 1 failed; announces Attempt 2 in 24h. |
| **5** | **Card Fallback Hard Decline** | Bursar, Proprietor | "Urgent: Saved Card Failed ([Reason]) — Please Update Payment Method" | Informs token revoked; halts retries; links to update card. |
| **6** | **Card Fallback Timeout / Uncertain** | SchoolOS Ops, Bursar | "Payment Processing: Fallback charge pending verification" | **Never reports success until verified with gateway.** |
| **7** | **Statement PFS- Generated** | Bursar, Proprietor | "Official Statement Available: PFS-YYYY-NNNNNN for ₦[Outstanding]" | Attached PDF statement with breakdown and payment link. |
| **8** | **Card Expiry Warning (30 Days)** | Cardholder, Bursar | "Reminder: Registered Payment Card [Brand] •••• [Last4] Expires Soon" | Prompts administrator to bind replacement card. |
| **9** | **Over-Recovery Credit Notice** | Bursar, Proprietor | "Platform Credit Note Issued: ₦[Amount] credited to your account" | Informs of credit balance applied to future terms or refund. |
| **10**| **Grace Period / Suspension Notice**| School Board, Proprietor | "Urgent Notice: Platform fee overdue; suspension scheduled in [X] days" | Explains restricted vs preserved access; clear cure path. |

### 11.2 Platform Fee Statement (`PFS-`) Structure
Generated at invoice due date as an immutable PDF document:
1. **Header:** SchoolOS Corporate Entity details, Tax ID, School Legal Name, Campus, Statement Number (`PFS-YYYY-NNNNNN`), Issue Date, Due Date.
2. **Assessment Summary:** Billable Student Count, Approved Policy Rate (₦1,000.00), Gross Assessed Amount.
3. **Collections Applied:** Breakdown of online tuition split recoveries (Paystack & Monnify) with itemized student counts and date ranges.
4. **Card Collections Applied:** Itemized successful fallback card charges with provider references.
5. **Adjustments & Credits:** Student withdrawal credit notes, prior term carry-forward balances.
6. **Net Outstanding Balance Due:** Final payable amount.
7. **Remittance Instructions:** Direct bank transfer details (Dedicated Virtual Account NUBAN or SchoolOS Corporate Bank Account) and secure 1-click online payment checkout link.

---

## 12. Retry, Grace Period, and Suspension Policy Proposals

The operational policy governing failed collections and service enforcement is submitted for **explicit Project Owner determination**:

```
[Invoice Due Date: Statement PFS- Issued]
                   │
                   ▼
       [Saved-Card Fallback Attempt 1]
        /                          \
    SUCCESS                      FAILURE (Soft Decline)
      │                            │
      ▼                            ▼
[Debt Cleared]           [Wait 24 Hours: Bursar Alerted]
                                   │
                                   ▼
                         [Saved-Card Fallback Attempt 2]
                          /                          \
                      SUCCESS                      FAILURE
                        │                            │
                        ▼                            ▼
                  [Debt Cleared]           [Wait 24 Hours: Proprietor Alerted]
                                                     │
                                                     ▼
                                           [Saved-Card Fallback Attempt 3]
                                            /                          \
                                        SUCCESS                      FAILURE (Retries Halt)
                                          │                            │
                                          ▼                            ▼
                                    [Debt Cleared]          [ENTER GRACE PERIOD (e.g. 14 Days)]
                                                                       │
                                                   ┌───────────────────┴───────────────────┐
                                                   ▼                                       ▼
                                         [Remittance Received]                   [Grace Period Expires]
                                                   │                                       │
                                                   ▼                                       ▼
                                            [Debt Cleared]                     [CONTROLLED SUSPENSION]
```

### 12.1 Proposed Suspension Scope & Service Preservation
To comply with legal, educational, and safety obligations, full portal lockouts are rejected. If suspension occurs:
- **Strictly Preserved Operational Services:**
  1. Student Attendance Marking and Emergency Contact Lookups.
  2. Financial Accounting Ledger and Historical Receipt Printing.
  3. Parent Tuition Fee Collections (allowing gateway splits to continue recovering debt!).
  4. Platform Fee Statement Review and Online Remittance Checkouts.
- **Temporarily Restricted Services:**
  1. Batch Student Report Card Publishing and PDF Exporting.
  2. Live Computer-Based Test (CBT) Exam Publishing.
  3. New Student Admissions and Enrollment Processing.
- **Restoration Trigger:** Automated instant restoration upon verified payment settlement or credit application.

---

## 13. Security, Privacy, and Governance

1. **Role-Based Access Control (RBAC):**
   - `PLATFORM_OWNER` / `SUPER_ADMIN`: Cross-tenant visibility, billing policy configuration, settlement reconciliation, manual adjustment authorization.
   - `SCHOOL_OWNER` / `SCHOOL_ADMIN`: School-scoped visibility, payment card registration, mandate signing, statement viewing, remittance execution. Strictly barred from viewing other schools.
2. **Multi-Tenant Row-Level Isolation:** All database queries enforce composite keys `[tenantId, schoolId]`. Cross-tenant IDOR access attempts fail closed with HTTP 403 Forbidden.
3. **Cardholder Consent Audit Trail:** Mandate agreements are stored with cryptographic SHA-256 integrity hashes, capturing client IP, user-agent, and timestamp.
4. **Token Security:** Reusable authorization codes are stored encrypted using AES-256-GCM. Decryption keys are stored in environment secrets outside database tables.
5. **Data Retention & Privacy:** Masked PAN (first 6, last 4) only; zero raw cardholder authentication data (CVV/PIN). Compliant with NDPR and PCI-DSS SAQ-A.

---

## 14. Provider Dependencies and Confirmations

The following external dependencies must be formally resolved prior to implementation:

| Provider | Requirement / Feature | Current Status | Required Action / Confirmation |
| :--- | :--- | :---: | :--- |
| **Paystack** | `POST /transaction/charge_authorization` | `VERIFIED EXISTING` (Docs) | Sandbox test with test card authorizations; confirm kobo conversion math. |
| **Paystack** | Payment Session Timeout API | `VERIFIED EXISTING` (Docs) | Execute `GET /integration/payment_session_timeout` on live merchant account. |
| **Monnify** | Direct Charge `POST /cards/charge` vs Flat `POST /charge-card-token` | `PROVIDER CONFIRMATION REQUIRED` | Obtain written confirmation from `integration-support@monnify.com` on active production rail. |
| **Monnify** | Card Tokenization Merchant Enablement | `PROVIDER CONFIRMATION REQUIRED` | Apply for Recurring Billing approval and submit PCI-DSS validation. |
| **Card Rails** | 3DS Step-Up Challenge Handling | `VERIFIED EXISTING` (Docs) | Build `AUTH_REQUIRED` interactive checkout link generator for challenged cards. |

---

## 15. Technical Architecture and Data Model

### 15.1 Proposed Prisma Schema Extension (`NOT IMPLEMENTED`)
```prisma
// -------------------------------------------------------------
// SAVED PAYMENT METHODS & MANDATES (PHASE 2E EXTENSION)
// -------------------------------------------------------------

enum FinCardholderRole {
  PROPRIETOR
  BURSAR
  DIRECTOR
  SCHOOL_ENTITY
}

enum FinPaymentMethodStatus {
  ACTIVE
  EXPIRED
  REVOKED
  HARD_DECLINED
}

model FinSchoolPaymentMethod {
  id                        String                 @id @default(uuid())
  tenantId                  String
  schoolId                  String
  provider                  FinGatewayProvider     // PAYSTACK | MONNIFY
  encryptedAuthToken        String                 // AES-256-GCM encrypted authorization_code / cardToken
  maskedPan                 String                 // e.g. "5399********1234"
  cardBrand                 String                 // "MASTERCARD" | "VISA" | "VERVE"
  cardExpiry                String                 // "12/28"
  originalCustomerEmail     String                 // Exact email used during initial authorization
  cardholderName            String
  cardholderRole            FinCardholderRole
  cardholderPhone           String?
  isPersonalCard            Boolean                @default(false)
  mandateAgreementRef       String                 // e.g. "MND-SCH-2026-0001"
  mandateSignedAt           DateTime               @default(now())
  mandateIpAddress          String
  mandateUserAgent          String
  status                    FinPaymentMethodStatus @default(ACTIVE)
  createdAt                 DateTime               @default(now())
  updatedAt                 DateTime               @updatedAt

  tenant                    Tenant                 @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  school                    School                 @relation(fields: [tenantId, schoolId], references: [tenantId, id], onDelete: Cascade)
  allocations               FinPlatformFeeAllocation[]

  @@unique([schoolId, provider])
  @@index([tenantId, schoolId])
  @@map("fin_school_payment_methods")
}

// -------------------------------------------------------------
// ASSESSMENT RECOVERY ALLOCATIONS (PHASE 2E EXTENSION)
// -------------------------------------------------------------

enum FinAllocationChannel {
  GATEWAY_SPLIT
  SAVED_CARD
  MANUAL_REMITTANCE
}

enum FinAllocationStatus {
  RESERVED_CREATED
  PROVIDER_DISPATCHED
  OUTCOME_PENDING
  OUTCOME_UNKNOWN
  RECONCILIATION_REQUIRED
  TRANSACTION_SUCCEEDED
  TRANSACTION_FAILED
  SETTLEMENT_PENDING
  SETTLEMENT_CONFIRMED
  REVERSED
  REFUNDED
  DISPUTED
  CHARGED_BACK
  RESERVATION_EXPIRED
}

model FinPlatformFeeAllocation {
  id                        String                 @id @default(uuid())
  assessmentId              String
  paymentMethodId           String?
  channel                   FinAllocationChannel
  clientReference           String                 @unique // Client-generated idempotency ref
  providerReference         String?                // Provider-returned transaction ID
  idempotencyKey            String?
  allocatedAmount           Decimal                @db.Decimal(12, 2)
  status                    FinAllocationStatus    @default(RESERVED_CREATED)
  dispatchAttemptedAt       DateTime?
  settledAt                 DateTime?
  failureReason             String?
  retryCount                Int                    @default(0)
  createdAt                 DateTime               @default(now())
  updatedAt                 DateTime               @updatedAt

  assessment                FinPlatformFeeAssessment @relation(fields: [assessmentId], references: [id], onDelete: Cascade)
  paymentMethod             FinSchoolPaymentMethod?  @relation(fields: [paymentMethodId], references: [id], onDelete: SetNull)

  @@index([assessmentId])
  @@index([clientReference])
  @@index([status])
  @@map("fin_platform_fee_allocations")
}
```

---

## 16. Phased Implementation Roadmap

Implementation is structured into five isolated, sequential sub-phases. Each phase has discrete acceptance criteria, automated test suites, and rollback mechanisms:

```
[Phase 2E.6: Tokenization & Mandates] ──> [Phase 2E.7: Concurrency & Fallback Engine]
                 │                                           │
                 ▼                                           ▼
[Phase 2E.8: Reconciliation & Exceptions] ──> [Phase 2E.9: Dual Portals (Platform & School)]
                                                             │
                                                             ▼
                                              [Phase 2E.10: Statements & Receipts]
```

### Sub-Phase Breakdown:
- **Phase 2E.6: Card Tokenization Schema & Mandate Capture:** Schema migrations, AES-256-GCM encryption helper, ₦50 onboarding authorization with instant refund, card management UI in School Settings.
- **Phase 2E.7: Concurrency Mutex & 1:1 Fallback Engine:** `SELECT ... FOR UPDATE` row locks, Paystack/Monnify dynamic holding window queries, 1:1 fallback charge execution for exact `outstandingAmount`.
- **Phase 2E.8: Reconciliation Sweeper & Decline Classifier:** Background verification worker for `RECONCILIATION_REQUIRED`, exponential backoff polling, soft vs hard decline handler.
- **Phase 2E.9: Dual Financial Portals (Platform Owner & School Owner):** Shared ledger aggregation APIs, Platform Owner multi-tenant dashboard, School Owner billing center dashboard.
- **Phase 2E.10: Statements, Notifications & PDF Receipt Generator:** Automated generation of `PFS-` statements, multi-channel notifications (email, WhatsApp, portal), printable receipt exports.

---

## 17. Acceptance Criteria

1. **Deterministic Partial Recovery:** If student assessment has ₦400 outstanding, fallback charges exactly ₦400.00. Assessed ₦0 charges ₦0.
2. **Concurrency Non-Duplication:** Concurrent execution of tuition checkout initialization and saved-card fallback charge against the same student never results in double recovery.
3. **Crash Window Immunity:** Unresolved transactions (`OUTCOME_UNKNOWN`) are never released on timeout; polling sweeper reconciles authoritative state before unlocking.
4. **Cardholder Attribution:** Personal proprietor card debits credit `2110 Due to Director Payable`; school bank cash is completely unmoved.
5. **Portal Data Isolation:** School Owner Portal strictly prevents cross-school data exposure; Platform Owner Portal reconciles system-wide totals to ₦0.00 variance against the subledger.

---

## 18. Risks and Mitigations

| Identified Risk | Severity | Architectural Mitigation Strategy |
| :--- | :---: | :--- |
| **Card Scheme 3DS Step-Up on Fallback** | HIGH | Classify `AUTH_REQUIRED`; halt automated headless retries; generate 1-click interactive checkout link sent via SMS/WhatsApp to bursar. |
| **Monnify Endpoint Deprecation** | MEDIUM | Classify endpoint as `PROVIDER CONFIRMATION REQUIRED`; build provider adapter supporting both flat and nested payloads. |
| **Bursary Resistance to Personal Card Debits** | MEDIUM | Require explicit cardholder mandate consent and board authorization; provide 14-day advance notice before fallback charges. |
| **Gateway Split Webhook Network Drops** | LOW | Polling verification sweeper queries provider status API and reconciles un-webhooked collections automatically. |

---

## 19. Explicit Owner Decisions Required

The following commercial and operational policies are submitted for Project Owner determination:

| # | Policy Decision | Option A | Option B (Recommended) | Option C |
| :-: | :--- | :--- | :--- | :--- |
| **1** | **Grace Period Duration** | **7 Calendar Days** (Fast cash flow) | **14 Calendar Days** (Matches school billing cycles) | **21 Calendar Days** (Lenient) |
| **2** | **Suspension Scope** | **Full Portal Lockout** | **Controlled Administrative Lockout** (Preserves attendance & fee collection) | **Soft Warning Banner** |
| **3** | **Card Fee Absorption** | **Platform Absorbs Fee** (Net ₦985) | **School Bears Fee** (Charged ₦1,015.23 gross) | **50/50 Split** |
| **4** | **Student Withdrawal Credits** | **Binary Policy** (100% credit if in term) | **Daily Pro-Rata Credit** (Based on unserved days) | **Strict No-Credit** |
| **5** | **Retry Cadence** | **Daily for 3 Days** (T+0, +24h, +48h) | **Spaced Intervals** (T+0, +48h, +7d) | **Manual Trigger Only** |
| **6** | **Card Scheme Policy** | **Mastercard & Visa Only** | **Allow Verve with Link Fallback** | **All Supported Schemes** |

---

## 20. Final Implementation Authorization Checklist

| Milestone / Gate | Current Status | Prerequisite for Implementation |
| :--- | :---: | :--- |
| **Proposal Review & Acceptance** | **PENDING OWNER REVIEW** | Formal approval of this proposal document. |
| **Commercial Policy Decisions** | **PENDING OWNER DECISION** | Determination of the 6 policy choices in Section 19. |
| **Monnify Endpoint Confirmation** | **PENDING PROVIDER CONFIRMATION** | Written confirmation from Monnify Integration Support. |
| **Monnify Recurring Activation** | **PENDING PROVIDER APPROVAL** | Approval of recurring tokenization by Monnify Risk Ops. |
| **Paystack Timeout Audit** | **PENDING API AUDIT** | Execution of `GET /integration/payment_session_timeout`. |
| **Legal Mandate Review** | **PENDING LEGAL REVIEW** | Legal counsel sign-off on cardholder mandate terms. |
| **Unified Portal Stage 3** | **STRICTLY BLOCKED** | Unauthorized. Not commenced. |

---

### Verification Sign-Off
- **Document Status:** Planning and design proposal complete; sealed for owner review.
- **Git Branch:** `main`
- **Execution Guard:** **Zero runtime code or schema changes implemented.** Awaiting formal Project Owner authorization.
