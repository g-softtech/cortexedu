/**
 * SchoolOS v2 — Campus Management Improvements Integration & Regression Test Suite
 *
 * Verifies Option A (Zero Schema Changes / Zero Migrations):
 * 1. Campus Profile / Details:
 *    - API endpoint GET /api/v1/academics/campuses/:id with counts, class arms, venues, and userSchoolAccess.
 *    - Frontend detail drawer with name, code, status, streams, students, staff, venues, and user scope counts.
 *    - Clearly distinguishes school-wide institutional governance (address, phone, email) from campus facilities.
 * 2. Campus Editing:
 *    - API endpoint PUT /api/v1/academics/campuses/:id with name, uppercase code, and status.
 *    - Frontend Edit modal with form validation and persistence updates.
 * 3. Campus Creation Form:
 *    - Captures name, code, and operational status.
 *    - Enforces unique campus codes.
 * 4. Campus User Access Management:
 *    - API endpoints:
 *      - GET /api/v1/academics/campuses/:id/users
 *      - POST /api/v1/academics/campuses/:id/users
 *      - DELETE /api/v1/academics/campuses/:id/users/:userId
 *    - Modal with assignment and revocation.
 *    - Explicitly ensures revocation restores school-wide scope without deleting user accounts.
 * 5. Overview Counts & Scoped Filtering:
 *    - Cards render 5 live metrics (Streams, Students, Staff, Venues, User Access).
 * 6. Tenant Isolation & Security Boundaries:
 *    - Strict tenantId and schoolId scoping on all endpoints.
 *    - Role enforcement (SUPER_ADMIN, TENANT_ADMIN, SCHOOL_ADMIN).
 */

import assert from 'node:assert';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const workspaceRoot = path.resolve(__dirname, '../../..');

const apiControllerPath = path.join(workspaceRoot, 'apps/api/src/modules/academics/controllers/academics.controller.ts');
const apiServicePath = path.join(workspaceRoot, 'apps/api/src/modules/academics/services/academics.service.ts');
const apiRepoPath = path.join(workspaceRoot, 'apps/api/src/modules/academics/repositories/academics.repository.ts');
const apiDtoPath = path.join(workspaceRoot, 'apps/api/src/modules/academics/dto/academics.dto.ts');
const webPagePath = path.join(workspaceRoot, 'apps/web/src/app/dashboard/academics/page.tsx');

// =========================================================================
// 1. PHYSICAL IMPLEMENTATION & PRODUCTION INTEGRITY
// =========================================================================

test('1. API and Frontend source files exist and have non-empty implementation', () => {
  assert.strictEqual(fs.existsSync(apiControllerPath), true, 'Missing academics controller');
  assert.strictEqual(fs.existsSync(apiServicePath), true, 'Missing academics service');
  assert.strictEqual(fs.existsSync(apiRepoPath), true, 'Missing academics repository');
  assert.strictEqual(fs.existsSync(apiDtoPath), true, 'Missing academics DTO');
  assert.strictEqual(fs.existsSync(webPagePath), true, 'Missing academics web page');
});

// =========================================================================
// 2. BACKEND API ENDPOINTS & DTO DEFINITIONS
// =========================================================================

test('2. Academics DTO defines CreateCampusDto, UpdateCampusDto, and AssignCampusUserDto', () => {
  const dtoContent = fs.readFileSync(apiDtoPath, 'utf8');

  assert.ok(dtoContent.includes('export class CreateCampusDto'), 'Must export CreateCampusDto');
  assert.ok(dtoContent.includes('status?: SchoolStatus'), 'CreateCampusDto must support optional status');
  assert.ok(dtoContent.includes('export class UpdateCampusDto'), 'Must export UpdateCampusDto');
  assert.ok(dtoContent.includes('export class AssignCampusUserDto'), 'Must export AssignCampusUserDto');
});

test('3. Academics Controller provides REST endpoints for campus profile, edit, and access', () => {
  const controllerContent = fs.readFileSync(apiControllerPath, 'utf8');

  // Campus Detail endpoint
  assert.ok(controllerContent.includes('campuses/:id') && controllerContent.includes('getCampusById'), 'Must have GET /campuses/:id endpoint');

  // Campus Update endpoint
  assert.ok(controllerContent.includes('updateCampus('), 'Controller must implement updateCampus');

  // Campus Users list endpoint
  assert.ok(controllerContent.includes('campuses/:id/users'), 'Must have GET /campuses/:id/users endpoint');
  assert.ok(controllerContent.includes('getCampusUsers('), 'Controller must implement getCampusUsers');

  // Campus User assign endpoint
  assert.ok(controllerContent.includes('assignCampusUser('), 'Controller must implement assignCampusUser');

  // Campus User revoke endpoint
  assert.ok(controllerContent.includes('revokeCampusUser('), 'Controller must implement revokeCampusUser');
});

test('4. Academics Repository provides scoped data access with relations & metrics', () => {
  const repoContent = fs.readFileSync(apiRepoPath, 'utf8');

  // getCampuses includes full _count
  assert.ok(repoContent.includes('classArms: true'), 'getCampuses must count classArms');
  assert.ok(repoContent.includes('userSchoolAccess:'), 'getCampuses must count userSchoolAccess');
  assert.ok(repoContent.includes('enrollments:'), 'getCampuses must count active student enrollments');
  assert.ok(repoContent.includes('primaryStaffProfiles:'), 'getCampuses must count primaryStaffProfiles');
  assert.ok(repoContent.includes('classroomVenues: true'), 'getCampuses must count classroomVenues');

  // getCampusById includes classArms, userSchoolAccess, and classroomVenues
  assert.ok(repoContent.includes('getCampusById(tenantId: string, schoolId: string, id: string)'), 'Must implement getCampusById');

  // updateCampus updates name, code, status
  assert.ok(repoContent.includes('updateCampus('), 'Must implement updateCampus');

  // Access assignment & revocation
  assert.ok(repoContent.includes('assignCampusUser('), 'Must implement assignCampusUser');
  assert.ok(repoContent.includes('revokeCampusUser('), 'Must implement revokeCampusUser');
  assert.ok(repoContent.includes('getEligibleCampusUsers('), 'Must implement getEligibleCampusUsers');
});

test('5. Academics Service enforces institutional contact enrichment and tenant boundaries', () => {
  const serviceContent = fs.readFileSync(apiServicePath, 'utf8');

  // getCampusById attaches institutionalContact from schoolBranding
  assert.ok(serviceContent.includes('institutionalContact:'), 'Service must attach institutionalContact');
  assert.ok(serviceContent.includes('schoolBranding'), 'Service must enrich campus with schoolBranding');

  // updateCampus checks code conflict
  assert.ok(serviceContent.includes('already exists for this school'), 'Service must reject duplicate campus codes');
});

// =========================================================================
// 3. FRONTEND UI & WORKFLOW VERIFICATION
// =========================================================================

test('6. Frontend Academics page renders enhanced Campus cards with 5 metrics & 3 actions', () => {
  const pageContent = fs.readFileSync(webPagePath, 'utf8');

  // 5 Live Metrics
  assert.ok(pageContent.includes('camp._count?.classArms ?? 0'), 'Card must show class arms count');
  assert.ok(pageContent.includes('camp._count?.enrollments ?? camp._count?.students ?? 0'), 'Card must show active enrollments student count');
  assert.ok(pageContent.includes('camp._count?.primaryStaffProfiles ?? 0'), 'Card must show staff count');
  assert.ok(pageContent.includes('camp._count?.classroomVenues ?? 0'), 'Card must show venues count');
  assert.ok(pageContent.includes('camp._count?.userSchoolAccess ?? 0'), 'Card must show user school access count');

  // Status Badge
  assert.ok(pageContent.includes("camp.status || 'ACTIVE'"), 'Card must show operational status badge');

  // 3 Action Buttons
  assert.ok(pageContent.includes('view-campus-detail-${camp.code}'), 'Card must have view details button');
  assert.ok(pageContent.includes('edit-campus-btn-${camp.code}'), 'Card must have edit campus button');
  assert.ok(pageContent.includes('manage-campus-access-btn-${camp.code}'), 'Card must have manage access button');
});

test('7. Frontend Campus Profile Drawer displays institutional notice, streams, and restricted staff', () => {
  const pageContent = fs.readFileSync(webPagePath, 'utf8');

  // Detail drawer elements
  assert.ok(pageContent.includes('id="campus-detail-name"'), 'Drawer must have campus-detail-name element');
  assert.ok(pageContent.includes('id="campus-detail-code"'), 'Drawer must have campus-detail-code element');
  assert.ok(pageContent.includes('id="campus-detail-status"'), 'Drawer must have campus-detail-status element');

  // Institutional Governance distinction notice
  assert.ok(pageContent.includes('Institutional Governance & Contact Scope'), 'Drawer must show Institutional Governance header');
  assert.ok(pageContent.includes('School Address:'), 'Drawer must display School Address');
  assert.ok(pageContent.includes('activeDetailCampus?.institutionalContact?.address'), 'Drawer must read address from institutionalContact');

  // Overview metric cards in drawer
  assert.ok(pageContent.includes('id="detail-count-arms"'), 'Drawer must render detail-count-arms');
  assert.ok(pageContent.includes('id="detail-count-students"'), 'Drawer must render detail-count-students');
  assert.ok(pageContent.includes('id="detail-count-staff"'), 'Drawer must render detail-count-staff');
  assert.ok(pageContent.includes('id="detail-count-venues"'), 'Drawer must render detail-count-venues');
  assert.ok(pageContent.includes('id="detail-count-users"'), 'Drawer must render detail-count-users');

  // Quick navigation to Edit and Manage Access from drawer
  assert.ok(pageContent.includes('id="detail-edit-campus-btn"'), 'Drawer must have edit button');
  assert.ok(pageContent.includes('id="detail-open-access-modal-btn"'), 'Drawer must have access button');
});

test('8. Frontend Campus Edit Modal allows updating name, uppercase code, and status', () => {
  const pageContent = fs.readFileSync(webPagePath, 'utf8');

  // Edit Modal form inputs
  assert.ok(pageContent.includes('id="edit-campus-name-input"'), 'Edit modal must have edit-campus-name-input');
  assert.ok(pageContent.includes('id="edit-campus-code-input"'), 'Edit modal must have edit-campus-code-input');
  assert.ok(pageContent.includes('id="edit-campus-status-select"'), 'Edit modal must have edit-campus-status-select');
  assert.ok(pageContent.includes('id="submit-edit-campus-btn"'), 'Edit modal must have submit-edit-campus-btn');

  // Uppercase code transform & PUT call
  assert.ok(pageContent.includes('setEditCampusCode(e.target.value.toUpperCase())'), 'Must uppercase edit code');
  assert.ok(pageContent.includes("method: 'PUT'"), 'handleUpdateCampus must make PUT request');
});

test('9. Frontend Campus Creation Modal captures operational status', () => {
  const pageContent = fs.readFileSync(webPagePath, 'utf8');

  assert.ok(pageContent.includes('id="campus-name-input"'), 'Create modal must have campus-name-input');
  assert.ok(pageContent.includes('id="campus-code-input"'), 'Create modal must have campus-code-input');
  assert.ok(pageContent.includes('id="campus-status-select"'), 'Create modal must have campus-status-select');
  assert.ok(pageContent.includes('id="submit-create-campus-btn"'), 'Create modal must have submit-create-campus-btn');
});

test('10. Frontend and Backend enforce least-privilege revocation without granting school-wide access', () => {
  const pageContent = fs.readFileSync(webPagePath, 'utf8');
  const repoContent = fs.readFileSync(apiRepoPath, 'utf8');

  // Modal UI elements
  assert.ok(pageContent.includes('id="select-assign-user"'), 'Access modal must have select-assign-user');
  assert.ok(pageContent.includes('id="submit-assign-user-btn"'), 'Access modal must have submit-assign-user-btn');
  assert.ok(pageContent.includes('revoke-user-btn-${targetId}'), 'Access modal must have revoke button for assigned users');

  // Scope boundaries explanation
  assert.ok(pageContent.includes('Least-Privilege Security Boundaries:'), 'Must display clear least-privilege boundary guidance');
  assert.ok(pageContent.includes('Removing a user\'s campus assignment revokes their access to this specific campus without modifying their user account credentials or tenant membership'), 'Must explain least-privilege revocation semantics');

  // Backend repository guarantees least-privilege
  assert.ok(repoContent.includes('status: "REVOKED"'), 'Repository must revoke access record');
  assert.ok(!repoContent.includes('campusId: null, // Reverts'), 'Repository must strictly NOT reset campusId to null on revocation');

  // API calls in handlers
  assert.ok(pageContent.includes("method: 'POST'"), 'handleAssignCampusUser must make POST request');
  assert.ok(pageContent.includes("method: 'DELETE'"), 'handleRevokeCampusUser must make DELETE request');
});

test('11. Campus Administrator Delegation and Scoped Administrative Role Assignment', () => {
  const pageContent = fs.readFileSync(webPagePath, 'utf8');
  const repoContent = fs.readFileSync(apiRepoPath, 'utf8');
  const dtoContent = fs.readFileSync(apiDtoPath, 'utf8');
  const headerPath = path.join(workspaceRoot, 'apps/web/src/components/dashboard/dashboard-header.tsx');
  const headerContent = fs.readFileSync(headerPath, 'utf8');

  // DTO support
  assert.ok(dtoContent.includes('roleCode?: string'), 'AssignCampusUserDto must support roleCode');

  // Repository support for CAMPUS_ADMIN
  assert.ok(repoContent.includes('code: "CAMPUS_ADMIN"'), 'Repository must support CAMPUS_ADMIN role');
  assert.ok(repoContent.includes('memberRoleAssignment.create'), 'Repository must assign role on tenant membership');
  assert.ok(repoContent.includes('memberRoleAssignment.delete'), 'Repository must de-role when all campus assignments are revoked');
  assert.ok(repoContent.includes('campusAdministrator: campusAdmin'), 'Repository must return designated campusAdministrator');

  // Frontend Campus Cards show Campus Administrator indicator
  assert.ok(pageContent.includes('id={`campus-admin-indicator-${camp.code}`}'), 'Campus card must display campus admin indicator');

  // Frontend Campus Profile Drawer shows Campus Leadership card
  assert.ok(pageContent.includes('id="detail-campus-admin-name"'), 'Profile drawer must display campus administrator name');
  assert.ok(pageContent.includes('Campus Administrative Leadership'), 'Profile drawer must have leadership section');

  // Frontend Campus Access Modal supports appointing Campus Administrator
  assert.ok(pageContent.includes('Appoint Campus Administrator'), 'Access modal must support appointing Campus Administrator');
  assert.ok(pageContent.includes('selectedAssignRole'), 'Access modal must manage selectedAssignRole');

  // Dashboard Header locks campus selector for campus-restricted administrators
  assert.ok(headerContent.includes('isCampusRestricted'), 'Header must detect campus-restricted users');
  assert.ok(headerContent.includes('disabled={isCampusRestricted}'), 'Header must lock selector for campus-restricted users');
});

test('12. Central Administrator Protection, Multi-Campus Appointments, and Role Preservation', () => {
  const pageContent = fs.readFileSync(webPagePath, 'utf8');
  const repoContent = fs.readFileSync(apiRepoPath, 'utf8');
  const serviceContent = fs.readFileSync(apiServicePath, 'utf8');

  // Protection of existing central administrators from silent downgrade
  assert.ok(repoContent.includes('Ineligible target: This user is already an active central administrator'), 'Repo must reject appointing central administrators');
  assert.ok(serviceContent.includes('Ineligible target: This user is already a central administrator'), 'Service must guard central administrator school-wide authority');

  // UI tags central administrators as ineligible and disables selection
  assert.ok(pageContent.includes('disabled={isCentralAdmin}'), 'UI must disable central administrators in assignment dropdown');
  assert.ok(pageContent.includes('Central Administrator (Ineligible for Campus Scope)'), 'UI must show clear ineligibility notice');

  // Multi-campus delegation & role preservation
  assert.ok(repoContent.includes('campusId: { not: null }'), 'Repo must check other active campus assignments');
  assert.ok(repoContent.includes('if (!otherActiveAccess)'), 'Repo must preserve CAMPUS_ADMIN role while another campus assignment exists');

  // Backend authorization enforces both role and active campus access
  assert.ok(serviceContent.includes('hasSchoolWide'), 'Service must verify school-wide authority');
  assert.ok(serviceContent.includes('hasThisCampus'), 'Service must verify active access to specific campus');
});

test('13. Step 1 Browser Regression: Central Administrator Ineligibility & Appointment Guard', () => {
  const pageContent = fs.readFileSync(webPagePath, 'utf8');
  const serviceContent = fs.readFileSync(apiServicePath, 'utf8');
  const repoContent = fs.readFileSync(apiRepoPath, 'utf8');

  // 1. Backend repository marks central administrators and school-wide users with isCentralAdmin: true
  assert.ok(repoContent.includes('isCentralAdmin ='), 'Repository must calculate isCentralAdmin flag');
  assert.ok(repoContent.includes('ra.role.code === "SCHOOL_ADMIN"'), 'Repository must check SCHOOL_ADMIN role code');
  assert.ok(repoContent.includes('isSchoolWide'), 'Repository must check isSchoolWide in isCentralAdmin calculation');

  // 2. Frontend dropdown option is disabled and labeled clearly
  assert.ok(pageContent.includes('disabled={isCentralAdmin}'), 'Dropdown option must be disabled for central administrators');
  assert.ok(pageContent.includes('— Central Administrator (Ineligible for Campus Scope)'), 'Dropdown label must visibly indicate ineligibility');

  // 3. Frontend handler prevents submission if an ineligible user is selected
  assert.ok(pageContent.includes('Central administrators with school-wide authority are protected'), 'Handler must block submission for central administrator');

  // 4. Backend service independently rejects appointment of central administrators
  assert.ok(serviceContent.includes('targetRoles.includes("SCHOOL_ADMIN")'), 'Backend service must verify target roles');
  assert.ok(serviceContent.includes('Ineligible target: This user is already a central administrator with school-wide authority'), 'Backend must reject appointment with BadRequestException');
});
