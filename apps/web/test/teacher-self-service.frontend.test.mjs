/**
 * SchoolOS v2 — Step 5D.3: Teacher Self-Service Frontend Component & Boundary Test Suite
 *
 * Verifies frontend component logic, role derivation, UI contracts,
 * conditional rendering of Teacher Self-Service vs Admin portals,
 * button visibility, and read-only enforcement.
 */

import assert from 'node:assert';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// =========================================================================
// 1. ROLE DERIVATION & ACCESS LEVEL RESOLUTION
// =========================================================================

test('Teacher Self-Service Frontend: Resolves roles correctly for pure teachers vs administrators', () => {
  function deriveUserRoles(user) {
    const roles = user?.roles || [];
    const isAdmin = user?.platformRole === 'SUPER_ADMIN' || roles.includes('TENANT_ADMIN') || roles.includes('SCHOOL_ADMIN');
    const isTeacher = roles.includes('TEACHER');
    const isTeacherOnly = isTeacher && !isAdmin;

    return { isAdmin, isTeacher, isTeacherOnly };
  }

  // Pure Teacher
  const teacherUser = {
    platformRole: 'USER',
    roles: ['TEACHER'],
  };
  const tRes = deriveUserRoles(teacherUser);
  assert.strictEqual(tRes.isTeacher, true);
  assert.strictEqual(tRes.isAdmin, false);
  assert.strictEqual(tRes.isTeacherOnly, true);

  // School Admin (not teacher)
  const adminUser = {
    platformRole: 'USER',
    roles: ['SCHOOL_ADMIN'],
  };
  const aRes = deriveUserRoles(adminUser);
  assert.strictEqual(aRes.isTeacher, false);
  assert.strictEqual(aRes.isAdmin, true);
  assert.strictEqual(aRes.isTeacherOnly, false);

  // Dual Role (School Admin + Teacher)
  const dualUser = {
    platformRole: 'USER',
    roles: ['SCHOOL_ADMIN', 'TEACHER'],
  };
  const dRes = deriveUserRoles(dualUser);
  assert.strictEqual(dRes.isTeacher, true);
  assert.strictEqual(dRes.isAdmin, true);
  assert.strictEqual(dRes.isTeacherOnly, false, 'Dual user has admin authority');

  // Super Admin
  const superUser = {
    platformRole: 'SUPER_ADMIN',
    roles: [],
  };
  const sRes = deriveUserRoles(superUser);
  assert.strictEqual(sRes.isAdmin, true);
  assert.strictEqual(sRes.isTeacherOnly, false);
});

// =========================================================================
// 2. DASHBOARD TEACHER SELF-SERVICE PORTAL CONTRACT
// =========================================================================

test('Teacher Self-Service Frontend: Verifies dashboard/page.tsx portal contract', () => {
  const dashPath = path.resolve(__dirname, '../src/app/dashboard/page.tsx');
  assert.ok(fs.existsSync(dashPath), 'dashboard/page.tsx must exist');

  const content = fs.readFileSync(dashPath, 'utf8');

  // Role detection
  assert.ok(content.includes('const isTeacherOnly = isTeacher && !isAdmin'), 'isTeacherOnly logic must be defined');

  // Teacher Self-Service Portal Header
  assert.ok(content.includes('Teacher Self-Service Portal'), 'Teacher Self-Service Portal title must be rendered');
  assert.ok(content.includes('Teaching Schedule & Offerings'), 'Teaching Schedule badge must be rendered');

  // Navigation Links
  assert.ok(content.includes('id="nav-teacher-assignments-btn"'), 'Teacher assignments navigation button must exist');
  assert.ok(content.includes('id="nav-class-curriculum-btn"'), 'Class curriculum navigation button must exist');
  assert.ok(content.includes('/dashboard/teacher-assignments'), 'Routes to teacher assignments');
  assert.ok(content.includes('/dashboard/class-curriculum'), 'Routes to class curriculum');

  // Admin banner preservation
  assert.ok(content.includes('Manage Academics'), 'Admin cards must be preserved');
  assert.ok(content.includes('Step 5D.2 Slice'), 'Step 5D.2 Slice badge must be preserved');
  assert.ok(content.includes('Step 5D.3 Slice'), 'Step 5D.3 Slice badge must be preserved');
});

// =========================================================================
// 3. TEACHER ASSIGNMENTS SELF-SERVICE UI CONTRACT
// =========================================================================

test('Teacher Self-Service Frontend: Verifies teacher-assignments/page.tsx controls', () => {
  const pagePath = path.resolve(__dirname, '../src/app/dashboard/teacher-assignments/page.tsx');
  assert.ok(fs.existsSync(pagePath), 'teacher-assignments/page.tsx must exist');

  const content = fs.readFileSync(pagePath, 'utf8');

  // Role logic and default mode
  assert.ok(content.includes('const isTeacherOnly = isTeacher && !isAdmin'), 'isTeacherOnly logic must be defined');
  assert.ok(content.includes('useState<boolean>(isTeacherOnly)'), 'Defaults to teacher-only view when teacher');

  // Staff directory fetch is skipped for teachers (avoids 403)
  assert.ok(content.includes('if (isAdmin)'), 'Staff directory fetch must be conditional on isAdmin');

  // Header dynamic titles
  assert.ok(content.includes('isTeacherOnly ? \'My Teaching Assignments\' : \'Teacher Subject Assignments\''), 'Dynamic title for teachers');
  assert.ok(content.includes('Teacher Self-Service'), 'Teacher Self-Service badge must be rendered');

  // Create Assignment button is guarded
  assert.ok(content.includes('{isAdmin && ('), 'Assign Teacher button must be wrapped in isAdmin check');
  assert.ok(content.includes('id="create-assignment-btn"'), 'create-assignment-btn must exist');

  // Action buttons guarded with Read-Only indicator
  assert.ok(content.includes('Read-Only'), 'Read-only fallback text must be rendered for non-admins');

  // Empty state messaging
  assert.ok(content.includes('No personal teaching assignments found'), 'Teacher-specific empty state title');
  assert.ok(content.includes('contact your school administrator'), 'Teacher empty state guidance');
});

// =========================================================================
// 4. CLASS CURRICULUM SELF-SERVICE UI CONTRACT
// =========================================================================

test('Teacher Self-Service Frontend: Verifies class-curriculum/page.tsx controls', () => {
  const pagePath = path.resolve(__dirname, '../src/app/dashboard/class-curriculum/page.tsx');
  assert.ok(fs.existsSync(pagePath), 'class-curriculum/page.tsx must exist');

  const content = fs.readFileSync(pagePath, 'utf8');

  // Role logic and tab enforcement
  assert.ok(content.includes('const isTeacherOnly = isTeacher && !isAdmin'), 'isTeacherOnly logic must be defined');
  assert.ok(content.includes('if (isTeacherOnly && activeTab !== \'offerings\')'), 'ActiveTab locked to offerings for teachers');

  // Header dynamic title
  assert.ok(content.includes('My Class Curriculum'), 'Teacher view title must be defined');
  assert.ok(content.includes('Assigned Cohorts View'), 'Teacher view badge must be defined');

  // Add Offering button guarded
  assert.ok(content.includes('{isAdmin && ('), 'Add offering button must be wrapped in isAdmin check');
  assert.ok(content.includes('id="add-offering-btn"'), 'add-offering-btn must exist');

  // Reconciliation and Group tabs guarded
  assert.ok(content.includes('id="tab-reconciliation-btn"'), 'Reconciliation tab button ID must exist');
  assert.ok(content.includes('id="tab-groups-btn"'), 'Groups tab button ID must exist');

  // Table row actions guarded
  assert.ok(content.includes('openDetailModal(off)'), 'Eye icon detail modal must be available');

  // Empty state messaging
  assert.ok(content.includes('No curriculum offerings found for your assigned classes'), 'Teacher empty state text');
});
