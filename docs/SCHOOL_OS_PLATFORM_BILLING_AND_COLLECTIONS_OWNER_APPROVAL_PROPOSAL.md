# SchoolOS v2 — Platform Billing & Collections Owner Approval Proposal

**Document Reference:** `docs/SCHOOL_OS_PLATFORM_BILLING_AND_COLLECTIONS_OWNER_APPROVAL_PROPOSAL.md`  
**Milestone:** Platform Commercial Architecture & Dual Financial Portals  
**Repository:** `C:\Users\gbemi\OneDrive\Desktop\schoolOS-v2`  
**Baseline Checkpoint:** `e8319c9bbcaa6219b900b335f2d0d544eeb023c4` (`e8319c9`)  
**Parent Checkpoint:** `666c34fdafbac180f254f56c13e8238600389586` (`666c34f`)  
**Branch:** `main`  
**Status:** **PLANNING DOCUMENT COMPLETE — STRICTLY PENDING OWNER REVIEW AND EXPLICIT IMPLEMENTATION AUTHORIZATION**  
**Runtime Code Execution:** **ZERO APPLICATION RUNTIME CODE, DATABASE SCHEMA, OR MIGRATION MODIFICATIONS**  
**Safeguards Preserved:** Local database `schoolos_v2_dev` frozen at 21 tables; untracked `docs/ATTENDANCE_PARITY_AND_ARCHITECTURE_DESIGN.md` preserved intact.

---

## Revision Log & Correction History

| Version | Date | Baseline / Trigger | Material Corrections & Revisions |
| :--- | :---: | :--- | :--- |
| **v1.0** | 2026-11-17 | Initial Synthesis | Consolidated 20-section proposal synthesized from Finance Phase 2E verification reports. |
| **v2.0 (Current)** | 2026-11-17 | `e8319c9` Targeted Correction Pass | **1. Cardinality & Idempotency:** Corrected the flawed 1:1:1 model to a deterministic $1 \rightarrow 0..N$ model (`One Assessment → Many Recovery Events`). Each collection attempt carries its own durable unique reference, idempotency key, and concurrency lock.<br>**2. Shared Ledger Evidence:** Audited actual Prisma schema for `fin_gateway_transactions`, `fin_platform_fee_assessments`, and `fin_platform_fee_statements`. Proved exact fields, constraints, and confirmed that corporate platform GL accounts exist only as JSON response metadata; school tenant ledgers do not constitute a platform corporate ledger.<br>**3. Processing Fee Clarification:** Confirmed the approved platform liability is ₦1,000/child. Clarified that ₦1,015.23 was an illustrative 1.5% gross-up, not a static universal charge; explained fee schedules, mandate disclosures, and reclassified as `LEGAL/ACCOUNTING REVIEW REQUIRED FIRST`.<br>**4. Student Status & Credits:** Retracted daily pro-rata as an approved baseline. Formally distinguished enrollment snapshots, inter-campus transfers, clerical errors, and withdrawals. Presented commercial credit alternatives for explicit owner determination.<br>**5. Late-Payment & Over-Recovery Lifecycle:** Documented the complete 10-step lifecycle from expired checkout to over-recovery detection, attribution, resolution, and immutable auditing, with explicit exception ownership.<br>**6. Reclassified Owner Decisions:** Reclassified all 6 decisions into readiness categories; confirmed that only Decisions 1, 2, and 4 are genuinely ready for Owner decision today, while Decisions 3, 5, and 6 are gated on legal, technical, and provider inputs.<br>**7. Accounting Qualifications:** Formally qualified all accounting examples as conceptual designs pending statutory review by qualified Nigerian chartered accountants (ICAN / CITN). Emphasized that personal card payments never debit school operating bank cash. |

---

## 1. Executive Summary

This proposal presents the comprehensive, production-grade architectural specification for automated **SchoolOS Platform Billing and Collections**, alongside the unified designs for the **Platform Owner Portal** and the **School Owner Portal**.

SchoolOS licenses its multi-tenant educational operating system to primary and secondary schools under an institution-borne licensing model: **₦1,000 per enrolled child per academic term**. This proposal establishes a **Gateway-First Collection Engine** (automated split settlement from online parent tuition collections at source via Paystack Split Payments and Monnify Multi-Split) paired with an authorized **Saved-Card Fallback Engine** (automated recurring debit for remaining uncollected balances against an explicitly authorized school or proprietor card).

### Core Architectural Pillars & Invariants
1. **Commercial Policy Preservation:** ₦1,000 per billable student per term borne strictly by the adopting school; parent stored-value wallets are legally and architecturally immune; zero staff account surcharges; non-duplication across tuition instalments; clear policies for non-tuition schools.
2. **Corrected Recovery Cardinality & Idempotency Model:**
   $$\text{One Child/Term Assessment} \longrightarrow \text{Zero or More Recovery Allocations / Attempts}$$
   $$\sum \text{Valid Recoveries} + \sum \text{Approved Credits} \le \text{Assessed Liability} \quad (\text{unless explicit over-recovery state})$$
   Each collection attempt carries its own durable client reference, provider transaction ID, and idempotency protection. Reversals, refunds, credits, and adjustments link back to originating records.
3. **Provider-Specific Concurrency & Safety:** Eradication of arbitrary local timeouts; enforcement of dynamic Paystack session holding windows (`GET /integration/payment_session_timeout`) and Monnify 40-minute Hosted Checkout TTLs; durable pre-dispatch records preventing duplicate debits; trapping late checkout payments into Over-Recovery Suspense (`GL 2065-P / GL 1310`).
4. **Cardholder Funding Source Accounting:** Distinct balanced double-entry accounting for school-owned debit cards, school corporate credit cards, proprietor personal debit cards (Director Advances; school cash unmoved), and proprietor personal credit cards.
5. **Dual Portals on an Audited Ledger:** Platform Owner Portal and School Owner Portal operate as role-based projections of tenant-isolated subledgers, while recognizing the discrete boundary between school tenant books and unbuilt platform corporate accounting records.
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
| **Non-Tuition / Annual Schools** | Schools charging zero tuition (e.g. philanthropic/free schools) or billing annually receive a direct termly platform fee statement (`PFS-`) payable via saved card fallback or direct corporate bank transfer. | `OWNER DECISION REQUIRED` |

---

## 3. Current Verified Capabilities

Forensic inspection of the SchoolOS v2 repository (`apps/api/src/modules/finance`) confirms the following operational capabilities:

1. **Policy Versioning & Auditing (`platform-commercial.service.ts` L35–172):** `FinPlatformCommercialPolicy` maintains versioned rates, minimum tuition thresholds, and emergency overrides, with full audit trails in `FinPlatformCommercialPolicyAudit`. (`VERIFIED EXISTING`)
2. **Term Assessment Engine (`platform-commercial.service.ts` L173–340):** `assessTermStudents` iterates active term enrollments, creates `FinPlatformFeeAssessment` rows (assessed ₦1,000, recovered ₦0, outstanding ₦1,000), and posts tenant GL accruals (`Dr 5040 Platform License Expense / Cr 2060 Platform Fee Payable`). (`VERIFIED EXISTING`)
3. **Gateway Split Payload Construction (`payment-gateway.service.ts` L410–478):**
   - Paystack: Dynamically sets `transaction_charge = Math.min(100000, recoverableFeeKobo)` and `bearer = 'subaccount'`. (`VERIFIED EXISTING`)
   - Monnify: Constructs `incomeSplitConfig` routing platform fee to platform subaccount and net tuition to school subaccount. (`VERIFIED EXISTING`)
4. **Primary Split Fee Recovery (`platform-commercial.service.ts` L341–396):** Webhook handler decrements `outstandingAmount`, increments `recoveredAmount`, updates status, and sets `firstPaymentId`. (`VERIFIED EXISTING`)
5. **Termly Statement Generation (`platform-commercial.service.ts` L622–708):** Compiles unrecovered assessments into `FinPlatformFeeStatement` (`PFS-YYYY-NNNNNN`) with billable student counts and net debt. (`VERIFIED EXISTING`)
6. **Manual Statement Remittance (`platform-commercial.service.ts` L709–919):** Records bank remittance for statement `PFS-`, clearing tenant payable (`Dr 2060 / Cr 1010`) and returning informational corporate platform journal metadata. (`VERIFIED EXISTING`)

---

## 4. Known Limitations and Architectural Gaps

1. **Single Payment Reference on Assessments (`VERIFIED EXISTING`):** `FinPlatformFeeAssessment` only has a nullable `firstPaymentId String?`. When multiple partial recoveries occur across instalments or channels, subsequent payment references cannot be stored on the assessment record without a multi-allocation child table.
2. **Static Dedicated Virtual Accounts (DVAs) Unsupported (`NOT IMPLEMENTED`):** While dynamic checkout virtual accounts support gateway splits, permanent dedicated NUBANs per student are not operational. Direct transfers to static NUBANs do not route platform fees.
3. **Offline Payment Non-Interceptibility (`VERIFIED EXISTING`):** Cash, physical POS cashier desks, and direct bank transfers to school bank accounts settle 100% of funds to the school; platform fees remain uncollected and accumulate on statement `PFS-`.
4. **Provider Checkout Split Immutability (`VERIFIED EXISTING`):** Once a checkout session is initialized on Paystack or Monnify, split instructions are locked. Webhooks cannot retroactively modify splits after customer payment.
5. **Absence of Provider Checkout Cancellation APIs (`VERIFIED EXISTING`):** Neither Paystack nor Monnify provides an API endpoint to programmatically cancel or close an in-flight, uncompleted checkout session before provider TTL expiry.
6. **Saved-Card Charging Engine Unbuilt (`NOT IMPLEMENTED`):** Automated recurring card charging, token storage schemas (`fin_school_payment_methods`), and retry schedulers are completely unbuilt.
7. **Corporate Multi-Ledger Database Tables Unbuilt (`NOT IMPLEMENTED`):** SchoolOS corporate accounts (`1010-P`, `1015-P`, `1200-P`, `2030-P`, `2065-P`) exist only as JSON response metadata in `recordPlatformFeeRemittance`; database corporate ledger tables do not exist in PostgreSQL.

---

## 5. Gateway-First Collection Design

### 5.1 Collection Phasing Timeline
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
| **Transaction Success (T+0)** | Payer authorized transaction; provider confirmed payment via webhook (`charge.success`). | `Dr 1015-P Clearing / Cr 1200-P School AR` posted. Assessment marked `FULLY_RECOVERED` or `PARTIALLY_RECOVERED`. | Held in Paystack/Monnify clearing pool. **Not in SchoolOS bank.** |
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

### 6.2 Reconciliation of Gateway, Partial, and Fallback Recovery Against an Assessment
The recovery lifecycle for a student assessment must support multiple partial events and different collection channels:

```
[Assessment Created: Assessed ₦1,000.00 | Outstanding ₦1,000.00]
                      │
                      ▼
   Event 1: Gateway Checkout Split (Instalment 1 of Tuition)
   - Parent pays ₦15,000 tuition; gateway recovers ₦400 platform fee.
   - Assessment Updated: Recovered = ₦400.00 | Outstanding = ₦600.00 (PARTIALLY_RECOVERED).
   - Allocation 1 Recorded: Channel = GATEWAY_SPLIT, Ref = PST-001, Amount = ₦400.00.
                      │
                      ▼
   Event 2: Fallback Window Opens (Post-Due Date)
   - System evaluates outstanding balance: ₦600.00 remains uncollected.
   - Mutex lock acquired; earlier checkout sessions verified dead or elapsed.
   - Allocation 2 Recorded: Channel = SAVED_CARD, Ref = FLB-001, Amount = ₦600.00 (RESERVED).
   - Provider Charge Dispatched for ₦600.00.
                      │
                      ▼
   Event 3: Fallback Charge Confirmed
   - Provider returns charge.success.
   - Assessment Updated: Recovered = ₦1,000.00 | Outstanding = ₦0.00 (FULLY_RECOVERED).
   - Allocation 2 Updated: Status = TRANSACTION_SUCCEEDED, SettledAt = T+1.
```

### 6.3 Recovery Cardinality: Per-Assessment vs Safe Aggregated Charging

A critical architectural decision for the Saved-Card Fallback engine is whether to charge card debits individually per student assessment or aggregate unrecovered balances into a single consolidated transaction:

| Dimension | Discrete Per-Assessment Charging | Safe Aggregated Statement Charging (Recommended) |
| :--- | :--- | :--- |
| **Charge Mechanism** | 1 provider charge per uncollected child assessment (e.g. 50 charges $\times$ ₦1,000). | 1 consolidated charge per school statement `PFS-` (e.g. 1 charge for ₦50,000). |
| **Provider Rate Limits** | High risk of hitting API rate limits and card velocity checks on large schools. | **Zero rate limit risk**; exactly 1 API call per school. |
| **Transaction Fees** | Incurs provider percentage fee per charge. Under ₦2,500, flat fees are waived on Paystack. | Subject to provider percentage + flat fee (₦100) on transactions over ₦2,500, capped at ₦2,000. |
| **Failure Isolation** | Isolated: if one charge fails, others can still succeed. | All-or-nothing: if the charge fails, entire batch remains outstanding. |
| **Dispute & Chargeback** | Maps 1:1 directly to the individual student record. | Requires deterministic subledger allocation rule (e.g. chronological FIFO by assessment date). |
| **Recommendation** | Ideal for isolated, single-student ad-hoc adjustments. | **Recommended for automated termly fallback runs**, with pre-allocated itemized assessment links. |

> [!NOTE]
> **Owner Determination Required:** The selection between Pure Per-Assessment Charging and Safe Aggregated Statement Charging is submitted for Project Owner confirmation (Section 19).

### 6.4 Card Processing Fee Gross-Up Mechanics & Disclosures
The approved commercial liability of the school is **₦1,000.00 per billable student per term**.

If an operational policy is adopted where the school bears card processing fees on fallback debits:
1. **Gross-Up Mathematical Formula:**
   $$\text{Gross Charge Amount} = \frac{\text{Net Desired Amount}}{1 - f}$$
   where $f$ is the provider processing fee rate.
   - For an illustrative local card fee of $f = 1.5\%$:
     $$\text{Gross Charge} = \frac{₦1,000}{1 - 0.015} = \frac{₦1,000}{0.985} \approx ₦1,015.228 \longrightarrow ₦1,015.23$$
2. **Provider Pricing Realities (₦1,015.23 is NOT Universal):**
   - *Paystack Local Cards:* 1.5% + ₦100 (flat ₦100 waived for amounts < ₦2,500, capped at ₦2,000). For an aggregated charge of ₦50,000, fee is $(₦50,000 \times 1.5\%) + ₦100 = ₦850$.
   - *Paystack International Cards:* 3.9% + ₦100 flat fee.
   - *Monnify:* 1.5% flat (or negotiated volume rate, e.g. 1.4% capped at ₦2,000).
   - Therefore, **₦1,015.23 was purely an illustrative single-student calculation** under a flat 1.5% assumption and cannot be hardcoded.
3. **Cardholder Mandate Disclosure:** Under Nigerian Central Bank (CBN) Consumer Protection Regulations, a merchant cannot silently gross up debits. The mandate agreement signed by the school/proprietor must explicitly disclose:
   > *"The school authorizes SchoolOS to debit the registered card for outstanding platform software licensing fees (₦1,000/student) plus applicable payment gateway transaction processing surcharges."*
4. **Reconciliation & Expense Allocation:** Provider deductions must be recorded on school/platform books as `Dr 5010 Gateway Processing Fee Expense` and reconciled against settlement statements.
5. **Parent Protection:** Parents are never charged any portion of the school's fallback card surcharge.

### 6.5 Concurrency Control & Crash Windows
1. **Atomic DB Mutex:** Fallback charges acquire an exclusive row lock (`SELECT ... FOR UPDATE` on `fin_platform_fee_assessments`).
2. **Provider Holding-Window Safety:** Saved-card fallback is strictly barred from charging an assessment with an earlier checkout session until the provider holding window has fully elapsed:
   - Paystack: Holding Window = `payment_session_timeout` (from `GET /integration/payment_session_timeout`) + 1800s buffer. If `0` (disabled/unset), session carries NO automatic expiry and remains locked indefinitely until provider status query (`GET /transaction/verify/:ref`) explicitly returns terminal status (`abandoned` or `failed`).
   - Monnify: Holding Window = 40 minutes (2400s) + 20 min buffer = 60 minutes.
3. **Durable Intent & Idempotency:** Operation records are committed locally before dispatch. Single 404 responses from provider verification queries are NEVER treated as terminal failure due to gateway replication lag; exponential backoff sweeps across 2 hours required before recording terminal failure. Uncertain transactions (`OUTCOME_UNKNOWN`) are NEVER released on timeout, but flagged for mandatory polling (`RECONCILIATION_REQUIRED`).

### 6.6 Complete Late-Payment, Over-Recovery & Suspense Resolution Lifecycle
When an expired checkout session is paid late by a parent after a saved-card fallback charge has already settled, the system executes the following 10-step resolution lifecycle:

```
Step 1: Original assessment created (Assessed ₦1,000) and reservation dispatched.
Step 2: Parent checkout session expires (e.g. after 60 min TTL); reservation releases.
Step 3: Fallback engine charges authorized school card for ₦1,000.00; assessment marked FULLY_RECOVERED.
Step 4: Parent completes payment on late bank tab; Paystack/Monnify debits parent and sends charge.success webhook.
Step 5: Webhook processor extracts client reference, studentId, and academicTermId.
Step 6: Processor acquires row lock on fin_platform_fee_assessments and inspects balance:
        - outstandingAmount == 0 AND recoveredAmount >= assessedAmount.
        - EXPLICIT OVER-RECOVERY DETECTED.
Step 7: Transaction status set to OVER_RECOVERY_SUSPENSE.
        - Persisted in fin_platform_fee_over_recoveries with provider reference and audit payload.
        - Posted to GL: Dr 1015 Gateway Clearing / Cr 2065 School Platform Over-Recovery Liability.
Step 8: Automated Resolution Workflow Triggered:
        - Option A (Automated Credit): Applied as Platform Credit Asset (GL 1310 on school books)
          offsetting the school's upcoming termly statement (PFS-).
        - Option B (Cash Refund): School Bursar requests refund; Platform Operations executes
          bank wire refund back to school operating bank.
Step 9: Real-time UI updates:
        - School Owner Portal displays: "Platform Credit Balance: ₦1,000.00 (Over-Recovery Credit)".
        - Platform Owner Portal flags entry in: "Over-Recovery Exception Queue".
Step 10: Immutable audit log committed with SHA-256 integrity hash linking original parent payment,
         fallback debit reference, and credit note ID.
```
- **Exception Ownership:** The **Platform Settlement Operations Team** owns the Over-Recovery Exception Queue; the **School Bursar** is automatically notified upon credit generation.
- **Principle of Attribution:** Suspense accounting is strictly an exception holding state while funds are attributed; it is never a substitute for identifying the underlying transaction and its rightful owner.

---

## 7. Platform Owner Portal Specification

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
|  Folashade Adeleke    | GW-2025-118 | ₦1,000   | ₦1,000    | ₦0.00   | Card Fallback (FLB-001)     |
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

### 9.1 Forensic Inspection of Existing Database Models
The existing Prisma schema (`packages/database/prisma/schema.prisma`) contains three relevant models in the database:

#### 1. `FinGatewayTransaction` (`fin_gateway_transactions`)
- **Existence:** `VERIFIED EXISTING` in schema.prisma (L2974–3021).
- **Exact Model Name:** `FinGatewayTransaction`.
- **Tenant & School Ownership:** `tenantId String`, `schoolId String`, `campusId String?`. Scoped via `@@unique([tenantId, schoolId, id])` and `@@index([tenantId, schoolId])`.
- **Relationships & Constraints:** Unique on `reference`. Relations to `Tenant`, `School`, `Campus`, `FinPayment`, `FinInvoice`, and `Student`.
- **What It Records:** Records parent online checkout transactions for tuition/invoices. Captures `amount`, `invoiceAmount`, `gatewayFee` (borne by parent), `platformFee` (borne by school), `netSchoolAmount`, and `status` (`FinGatewayTransactionStatus`).
- **Required Portal Features It Cannot Support:**
  - Cannot record saved-card fallback debits against school cards (no token or mandate links).
  - Cannot track platform bank settlement payouts or gateway clearing clearance.
  - Does not store refund or chargeback dispute lifecycles.
  - Does not link directly to `FinPlatformFeeAssessment`.

#### 2. `FinPlatformFeeAssessment` (`fin_platform_fee_assessments`)
- **Existence:** `VERIFIED EXISTING` in schema.prisma (L3064–3099).
- **Exact Model Name:** `FinPlatformFeeAssessment`.
- **Tenant & School Ownership:** `tenantId String`, `schoolId String`. Scoped via `@@unique([tenantId, schoolId, id])`, `@@unique([schoolId, academicTermId, studentId])`.
- **Relationships & Constraints:** Relations to `Tenant`, `School`, `AcademicTerm`, `Student`, `FinPayment?` (`firstPaymentId`), `FinInvoice?` (`directInvoiceId`).
- **What It Records:** Termly platform fee liability per enrolled student (`assessedAmount`, `recoveredAmount`, `outstandingAmount`, `creditAdjustmentAmount`, `status`).
- **Required Portal Features It Cannot Support:**
  - Only stores a single `firstPaymentId`! Cannot store subsequent partial payment links when fees are recovered across multiple instalments or channels.
  - Cannot store individual collection attempts, gateway references, or retry histories.
  - Cannot record card fallback charge references or provider decline codes.

#### 3. `FinPlatformFeeStatement` (`fin_platform_fee_statements`)
- **Existence:** `VERIFIED EXISTING` in schema.prisma (L3101–3129).
- **Exact Model Name:** `FinPlatformFeeStatement`.
- **Tenant & School Ownership:** `tenantId String`, `schoolId String`. Scoped via `@@unique([tenantId, schoolId, id])`, `@@unique([schoolId, academicTermId])`.
- **Relationships & Constraints:** Unique on `statementNumber` (`PFS-YYYY-NNNNNN`). Relations to `Tenant`, `School`, `AcademicTerm`, `User` (`generatedBy`).
- **What It Records:** Aggregate termly billing statement summary per school (`billableStudentCount`, `ratePerStudent`, `totalAssessed`, `totalRecovered`, `totalDirectInvoiced`, `totalOutstanding`, `totalCredits`, `reconciliationStatus`).
- **Required Portal Features It Cannot Support:**
  - Contains no electronic checkout payment URL or transaction link to settle the statement directly online.
  - Does not persist itemized child lines (requires runtime aggregation query).
  - Does not link to platform corporate GL or banking records.

### 9.2 Clear Distinction: Existing Subledgers vs Corporate Accounting Records
To avoid architectural ambiguity, the system explicitly separates four layers of financial records:

```
+----------------------------------------------------------------------------------------------------+
|                                    FINANCIAL RECORD TAXONOMY                                        |
+----------------------------------------------------------------------------------------------------+
|  1. Existing School-Level Finance Records (VERIFIED EXISTING IN POSTGRESQL):                       |
|     - fin_accounts, fin_journal_entries, fin_journal_lines, fin_payments, fin_invoices              |
|     - Operates strictly within the tenant's chart of accounts (1010, 1015, 1200, 2060, 5040).      |
+----------------------------------------------------------------------------------------------------+
|  2. Existing Platform-Fee Subledger Records (VERIFIED EXISTING IN POSTGRESQL):                     |
|     - fin_platform_fee_assessments, fin_platform_fee_statements, fin_gateway_transactions          |
|     - fin_platform_commercial_policies, fin_platform_commercial_policy_audits                      |
|     - Records termly assessments, statement totals, and primary gateway checkout transactions.      |
+----------------------------------------------------------------------------------------------------+
|  3. Proposed Platform-Wide Corporate Accounting Records (CONCEPTUAL DESIGN ONLY):                  |
|     - PlatformCorporateAccount (1010-P, 1015-P, 1200-P, 2030-P, 2065-P)                            |
|     - PlatformCorporateJournalEntry, PlatformCorporateJournalLine, PlatformSettlementBatch         |
|     - Currently exist ONLY as informational JSON metadata in recordPlatformFeeRemittance.          |
+----------------------------------------------------------------------------------------------------+
|  4. New Extension Records Required for Fallback & Portals (PROPOSED IN SECTION 15):                |
|     - fin_school_payment_methods (encrypted card tokens, mandates, role metadata)                  |
|     - fin_platform_fee_allocations (1:Many collection attempts, unique idempotency refs)           |
|     - fin_platform_fee_over_recoveries (over-recovery suspense tracking and credit resolutions)   |
+----------------------------------------------------------------------------------------------------+
```

> [!IMPORTANT]
> A school tenant's general ledger does NOT automatically constitute a platform-owner corporate general ledger. The Platform Owner Portal derives billing statistics by aggregating subledger records across tenants, but true double-entry corporate accounting requires dedicated corporate GL tables.

---

## 10. Accounting Treatment Across Funding Sources

> [!NOTE]
> **Accounting Classification:** All journal entries below represent **CONCEPTUAL DESIGNS PENDING STATUTORY NIGERIAN ACCOUNTING & TAX REVIEW**. Figures for gateway processing fees (e.g. 1.5%) and chargeback expenses are variable and illustrative.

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
                    Dr 5055-P Merchant Card Processing Expense         ₦6.00  (Illustrative 1.5%)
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
                    Dr 5050-P Chargeback & Dispute Expense           ₦50.00  (Illustrative dispute fee)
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
     (CRITICAL: School operating bank 1010 is completely untouched!
      School software debt cleared; school recognizes debt to reimburse proprietor.)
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

### 10.2 Statutory Nigerian Accounting & Tax Qualifications
Formal review by a qualified Nigerian chartered accountant (ICAN / CITN) is required prior to production implementation on:
1. **VAT Applicability:** Treatment of software platform fees under the Nigerian Value Added Tax (VAT) Act (whether subject to standard 7.5% VAT or exempt as educational technology).
2. **Withholding Tax (WHT):** Clarification of whether adopting schools are legally required to deduct Withholding Tax (5% or 10%) on software licensing fees when remitting balances.
3. **IFRS 15 SaaS Revenue Recognition:** Accounting treatment of platform revenue (ratable daily amortization over academic terms vs point-in-time access provisioning upon census lock).

---

## 11. Student Status, Withdrawals, Transfers & Credit Treatment

To ensure commercial integrity, the platform distinguishes between eight student lifecycle events:

### 11.1 Distinct Student Lifecycle Events
1. **Enrollment Snapshot & Billable-Child Determination:** At term census / initial billing run, every actively enrolled student generates a ₦1,000 platform fee assessment.
2. **Enrollment Date & Mid-Term Enrollments:** Students admitted during the term generate a platform assessment for that term upon enrollment.
3. **Transfer Within Same School or Campus:** Internal reassignment between classes or arms of the same school retains original assessment (zero additional fee).
4. **Transfer Between Campuses of the Same School:** If billing is centralized at the school entity level, the fee is assessed once. If campuses operate as distinct billing entities, an audit transfer record carries forward recovered/outstanding status without duplicate billing.
5. **Withdrawal During a Term:** Does **NOT automatically trigger a refund or credit**. Every enrolled child is billable, including full-scholarship and sponsored students.
6. **Correction of Erroneous Assessment:** Administrative voiding of an assessment created due to clerical error prior to census lock.
7. **Duplicate Assessment:** Automated prevention and deduplication via the compound unique index `uq_student_platform_fee_term`.
8. **Approved Discretionary Credit:** Manual adjustment authorized by Platform Owner via an official Credit Note.

### 11.2 Commercial Credit Policy Alternatives for Owner Determination
The following commercial alternatives are submitted for Project Owner selection:

| Option | Policy Model | Operational & Accounting Mechanics | Recommendation Status |
| :---: | :--- | :--- | :---: |
| **A** | **Strict No-Credit / No-Refund** | Platform fee is an earned, non-refundable term license overhead once the term begins. Student withdrawal generates ₦0 credit. | **Recommended Baseline** (Simple, transparent, zero gaming risk) |
| **B** | **14-Day Census Cutoff Window** | 100% credit if withdrawal is finalized within first 14 calendar days of term; 0% credit thereafter. | Viable Alternative (Clean operational boundary) |
| **C** | **Binary Credit / Cancellation** | If uncollected: cancel payable (`Dr 2060 / Cr 5040`). If already collected: issue platform credit note (`GL 1310`) for future terms. | Existing Code Baseline (Requires manual verification) |
| **D** | **Daily Pro-Rata Amortization** | Amortize credit based on exact unserved days remaining in academic term. | **Deferred** (High complexity, rejected for initial release) |

---

## 12. Notifications, Statements, and Receipts

### 12.1 Notification Event Matrix
All financial communications are multi-channel (In-App Portal Notification, Email, WhatsApp Business API):

| Event Code | Trigger Condition | Recipient Roles | Notification Content & Channels |
| :--- | :--- | :--- | :--- |
| `PFS-STMT-GEN` | Term Statement `PFS-` generated. | Bursar, Proprietor | Summary statement, billable student count, net balance due. (Email, WhatsApp, In-App). |
| `PFS-DUE-REMIND`| 7 & 3 days before payment due date. | Bursar, School Admin | Remittance reminder with 1-click payment checkout link. (Email, WhatsApp). |
| `PFS-SPLIT-REC` | Gateway split payment clears. | Bursar | Real-time notification of split recovery against specific student invoice. (In-App). |
| `PFS-FLB-NOTICE`| 48h before scheduled card fallback. | Proprietor, Bursar | Pre-debit advisory displaying masked card and outstanding amount to be debited. (Email, WhatsApp). |
| `PFS-FLB-SUCC`  | Fallback card charge succeeds. | Proprietor, Bursar | Official payment receipt and updated statement balance (₦0.00). (Email, In-App). |
| `PFS-FLB-FAIL`  | Fallback charge soft declines. | Proprietor, Bursar | Notice of decline reason (e.g. Insufficient Funds) and retry advisory. (Email, WhatsApp). |
| `PFS-3DS-STEPUP`| Card charge requires 3DS challenge. | Cardholder | Interactive checkout payment link sent to authorize transaction. (SMS, WhatsApp). |
| `PFS-GRACE-START`| Statement enters grace period. | Proprietor, Director | Grace period countdown advisory with administrative escalation notice. (Email, WhatsApp). |
| `PFS-SUSP-WARN` | 48h before service restriction. | Proprietor, Board | Final notice before controlled administrative restriction. (Email, Phone Alert). |
| `PFS-SUSP-ACT`  | Controlled restriction activated. | School Admins | Notice of restricted features and 1-click instant restoration link. (In-App Banner). |

---

## 13. Retry, Grace Period, and Suspension Governance

### 13.1 Retry Cadence & Gateway Safeguards
To comply with provider rate limits and card scheme rules, automated retries must respect:
1. **Provider API Rate Limits:** Retries must not hammer Paystack/Monnify APIs simultaneously. Fallback runs must be staggered across merchant queues.
2. **Card Velocity & Anti-Fraud Triggers:** Successive rapid debits on the same card trigger issuing bank anti-fraud fraud freezes. Retries must be spaced (e.g. T+0, T+48h, T+7d).
3. **Hard Declines:** Retries must immediately halt on hard declines (`card_expired`, `invalid_account`, `lost_or_stolen_card`).

### 13.2 Controlled Suspension Scope (Essential Services Preserved)
To safeguard student records and legal compliance, full portal lockouts are strictly rejected:
- **Strictly Preserved Operational Services:**
  1. Student Attendance Marking and Emergency Contact Lookups.
  2. Financial Accounting Ledger and Historical Receipt Printing.
  3. Parent Tuition Fee Collections (allowing gateway splits to continue recovering debt!).
  4. Platform Fee Statement Review and Online Remittance Checkouts.
- **Temporarily Restricted Services:**
  1. Batch Student Report Card Publishing and PDF Exporting.
  2. Live Computer-Based Test (CBT) Exam Publishing.
  3. New Student Admissions and Enrollment Processing.

---

## 14. Security, Privacy, and Governance

1. **Role-Based Access Control (RBAC):**
   - `PLATFORM_OWNER` / `SUPER_ADMIN`: Cross-tenant visibility, billing policy configuration, settlement reconciliation, manual adjustment authorization.
   - `SCHOOL_OWNER` / `SCHOOL_ADMIN`: School-scoped visibility, payment card registration, mandate signing, statement viewing, remittance execution. Strictly barred from viewing other schools.
2. **Multi-Tenant Row-Level Isolation:** All database queries enforce composite keys `[tenantId, schoolId]`. Cross-tenant IDOR access attempts fail closed with HTTP 403 Forbidden.
3. **Cardholder Consent Audit Trail:** Mandate agreements are stored with cryptographic SHA-256 integrity hashes, capturing client IP, user-agent, and timestamp.
4. **Token Security:** Reusable authorization codes are stored encrypted using AES-256-GCM. Decryption keys are stored in environment secrets outside database tables.
5. **Data Retention & Privacy:** Masked PAN (first 6, last 4) only; zero raw cardholder authentication data (CVV/PIN). Compliant with NDPR and PCI-DSS SAQ-A.

---

## 15. Provider Dependencies and Confirmations

The following external dependencies must be formally resolved prior to implementation:

| Provider | Requirement / Feature | Current Status | Required Action / Confirmation |
| :--- | :--- | :---: | :--- |
| **Paystack** | `POST /transaction/charge_authorization` | `VERIFIED EXISTING` (Docs) | Sandbox test with test card authorizations; confirm kobo conversion math. |
| **Paystack** | Payment Session Timeout API | `VERIFIED EXISTING` (Docs) | Execute `GET /integration/payment_session_timeout` on live merchant account. |
| **Monnify** | Direct Charge `POST /cards/charge` vs Flat `POST /charge-card-token` | `PROVIDER CONFIRMATION REQUIRED` | Obtain written confirmation from `integration-support@monnify.com` on active production rail. |
| **Monnify** | Card Tokenization Merchant Enablement | `PROVIDER CONFIRMATION REQUIRED` | Apply for Recurring Billing approval and submit PCI-DSS validation. |
| **Card Rails** | 3DS Step-Up Challenge Handling | `VERIFIED EXISTING` (Docs) | Build `AUTH_REQUIRED` interactive checkout link generator for challenged cards. |

---

## 16. Technical Architecture and Data Model Extensions

### 16.1 Proposed Prisma Schema Extension (`NOT IMPLEMENTED`)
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

// -------------------------------------------------------------
// OVER-RECOVERY SUSPENSE & CREDITS (PHASE 2E EXTENSION)
// -------------------------------------------------------------

model FinPlatformFeeOverRecovery {
  id                        String                 @id @default(uuid())
  tenantId                  String
  schoolId                  String
  assessmentId              String
  originatingGatewayRef     String
  originatingFallbackRef    String?
  overRecoveredAmount       Decimal                @db.Decimal(12, 2)
  resolutionStatus          String                 @default("IN_SUSPENSE") // IN_SUSPENSE | APPLIED_AS_CREDIT | REFUNDED
  resolvedAt                DateTime?
  creditNoteId              String?
  notes                     String?
  createdAt                 DateTime               @default(now())

  tenant                    Tenant                 @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  school                    School                 @relation(fields: [tenantId, schoolId], references: [tenantId, id], onDelete: Cascade)

  @@index([tenantId, schoolId])
  @@index([assessmentId])
  @@map("fin_platform_fee_over_recoveries")
}
```

---

## 17. Phased Implementation Roadmap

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
- **Phase 2E.7: Concurrency Mutex & Fallback Engine:** `SELECT ... FOR UPDATE` row locks, Paystack/Monnify dynamic holding window queries, fallback charge execution for exact `outstandingAmount`.
- **Phase 2E.8: Reconciliation Sweeper & Decline Classifier:** Background verification worker for `RECONCILIATION_REQUIRED`, exponential backoff polling, soft vs hard decline handler.
- **Phase 2E.9: Dual Financial Portals (Platform Owner & School Owner):** Shared ledger aggregation APIs, Platform Owner multi-tenant dashboard, School Owner billing center dashboard.
- **Phase 2E.10: Statements, Notifications & PDF Receipt Generator:** Automated generation of `PFS-` statements, multi-channel notifications (email, WhatsApp, portal), printable receipt exports.

---

## 18. Risks and Mitigations

| Identified Risk | Severity | Architectural Mitigation Strategy |
| :--- | :---: | :--- |
| **Card Scheme 3DS Step-Up on Fallback** | HIGH | Classify `AUTH_REQUIRED`; halt automated headless retries; generate 1-click interactive checkout link sent via SMS/WhatsApp to bursar. |
| **Monnify Endpoint Deprecation** | MEDIUM | Classify endpoint as `PROVIDER CONFIRMATION REQUIRED`; build provider adapter supporting both flat and nested payloads. |
| **Bursary Resistance to Personal Card Debits** | MEDIUM | Require explicit cardholder mandate consent and board authorization; provide 14-day advance notice before fallback charges. |
| **Gateway Split Webhook Network Drops** | LOW | Polling verification sweeper queries provider status API and reconciles un-webhooked collections automatically. |

---

## 19. Reclassified Owner Decisions

The six proposed decisions have been re-evaluated and rigorously classified into their proper readiness states:

| # | Policy Dimension | Readiness Classification | Options & Proposed Direction | Next Prerequisite Action |
| :-: | :--- | :---: | :--- | :--- |
| **1** | **Grace Period Duration** | **READY FOR OWNER DECISION** | **Option A:** 7 Days<br>**Option B (Recommended):** 14 Days<br>**Option C:** 21 Days | Project Owner selects preferred duration. |
| **2** | **Suspension Scope** | **READY FOR OWNER DECISION (WITH GOVERNANCE SAFEGUARDS)** | **Option A:** Full Lockout (Rejected)<br>**Option B (Recommended):** Controlled Administrative Restriction (Preserves student attendance & fee collection)<br>**Option C:** Warning Banner Only | Project Owner approves preservation boundaries. |
| **3** | **Card Processing Fee Absorption** | **LEGAL / ACCOUNTING REVIEW REQUIRED FIRST** | **Option A:** Platform Absorbs (Net ₦985/student)<br>**Option B:** School Bears Fee (Variable gross-up based on card scheme)<br>**Option C:** 50/50 Cost Share | Legal counsel reviews mandate disclosure under CBN guidelines; tax accountant confirms VAT impact. |
| **4** | **Student Withdrawal Credits** | **READY FOR OWNER DECISION** | **Option A (Recommended):** Strict No-Credit / Non-Refundable<br>**Option B:** 14-Day Census Window Credit<br>**Option C:** Binary Credit Note for Future Terms | Project Owner selects commercial credit term. |
| **5** | **Provider Retry Cadence** | **TECHNICAL EVIDENCE REQUIRED FIRST** | **Option A:** Daily for 3 Days<br>**Option B:** Spaced Intervals (T+0, T+48h, T+7d)<br>**Option C:** Manual Trigger Only | Technical test of provider rate limits, velocity thresholds, and fraud freeze triggers. |
| **6** | **Card Brand Scheme Support** | **PROVIDER CONFIRMATION REQUIRED FIRST** | **Option A:** Mastercard & Visa Only<br>**Option B:** Allow Verve with Link Fallback<br>**Option C:** All Schemes | Obtain written confirmation from Paystack and Monnify regarding recurring Verve token support. |

### Summary of Decisions Genuinely Ready for Owner Approval:
- **Decision 1:** Grace Period Duration (Recommended: **14 Calendar Days**).
- **Decision 2:** Controlled Suspension Scope (Recommended: **Controlled Administrative Lockout** preserving student records, attendance, and tuition collection).
- **Decision 4:** Student Withdrawal Policy (Recommended: **Strict No-Credit / Non-Refundable Baseline**).

---

## 20. Final Implementation Authorization Checklist

| Milestone / Gate | Current Status | Prerequisite for Implementation |
| :--- | :---: | :--- |
| **Proposal Review & Acceptance** | **PENDING OWNER REVIEW** | Formal approval of this corrected proposal document. |
| **Policy Decisions (1, 2, 4)** | **PENDING OWNER DECISION** | Determination of the 3 decisions ready for owner approval. |
| **Mandate Legal & Tax Review (3)** | **PENDING LEGAL REVIEW** | Legal counsel and chartered accountant sign-off on gross-up disclosures. |
| **Retry & Velocity Testing (5)** | **PENDING TECHNICAL BENCHMARK** | Technical verification of provider card velocity rules. |
| **Verve Recurring Confirmation (6)** | **PENDING PROVIDER CONFIRMATION** | Written confirmation from Paystack/Monnify support. |
| **Monnify Endpoint Confirmation** | **PENDING PROVIDER CONFIRMATION** | Written confirmation from Monnify Integration Support. |
| **Unified Portal Stage 3** | **STRICTLY BLOCKED** | Unauthorized. Not commenced. |

---

### Verification Sign-Off
- **Document Status:** Planning and design proposal complete; sealed for owner review.
- **Git Branch:** `main`
- **Execution Guard:** **Zero runtime code or schema changes implemented.** Awaiting formal Project Owner authorization.
