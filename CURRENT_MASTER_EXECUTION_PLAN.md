# SCHOOL OS V2 — MASTER EXECUTION PLAN

## Status: Step 4 Complete & Locked (Academic Structure & Campuses Vertical Slice Verified)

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
- [x] **Step 4 (LOCKED):** Academic Structure & Campuses vertical slice (Academic Years, Terms, Campuses, Classes, Arms). Verified via 44 automated tests across 4 test suites, persistence after refresh, access-boundary checks, and User Manual Acceptance (14 October 2026).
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


---

## Step 4 Verification Ledger: Academic Structure & Campuses Vertical Slice

### 1. Architectural Design & Hierarchy Containment
- **Tenant → School → Campus Foundation Preserved:**
  - Campus model from Step 3 hierarchy baseline is strictly reused without duplicate models.
  - All academic entities inherit strict composite foreign keys ensuring database-level containment:
    - `academic_years`: `(tenantId, schoolId) -> schools(tenantId, id)`
    - `academic_terms`: `(tenantId, schoolId, academicYearId) -> academic_years(tenantId, schoolId, id)`
    - `classes`: `(tenantId, schoolId) -> schools(tenantId, id)`
    - `class_arms`: `(tenantId, schoolId, classId) -> classes(tenantId, schoolId, id)` and `(tenantId, schoolId, campusId) -> campuses(tenantId, schoolId, id)`
  - Cross-school and cross-tenant pollution is completely blocked at the PostgreSQL engine level.

### 2. Backend Architecture (`apps/api` on Port 3005)
- **Modular Endpoints Implemented (`AcademicsModule`):**
  - `GET /api/v1/academics/years?schoolId=...` — Retrieve academic sessions with nested terms.
  - `POST /api/v1/academics/years?schoolId=...` — Create an academic year with strict date and code uniqueness checks.
  - `POST /api/v1/academics/years/:id/set-current?schoolId=...` — Set the active session and atomicaly deactivate others.
  - `GET /api/v1/academics/terms?schoolId=...&academicYearId=...` — Retrieve academic terms scoped to session.
  - `POST /api/v1/academics/terms?schoolId=...` — Create an academic term under an authorized session.
  - `POST /api/v1/academics/terms/:id/set-current?schoolId=...` — Set the active term for the session.
  - `GET /api/v1/academics/classes?schoolId=...` — Retrieve classes ordered by `displayOrder`.
  - `POST /api/v1/academics/classes?schoolId=...` — Create a class grade level.
  - `GET /api/v1/academics/classes/:classId/arms?schoolId=...` — Retrieve arms/streams with assigned campus relation.
  - `POST /api/v1/academics/classes/:classId/arms?schoolId=...` — Create a class arm bound to a specific school campus.
  - `GET /api/v1/academics/campuses?schoolId=...` — Retrieve all operational campuses for a school.
  - `POST /api/v1/academics/campuses?schoolId=...` — Administer/extend school campuses.

### 3. Frontend Architecture (`apps/web` on Port 3002)
- **Pages & UI Components:**
  - `/dashboard`: Added prominent "Academic Structure & Campuses" quick navigation banner with direct link (`#nav-academics-btn`).
  - `/dashboard/academics`: Enterprise-grade management console adhering to SchoolOS design system (Navy, Gold, Teal palette, glassmorphism panels, micro-animations, light/dark responsiveness).
    - **School Switcher Dropdown**: Allows multi-school administrators to filter academic structures by school.
    - **Tab 1: Academic Years & Terms**: Displays active and past sessions with collapsible term badges, session status pills, and interactive modals for creating sessions and terms.
    - **Tab 2: Classes & Arms**: Displays class levels (e.g., SS1, SS2), capacity statistics, streams/arms count, and child arm lists displaying bound campus tags. Includes modal for creating classes and class arms.
    - **Tab 3: School Campuses**: Lists all operational physical/branch campuses for the school with location codes and capacity status, plus modal to create/extend campuses.

### 4. Verification Evidence & Automated Test Results
All 4 test suites (44/44 automated tests) passed with 100% success rate:
- **Database Academic Structure Integrity Suite (`packages/database/test/academics.test.js`):**
  - Total Tests: 8
  - Passed: 8 / 8 (100%)
  - Evidence: Academic year scoping, duplicate year code rejection, term scoping under year, composite FK mismatch rejection between school and year, class scoping, class arm campus binding, composite FK rejection of cross-school campus assignment, composite FK rejection of cross-school class assignment.
- **Backend Academics E2E Suite (`apps/api/test/academics.e2e.test.js`):**
  - Total Tests: 12
  - Passed: 12 / 12 (100%)
  - Evidence: Tenant Admin auth & discovery, Campus Teacher restricted auth, session retrieval, session creation, active session switching, term retrieval & creation, class retrieval & creation, class arm creation with campus binding, campus listing & extension, unauthorized school modification rejection (403), cross-school campus assignment rejection (400), unauthenticated access rejection (401).
- **Step 3 Regression Tests (Preservation of Prior Baseline):**
  - `packages/database/test/integrity.test.js`: 13 / 13 passed (100%).
  - `apps/api/test/auth.e2e.test.js`: 11 / 11 passed (100%).

### 5. Services Status & Manual Testing Instructions
Both services are active and running in local development mode:
- **Backend API:** `http://localhost:3005`
- **Frontend Web:** `http://localhost:3002`
- **Database:** Local PostgreSQL `schoolos_v2_dev` on port 5432.
- **Legacy Process:** Port 3000 (PID 16868) preserved and active throughout.

**Instructions for User Manual Acceptance Testing:**
1. Open `http://localhost:3002/login` in your browser.
2. Sign in as Tenant Administrator:
   - Email: `tenant.admin@schoolos.test`
   - Password: `Password123!`
3. On the dashboard, locate the **"Academic Structure & Campuses"** banner card and click **"Manage Academics"** (or navigate to `http://localhost:3002/dashboard/academics`).
4. In the Academics console:
   - Review **"Academic Years & Terms"**: Observe the seeded **"2026/2027 Academic Session"** marked as ACTIVE / CURRENT, and expand it to view "First Term" and "Second Term".
   - Switch to **"Classes & Arms"**: Observe seeded classes "SS1" and "SS2", and view arms "SS1 Gold" (Main Campus) and "SS1 Silver" (High School North Wing).
   - Switch to **"School Campuses"**: Observe "Main Campus" and "High School North Wing".
   - Test adding a new session, term, class, or campus using the "+ Add" modal buttons.
   - Click "Back to Dashboard" to verify seamless portal navigation.


---

## Step 4 Formal Sign-Off & Lock

### 1. Manual Acceptance Record
- **Sign-Off Date:** 14 October 2026
- **Status:** **ACCEPTED & LOCKED**
- **User Acceptance Statement:** "I have completed manual browser testing of Step 4: Academic Structure & Campuses, and all tests passed."
- **Scope Verified by User in Real Browser:**
  - **Academic Years:** Active/Current session management, session creation, switching active sessions.
  - **Academic Terms:** Scoped terms display, term creation, active term designation.
  - **Classes (Grade Levels):** Class creation, ordering, and grade hierarchy display.
  - **Class Arms (Streams):** Stream creation with strict campus association and campus badge display.
  - **Campus Management:** Operational campus discovery and campus extension under active school.
  - **Persistence:** All newly created and modified academic entities persisted reliably across browser refreshes and page reloads.
  - **Access Boundaries:** Multi-school switching, scoped data filtering, and unauthorized operation blocking verified.

### 2. Access-Boundary & Relational Integrity Results
- **Cross-School Campus Isolation:** Database composite foreign keys `class_arms(tenantId, schoolId, campusId) -> campuses(tenantId, schoolId, id)` strictly prevent assigning a campus from School B to an arm in School A (verified via automated test: HTTP 400).
- **Authorization Enforcement:** Campus Teacher (restricted to North Wing) attempting to mutate elementary school structures is blocked with HTTP 403 Forbidden.
- **Tenant Isolation:** Enforced at database engine level via composite foreign keys spanning `tenantId` across all academic entities.
- **Authentication Protection:** Protected academic endpoints reject requests lacking valid bearer tokens with HTTP 401 Unauthorized.

### 3. Automated Verification Evidence Summary
All 4 automated test suites (44/44 tests) verified with 100% pass rates:
- **Database Academic Structure Integrity Suite (`packages/database/test/academics.test.js`):** 8 / 8 passed (100%).
- **Database Hierarchy Integrity Suite (`packages/database/test/integrity.test.js`):** 13 / 13 passed (100%).
- **Backend Academics E2E Suite (`apps/api/test/academics.e2e.test.js`):** 12 / 12 passed (100%).
- **Business Login & Workspace Hierarchy E2E Suite (`apps/api/test/auth.e2e.test.js`):** 11 / 11 passed (100%).

### 4. Checkpoint & Provenance Ledger
- **Step 4 Implementation Commit:** `291921e` (`feat(academics): implement Academic Structure & Campuses vertical slice`)
- **Step 4 Documentation Lock Commit:** *(recorded upon commit)*
- **Git Branch:** `main`
- **Working-Tree Status:** Clean
- **Git Remote / Push Status:** Committed locally, not pushed. No Git remote exists (`git remote -v` is empty).
- **Legacy Workspaces:** Original (`schoolOS`) and recovery (`schoolOS-recovery-c`) workspaces preserved completely untouched.
- **Legacy Process:** Port 3000 (PID 16868) preserved and active throughout.

### 5. Next Authorized Roadmap Position
- **Step 5:** Student & Guardian Management, Enrollments & Staff Profiles vertical slice.
- **Status:** Awaiting user authorization before implementation begins. Step 5 remains untouched.
