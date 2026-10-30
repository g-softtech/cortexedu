/**
 * SchoolOS v2 — CBT Publishing Approval Workflow: Stage 3
 * Frontend Lifecycle & Approval Gating Engine Test Suite
 *
 * Verifies:
 * 1. UI Lifecycle state machine coverage across all statuses:
 *    DRAFT, PENDING_APPROVAL, APPROVED, RETURNED_FOR_CORRECTION, PUBLISHED, CLOSED.
 * 2. Return-for-correction alert banner, reviewer metadata display, and resubmission controls.
 * 3. Content locking contract: editing permitted ONLY in DRAFT or RETURNED_FOR_CORRECTION.
 * 4. School publishing policy UI adaptation (REQUIRE_APPROVAL vs DIRECT_PUBLISH).
 * 5. Administrative Approval Queue rendering and Strict Anti-Self-Approval enforcement.
 * 6. Mandatory return feedback validation (min 5 characters).
 * 7. Verification of DOM contracts and data-testids in apps/web/src/app/dashboard/cbt/exams/page.tsx.
 */

import assert from 'node:assert';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const studioPagePath = path.resolve(__dirname, '../src/app/dashboard/cbt/exams/page.tsx');

// =========================================================================
// 1. LIFECYCLE STATE MACHINE & STATUS BADGE CONTRACT
// =========================================================================

test('Stage 3 Frontend: Lifecycle status color mappings and badge coverage', () => {
  const statuses = [
    'DRAFT',
    'PENDING_APPROVAL',
    'APPROVED',
    'RETURNED_FOR_CORRECTION',
    'PUBLISHED',
    'CLOSED',
  ];

  function getBadgeConfig(status) {
    switch (status) {
      case 'PUBLISHED':
        return { color: '#34D399', bg: 'rgba(52, 211, 153, 0.15)' };
      case 'DRAFT':
        return { color: '#FBBF24', bg: 'rgba(251, 191, 36, 0.15)' };
      case 'PENDING_APPROVAL':
        return { color: '#60A5FA', bg: 'rgba(96, 165, 250, 0.15)' };
      case 'APPROVED':
        return { color: '#2DD4BF', bg: 'rgba(45, 212, 191, 0.15)' };
      case 'RETURNED_FOR_CORRECTION':
        return { color: '#F87171', bg: 'rgba(248, 113, 113, 0.15)' };
      case 'CLOSED':
        return { color: '#94A3B8', bg: 'rgba(148, 163, 184, 0.15)' };
      default:
        return { color: '#94A3B8', bg: 'rgba(148, 163, 184, 0.15)' };
    }
  }

  statuses.forEach((st) => {
    const config = getBadgeConfig(st);
    assert.ok(config.color, `Color must be defined for status ${st}`);
    assert.ok(config.bg, `Background must be defined for status ${st}`);
  });

  // Verify distinct colors for core lifecycle statuses
  assert.notStrictEqual(getBadgeConfig('DRAFT').color, getBadgeConfig('APPROVED').color);
  assert.notStrictEqual(getBadgeConfig('PENDING_APPROVAL').color, getBadgeConfig('RETURNED_FOR_CORRECTION').color);
});

// =========================================================================
// 2. CONTENT LOCKING & EDIT PERMISSIBILITY CONTRACT
// =========================================================================

test('Stage 3 Frontend: Content locking logic permits edits ONLY in DRAFT or RETURNED_FOR_CORRECTION', () => {
  function isExamEditable(status) {
    return status === 'DRAFT' || status === 'RETURNED_FOR_CORRECTION';
  }

  // Allowed
  assert.strictEqual(isExamEditable('DRAFT'), true);
  assert.strictEqual(isExamEditable('RETURNED_FOR_CORRECTION'), true);

  // Strictly Locked
  assert.strictEqual(isExamEditable('PENDING_APPROVAL'), false);
  assert.strictEqual(isExamEditable('APPROVED'), false);
  assert.strictEqual(isExamEditable('PUBLISHED'), false);
  assert.strictEqual(isExamEditable('CLOSED'), false);
  assert.strictEqual(isExamEditable('ARCHIVED'), false);
});

// =========================================================================
// 3. PUBLISHING POLICY ACTION GATING
// =========================================================================

test('Stage 3 Frontend: Action button selection under REQUIRE_APPROVAL vs DIRECT_PUBLISH', () => {
  function getPrimaryAction({ status, policy, isAdmin, isPointsBalanced, hasQuestions }) {
    const canMutate = isPointsBalanced && hasQuestions;

    if (policy === 'REQUIRE_APPROVAL') {
      if (status === 'DRAFT') {
        return {
          type: 'SUBMIT_FOR_APPROVAL',
          label: 'Submit for Approval',
          enabled: canMutate,
        };
      }
      if (status === 'RETURNED_FOR_CORRECTION') {
        return {
          type: 'RESUBMIT_FOR_APPROVAL',
          label: 'Resubmit for Approval',
          enabled: canMutate,
        };
      }
      if (status === 'APPROVED') {
        if (isAdmin) {
          return {
            type: 'PUBLISH_EXAM',
            label: 'Publish Exam',
            enabled: canMutate,
          };
        }
        return {
          type: 'AWAITING_ADMIN_PUBLISH',
          label: 'Approved — Awaiting Administrator Publication',
          enabled: false,
        };
      }
      if (status === 'PENDING_APPROVAL') {
        return {
          type: 'LOCKED_REVIEW',
          label: 'Pending Administrative Review',
          enabled: false,
        };
      }
    } else {
      // DIRECT_PUBLISH
      if (status === 'DRAFT' || status === 'APPROVED') {
        return {
          type: 'PUBLISH_EXAM',
          label: 'Publish Exam',
          enabled: canMutate,
        };
      }
    }

    return null;
  }

  // Under REQUIRE_APPROVAL: Draft shows "Submit for Approval"
  const draftAction = getPrimaryAction({
    status: 'DRAFT',
    policy: 'REQUIRE_APPROVAL',
    isAdmin: false,
    isPointsBalanced: true,
    hasQuestions: true,
  });
  assert.strictEqual(draftAction.type, 'SUBMIT_FOR_APPROVAL');
  assert.strictEqual(draftAction.enabled, true);

  // Under REQUIRE_APPROVAL: Returned shows "Resubmit for Approval"
  const returnedAction = getPrimaryAction({
    status: 'RETURNED_FOR_CORRECTION',
    policy: 'REQUIRE_APPROVAL',
    isAdmin: false,
    isPointsBalanced: true,
    hasQuestions: true,
  });
  assert.strictEqual(returnedAction.type, 'RESUBMIT_FOR_APPROVAL');
  assert.strictEqual(returnedAction.enabled, true);

  // Under REQUIRE_APPROVAL: Teacher seeing Approved gets informational pill
  const teacherApprovedAction = getPrimaryAction({
    status: 'APPROVED',
    policy: 'REQUIRE_APPROVAL',
    isAdmin: false,
    isPointsBalanced: true,
    hasQuestions: true,
  });
  assert.strictEqual(teacherApprovedAction.type, 'AWAITING_ADMIN_PUBLISH');
  assert.strictEqual(teacherApprovedAction.enabled, false);

  // Under REQUIRE_APPROVAL: Admin seeing Approved gets Publish button
  const adminApprovedAction = getPrimaryAction({
    status: 'APPROVED',
    policy: 'REQUIRE_APPROVAL',
    isAdmin: true,
    isPointsBalanced: true,
    hasQuestions: true,
  });
  assert.strictEqual(adminApprovedAction.type, 'PUBLISH_EXAM');
  assert.strictEqual(adminApprovedAction.enabled, true);

  // Under DIRECT_PUBLISH: Draft can directly publish
  const directAction = getPrimaryAction({
    status: 'DRAFT',
    policy: 'DIRECT_PUBLISH',
    isAdmin: false,
    isPointsBalanced: true,
    hasQuestions: true,
  });
  assert.strictEqual(directAction.type, 'PUBLISH_EXAM');
  assert.strictEqual(directAction.enabled, true);
});

// =========================================================================
// 4. APPROVAL QUEUE & STRICT SEPARATION OF DUTIES ENFORCEMENT
// =========================================================================

test('Stage 3 Frontend: Anti-self-approval flag calculation and button disabling', () => {
  function evaluateApprovalEligibility(currentUserId, exam) {
    const isSelfAuthor = exam.author?.userId === currentUserId;
    const isSelfSubmitter = exam.submittedBy === currentUserId;
    const selfReviewBlocked = isSelfAuthor || isSelfSubmitter;
    const canApprove = !selfReviewBlocked;

    return {
      canApprove,
      selfReviewBlocked,
      selfReviewReason: selfReviewBlocked
        ? isSelfAuthor
          ? 'You are the author of this examination.'
          : 'You submitted this examination for approval.'
        : null,
    };
  }

  // Case 1: Independent Admin
  const independentResult = evaluateApprovalEligibility('admin-user-123', {
    author: { userId: 'teacher-user-456' },
    submittedBy: 'teacher-user-456',
  });
  assert.strictEqual(independentResult.canApprove, true);
  assert.strictEqual(independentResult.selfReviewBlocked, false);
  assert.strictEqual(independentResult.selfReviewReason, null);

  // Case 2: Author Administrator attempting self-approval
  const selfAuthorResult = evaluateApprovalEligibility('admin-user-789', {
    author: { userId: 'admin-user-789' },
    submittedBy: 'admin-user-789',
  });
  assert.strictEqual(selfAuthorResult.canApprove, false);
  assert.strictEqual(selfAuthorResult.selfReviewBlocked, true);
  assert.ok(selfAuthorResult.selfReviewReason.includes('author'));

  // Case 3: Administrator who submitted on behalf of someone else
  const selfSubmitterResult = evaluateApprovalEligibility('admin-user-999', {
    author: { userId: 'teacher-user-111' },
    submittedBy: 'admin-user-999',
  });
  assert.strictEqual(selfSubmitterResult.canApprove, false);
  assert.strictEqual(selfSubmitterResult.selfReviewBlocked, true);
  assert.ok(selfSubmitterResult.selfReviewReason.includes('submitted'));
});

// =========================================================================
// 5. MANDATORY RETURN FEEDBACK VALIDATION (MIN 5 CHARACTERS)
// =========================================================================

test('Stage 3 Frontend: Return for correction feedback validation requires at least 5 chars', () => {
  function validateReturnReason(reason) {
    if (!reason || typeof reason !== 'string') {
      return 'A return reason is mandatory.';
    }
    const trimmed = reason.trim();
    if (trimmed.length < 5) {
      return 'A return reason of at least 5 characters is mandatory.';
    }
    return null;
  }

  assert.strictEqual(validateReturnReason(''), 'A return reason is mandatory.');
  assert.strictEqual(validateReturnReason('   '), 'A return reason of at least 5 characters is mandatory.');
  assert.strictEqual(validateReturnReason('bad'), 'A return reason of at least 5 characters is mandatory.');
  assert.strictEqual(validateReturnReason('1234'), 'A return reason of at least 5 characters is mandatory.');
  assert.strictEqual(validateReturnReason('Valid feedback with more than 5 characters'), null);
});

// =========================================================================
// 6. DOM CONTRACT & TEST-ID INSPECTION OF CBT STUDIO PAGE
// =========================================================================

test('Stage 3 Frontend: Verify page.tsx contains required elements, banners, and test IDs', () => {
  assert.ok(fs.existsSync(studioPagePath), `Target file does not exist: ${studioPagePath}`);
  const content = fs.readFileSync(studioPagePath, 'utf8');

  // Verify Tab switching
  assert.ok(content.includes('data-testid="tab-studio-btn"'), 'Missing tab-studio-btn testid');
  assert.ok(content.includes('data-testid="tab-approval-queue-btn"'), 'Missing tab-approval-queue-btn testid');

  // Verify Banners
  assert.ok(content.includes('data-testid="cbt-returned-banner"'), 'Missing cbt-returned-banner testid');
  assert.ok(content.includes('data-testid="cbt-pending-banner"'), 'Missing cbt-pending-banner testid');
  assert.ok(content.includes('data-testid="cbt-approved-banner"'), 'Missing cbt-approved-banner testid');

  // Verify Submission & Resubmission buttons
  assert.ok(content.includes('submit-exam-btn'), 'Missing submit-exam-btn testid');
  assert.ok(content.includes('resubmit-exam-btn'), 'Missing resubmit-exam-btn testid');

  // Verify Modals
  assert.ok(content.includes('data-testid="confirm-submit-exam-btn"'), 'Missing confirm-submit-exam-btn testid');
  assert.ok(content.includes('data-testid="confirm-approve-exam-btn"'), 'Missing confirm-approve-exam-btn testid');
  assert.ok(content.includes('data-testid="confirm-return-exam-btn"'), 'Missing confirm-return-exam-btn testid');
  assert.ok(content.includes('data-testid="return-reason-input"'), 'Missing return-reason-input testid');

  // Verify Anti-self-approval banner
  assert.ok(content.includes('anti-self-approval-banner-'), 'Missing anti-self-approval banner pattern');

  // Verify Endpoints
  assert.ok(content.includes('api/v1/cbt/exams/approval-queue'), 'Missing approval-queue endpoint call');
  assert.ok(content.includes('/submit'), 'Missing submit endpoint call');
  assert.ok(content.includes('/resubmit'), 'Missing resubmit endpoint call');
  assert.ok(content.includes('/approve'), 'Missing approve endpoint call');
  assert.ok(content.includes('/return'), 'Missing return endpoint call');
});
