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
- [x] **Step 3:** Backend Business Login & Identity vertical slice + Frontend Login/Dashboard + End-to-end Browser Verification.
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
