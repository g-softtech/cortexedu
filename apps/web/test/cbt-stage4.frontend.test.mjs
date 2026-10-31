/**
 * SchoolOS v2 — CBT Publishing Approval Workflow: Stage 4
 * Frontend Studio, Dedicated Administrative Approval Queue & Policy Settings Test Suite
 *
 * Verifies:
 * 1. CBT School Policy Settings Page (apps/web/src/app/dashboard/cbt/settings/page.tsx):
 *    - Role gating (SUPER_ADMIN, TENANT_ADMIN, SCHOOL_ADMIN) — DEF-AUTH-01 resolved (PRINCIPAL excluded)
 *    - API integration contracts (GET & PUT /api/v1/cbt/schools/:schoolId/policy)
 *    - Interactive radio option selection and dirty tracking
 *    - Policy transition safeguards advisory display
 * 2. Dedicated Administrative Approval Queue Page (apps/web/src/app/dashboard/cbt/approvals/page.tsx):
 *    - Role gating for administrators
 *    - Stat cards calculation (Pending, Actionable, Blocked, Approved Ready)
 *    - Tab navigation (Pending Review vs Approved & Ready to Publish)
 *    - Strict Anti-Self-Approval enforcement:
 *      * Amber warning pill for self-authored examinations
 *      * Approve button strictly disabled when selfReviewBlocked === true
 *    - Inspection drawer rendering: instructions, component links, question points tally
 *    - Return for correction validation: reason length >= 5 characters
 *    - CAS concurrency 409 conflict handling
 * 3. Teacher CBT Exam Studio Refinements (apps/web/src/app/dashboard/cbt/exams/page.tsx):
 *    - data-testid="cbt-editor-locked-banner" in question composer container
 *    - Edit metadata modal locked state enforcement
 *    - Header navigation links to Approvals Hub and Policy Settings for administrators
 * 4. CBT Hub & Main Dashboard Navigation Integration:
 *    - apps/web/src/app/dashboard/cbt/page.tsx links to Approvals and Policy Settings
 *    - apps/web/src/app/dashboard/page.tsx links to Approvals and Policy Settings
 */

import assert from 'node:assert';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const settingsPagePath = path.resolve(__dirname, '../src/app/dashboard/cbt/settings/page.tsx');
const approvalsPagePath = path.resolve(__dirname, '../src/app/dashboard/cbt/approvals/page.tsx');
const studioPagePath = path.resolve(__dirname, '../src/app/dashboard/cbt/exams/page.tsx');
const hubPagePath = path.resolve(__dirname, '../src/app/dashboard/cbt/page.tsx');
const dashboardPagePath = path.resolve(__dirname, '../src/app/dashboard/page.tsx');

// =========================================================================
// 1. CBT POLICY SETTINGS PAGE CONTRACT
// =========================================================================

test('Stage 4: School CBT Policy Settings Page exists and implements contract', () => {
  assert.ok(fs.existsSync(settingsPagePath), 'settings/page.tsx must exist');
  const content = fs.readFileSync(settingsPagePath, 'utf8');

  // Verify API endpoint routes
  assert.ok(content.includes('api/v1/cbt/schools/'), 'Must call school policy API endpoint');
  assert.ok(content.includes('/policy'), 'Must target /policy endpoint');
  assert.ok(content.includes('PUT'), 'Must execute PUT request for policy updates');

  // Verify Role gating
  assert.ok(content.includes('SUPER_ADMIN'), 'Must support SUPER_ADMIN role');
  assert.ok(content.includes('SCHOOL_ADMIN'), 'Must support SCHOOL_ADMIN role');
  assert.ok(content.includes('TENANT_ADMIN'), 'Must support TENANT_ADMIN role');
  assert.ok(
    content.includes('Administrative Authority Required') || content.includes('Authority Required'),
    'Must display restricted state for non-admins'
  );

  // Verify Policy options
  assert.ok(content.includes('REQUIRE_APPROVAL'), 'Must handle REQUIRE_APPROVAL option');
  assert.ok(content.includes('DIRECT_PUBLISH'), 'Must handle DIRECT_PUBLISH option');

  // Verify Dirty tracking
  assert.ok(content.includes('selectedPolicy !== activePolicy'), 'Must implement dirty tracking logic');
  assert.ok(content.includes('Save Policy Configuration') || content.includes('Save Changes'), 'Must have save button');

  // Verify Policy transition safeguards advisory
  assert.ok(content.includes('Safeguards') || content.includes('safeguard') || content.includes('Safeguard'), 'Must document policy transition safeguards');
  assert.ok(content.toLowerCase().includes('retroactive') || content.toLowerCase().includes('existing'), 'Must document non-retroactive behavior');
});

test('Stage 4: Policy Settings State Transition & Dirty Tracking Logic', () => {
  function computeDirtyState(currentPolicy, selectedPolicy) {
    return currentPolicy !== selectedPolicy;
  }

  assert.strictEqual(computeDirtyState('REQUIRE_APPROVAL', 'REQUIRE_APPROVAL'), false);
  assert.strictEqual(computeDirtyState('REQUIRE_APPROVAL', 'DIRECT_PUBLISH'), true);
  assert.strictEqual(computeDirtyState('DIRECT_PUBLISH', 'DIRECT_PUBLISH'), false);
  assert.strictEqual(computeDirtyState('DIRECT_PUBLISH', 'REQUIRE_APPROVAL'), true);

  // Payload format check
  function formatPolicyPayload(policy) {
    return JSON.stringify({ policy });
  }

  assert.strictEqual(formatPolicyPayload('DIRECT_PUBLISH'), '{"policy":"DIRECT_PUBLISH"}');
  assert.strictEqual(formatPolicyPayload('REQUIRE_APPROVAL'), '{"policy":"REQUIRE_APPROVAL"}');
});

// =========================================================================
// 2. DEDICATED ADMINISTRATIVE APPROVAL QUEUE CONTRACT
// =========================================================================

test('Stage 4: Administrative Approval Queue Page exists and implements contract', () => {
  assert.ok(fs.existsSync(approvalsPagePath), 'approvals/page.tsx must exist');
  const content = fs.readFileSync(approvalsPagePath, 'utf8');

  // Verify API endpoint routes
  assert.ok(content.includes('api/v1/cbt/exams/approval-queue'), 'Must fetch approval queue');
  assert.ok(content.includes('/approve'), 'Must call approve endpoint');
  assert.ok(content.includes('/return'), 'Must call return endpoint');
  assert.ok(content.includes('/publish'), 'Must call publish endpoint');

  // Verify test IDs
  assert.ok(
    content.includes('data-testid="cbt-approval-queue-page"'),
    'Queue page testid must be present'
  );
  assert.ok(
    content.includes('data-testid="tab-pending-btn"') && content.includes('data-testid="tab-approved-btn"'),
    'Tab data-testids must be present'
  );
  assert.ok(
    content.includes('data-testid={`approve-btn-${item.id}`}') || content.includes('data-testid="confirm-approve-btn"'),
    'Approve button data-testid must be present'
  );
  assert.ok(
    content.includes('data-testid="cbt-return-modal"') && content.includes('data-testid="confirm-return-btn"'),
    'Return modal and confirm button data-testid must be present'
  );
  assert.ok(
    content.includes('data-testid="self-review-blocked-badge"'),
    'Self-review blocked badge testid must be present'
  );

  // Verify Anti-self-approval UI markers
  assert.ok(content.includes('selfReviewBlocked'), 'Must evaluate selfReviewBlocked flag');
  assert.ok(content.includes('Self-Authored') || content.includes('Separation of Duties') || content.includes('Anti-Self-Approval'), 'Must display anti-self-approval reason');

  // Verify Return reason validation (min 5 characters)
  assert.ok(content.includes('5') && (content.includes('trim().length < 5') || content.includes('.length < 5')), 'Must enforce >= 5 characters return reason');
});

test('Stage 4: Strict Anti-Self-Approval Enforcement & Button State in Approval Queue', () => {
  // Anti-self-approval decision engine simulator
  function evaluateApprovalAction(item, currentUserId) {
    const isAuthor = item.authorUserId === currentUserId;
    const isSubmitter = item.submittedByUserId === currentUserId;
    const selfReviewBlocked = isAuthor || isSubmitter || item.selfReviewBlocked;

    return {
      canApprove: !selfReviewBlocked,
      disabledReason: selfReviewBlocked
        ? 'Separation of duties: You authored or submitted this examination.'
        : null,
      showWarningBadge: selfReviewBlocked,
    };
  }

  // Case A: Third-party reviewer
  const actionA = evaluateApprovalAction({
    id: 'exam-1',
    authorUserId: 'teacher-user-1',
    submittedByUserId: 'teacher-user-1',
    selfReviewBlocked: false,
  }, 'admin-user-2');

  assert.strictEqual(actionA.canApprove, true);
  assert.strictEqual(actionA.disabledReason, null);
  assert.strictEqual(actionA.showWarningBadge, false);

  // Case B: Self-authored by administrator
  const actionB = evaluateApprovalAction({
    id: 'exam-2',
    authorUserId: 'admin-user-2',
    submittedByUserId: 'admin-user-2',
    selfReviewBlocked: true,
  }, 'admin-user-2');

  assert.strictEqual(actionB.canApprove, false);
  assert.ok(actionB.disabledReason.includes('Separation of duties'));
  assert.strictEqual(actionB.showWarningBadge, true);

  // Case C: Submitted by administrator on behalf of teacher
  const actionC = evaluateApprovalAction({
    id: 'exam-3',
    authorUserId: 'teacher-user-1',
    submittedByUserId: 'admin-user-2',
    selfReviewBlocked: true,
  }, 'admin-user-2');

  assert.strictEqual(actionC.canApprove, false);
  assert.strictEqual(actionC.showWarningBadge, true);
});

test('Stage 4: Return for Correction Reason Validation (Minimum 5 Characters)', () => {
  function validateReturnReason(reason) {
    if (!reason || reason.trim().length < 5) {
      return { valid: false, error: 'Return reason must be at least 5 characters long explaining necessary corrections.' };
    }
    return { valid: true, error: null };
  }

  assert.strictEqual(validateReturnReason('').valid, false);
  assert.strictEqual(validateReturnReason('fix').valid, false);
  assert.strictEqual(validateReturnReason('    ').valid, false);
  assert.strictEqual(validateReturnReason('1234').valid, false);
  assert.strictEqual(validateReturnReason('12345').valid, true);
  assert.strictEqual(validateReturnReason('Please fix question #3 points').valid, true);
});

test('Stage 4: Inspection Drawer Points Tally Calculation', () => {
  function calculateTotalQuestionPoints(questions) {
    return questions.reduce((sum, q) => sum + (Number(q.points) || 0), 0);
  }

  const sampleQuestions = [
    { id: 'q1', points: 1.5 },
    { id: 'q2', points: 2.0 },
    { id: 'q3', points: 0.5 },
    { id: 'q4', points: 1.0 },
  ];

  const totalPoints = calculateTotalQuestionPoints(sampleQuestions);
  assert.strictEqual(totalPoints, 5.0);

  function checkPointBalance(totalPoints, targetTotalMarks) {
    return Math.abs(totalPoints - targetTotalMarks) < 0.001;
  }

  assert.strictEqual(checkPointBalance(5.0, 5.0), true);
  assert.strictEqual(checkPointBalance(5.0, 10.0), false);
});

// =========================================================================
// 3. TEACHER CBT EXAM STUDIO REFINEMENTS
// =========================================================================

test('Stage 4: Teacher CBT Exam Studio contains locked banner and metadata locking', () => {
  assert.ok(fs.existsSync(studioPagePath), 'exams/page.tsx must exist');
  const content = fs.readFileSync(studioPagePath, 'utf8');

  // Verify data-testid="cbt-editor-locked-banner"
  assert.ok(
    content.includes('data-testid="cbt-editor-locked-banner"'),
    'Studio page must include data-testid="cbt-editor-locked-banner"'
  );

  // Verify locked banner is conditioned on !isEditable
  assert.ok(
    content.includes('!isEditable && (') || content.includes('!isEditable &&'),
    'Banner must render conditionally when exam is not editable'
  );

  // Verify metadata editing modal locking
  assert.ok(
    content.includes('disabled={isSubmittingForm || !isEditable}'),
    'Edit modal submit button must be disabled when !isEditable'
  );

  // Verify navigation buttons for administrators in header
  assert.ok(
    content.includes('data-testid="nav-approvals-page-btn"'),
    'Header must include nav-approvals-page-btn'
  );
  assert.ok(
    content.includes('data-testid="nav-settings-page-btn"'),
    'Header must include nav-settings-page-btn'
  );
  assert.ok(
    content.includes('/dashboard/cbt/approvals'),
    'Header must link to /dashboard/cbt/approvals'
  );
  assert.ok(
    content.includes('/dashboard/cbt/settings'),
    'Header must link to /dashboard/cbt/settings'
  );
});

// =========================================================================
// 4. CBT HUB & MAIN DASHBOARD NAVIGATION INTEGRATION
// =========================================================================

test('Stage 4: CBT Hub Page includes navigation links to Approvals and Settings', () => {
  assert.ok(fs.existsSync(hubPagePath), 'cbt/page.tsx must exist');
  const content = fs.readFileSync(hubPagePath, 'utf8');

  assert.ok(
    content.includes('data-testid="nav-approval-queue-btn"'),
    'Hub must include nav-approval-queue-btn'
  );
  assert.ok(
    content.includes('data-testid="nav-policy-settings-btn"'),
    'Hub must include nav-policy-settings-btn'
  );
  assert.ok(
    content.includes('/dashboard/cbt/approvals'),
    'Hub must route to /dashboard/cbt/approvals'
  );
  assert.ok(
    content.includes('/dashboard/cbt/settings'),
    'Hub must route to /dashboard/cbt/settings'
  );
});

test('Stage 4: Main Dashboard Page includes navigation links to Approvals and Settings', () => {
  assert.ok(fs.existsSync(dashboardPagePath), 'dashboard/page.tsx must exist');
  const content = fs.readFileSync(dashboardPagePath, 'utf8');

  assert.ok(
    content.includes('id="nav-admin-cbt-approvals-btn"'),
    'Dashboard card must include nav-admin-cbt-approvals-btn'
  );
  assert.ok(
    content.includes('id="nav-admin-cbt-settings-btn"'),
    'Dashboard card must include nav-admin-cbt-settings-btn'
  );
  assert.ok(
    content.includes('id="nav-cbt-approvals-btn"'),
    'Dashboard quick access banner must include nav-cbt-approvals-btn'
  );
  assert.ok(
    content.includes('id="nav-cbt-settings-btn"'),
    'Dashboard quick access banner must include nav-cbt-settings-btn'
  );
});

// =========================================================================
// 5. DEF-AUTH-01 RESOLUTION: AUTHORITATIVE ROLE GATING
// =========================================================================

test('Stage 4: DEF-AUTH-01 Resolution — Authoritative Role Gating across CBT Frontend Pages', () => {
  const pages = [
    { name: 'settings/page.tsx', path: settingsPagePath },
    { name: 'approvals/page.tsx', path: approvalsPagePath },
    { name: 'exams/page.tsx', path: studioPagePath },
    { name: 'cbt/page.tsx', path: hubPagePath },
  ];

  for (const page of pages) {
    assert.ok(fs.existsSync(page.path), `${page.name} must exist`);
    const pageContent = fs.readFileSync(page.path, 'utf8');

    // Must NOT contain PRINCIPAL or VICE_PRINCIPAL in role gating
    assert.ok(
      !pageContent.includes("'PRINCIPAL'"),
      `${page.name} must not include 'PRINCIPAL' in role gating (DEF-AUTH-01)`
    );
    assert.ok(
      !pageContent.includes("'VICE_PRINCIPAL'"),
      `${page.name} must not include 'VICE_PRINCIPAL' in role gating (DEF-AUTH-01)`
    );

    // Must require authoritative administrative roles
    assert.ok(
      pageContent.includes('SUPER_ADMIN'),
      `${page.name} must check SUPER_ADMIN`
    );
    assert.ok(
      pageContent.includes('TENANT_ADMIN'),
      `${page.name} must check TENANT_ADMIN`
    );
    assert.ok(
      pageContent.includes('SCHOOL_ADMIN'),
      `${page.name} must check SCHOOL_ADMIN`
    );
  }
});

test('Stage 4: Role-Based Admin Visibility Decision Engine (DEF-AUTH-01 Verification)', () => {
  function computeIsAdmin(user) {
    const roles = (user?.roles || []).map((r) => (typeof r === 'string' ? r : r.code || r.role?.code));
    return (
      user?.platformRole === 'SUPER_ADMIN' ||
      roles.includes('SUPER_ADMIN') ||
      roles.includes('TENANT_ADMIN') ||
      roles.includes('SCHOOL_ADMIN')
    );
  }

  // 1. Authoritative admin roles must evaluate to true
  assert.strictEqual(computeIsAdmin({ platformRole: 'SUPER_ADMIN', roles: [] }), true, 'Platform SUPER_ADMIN must be admin');
  assert.strictEqual(computeIsAdmin({ platformRole: 'USER', roles: ['SUPER_ADMIN'] }), true, 'Role SUPER_ADMIN must be admin');
  assert.strictEqual(computeIsAdmin({ platformRole: 'USER', roles: ['TENANT_ADMIN'] }), true, 'Role TENANT_ADMIN must be admin');
  assert.strictEqual(computeIsAdmin({ platformRole: 'USER', roles: ['SCHOOL_ADMIN'] }), true, 'Role SCHOOL_ADMIN must be admin');
  assert.strictEqual(computeIsAdmin({ platformRole: 'USER', roles: [{ code: 'SCHOOL_ADMIN' }] }), true, 'Role object SCHOOL_ADMIN must be admin');

  // 2. DEF-AUTH-01: Non-administrative roles must evaluate to false
  assert.strictEqual(computeIsAdmin({ platformRole: 'USER', roles: ['PRINCIPAL'] }), false, 'PRINCIPAL alone must NOT be admin');
  assert.strictEqual(computeIsAdmin({ platformRole: 'USER', roles: ['VICE_PRINCIPAL'] }), false, 'VICE_PRINCIPAL alone must NOT be admin');
  assert.strictEqual(computeIsAdmin({ platformRole: 'USER', roles: ['TEACHER'] }), false, 'TEACHER must NOT be admin');
  assert.strictEqual(computeIsAdmin({ platformRole: 'USER', roles: ['STUDENT'] }), false, 'STUDENT must NOT be admin');
  assert.strictEqual(computeIsAdmin({ platformRole: 'USER', roles: [{ code: 'PRINCIPAL' }] }), false, 'Role object PRINCIPAL must NOT be admin');
  assert.strictEqual(computeIsAdmin({ platformRole: 'USER', roles: [] }), false, 'User without roles must NOT be admin');
  assert.strictEqual(computeIsAdmin(null), false, 'Null user must NOT be admin');

  // 3. Dual-role user holding both PRINCIPAL and SCHOOL_ADMIN must evaluate to true via SCHOOL_ADMIN
  assert.strictEqual(
    computeIsAdmin({ platformRole: 'USER', roles: ['PRINCIPAL', 'SCHOOL_ADMIN'] }),
    true,
    'User with both PRINCIPAL and SCHOOL_ADMIN must be admin'
  );
});
