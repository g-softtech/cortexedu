# SchoolOS v2 — Finance Stage 2 Phase 2D.5
## Production-Promotion & Operational Deployment Guide

**Module:** Finance Vertical Stage 2 Phase 2D.5 — Reconciliation & Audit Reports  
**Current Accepted Implementation Checkpoint:** `b003bd3085234ad7a93f9056eb15054976e4542e`  
**Target Architecture:** SchoolOS v2 Multi-Tenant Monorepo (`apps/api`, `apps/web`, `packages/database`)  
**Status:** DRAFT / PROMOTION READY (PRODUCTION DEPLOYMENT NOT AUTHORIZED — STAGING & VERIFICATION ONLY)

---

### 1. Schema Migration Inventory & Architectural Baseline

#### Schema Migration Status
- **Phase 2D.5 Schema Migrations Introduced:** **0 (ZERO)**.
- **Explanation:** Phase 2D.5 required no database schema alterations or Prisma migrations. The necessary reconciliation data structures on the `FinPayment` model (`reconciliationStatus`, `reconciledAt`, `reconciledById`, `reconciliationNotes`) and the trigger rule permitting non-financial audit updates on confirmed payments were fully provisioned during the Phase 2D.1 Schema Foundations migration (`20261113060000_finance_stage2d_foundations`) and validated during Phase 2D.2–2D.4.
- **Total Existing Monorepo Migrations:** 32 applied migrations across SchoolOS v2.
- **Production Baseline:** Target database must be verified to have applied all 32 migrations up to `20261113060000_finance_stage2d_foundations` before promoting Phase 2D.5 service binaries.

---

### 2. Required Environment Variables & Configuration

The following environment variables are required across the backend API and frontend web services for Phase 2D.5:

#### A. Backend API (`apps/api`)
| Variable | Expected Value / Format | Purpose |
| :--- | :--- | :--- |
| `DATABASE_URL` | `postgresql://<user>:<password>@<host>:<port>/<dbname>?schema=public` | Connection string to production PostgreSQL cluster. |
| `JWT_SECRET` | 64+ char high-entropy cryptographically secure string | Token signing and verification for session authentication. |
| `JWT_EXPIRES_IN` | e.g. `24h` | Token expiration window. |
| `PORT` | `3005` (or production container assigned port) | HTTP listener port for NestJS API. |
| `NODE_ENV` | `production` | Enforces production runtime safeguards and disables dev test endpoints. |
| `CORS_ORIGIN` | e.g. `https://app.schoolos.ng` | Allowed origin for frontend SPA requests. |

#### B. Frontend Web (`apps/web`)
| Variable | Expected Value / Format | Purpose |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_API_URL` | e.g. `https://api.schoolos.ng` | Public URL for client-side API requests. |
| `PORT` | `3002` (or production container assigned port) | HTTP listener port for Next.js web application. |
| `NODE_ENV` | `production` | Enables production optimizations and tree-shakes dev-only code. |

---

### 3. Deployment & Migration Ordering

When production deployment is formally authorized by the Owner, the deployment sequence must strictly follow these ordered steps:

```mermaid
flowchart TD
    Step1["1. Pre-Deployment State Check (Verify DB baseline 32 migrations, 0 pending)"] --> Step2["2. Full Database Snapshot (Point-in-time pg_dump)"]
    Step2 --> Step3["3. Deploy Backend API Service (@schoolos/api build at accepted commit)"]
    Step3 --> Step4["4. API Smoke Test (Healthcheck & Auth endpoints)"]
    Step4 --> Step5["5. Deploy Frontend Web Service (@schoolos/web build at accepted commit)"]
    Step5 --> Step6["6. Post-Deployment Verification Checklist"]
```

1. **Step 1: Pre-Deployment Database Validation:** Confirm that the production PostgreSQL database has exactly 32 applied migrations and zero pending migrations via `pnpm --filter @schoolos/database prisma migrate status`.
2. **Step 2: Database Backup:** Take a complete, consistent logical backup of the production database using `pg_dump`.
3. **Step 3: Backend API Deployment:** Deploy the compiled `@schoolos/api` package built from commit `b003bd3085234ad7a93f9056eb15054976e4542e`.
4. **Step 4: API Smoke Test:** Confirm API health and authenticate with an authorized bursary account.
5. **Step 5: Frontend Web Deployment:** Deploy the compiled Next.js `@schoolos/web` production bundle with 27 static routes.
6. **Step 6: Execute Post-Deployment Verification Checklist:** Run the standard post-deployment health check.

---

### 4. Backup & Rollback Strategy

#### Backup Requirements
- Prior to any deployment or container replacement, perform a full point-in-time backup:
  ```bash
  pg_dump -h <host> -U <user> -d schoolos_v2_prod -Fc -f "schoolos_v2_pre_2d5_$(date +%Y%m%d_%H%M%S).dump"
  ```

#### Rollback Considerations
- **Zero-Schema-Risk Rollback:** Because Phase 2D.5 introduced no schema migrations, table alterations, or column modifications, rollback carries zero database corruption risk.
- **Binary Reversion:** If an issue arises with the Phase 2D.5 services, rollback consists solely of reverting the container images or service binaries to the Phase 2D.4 checkpoint (`2c93f0b20b3c7dd8b246774414865d52df206b75`).
- **Data Preservation:** Any payments reconciled or discrepancy flags recorded during the deployment window remain valid audit rows that do not alter core financial accounting entries (balances, allocations, and journal lines).

---

### 5. Reference Data & Operational Prerequisites

Before bursary personnel can generate reports or reconcile statements in production, the following reference data must be established for each tenant school:

1. **Approved Chart of Accounts (COA):**
   - Account `1010` (Cash on Hand, Asset, Debit Normal)
   - Account `1020` (Operating Bank Account, Asset, Debit Normal)
   - Account `1200` (Accounts Receivable, Asset, Debit Normal)
   - Account `2020` (Unapplied Payments Clearing, Liability, Credit Normal)
   - Account `2040` (Refund Clearing, Liability, Credit Normal)
   - Account `4010` (Tuition Fee Revenue, Revenue, Credit Normal)
   - Account `4020` (Uniform & Materials Revenue, Revenue, Credit Normal)
2. **Open Accounting Period:** At least one `FinAccountingPeriod` in `OPEN` status corresponding to the current academic session.
3. **Role Assignments:** Operating staff must have one of the authorized finance roles (`BURSAR`, `ACCOUNTANT`, `SCHOOL_ADMIN`, `TENANT_ADMIN`, `SUPER_ADMIN`). Non-finance roles (e.g. `TEACHER`, `STUDENT`, `GUARDIAN`) are automatically restricted.
4. **Test Data Prohibition:** Test fixtures, synthetic student records, and mock statements used during verification MUST NOT be imported or copied into the production database.

---

### 6. Post-Deployment Verification Checklist

Execute the following verification steps immediately following any deployment:

- [ ] **Check 1: API Health:** `GET /api/v1/health` returns status `200 OK`.
- [ ] **Check 2: Bursar Authentication:** Bursar login via `POST /api/v1/auth/login` issues valid JWT.
- [ ] **Check 3: Subledger GL Audit Scorecard:** Call `GET /api/v1/finance/reports/subledger-audit`. Verify that `status` returns `ALL_CONTROLS_VERIFIED` with 0.00 variance across all 6 controls.
- [ ] **Check 4: Daily Cashbook Aggregation:** Call `GET /api/v1/finance/reports/daily-cashbook`. Verify that channel breakdown cards (Cash, Bank, POS, Online) render accurately.
- [ ] **Check 5: Debtor Aging Analysis:** Call `GET /api/v1/finance/reports/debtor-aging`. Confirm that debtor aging brackets sum to total receivables and match GL Account 1200.
- [ ] **Check 6: Fee Collection Summary:** Call `GET /api/v1/finance/reports/fee-collection-summary`. Confirm fee category distribution metrics are populated.
- [ ] **Check 7: Single Payment Reconciliation:** Reconcile a confirmed test payment with a statement reference; verify that `reconciliationStatus` persists as `RECONCILED` while invoice balance and GL journals remain completely invariant.
- [ ] **Check 8: Role Lockout Enforcement:** Authenticate as a user with only the `TEACHER` role and attempt to access `GET /api/v1/finance/reports/daily-cashbook`. Confirm immediate return of HTTP `403 Forbidden`.
- [ ] **Check 9: Frontend Workspace Navigation:** Load `https://<domain>/dashboard/finance/reports` in Chrome; verify tab switching across Cashbook, Debtor Aging, GL Audit, and Fee Realization.
- [ ] **Check 10: All-or-Nothing Batch Reconciliation:** Submit a batch with multi-selected payments; verify that an invalid/unconfirmed payment in the batch strictly aborts the transaction with 400/403/404, while an all-valid batch succeeds atomically inside `db.$transaction`.

---

### 7. Bank-Statement Batch Reconciliation Semantics & Error Codes

The batch payment reconciliation endpoint (`POST /api/v1/finance/reconciliation/payments/batch`) implements a strict **All-or-Nothing Transactional Contract**. Bank statement batches are never partially applied; every payment ID in the submission is validated upfront before any database writes occur.

#### Strict Validation Rules:
1. **Duplicate ID Detection:** The payload `paymentIds` array must not contain duplicate IDs. Duplicate IDs are rejected immediately with HTTP `400 Bad Request`.
2. **Mandatory Discrepancy Note:** Flagging discrepancies (`status: DISCREPANCY_FLAGGED`) requires non-empty audit notes. Empty notes return HTTP `400 Bad Request`.
3. **Tenant & Existence Boundary:** Every submitted payment ID must exist and belong to the active tenant. Missing or foreign tenant IDs trigger an immediate rollback and return HTTP `404 Not Found` with the list of missing IDs.
4. **School Boundary:** Every payment ID must belong to the active school scope. Cross-school attempts return HTTP `403 Forbidden`.
5. **Campus Boundary:** For campus-scoped users (e.g. Bursars restricted to Campus A), every payment must match their assigned campus. Any cross-campus payment ID returns HTTP `403 Forbidden`.
6. **Settlement Status:** Only confirmed payments (`settlementStatus === 'CONFIRMED'`) are eligible for reconciliation. Payments in `PENDING_CLEARANCE` or `FAILED` status cause the entire batch to fail with HTTP `400 Bad Request`.
7. **Transactional Mutex:** The database execution occurs inside an atomic `db.$transaction`. An in-transaction concurrency check asserts `updateResult.count === dto.paymentIds.length`, guaranteeing that concurrent status shifts cause the entire batch to roll back.
8. **Auditable Response:** Successful execution returns `{ success: true, submittedCount: N, reconciledCount: N, count: N, status, paymentIds }`.


