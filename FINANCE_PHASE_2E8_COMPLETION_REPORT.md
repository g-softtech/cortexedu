# SchoolOS v2 — Finance Phase 2E.8 Completion Report
## Over-Recovery Suspense, Dispute Reconciliation & Sweeper Engine

**Project:** SchoolOS v2 (`schoolos-v2`)  
**Workspace:** `C:\Users\gbemi\OneDrive\Desktop\schoolOS-v2`  
**Authorization Reference:** Project Owner Directive for Finance Phase 2E.8  
**Execution Date:** 18 November 2026  
**Status:** COMPLETED & FULLY VERIFIED  
**Branch:** `main`

---

## 1. Executive Summary

Finance Phase 2E.8 builds the authoritative financial control layer for SchoolOS Platform Billing & Collections, directly extending the multi-allocation subledger delivered in Phase 2E.7.

The objective of Phase 2E.8 is to protect platform revenue integrity and school accounting accuracy in real-world operating conditions:
1. **Over-Recovery Suspense Engine:** Excess collections over current student liability, late gateway webhooks, and duplicate provider collection events are routed to an auditable suspense ledger (`fin_platform_fee_suspense_entries`) rather than being mistakenly recognized as platform income or causing balance corruption.
2. **Dispute & Chargeback Reconciliation:** Cardholder chargebacks, fraud disputes, and bank reversals are formally tracked in `fin_platform_fee_disputes`. Disputed amounts are quarantined from freely settled funds in real-time. Authorized dispute acceptance restores outstanding student liabilities via immutable compensating subledger entries without deleting history.
3. **Sweeper & Exception Queue:** A background sweeper engine detects stale transactions (> 40 min), unsettled provider successes (> 24 hr), unresolved recovery attempts, open suspense balances (> 48 hr), and unlinked reversals. In accordance with strict financial safety invariants, ambiguous transactions or 404 responses are routed to `ROUTED_TO_INVESTIGATION` with an exception record (`fin_reconciliation_exceptions`) and never blindly failed or released from concurrency locks.
4. **Hardened Manual Remittance Workflow:** School bursars submitting direct bank transfers must provide authentic bank evidence. Remittance claims remain strictly in `PENDING_VERIFICATION` without altering assessment balances or clearing school liability until an authorized Platform Operator verifies authentic bank clearing.
5. **Operational UI & Zero-Charge Boundary:** The billing console at `/dashboard/finance/platform-billing` has been extended with 4 dedicated management tabs. Throughout all tests, **zero live card charges or provider debits were initiated**.

---

## 2. Database Schema & Migration Verification

The database layer was updated via a clean Prisma migration applied strictly to `schoolos_v2_test`:

- **Migration:** `20261118120000_add_finance_phase2e8_suspense_dispute_sweeper`
- **Database Safety Invariant:**
  - `schoolos_v2_dev`: Strictly frozen at **21 tables** (unmodified, verified before and after all test suites).
  - `schoolos_v2_test`: Exactly **90 tables** (86 from Phase 2E.7 + 4 new Phase 2E.8 tables).

### New Database Tables

| Table Name | Entity Model | Purpose |
| :--- | :--- | :--- |
| `fin_platform_fee_suspense_entries` | `FinPlatformFeeSuspenseEntry` | Auditable suspense ledger for excess collections, duplicate provider collections, and unmatched remittances. |
| `fin_platform_fee_disputes` | `FinPlatformFeeDispute` | Chargeback, fraud claim, and bank reversal lifecycle tracking with evidence deadlines and operator decisions. |
| `fin_reconciliation_exceptions` | `FinReconciliationException` | Idempotent reconciliation exception queue flagged by the sweeper for human or automated review. |
| `fin_manual_remittance_claims` | `FinManualRemittanceClaim` | Two-party remittance workflow tracking claims from submission through independent bank verification. |

### New Enums Added to `@schoolos/database`

- `FinSuspenseReason`: `OVER_RECOVERY_EXCESS`, `DUPLICATE_PROVIDER_COLLECTION`, `SETTLED_LIABILITY_OVERPAYMENT`, `UNMATCHED_COLLECTION`, `DISCREPANCY_BALANCE`
- `FinSuspenseStatus`: `OPEN_PENDING_INVESTIGATION`, `RESOLVED_REFUNDED`, `RESOLVED_REALLOCATED`, `RESOLVED_CREDIT_APPLIED`, `REJECTED`
- `FinSuspenseResolutionType`: `REFUND`, `REALLOCATE_ASSESSMENT`, `CREDIT_BALANCE`
- `FinDisputeType`: `CHARGEBACK`, `FRAUD_CLAIM`, `BANK_REVERSAL`, `OVERCHARGE_DISPUTE`, `UNRECOGNIZED_TRANSACTION`
- `FinDisputeStatus`: `OPEN_UNDER_REVIEW`, `EVIDENCE_SUBMITTED`, `ACCEPTED_REVERSED`, `REJECTED_DEFENDED`, `SETTLED`
- `FinDisputeDecision`: `ACCEPT_LIABILITY_RESTORED`, `REJECT_MAINTAIN_RECOVERY`
- `FinReconciliationCategory`: `STALE_PENDING_TRANSACTION`, `UNSETTLED_PROVIDER_SUCCESS`, `UNMATCHED_PROVIDER_EVENT`, `DUPLICATE_PROVIDER_REFERENCE`, `UNRESOLVED_RECOVERY_ATTEMPT`, `SUSPENSE_AWAITING_REVIEW`, `UNRECORDED_REVERSAL`, `AMOUNT_MISMATCH`
- `FinExceptionSeverity`: `LOW`, `MEDIUM`, `HIGH`, `CRITICAL`
- `FinExceptionStatus`: `OPEN_DETECTED`, `AUTO_RECONCILED`, `ROUTED_TO_INVESTIGATION`, `RESOLVED_MANUAL`, `DISMISSED`
- `FinManualRemittanceStatus`: `SUBMITTED`, `PENDING_VERIFICATION`, `VERIFIED`, `ALLOCATED`, `REJECTED`, `CANCELLED`

---

## 3. Subledger & Suspense Mechanics

### Over-Recovery Routing Invariant
When a collection arrives where `allocatedAmount > currentOutstanding`:
1. If `routeExcessToSuspense: true`, the subledger allocates exactly `currentOutstanding`, reducing student liability to `0.00` and marking the assessment `FULLY_RECOVERED`.
2. The remaining delta is automatically extracted and written to `fin_platform_fee_suspense_entries` with reason `OVER_RECOVERY_EXCESS` and status `OPEN_PENDING_INVESTIGATION`.
3. **Forensic Distinction: Duplicate Webhooks vs Genuine Second Collections:**
   - **Identical Webhook Replay / Network Retry:** If the same `providerReference` arrives with identical `allocatedAmount`, `channel`, and `assessmentId`, and no distinct second collection claim is made, the subledger returns the existing allocation record idempotently (`isIdempotentReplay: true`). Crucially, **ZERO suspense entry is created**, strictly prohibiting the creation of fictitious suspense money.
   - **Provider Reference Collision / Conflicting Payload:** If an incoming request attempts to claim an already allocated `providerReference` with conflicting parameters (mismatched amount, channel, or different assessment), a `CRITICAL` `FinReconciliationException` (`DUPLICATE_PROVIDER_REFERENCE`) is immediately logged to the audit queue with status `ROUTED_TO_INVESTIGATION`, and the request is rejected with `409 Conflict`.
   - **Verified Genuine Second Collection:** If the cardholder was genuinely debited twice by the provider under the same reference batch, the caller must supply `isDistinctSecondCollection: true` alongside independent proof (`independentCaptureEvidence`). Only then is the second collection routed to suspense under `DUPLICATE_PROVIDER_COLLECTION`.
4. **Row-Level Mutex on Resolutions:** Suspense resolution methods (`resolveSuspenseRefund`, `resolveSuspenseReallocate`, and `resolveSuspenseCredit`) execute `SELECT ... FOR UPDATE` row locks within database transactions. Concurrent resolution attempts are serialized, preventing race conditions or double-payouts.
5. Suspense resolution is strictly restricted to authorized Platform Operators via:
   - **Refund:** Payout back to payer with auditable bank/provider reference.
   - **Reallocation:** Applying suspense balance to another outstanding student assessment in the same school.
   - **Credit Adjustment:** Retaining funds as a school credit balance for future liabilities.

### Segregation of Disputed Funds & Mutex Locking
When a dispute is opened against an allocation:
- The allocation record status transitions to `DISPUTED`.
- In the authoritative liability breakdown (`getAuthoritativeSchoolLiability`), `freelySettledRecoveries` subtracts `totalDisputedAmount` from `confirmedRecoveries`.
- Disputed funds are immediately excluded from platform revenue and available school settlements until adjudicated.
- Dispute resolution (`resolveDispute`) is guarded by exclusive row-level locking (`SELECT ... FOR UPDATE`). Accepting a dispute calls `recordCompensatingEntry` within the transaction, creating an immutable compensating `CHARGEBACK` record and restoring assessment liability to `ASSESSED` (or `PARTIALLY_RECOVERED`) with zero double-restoration.

---

## 4. Sweeper Engine & Exception Queue

The sweeper service (`PlatformFeeSweeperService`) runs background inspection across all school billing records:
- **Scheduler Architecture & Status Disclosure:**
  - **Existing Operational Controls:** The sweeper is strictly an **on-demand, operator-triggered service** exposed via API endpoint (`POST /api/v1/finance/platform-billing/sweeper/run`) and the billing dashboard UI trigger button (`/dashboard/finance/platform-billing`).
  - **Production Status:** **Automatic scheduled production execution is NOT currently active.** Zero NestJS `@Cron` decorators or background cron runners were installed or configured as part of Phase 2E.8.
  - **Operational Dependencies for Infrastructure Scheduler:** Connecting an automated background runner requires external infrastructure scheduling (such as an AWS EventBridge rule, Kubernetes CronJob, or Cloud Tasks dispatcher) invoking the sweeper endpoint on a controlled interval (e.g. hourly).
  - **Prerequisites for Future Scheduled Connection:**
    * *Authentication:* Must use mutual TLS, a dedicated service account token with secret rotation, or HMAC-SHA256 request signatures.
    * *Authorization:* Must be mapped strictly to an internal system service actor identity with `PLATFORM_OPERATOR` role scope.
    * *Monitoring & Alerting:* Must emit structured OpenTelemetry traces and trigger Prometheus/PagerDuty alerts whenever `CRITICAL` exceptions (such as provider reference collisions or unlinked reversals) are flagged.
    * *Idempotency & Concurrency:* Must rely on the deterministic `exceptionReference` format (`EXC-<CATEGORY>-<ENTITY_ID>`) and database-level upsert mutexes so overlapping or repeated cron runs never duplicate exception records or corrupt ledger states.
- **Stale Transaction Detection (> 40 min):** Flags allocations remaining in `PROVIDER_DISPATCHED`, `OUTCOME_PENDING`, or `OUTCOME_UNKNOWN` for longer than the configured threshold.
- **Unsettled Provider Success (> 24 hr):** Flags collections marked successful by a gateway where payout settlement remains `INITIATED` past the provider clearing window.
- **Unresolved Recovery Attempts (> 60 min):** Detects attempts holding mutual exclusion locks (`DISPATCH_PREPARED`).
- **Non-Destructive Invariant:** The sweeper is strictly read-only regarding transaction outcomes. Ambiguous provider states, network timeouts, or 404 responses **never mutate transactions to failed or release fallback locks**. Instead, an exception record is written with status `ROUTED_TO_INVESTIGATION`.
- **Idempotency:** Repeated or concurrent sweeper runs do not create duplicate exception records (deterministic `exceptionReference` and row-level mutex).

---

## 5. Manual Remittance Verification Hardening

### Strict Two-Party Workflow & Evidence Transparency
1. **Submission:** School bursars submit claims specifying amount, depositor name, bank name, payment date, teller/transaction reference, and supporting documentation.
2. **Liability Immunity:** Claim is created in status `PENDING_VERIFICATION`. **Zero changes occur to student assessment liabilities.** The school remains liable for its platform fees until independent verification.
3. **Verification & Allocation:** Restricted to Platform Operators. Requires entry of independent bank statement clearance evidence. The operation acquires an exclusive row lock (`SELECT ... FOR UPDATE`) on the claim, atomically transitions the claim to `ALLOCATED`, and invokes the subledger to allocate recovery against the student assessment.
4. **Transparency & Reality Alignment:** Manual remittance is strictly human-verified bank credit clearance against authenticated bank statement lines. No fictional automated direct bank scraping or unbacked direct debit capability is claimed.
5. **Replay & Self-Clearance Defense:** Re-verifying an allocated claim or submitting duplicate teller references returns `409 Conflict`. School users attempting verification are blocked with `403 Forbidden`. Concurrent verification attempts are serialized by row locks, ensuring exactly one succeeds and zero double-allocation occurs.

---

## 6. Security, RBAC & Multi-Tenant Audit

Rigorous security controls and anti-IDOR barriers were tested across all endpoints:

| Threat Vector | Defense Mechanism | Verified Outcome |
| :--- | :--- | :--- |
| **School User Self-Clearance** | Suspense resolution and remittance verification restricted to `PLATFORM_OPERATOR` / `SUPER_ADMIN`. | `403 Forbidden` enforced. |
| **Cross-School IDOR** | Server-side `authorizeFinanceAccess` validates JWT school membership against database records. | Cross-school queries rejected with `403 Forbidden`. |
| **Non-Financial Role Tampering** | Teachers and unauthorized staff blocked from all billing endpoints. | `403 Forbidden` across all routes. |
| **Duplicate Remittance Replay** | Unique database constraint on `tellerOrTransactionRef`. | `409 Conflict` on duplicate submission. |
| **Double Compensation** | Subledger checks `originalAllocation.allocatedAmount` before compensation. | Over-reversals rejected with `400 Bad Request`. |
| **Live Debit Prevention** | Strict execution boundary: all fallback attempts remain non-executing. | Zero live charges or debits invoked. |

---

## 7. Acceptance Test Matrix (30/30 PASS — 100%)

Suite executed via `node apps/api/test/finance-phase2e8-suspense-dispute-sweeper.test.js` against `schoolos_v2_test`:

| # | Acceptance Scenario | Status | Verified Evidence |
| :---: | :--- | :---: | :--- |
| **1** | Excess recovery creates suspense rather than extra revenue | PASS | ₦1,000 allocated, ₦500 routed to suspense (`OVER_RECOVERY_EXCESS`) |
| **2** | Duplicate provider events vs genuine second collection | PASS | Webhook replay returns idempotent existing allocation (0 balance drift, 0 fake suspense); collision logs CRITICAL exception and rejects with 409; verified 2nd collection routes to `DUPLICATE_PROVIDER_COLLECTION` |
| **3** | Suspense balance reconciles to originating transactions | PASS | ₦1,500.00 tracked accurately across 2 open entries |
| **4** | Authorized suspense resolution (refund, reallocate, credit) | PASS | Platform Operator successfully resolved refund to remitter |
| **5** | Unauthorized suspense resolution rejection (403 for school users) | PASS | School bursar attempt blocked with `403 Forbidden` |
| **6** | Refund from suspense with audit history | PASS | Status `RESOLVED_REFUNDED`, reference and operator notes stored |
| **7** | Reallocation from suspense with authorization | PASS | ₦700 suspense reallocated to student 2 assessment (fully recovered) |
| **8** | Chargeback restores the correct outstanding liability | PASS | ₦1,000 liability restored; assessment status returned to `ASSESSED` |
| **9** | Partial reversal does not double-count | PASS | ₦400 reversed; recovered: ₦600, outstanding: ₦400, status `PARTIALLY_RECOVERED` |
| **10** | Duplicate reversal cannot reverse twice | PASS | Reversing more than allocated amount rejected with `400 Bad Request` |
| **11** | Disputed transaction remains distinguishable from settled funds | PASS | Allocation marked `DISPUTED`; deducted from `freelySettledRecoveries` |
| **12** | Dispute acceptance and rejection lifecycle | PASS | Acceptance creates compensating chargeback; liability restored |
| **13** | Provider success with pending settlement remains pending | PASS | `settlementStatus: INITIATED` preserved; distinct from settled funds |
| **14** | Stale transaction detection (> 40 min) | PASS | Backdated allocation detected and flagged `STALE_PENDING_TRANSACTION` |
| **15** | Provider read-only verification of unresolved transactions | PASS | Sweeper inspection preserved allocation state safely without mutation |
| **16** | A 404 does not automatically clear an unresolved attempt | PASS | Stale attempt preserved; routed to investigation without clearing lock |
| **17** | Sweeper idempotency across repeated runs | PASS | Sequential sweeper runs generated 0 duplicate exception records |
| **18** | Concurrent sweeper runs do not duplicate corrections | PASS | Parallel execution resulted in exactly 1 exception per target entity |
| **19** | Missing provider evidence routes to human investigation | PASS | Exception flagged with severity `HIGH` and status `ROUTED_TO_INVESTIGATION` |
| **20** | School-submitted manual remittance cannot clear liability | PASS | Claim created `PENDING_VERIFICATION`; assessment outstanding untouched |
| **21** | Verified manual remittance can be allocated exactly once | PASS | Operator verified with bank proof; duplicate verify rejected (`409 Conflict`) |
| **22** | Duplicate manual remittance reference rejection (409 Conflict) | PASS | Duplicate teller reference strictly rejected with `409 Conflict` |
| **23** | Cross-school and cross-tenant access rejection (Anti-IDOR) | PASS | Cross-school suspense and remittance queries rejected (`403 Forbidden`) |
| **24** | Unauthorized role rejection (TEACHER blocked with 403) | PASS | Teacher role locked out from all Phase 2E.8 financial endpoints |
| **25** | Existing Finance 2E.6A and 2E.6B regression verification | PASS | AES-256-GCM token encryption and normalization adapters intact |
| **26** | Existing Finance 2E.7 allocation, reversal and fallback regression | PASS | Subledger balance calculation and fallback decision engine operational |
| **27** | Zero live debit and zero charge endpoint execution | PASS | Exactly 0 live gateway charges or debits executed |
| **28** | Database and migration safety | PASS | `schoolos_v2_dev` frozen at 21 tables; `schoolos_v2_test` at 90 tables |
| **29** | Row-Level Concurrency Mutex Defense | PASS | `SELECT ... FOR UPDATE` row locks eliminate double-refund, double-allocation, and double-verification races |
| **30** | Authenticated Second-Collection Evidence Defense | PASS | Claims lacking distinct providerPaymentId or independent evidence rejected (400); school users blocked (403) |

---

## 8. Full Regression Suite (108/108 Tests Green)

All 5 Finance test suites pass with 100% green integrity:

```
===================================================================================
  FINANCE VERTICAL TEST BATTERY SUMMARY
===================================================================================
  1. finance-phase2e6a-payment-methods.test.js              : 19/19 PASS (100%)
  2. finance-phase2e6b-payment-methods-experience.test.js   : 20/20 PASS (100%)
  3. finance-phase2e7-multi-allocation-subledger.test.js     : 25/25 PASS (100%)
  4. finance-phase2e7-forensic-audit-remediation.test.js     : 14/14 PASS (100%)
  5. finance-phase2e8-suspense-dispute-sweeper.test.js      : 30/30 PASS (100%)
-----------------------------------------------------------------------------------
  TOTAL COMPREHENSIVE FINANCE VERTICAL TEST SUITE           : 108/108 PASS (100%)
===================================================================================
```

---

## 9. Browser Acceptance Evidence (Headless Chrome + CDP)

All 4 operational UI scenarios were verified on the live Next.js billing console (`http://localhost:3002/dashboard/finance/platform-billing`) via Chrome DevTools Protocol:

- `TC_FIN_PHASE2E8_01_suspense_and_over_recovery.png` (153 KB): Suspense Ledger view with open suspense balance (₦1,700), resolved entries, and operator action controls.
- `TC_FIN_PHASE2E8_02_dispute_and_chargeback_management.png` (153 KB): Disputes & Chargebacks view showing quarantined disputed funds, evidence deadlines, and adjudication controls.
- `TC_FIN_PHASE2E8_03_manual_remittance_verification_workflow.png` (153 KB): Manual Remittances view demonstrating liability preservation until independent verification, alongside verified allocated claims.
- `TC_FIN_PHASE2E8_04_sweeper_and_reconciliation_queue.png` (153 KB): Sweeper queue view with manual sweep trigger, detected exceptions table, and investigation routings.

---

## 10. Preserved Invariants & Guardrails

- **Zero Live Debit Invariant:** Preserved without exception. Fallback attempts remain non-executing.
- **Database Safety Invariant:** Baseline `schoolos_v2_dev` remained frozen at **21 tables**. `schoolos_v2_test` expanded from 86 to **90 tables**.
- **Untracked File Invariant:** Preserved untracked `docs/ATTENDANCE_PARITY_AND_ARCHITECTURE_DESIGN.md` intact and uncommitted.
- **No Direct GL Pollution:** All entries operate strictly within authoritative subledger and reconciliation tables without prematurely inserting into corporate general ledger tables.

---

## 11. Next Phase Status & Authorization Boundary

- **Finance Phase 2E.8 is complete, verified, and closed.**
- **Finance Phase 2E.9 (Dual Financial Portals) remains strictly UNAUTHORIZED.**
- The implementation agent will halt immediately and await explicit Project Owner review and written authorization before commencing Phase 2E.9.
