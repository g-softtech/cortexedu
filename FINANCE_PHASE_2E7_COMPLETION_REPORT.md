# SchoolOS v2 — Finance Phase 2E.7 Completion & Forensic Audit Report
## Multi-Allocation Subledger & Saved-Card Fallback Engine

**Project:** SchoolOS v2 (`schoolos-v2`)  
**Repository Working Directory:** `C:\Users\gbemi\OneDrive\Desktop\schoolOS-v2`  
**Date of Completion:** 18 November 2026  
**Status:** <badge color="success">AUDITED, REMEDIATED & VERIFIED (100% COMPLETE)</badge>  
**Previous Checkpoint:** `76706e87bb7a6ccdd26fe573bacfad565c5feec6` (Phase 2E.6B)  
**Execution Guard:** **Phase 2E.7 implemented and remediated strictly as authorized.** Subledger accounting, anti-IDOR security, concurrency mutexes, and orchestration decisioning ONLY. **Zero live charges, debits, or gateway charge API endpoints invoked.** Development database `schoolos_v2_dev` strictly frozen at exactly 21 tables.

---

## 1. Executive Summary & Authorization

On 17 November 2026, the Project Owner formally authorized the commencement of **Finance Phase 2E.7: Multi-Allocation Subledger & Saved-Card Fallback Engine** under the approved Finance Phase 2E.6–2E.10 roadmap. Following initial implementation, the Project Owner directed a rigorous forensic audit and authorized targeted remediations strictly within Phase 2E.7 before any consideration of Phase 2E.8.

Phase 2E.7 establishes the financial foundation for allocating SchoolOS platform-fee recoveries across individual student assessments and managing outstanding school liabilities through the authorized payment-method infrastructure delivered in Phases 2E.6A and 2E.6B.

### Strategic Objectives Achieved
1. **Multi-Allocation Subledger (`fin_platform_fee_allocations`):**
   - Authoritative, immutable subledger recording original assessment (`assessmentId`), school/tenant ownership, student/term association, assessed/recovered/outstanding amounts, channel (`GATEWAY_SPLIT`, `SAVED_CARD_FALLBACK`, `DIRECT_CHECKOUT_DVA`, `MANUAL_REMITTANCE`, `ADJUSTMENT_CREDIT`), provider transaction reference, and explicit state machine.
   - Native support for $1 \rightarrow 0..N$ allocations per assessment (one recovery allocated across multiple assessments, multiple recoveries allocated to one assessment).
   - Atomic allocation and balance updates with row-level pessimistic concurrency locking (`SELECT ... FOR UPDATE`).
   - Deterministic ascending lock ordering on `assessmentId` eliminating concurrency deadlocks (`40P01`) during parallel batch operations.
   - Idempotency and uniqueness on `clientReference` (replays return existing allocation; altered replays return `409 Conflict`), and unique provider reference conflict detection per assessment.
   - Compensating entry pattern for reversals, refunds, chargebacks, and adjustments (historical entries remain immutable; assessment balance restored; bidirectional parent/child linkage).
   - Separation between transaction status and settlement status (`INITIATED`, `PENDING_CLEARANCE`, `CONFIRMED`, `FAILED`, `CANCELLED`).
2. **Recovery Orchestration & Saved-Card Fallback Decision Engine:**
   - Evaluates authoritative school outstanding liability dynamically from subledger: $\text{Authoritative Outstanding} = \text{Total Assessed} - \text{Confirmed Recoveries} + \text{Compensated Reversals}$.
   - Fallback amount is always the current authoritative liability (e.g. ₦1,000 assessed - ₦600 split = ₦400 fallback), never an assumed fixed ₦1,000.
   - Enforces zero-balance fallback rejection (`INELIGIBLE_ZERO_BALANCE`).
   - Enforces active unresolved transaction mutex (`BLOCKED_UNRESOLVED_TRANSACTION_EXISTS`).
   - Enforces the full 7-condition eligibility engine from Phase 2E.6B before preparing any fallback attempt.
   - Strict Execution Boundary: Prepares fallback attempt record (`DISPATCH_PREPARED`) with unique reference (`REC-ATT-...`) with **zero live gateway charges or card debits**.
3. **Hard Production Security & Simulation Isolation:**
   - The simulation endpoint `POST /fallback/resolve-attempt` is strictly blocked in production environments (`process.env.NODE_ENV !== 'test'`).
   - School bursars/administrators are forbidden from invoking simulation or settlement confirmation endpoints.
   - Direct fabrication of automated gateway or fallback recoveries via HTTP API is strictly rejected (403 Forbidden). Only verified system webhooks and platform operators may submit automated channel allocations.
   - Anti-IDOR barrier enforced via database-backed `GeneralLedgerService.authorizeFinanceAccess` verifying active organization membership and financial roles.

---

## 2. Database Schema & Migration Invariants

### Schema Models Implemented (`packages/database/prisma/schema.prisma`)
1. **`FinPlatformFeeAllocation` (`fin_platform_fee_allocations`):**
   - Primary key: `id` (UUID).
   - Relations: `Tenant`, `School`, `FinPlatformFeeAssessment` (`assessmentId`), `FinSchoolPaymentMethod` (`paymentMethodId`, optional), parent/child self-relation (`parentAllocationId` / `compensatingAllocations`).
   - Fields: `clientReference` (unique), `providerReference`, `allocationBatchRef`, `channel` (`FinAllocationChannel`), `allocationType` (`FinAllocationType`), `transactionStatus` (`FinAllocationStatus`), `settlementStatus`, `allocatedAmount`, `balanceBefore`, `balanceAfter`, `currency` (NGN), `initiatedAt`, `settledAt`, `metadata`.
   - Indexes: `[tenantId, schoolId]`, `[assessmentId]`, `[clientReference]`, `[providerReference]`, `[allocationBatchRef]`, `[transactionStatus, settlementStatus]`.
2. **`FinPlatformFeeRecoveryAttempt` (`fin_platform_fee_recovery_attempts`):**
   - Primary key: `id` (UUID).
   - Relations: `Tenant`, `School`, `FinSchoolPaymentMethod` (`paymentMethodId`, optional).
   - Fields: `attemptReference` (unique), `strategy` (`FinRecoveryStrategy`), `requestedAmount`, `eligibleAmount`, `status` (`FinRecoveryAttemptStatus`), `rejectionReason`, `missingConditions` (JSON), `assessmentIds` (JSON array), `idempotencyKey`, `providerTransactionRef`, `actorId`.
   - Indexes: `[tenantId, schoolId]`, `[attemptReference]`, `[status]`, `[createdAt]`.

### Migration Applied
- File: `packages/database/prisma/migrations/20261117220000_add_finance_phase2e7_multi_allocation_subledger/migration.sql`
- Executed on `schoolos_v2_test`: 41 migrations applied successfully.
- Table Count Verification:
  - `schoolos_v2_test`: **86 tables** (verified).
  - `schoolos_v2_dev`: **21 tables** (verified strictly frozen, read-only safety check passed).

---

## 3. Forensic Audit & Targeted Remediation Findings

During the rigorous post-implementation audit directed by the Project Owner, 8 specific technical, security, and accounting areas were inspected. Targeted remediations were authored, deployed, and proven with a dedicated test suite.

### Finding 1: Simulation Endpoint Lockdown & Invariant Enforcement
- **Vulnerability Identified:** The initial implementation exposed `POST /api/v1/finance/platform-billing/fallback/resolve-attempt`, which allowed simulated transition of fallback attempts to `TRANSACTION_SUCCEEDED`. If left unguarded, an actor could call this in production with fabricated provider references, clearing real school platform-fee liabilities without actual funds.
- **Remediation Implemented:**
  - Added strict environment gating: `if (process.env.NODE_ENV !== "test") throw new ForbiddenException("Simulation endpoint is strictly disabled in production. Fallback attempts remain non-executing (DISPATCH_PREPARED) in Phase 2E.7.");` in both controller and service layers.
  - Restricted invocation exclusively to `SUPER_ADMIN` and `PLATFORM_OPERATOR` roles, barring school bursars and admins from ever triggering simulated resolution.
  - Verified that in production, fallback attempts are prepared (`DISPATCH_PREPARED`) but never execute debits or simulate ledger clearing.

### Finding 2: Channel Authorization & Forgery Defense
- **Vulnerability Identified:** An authenticated school bursar could call `POST /allocations/allocate` with `channel: GATEWAY_SPLIT` or `channel: SAVED_CARD_FALLBACK` and a fake provider reference, creating fictitious recovery records.
- **Remediation Implemented:**
  - Enforced channel restrictions in `PlatformFeeAllocationController.allocateRecovery`: school-level actors (`BURSAR`, `SCHOOL_ADMIN`, `ACCOUNTANT`) cannot submit automated channels (`GATEWAY_SPLIT`, `SAVED_CARD_FALLBACK`, `DIRECT_CHECKOUT_DVA`). Those require verified system webhooks or Platform Operator credentials.
  - School users may only submit `MANUAL_REMITTANCE`, which strictly enforces a non-empty authentic bank teller or transaction reference (`providerReference`).

### Finding 3: Database-Backed Anti-IDOR Authorization
- **Vulnerability Identified:** The controller previously compared `user.schoolId !== schoolId`, which failed to validate multi-school tenant memberships or database-backed access permissions.
- **Remediation Implemented:**
  - Integrated `GeneralLedgerService.authorizeFinanceAccess(userId, targetSchoolId)`.
  - Enforces database checks on `user.tenantMemberships`, `roleAssignments`, and `schoolAccess`.
  - Rejects cross-school IDOR attacks with `403 Forbidden` (`User lacks active authorization for this specific school`).
  - Rejects non-financial roles (`TEACHER`) with `403 Forbidden` (`Financial operations require Administrator, Bursar, or Accountant role`).

### Finding 4: Concurrency Deadlock Elimination
- **Vulnerability Identified:** Parallel batch allocations locking assessments in caller-supplied order risked deadlocks (`40P01`) when two concurrent transactions submitted overlapping assessments in inverse order.
- **Remediation Implemented:**
  - In `PlatformFeeAllocationSubledgerService.batchAllocateRecovery` and `PlatformFeeFallbackEngineService.resolveFallbackAttemptOutcome`, target assessment IDs are sorted deterministically in ascending order before acquiring pessimistic locks (`SELECT ... FOR UPDATE`).
  - Guaranteed deadlock-free execution under concurrent inverse-order requests.

### Finding 5: Duplicate Provider Reference Conflict Protection
- **Vulnerability Identified:** A client could replay a transaction with the same `providerReference` on the same assessment under a different `clientReference`, potentially double-recovering an assessment with the same provider payment.
- **Remediation Implemented:**
  - Added duplicate provider transaction reference check per assessment.
  - Replays of the same `providerReference` throw `409 Conflict` (`Provider transaction reference '...' has already been allocated to this assessment`).

### Finding 6: Accounting Invariant & Reversal Double-Counting Elimination
- **Vulnerability Identified:** In double-entry subledger accounting, an initial recovery of ₦1,000 followed by a partial reversal of ₦400 must yield:
  $$\text{Authoritative Outstanding} = \text{Total Assessed} - \text{Gross Confirmed} + \text{Compensated Reversals} = 1000 - 1000 + 400 = 400$$
  If the original recovery allocation was marked `REVERSED` upon partial compensation, gross confirmed recoveries would drop to 0, causing the outstanding formula to calculate $1000 - 0 + 400 = 1400$ (double-counting reversals).
- **Remediation Implemented:**
  - Differentiated partial compensation from full compensation: `original.status` is only set to `REVERSED`/`REFUNDED` if `dto.amount >= original.allocatedAmount`. On partial compensation, the original allocation retains `SETTLEMENT_CONFIRMED`.
  - Explicitly derived `grossConfirmedRecoveries`, `netConfirmedRecoveries`, and `totalCompensatingReversals` in `getAuthoritativeSchoolLiability`.
  - Reconciled mathematical invariant: `Authoritative Outstanding == Total Assessed - Net Confirmed Recoveries` with 0.00 drift (`isZeroDrift: true`).

### Finding 7: 7-Condition Governance Mandate Binding
- **Vulnerability Identified:** `evaluateSchoolFallbackEligibility` previously called `evaluateEligibility(paymentMethod)` without the second `mandate` argument, causing conditions 2, 3, and 4 (consent, school authorization, mandate version) to evaluate against `undefined`.
- **Remediation Implemented:**
  - Resolved active non-revoked mandate from database relations and passed `(paymentMethod, activeMandate)` into `evaluateEligibility`.
  - All 7 conditions are now rigorously validated against live mandate records.

### Finding 8: Settlement Confirmation Privilege Restriction
- **Vulnerability Identified:** School administrators could previously call `confirmSettlement`.
- **Remediation Implemented:**
  - Restricted `confirmSettlement` to `SUPER_ADMIN` and `PLATFORM_OPERATOR`.
  - Mandated provider bank settlement reference (`providerSettlementRef`).

---

## 4. Administrative Inspection UI (`apps/web`)

**Route:** `/dashboard/finance/platform-billing`  
**File:** `apps/web/src/app/dashboard/finance/platform-billing/page.tsx`

### Key UI Features
1. **Architectural Guard Banner:** Explicitly displays the Phase 2E.7 operational invariant (Model Agnostic 1:Many & Many:1, row-level concurrency mutex, dynamic liability derivation, zero live card debits).
2. **KPI Metrics Cards:** Total Assessed, Confirmed Recovered, Authoritative Outstanding Liability, Fallback Status & Eligible Amount.
3. **Tab 1: Multi-Allocation Subledger:** Chronological ledger rows showing allocation channels (`GATEWAY_SPLIT`, `SAVED_CARD_FALLBACK`, etc.), client/provider references, student names, amounts, settlement status badges, and balance before/after impacts.
4. **Tab 2: Student Assessments:** Itemized assessment rows showing student info, assessed amount, recovered amount, outstanding amount, status, and "View Allocations" button opening the Itemized Allocations History Modal.
5. **Tab 3: Fallback Decision Engine & Scorecard:**
   - 7-Condition Governance Checklist (Tokenization, Consent, School Authorization, Mandate Version 2026.1, Verification, Active Status, Zero Restrictions) with real-time Satisfied/Missing indicators.
   - Recovery Orchestration Console displaying exact calculated eligible recovery amount, target card instrument, and `#btn-simulate-fallback` button.
6. **Assessment Itemized Allocations Modal:** Deep audit modal showing complete chronological allocation lifecycle for an individual student.

---

## 5. Automated Acceptance Test Verification

### Suite 1: Forensic Audit & Targeted Remediation (`finance-phase2e7-forensic-audit-remediation.test.js`)
**Execution Outcome:** **14 of 14 tests passed (100%)**

| Test # | Acceptance Scenario Verified | Status |
| :---: | :--- | :---: |
| **01** | Simulation endpoint strictly rejected in production (`process.env.NODE_ENV === 'production'`) | <badge color="success">PASS</badge> |
| **02** | Service-level guard strictly prohibits simulated collection completion in production | <badge color="success">PASS</badge> |
| **03** | School Bursar/Admin forbidden from invoking simulated fallback resolution (403 Forbidden) | <badge color="success">PASS</badge> |
| **04** | School Bursar cannot forge `GATEWAY_SPLIT` allocation directly via API | <badge color="success">PASS</badge> |
| **05** | School Bursar cannot forge `SAVED_CARD_FALLBACK` allocation directly via API | <badge color="success">PASS</badge> |
| **06** | Manual remittance without authentic bank teller/transaction reference is rejected (400) | <badge color="success">PASS</badge> |
| **07** | Settlement confirmation strictly forbidden for school users (Platform Operator required) | <badge color="success">PASS</badge> |
| **08** | Cross-school query via query param manipulation rejected with 403 Forbidden (Anti-IDOR) | <badge color="success">PASS</badge> |
| **09** | Non-financial role (`TEACHER`) strictly locked out from financial endpoints (RBAC) | <badge color="success">PASS</badge> |
| **10** | Deterministic lock ordering eliminates deadlocks during concurrent inverse-order batch allocations | <badge color="success">PASS</badge> |
| **11** | Duplicate `providerReference` on same assessment rejected with 409 Conflict | <badge color="success">PASS</badge> |
| **12** | Mathematical invariant reconciled: Reversals are never double-counted (0.00 drift) | <badge color="success">PASS</badge> |
| **13** | Complete refund returns assessment to `ASSESSED` status with ₦1,000 outstanding | <badge color="success">PASS</badge> |
| **14** | Database safety invariant: `schoolos_v2_dev` strictly frozen at 21 tables | <badge color="success">PASS</badge> |

### Suite 2: Multi-Allocation Subledger & Fallback Engine (`finance-phase2e7-multi-allocation-subledger.test.js`)
**Execution Outcome:** **25 of 25 tests passed (100%)**

| Test # | Acceptance Scenario Verified | Status |
| :---: | :--- | :---: |
| **01** | One recovery allocated to multiple student assessments (1:Many batch) | <badge color="success">PASS</badge> |
| **02** | Multiple recoveries allocated to one assessment (₦600 split + ₦400 fallback = ₦1,000 fully recovered) | <badge color="success">PASS</badge> |
| **03** | Partial recovery and carried-forward balance (₦350 recovered, ₦650 carried forward) | <badge color="success">PASS</badge> |
| **04** | Authoritative liability reconciliation after gateway recovery (₦3,000 assessed - ₦1,750 recovered = ₦1,250 outstanding) | <badge color="success">PASS</badge> |
| **05** | Correct fallback amount after partial recovery (strictly ₦1,250, NOT assumed fixed ₦1,000) | <badge color="success">PASS</badge> |
| **06** | Zero-balance fallback rejection (School with ₦0 outstanding returns `INELIGIBLE_ZERO_BALANCE`) | <badge color="success">PASS</badge> |
| **07** | Active unresolved transaction blocks another attempt (`BLOCKED_UNRESOLVED_TRANSACTION_EXISTS`) | <badge color="success">PASS</badge> |
| **08** | Duplicate provider event cannot duplicate recovery (Idempotency and 409 Conflict on altered replay) | <badge color="success">PASS</badge> |
| **09** | Concurrent recovery attempts cannot over-allocate (Pessimistic row-level lock guarantees 0% over-recovery) | <badge color="success">PASS</badge> |
| **10** | Reversal restores correct outstanding amount (₦400.00 restored; immutable compensating entry) | <badge color="success">PASS</badge> |
| **11** | Chargeback restores correct outstanding amount (₦1,000.00 fully restored; status=`ASSESSED`) | <badge color="success">PASS</badge> |
| **12** | Refund compensating entry integrity (Bidirectional parent/child linkage confirmed) | <badge color="success">PASS</badge> |
| **13** | Over-recovery rejection (Attempting to allocate ₦1,500 against ₦1,000 rejected with 400 Bad Request) | <badge color="success">PASS</badge> |
| **14** | Cross-school and cross-tenant anti-IDOR rejection (Strict multi-tenant security barrier) | <badge color="success">PASS</badge> |
| **15** | Role-based access control lockout (`TEACHER` role blocked from financial subledger with 403 Forbidden) | <badge color="success">PASS</badge> |
| **16** | Revoked payment method ineligible for fallback (`REVOKED` status blocked) | <badge color="success">PASS</badge> |
| **17** | Expired or suspended payment method ineligible for fallback | <badge color="success">PASS</badge> |
| **18** | Missing cardholder consent ineligible for fallback | <badge color="success">PASS</badge> |
| **19** | Missing school institutional authorization ineligible for fallback | <badge color="success">PASS</badge> |
| **20** | Invalid mandate version ineligible (Outdated version rejected; 2026.1 enforced) | <badge color="success">PASS</badge> |
| **21** | Unverified provider token ineligible (`verificationStatus` must be `VERIFIED`) | <badge color="success">PASS</badge> |
| **22** | All seven eligibility conditions satisfied without executing a charge | <badge color="success">PASS</badge> |
| **23** | Strict execution boundary (Zero live debits or charge endpoints invoked; decisioning only) | <badge color="success">PASS</badge> |
| **24** | Existing Finance subledger and payment-gateway regression tests remain green | <badge color="success">PASS</badge> |
| **25** | Database migration and dev database safety (`schoolos_v2_dev` strictly frozen at 21 tables) | <badge color="success">PASS</badge> |

---

## 6. Comprehensive Regression Roster (100% Green)

| Suite File | Scope | Tests Run | Tests Passed | Pass Rate |
| :--- | :--- | :---: | :---: | :---: |
| `finance-phase2e6a-payment-methods.test.js` | Tokenization Foundation & AES-256-GCM | 19 | 19 | **100%** |
| `finance-phase2e6b-payment-methods-experience.test.js` | Consent, Mandates, School Auth & Replay | 20 | 20 | **100%** |
| `finance-phase2e7-multi-allocation-subledger.test.js` | Multi-Allocation Subledger & Fallback Engine | 25 | 25 | **100%** |
| `finance-phase2e7-forensic-audit-remediation.test.js` | Forensic Audit, IDOR, Deadlock & Reversals | 14 | 14 | **100%** |
| **Total Comprehensive Finance Suite** | **Phases 2E.6A, 2E.6B & 2E.7 Combined** | **78** | **78** | **100%** |

---

## 7. Visual Browser Acceptance CDP Screenshots

Automated browser acceptance was executed via Headless Chrome and Chrome DevTools Protocol (CDP) on port 9368 using the dedicated acceptance harness (`scripts/execute-finance-phase2e7-browser-acceptance.js`).

Four high-resolution screenshots were captured and verified:

1. **`TC_FIN_PHASE2E7_01_platform_billing_subledger.png`**  
   - Platform Billing Hub Overview: Displays operational invariant banner, KPI summary cards (Total Assessed ₦3,000, Confirmed Recovered ₦1,750, Authoritative Outstanding ₦1,250, Fallback Status ELIGIBLE), channel search/filter bar, and allocation ledger rows with status badges and balance impacts.
2. **`TC_FIN_PHASE2E7_02_assessment_itemized_allocations_modal.png`**  
   - Assessment Itemized Allocations Modal: Displays Bart Simpson's multi-channel recovery history (Gateway Split ₦600 + Saved-Card Fallback ₦400 = ₦1,000 fully recovered) with audit details and parent references.
3. **`TC_FIN_PHASE2E7_03_fallback_decision_scorecard.png`**  
   - Fallback Decision Engine & Scorecard: Displays the complete 7-Condition Governance Checklist with all items marked "Satisfied", the dynamic liability recovery console showing ₦1,250 eligible recovery amount, target Mastercard •••• 1234, and orchestration controls.
4. **`TC_FIN_PHASE2E7_04_simulated_attempt_prepared.png`**  
   - Simulated Fallback Orchestration Preparation: Displays the action notification confirming successful preparation of fallback attempt `REC-ATT-...` in `DISPATCH_PREPARED` status with zero live debits executed.

---

## 8. Scope & Security Invariants Preserved

- [x] **Zero Live Charges:** Zero payment gateway live charge APIs or bank debits were executed.
- [x] **Zero Fee Gross-Up:** No payment method surcharging or gross-up logic was implemented.
- [x] **Zero Service Suspension:** No school suspension workflows or service cuts were triggered.
- [x] **Zero Corporate GL Database Tables:** Subledger operates entirely within `fin_platform_fee_allocations`.
- [x] **Dev Database Frozen:** `schoolos_v2_dev` remained strictly at exactly 21 tables.
- [x] **Preserved Untracked File:** `docs/ATTENDANCE_PARITY_AND_ARCHITECTURE_DESIGN.md` untouched.
- [x] **Strict Stop Condition Enforced:** Work halted strictly at the Phase 2E.7 boundary. Phase 2E.8 remains strictly unauthorized until the Project Owner reviews and approves this report.

---

## 9. Verification Sign-Off

- **Lead Engineer:** Antigravity Agent
- **Verification Timestamp:** 2026-11-18 05:35 UTC+1
- **Overall Verdict:** <badge color="success">PHASE 2E.7 FORENSIC AUDIT & TARGETED REMEDIATION COMPLETE (100% PASS)</badge>
- **Next Phase:** Finance Phase 2E.8 (Over-Recovery Suspense, Dispute Reconciliation & Sweeper Engine) — **Strictly unauthorized. Awaiting Project Owner review and explicit authorization.**
