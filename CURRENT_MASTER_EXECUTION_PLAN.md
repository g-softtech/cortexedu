# SCHOOL OS V2 — MASTER EXECUTION PLAN

## Status: Step 3 Complete (Business Login & Identity Vertical Slice Verified)

### Established Architecture Baseline
- **Workspace:** `C:\Users\gbemi\OneDrive\Desktop\schoolOS-v2`
- **Database:** Local PostgreSQL 16.15 at `localhost:5432`, database `schoolos_v2_dev`.
- **Backend API:** Port `3005` (`http://localhost:3005`)
- **Frontend Web:** Port `3002` (`http://localhost:3002`)
- **Legacy Process:** Port 3000 (PID 16868) preserved and active throughout.
- **Monorepo:** pnpm workspaces (`apps/api`, `apps/web`, `packages/database`).

### Module Milestones Roadmap
- [x] **Step 1:** Clean workspace initialization, safe local DB provisioning, and environment baseline.
- [x] **Step 2:** Core Identity & Tenancy Schema, initial migration, and integrity test suite.
- [x] **Step 3 (LOCKED):** Business Login & Identity vertical slice with Tenant → School → Campus workspace discovery and selection. Verified via 11 automated E2E tests, browser automation recording, and User Manual Acceptance (14 October 2026).
- [ ] **Step 4:** Academic Structure & Campuses vertical slice (Academic Years, Terms, Campuses, Classes, Arms).
- [ ] **Step 5:** Student & Guardian Management, Enrollments & Staff Profiles vertical slice.
- [ ] **Step 6:** Phase locking & production readiness checkpoint.

---

## Step 3 Verification Ledger

### 1. Backend Architecture (`apps/api`)
- **Framework:** NestJS v10 modular backend with strict 4-tier separation.
- **Endpoints Implemented:**
  - `POST /api/v1/auth/login` — Argon2id password verification, lockout protection, JWT issuance (15m TTL), audit logging.
  - `GET /api/v1/auth/me` — Authoritative user context, platform/tenant role separation, portal routing.
  - `GET /api/v1/auth/workspaces` — Workspace discovery partitioned by platform root vs tenant-scoped campuses.
  - `POST /api/v1/auth/logout` — Session invalidation endpoint.
- **Automated E2E Test Suite (`apps/api/test/auth.e2e.test.js`):**
  - Total Tests: 10
  - Passed: 10 / 10 (100%)
  - Evidence: Verified Super Admin login, /me, workspaces, Tenant Admin login, /me, workspaces, invalid password (401), suspended user rejection (401), missing token protection (401), logout (200).

### 2. Frontend Architecture (`apps/web`)
- **Framework:** Next.js v16 (App Router, React 19).
- **Styling:** Vanilla CSS design system with custom properties (`globals.css`).
  - Brand Palette: Navy (`#0A192F`, `#0F2744`), Gold (`#D97706`, `#F59E0B`), Teal (`#0D9488`, `#14B8A6`).
  - Features: Glassmorphism panels, glowing borders, smooth shadows, micro-animations, light/dark mode toggle.
- **Pages:**
  - `/login` — SchoolOS branded login card, email/password inputs, password visibility toggle, quick demo account pills, live error notifications.
  - `/dashboard` — Authenticated identity card with platform role badge, organization info, assigned campus, authorized workspace list, and sign out button.
- **Session Security:** In-memory token storage prevents persistent token theft from browser localStorage; session validation via `/api/v1/auth/me`.

### 3. Live Browser Verification Results
All tests executed in real browser via browser automation at `http://localhost:3002/login`:
- [x] Page branding & layout verified in dark and light modes.
- [x] Super Admin login (`admin@schoolos.test`) redirected to `/dashboard`.
- [x] Dashboard display verified: "Platform SuperAdmin", "BUSINESS LOGIN: SUPER_ADMIN", "SchoolOS Platform Administration" workspace.
- [x] Secure sign out verified: redirected to `/login`.
- [x] Invalid credentials tested: error alert displayed "Invalid email or password".
- [x] Suspended account tested: error alert displayed "Account is deactivated or suspended. Please contact your administrator."
- [x] Browser recording captured and archived as WebP video artifact.

---

## Service Startup Commands

```powershell
# 1. Start Backend API (Port 3005)
cd C:\Users\gbemi\OneDrive\Desktop\schoolOS-v2
pnpm --filter @schoolos/api start

# 2. Start Frontend Web (Port 3002)
cd C:\Users\gbemi\OneDrive\Desktop\schoolOS-v2
pnpm --filter @schoolos/web start
```

## Test Credentials
- **Platform Super Admin (Business Login):** `admin@schoolos.test` / `Password123!`
- **Tenant Administrator:** `tenant.admin@schoolos.test` / `Password123!`
- **Suspended Account:** `suspended@schoolos.test` / `Password123!`


---

## Hierarchy Correction Checkpoint: Tenant → School → Campus Baseline

### 1. Architectural Correction
- **Domain Hierarchy Enforced:** Organization (Tenant) → School → Campus.
- **Relational Integrity:**
  - Added `Campus` model with `@@unique([tenantId, schoolId, id])` and `@@unique([schoolId, code])`.
  - Added composite foreign key `campuses(tenantId, schoolId) -> schools(tenantId, id)`.
  - Updated `UserSchoolAccess` with composite foreign keys:
    - `user_school_access(tenantId, schoolId) -> schools(tenantId, id)`
    - `user_school_access(tenantId, schoolId, campusId) -> campuses(tenantId, schoolId, id)`
  - Prevents cross-tenant and cross-school assignments at the database engine level.

### 2. Access Uniqueness & NULL Semantics
- Implemented dual partial unique indexes in PostgreSQL:
  - `user_school_access_school_wide_idx`: `ON "user_school_access"("userId", "schoolId") WHERE "campusId" IS NULL` (at most 1 school-wide access row per user per school).
  - `user_school_access_campus_specific_idx`: `ON "user_school_access"("userId", "schoolId", "campusId") WHERE "campusId" IS NOT NULL` (unique campus assignments per user).
- Multi-campus coexistence: A user can hold separate access records for multiple campuses within the same school.
- Zero data loss: Pre-existing school-wide access records remain intact with `campusId = NULL`.

### 3. Verification Evidence
- **Migration:** `20261014003000_add_campus_hierarchy` applied cleanly to `schoolos_v2_dev`.
- **Drift Audit:** `prisma migrate status` confirms database schema is up to date, 2 applied migrations, 0 drift.
- **Client Generation:** Prisma Client v5.22.0 regenerated and `@schoolos/database` compiled without errors.
- **Automated Integrity Test Suite (`packages/database/test/integrity.test.js`):**
  - Total Tests: 13
  - Passed: 13 / 13 (100%)
  - Evidence: Verified tenant slug uniqueness, per-tenant school code uniqueness, campus creation under school, cross-tenant campus rejection (negative FK test), role/permission bindings, user membership, school-wide access creation, duplicate school-wide rejection (partial index), multi-campus coexistence, duplicate campus rejection (partial index), cross-school campus rejection (negative composite FK test), cross-tenant school rejection (negative composite FK test), and preservation of pre-existing seed access rows.

### 4. Next Roadmap Position
- Resume Step 3: Update Business Login workspace discovery API (`apps/api`), seed data, and frontend workspace selection (`apps/web`) to use the Tenant → School → Campus hierarchy.
- Do not begin Step 4 until Step 3 workspace discovery is verified.


---

## Step 3 Resumption Verification Ledger: Business Login & Workspace Hierarchy Slice

### 1. Backend Architecture (`apps/api` on Port 3005)
- **Modular Endpoints Implemented:**
  - `POST /api/v1/auth/login` — Argon2id password verification, account suspension enforcement, JWT issuance (15m TTL), audit logging.
  - `GET /api/v1/auth/me` — Identity context returning platform role, primary tenant/school/campus, portal routing.
  - `GET /api/v1/auth/workspaces` — Hierarchy discovery grouped by **Organization (Tenant) → School → Campus**, partitioning Organization-Wide, School-Wide, and Campus-Specific access.
  - `POST /api/v1/auth/select-workspace` — Server-side authorized workspace selection with strict cross-school and cross-tenant relational validation.
  - `POST /api/v1/auth/logout` — Session invalidation endpoint.
- **Automated E2E Test Suite (`apps/api/test/auth.e2e.test.js`):**
  - Total Tests: 11
  - Passed: 11 / 11 (100%)
  - Evidence: Verified Super Admin login/workspaces, Tenant Admin org-wide discovery, School Admin school-wide discovery, Campus Teacher campus-restricted discovery, authorized workspace switching, server-side rejection of unauthorized switches (403), cross-school campus relational violation rejection (403), invalid credentials rejection (401), suspended user rejection (401), route protection (401), logout (200).

### 2. Frontend Architecture (`apps/web` on Port 3002)
- **Framework:** Next.js v16 (App Router, Turbopack, React 19).
- **Session Security:** Tab-scoped session storage (`sessionStorage`) combined with in-memory tokens. Token survives tab reloads, is automatically destroyed when the tab is closed, and never persists indefinitely like localStorage.
- **Pages & UX:**
  - `/login` — SchoolOS branded enterprise login card with quick-fill demo pills for all 5 test roles, password visibility toggle, responsive error alerts.
  - `/dashboard` — Identity header with role badges, active session indicator, current active workspace scope banner, and hierarchy-based workspace discovery displaying Organization → School → Campus cards with interactive workspace selection.

### 3. Live Browser Verification Results
All 21 test steps executed and verified in real browser via browser automation:
- [x] Login page branding and layout verified at `http://localhost:3002/login`.
- [x] Tenant Admin (`tenant.admin@schoolos.test`) logged in and navigated to `/dashboard`.
- [x] Organization-wide access verified across all schools and campuses.
- [x] Switched workspace to "High School North Wing", verified dynamic toast and updated scope banner.
- [x] Page reload on `/dashboard` verified: authenticated session restored.
- [x] Signed out cleanly back to `/login`.
- [x] Suspended account (`suspended@schoolos.test`) rejected with descriptive error alert.
- [x] Invalid password rejected with "Invalid email or password" alert.
- [x] Campus Teacher (`campus.teacher@schoolos.test`) logged in: verified restricted to Demo High School and ONLY High School North Wing.
- [x] Browser recording archived as WebP video artifact (`schoolos_v2_hierarchy_login_1791939553888.webp`).

### 4. Deterministic Test Credentials
- **Platform Super Admin (Business Login):** `admin@schoolos.test` / `Password123!`
- **Tenant Administrator (Org-Wide):** `tenant.admin@schoolos.test` / `Password123!`
- **School Administrator (School-Wide):** `school.admin@schoolos.test` / `Password123!`
- **Campus Teacher (Campus-Restricted):** `campus.teacher@schoolos.test` / `Password123!`
- **Suspended Account:** `suspended@schoolos.test` / `Password123!`


---

## Step 3 Formal Sign-Off & Lock

### 1. Manual Acceptance Record
- **Sign-Off Date:** 14 October 2026
- **Status:** **ACCEPTED & LOCKED**
- **User Acceptance Statement:** "I have completed manual browser testing of Business Login, and everything works as expected."
- **Scope Verified:**
  - Login page layout, branding, and deterministic account pills.
  - Multi-tier workspace discovery (Organization -> School -> Campus).
  - Server-side authorization and workspace selection.
  - Rejection of invalid credentials and suspended accounts.
  - Session preservation on page reload (tab-scoped session).
  - Clean logout and session invalidation.

### 2. Reconciliation of Verification Evidence
- **Automated Database Integrity Suite (`packages/database/test/integrity.test.js`):**
  - 13 / 13 tests passed (100%).
  - Verified composite foreign keys, partial unique indexes, multi-campus coexistence, and cross-tenant/cross-school constraint enforcement.
- **Automated Backend E2E Suite (`apps/api/test/auth.e2e.test.js`):**
  - 11 / 11 tests passed (100%).
  - Verified authentication, JWT issuance, /me context, role discovery, authorized workspace selection, and 401/403 negative branches.
- **Live Browser Automation:**
  - 21-step verification executed via browser subagent.
  - Video recording archived: `schoolos_v2_hierarchy_login_1791939553888.webp`.
- **Manual Verification:**
  - Verified directly in browser by the User at `http://localhost:3002/login`.

### 3. Checkpoint & Provenance Ledger
- `ec1abf7`: `feat(database): implement Tenant -> School -> Campus hierarchy with composite FKs and partial unique indexes`
- `896102d`: `feat(identity): implement Tenant -> School -> Campus workspace discovery and selection in Business Login slice`

### 4. Working-Tree & Remote Status
- **Workspace:** `C:\Users\gbemi\OneDrive\Desktop\schoolOS-v2`
- **Branch:** `main`
- **Git Remote:** None configured (`git remote -v` empty). No push attempted or claimed.
- **Legacy Workspaces:** Original and recovery workspaces untouched.
- **Legacy Process:** Port 3000 (PID 16868) untouched.

### 5. Next Authorized Roadmap Position
- **Step 4:** Academic Structure & Campuses vertical slice (Academic Years, Terms, Campuses, Classes, Arms).
- **Status:** Awaiting user authorization before implementation. Step 4 remains untouched.
