# SchoolOS v2 — Finance Phase 2E.7 Completion Report
## Multi-Allocation Subledger & Saved-Card Fallback Engine

**Project:** SchoolOS v2 (`schoolos-v2`)  
**Repository Working Directory:** `C:\Users\gbemi\OneDrive\Desktop\schoolOS-v2`  
**Date of Completion:** 18 November 2026  
**Status:** <badge color="success">IMPLEMENTED & VERIFIED (100% COMPLETE)</badge>  
**Previous Checkpoint:** `76706e87bb7a6ccdd26fe573bacfad565c5feec6` (Phase 2E.6B)  
**Execution Guard:** **Phase 2E.7 implemented strictly as authorized.** Subledger accounting and orchestration decisioning ONLY. **Zero live charges, debits, or gateway charge API endpoints invoked.** Development database `schoolos_v2_dev` strictly frozen at exactly 21 tables.

---

## 1. Executive Summary & Authorization

On 17 November 2026, the Project Owner formally authorized the commencement of **Finance Phase 2E.7: Multi-Allocation Subledger & Saved-Card Fallback Engine** under the approved Finance Phase 2E.6–2E.10 roadmap.

Phase 2E.7 establishes the financial foundation for allocating SchoolOS platform-fee recoveries across individual student assessments and managing outstanding school liabilities through the authorized payment-method infrastructure delivered in Phases 2E.6A and 2E.6B.

### Strategic Objectives Achieved
1. **Multi-Allocation Subledger (`fin_platform_fee_allocations`):**
   - Authoritative, immutable subledger recording original assessment (`assessmentId`), school/tenant ownership, student/term association, assessed/recovered/outstanding amounts, channel (`GATEWAY_SPLIT`, `SAVED_CARD_FALLBACK`, `DIRECT_CHECKOUT_DVA`, `MANUAL_REMITTANCE`, `ADJUSTMENT_CREDIT`), provider transaction reference, and explicit state machine.
   - Native support for $1 \rightarrow 0..N$ allocations per assessment (one recovery allocated across multiple assessments, multiple recoveries allocated to one assessment).
   - Atomic allocation and balance updates with row-level pessimistic concurrency locking (`SELECT ... FOR UPDATE`).
   - Idempotency and uniqueness on `clientReference` (replays return existing allocation; altered replays return `409 Conflict`).
   - Compensating entry pattern for reversals, refunds, chargebacks, and adjustments (historical entries remain immutable; assessment balance restored; bidirectional parent/child linkage).
   - Separation between transaction status and settlement status (`INITIATED`, `PENDING_CLEARANCE`, `CONFIRMED`, `FAILED`, `CANCELLED`).
2. **Recovery Orchestration & Saved-Card Fallback Decision Engine:**
   - Evaluates authoritative school outstanding liability dynamically from subledger: $\text{Authoritative Outstanding} = \text{Total Assessed} - \text{Confirmed Recoveries} + \text{Compensated Reversals}$.
   - Fallback amount is always the current authoritative liability (e.g. ₦1,000 assessed - ₦600 split = ₦400 fallback), never an assumed fixed ₦1,000.
   - Enforces zero-balance fallback rejection (`INELIGIBLE_ZERO_BALANCE`).
   - Enforces active unresolved transaction mutex (`BLOCKED_UNRESOLVED_TRANSACTION_EXISTS`).
   - Enforces the full 7-condition eligibility engine from Phase 2E.6B before preparing any fallback attempt.
   - Strict Execution Boundary: Prepares fallback attempt record (`DISPATCH_PREPARED`) with unique reference (`REC-ATT-...`) and simulated outcome transitions with **zero live gateway charges or card debits**.
3. **Model C Charging Strategy Agnosticism:**
   - Architecture natively supports Model A (Per-Assessment), Model B (Aggregated Statement), or Model C (Hybrid Itemized) without modifying the underlying subledger structure.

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

## 3. Backend Implementation Roster

### 1. DTOs (`apps/api/src/modules/finance/dto/platform-fee-allocation.dto.ts`)
- `AllocateRecoveryDto`: Single recovery allocation with validation on amounts and references.
- `BatchAllocateRecoveryDto`: 1:Many collection split across multiple student assessments.
- `CompensateAllocationDto`: Compensating reversal, refund, chargeback, or adjustment.
- `EvaluateFallbackEligibilityDto`: School/term fallback evaluation request.
- `PrepareFallbackAttemptDto`: Fallback orchestration attempt preparation.
- `ResolveFallbackAttemptOutcomeDto`: Simulated attempt outcome transition.

### 2. Services (`apps/api/src/modules/finance/services/`)
- **`PlatformFeeAllocationSubledgerService`:**
  - `allocateRecovery()`: Pessimistic row-level lock (`SELECT ... FOR UPDATE` on `fin_platform_fee_assessments`), idempotency on `clientReference`, prevents over-allocation, updates assessment balances, writes immutable allocation entry.
  - `batchAllocateRecovery()`: Atomic batch allocation across multiple student assessments in a single transaction.
  - `recordCompensatingEntry()`: Immutable compensating entries for reversals/refunds/chargebacks, restores assessment outstanding balance, links parent and compensating allocations.
  - `confirmSettlement()`: Updates settlement status to `CONFIRMED` upon funds clearance.
  - `getAuthoritativeSchoolLiability()`: Computes total assessed, confirmed recovered, authoritative outstanding, pending clearance, unresolved liabilities, and itemized student assessments.
  - `getAssessmentAllocations()` & `getSchoolAllocations()`: Audit queries with strict anti-IDOR checks.
- **`PlatformFeeFallbackEngineService`:**
  - `evaluateSchoolFallbackEligibility()`: Dynamic liability derivation, zero-balance check, in-flight unresolved attempt mutex, evaluates full 7-condition payment method governance via `PaymentMethodRegistryService`.
  - `prepareFallbackAttempt()`: Generates unique attempt reference (`REC-ATT-...`), binds eligible assessment IDs, records attempt in `DISPATCH_PREPARED` status with architectural guard metadata.
  - `resolveFallbackAttemptOutcome()`: Simulates outcome resolution (`COMPLETED`, `FAILED`, `UNRESOLVED`) and triggers subledger allocations upon simulated completion.

### 3. Controller (`apps/api/src/modules/finance/controllers/platform-fee-allocation.controller.ts`)
- `GET /api/v1/finance/platform-billing/liability`: Authoritative school liability breakdown.
- `GET /api/v1/finance/platform-billing/assessments/:id/allocations`: Itemized allocations for a student assessment.
- `GET /api/v1/finance/platform-billing/allocations`: School-wide allocation ledger.
- `POST /api/v1/finance/platform-billing/allocations/allocate`: Record single allocation.
- `POST /api/v1/finance/platform-billing/allocations/batch-allocate`: Record 1:Many batch allocation.
- `POST /api/v1/finance/platform-billing/allocations/:id/compensate`: Record compensating entry.
- `POST /api/v1/finance/platform-billing/allocations/:id/confirm-settlement`: Confirm settlement.
- `GET /api/v1/finance/platform-billing/fallback/eligibility`: Evaluate school fallback readiness.
- `POST /api/v1/finance/platform-billing/fallback/prepare-attempt`: Prepare fallback attempt.
- `POST /api/v1/finance/platform-billing/fallback/resolve-attempt`: Resolve simulated attempt outcome.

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

## 5. Automated Acceptance Test Verification (25/25 PASS — 100%)

**Test File:** `apps/api/test/finance-phase2e7-multi-allocation-subledger.test.js`  
**Command:** `node apps/api/test/finance-phase2e7-multi-allocation-subledger.test.js`  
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

## 6. Regression Test Suite Results (100% Green)

| Suite File | Scope | Tests Run | Tests Passed | Pass Rate |
| :--- | :--- | :---: | :---: | :---: |
| `finance-phase2e6a-payment-methods.test.js` | Tokenization Foundation & AES-256-GCM | 19 | 19 | **100%** |
| `finance-phase2e6b-payment-methods-experience.test.js` | Consent, Mandates, School Auth & Replay | 20 | 20 | **100%** |
| `finance-phase2e7-multi-allocation-subledger.test.js` | Multi-Allocation Subledger & Fallback Engine | 25 | 25 | **100%** |
| **Total Comprehensive Finance Suite** | **Phases 2E.6A, 2E.6B & 2E.7 Combined** | **64** | **64** | **100%** |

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
- [x] **No Subsequent Phase Commenced:** Work halted strictly at the Phase 2E.7 boundary. Phase 2E.8 remains strictly blocked.

---

## 9. Verification Sign-Off

- **Lead Engineer:** Antigravity Agent
- **Verification Timestamp:** 2026-11-18 04:10 UTC+1
- **Overall Verdict:** <badge color="success">PHASE 2E.7 COMPLETED AND FULLY VERIFIED</badge>
- **Next Phase:** Finance Phase 2E.8 (Over-Recovery Suspense, Dispute Reconciliation & Sweeper Engine) — **Awaiting formal Project Owner authorization before proceeding.**
