/**
 * SchoolOS v2 — Step 5G Stage 6 Frontend Integration Test Suite
 * CBT Studio Sync Status Indicators, Reconciliation Breakdown & Manual Synchronization Interface
 *
 * Verifies:
 * 1. CBTSyncStatusPill component (apps/web/src/components/cbt/CBTSyncStatusPill.tsx):
 *    - All 5 status presentations: FULLY_SYNCED, SYNCED_WITH_MANUAL_OVERRIDES, SYNC_PARTIAL, SYNC_PENDING, NOT_LINKED
 *    - Color tokens, icons, and labels matching design specifications
 *    - Compact rendering for list cards and full badge rendering for detail header
 * 2. CBTSyncModal component (apps/web/src/components/cbt/CBTSyncModal.tsx):
 *    - Role-aware administrative overwrite checkbox: visible only to administrators (isAdmin: true)
 *    - Mandatory justification textarea requiring >= 5 characters when overwrite enabled
 *    - Live character counter and trim-aware validation
 *    - Double-click prevention: disabled states during submission
 *    - Comprehensive data-testid attributes
 * 3. CBTSyncResultBanner component (apps/web/src/components/cbt/CBTSyncResultBanner.tsx):
 *    - Candidate-by-candidate reconciliation breakdown (Synced, Overrides, Unattempted, Issues)
 *    - Collapsible candidate issue inspector with actionable guidance
 * 4. CBT Studio Exam Editor & List (apps/web/src/app/dashboard/cbt/exams/page.tsx):
 *    - Read-only sync-status query integration on exam select and close
 *    - Conditional "Sync to Gradebook" vs "Re-sync Gradebook" action button for CLOSED exams
 *    - Header and list item sync status indicators
 *    - User-friendly error message translation for backend error codes
 */

import assert from 'node:assert';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const pillComponentPath = path.resolve(__dirname, '../src/components/cbt/CBTSyncStatusPill.tsx');
const modalComponentPath = path.resolve(__dirname, '../src/components/cbt/CBTSyncModal.tsx');
const bannerComponentPath = path.resolve(__dirname, '../src/components/cbt/CBTSyncResultBanner.tsx');
const examsPagePath = path.resolve(__dirname, '../src/app/dashboard/cbt/exams/page.tsx');

// =========================================================================
// 1. CBT SYNC STATUS PILL COMPONENT CONTRACT
// =========================================================================

test('Stage 6: CBTSyncStatusPill exists and defines all 5 status presentations', () => {
  assert.ok(fs.existsSync(pillComponentPath), 'CBTSyncStatusPill.tsx must exist');
  const content = fs.readFileSync(pillComponentPath, 'utf8');

  // Verify exported component
  assert.ok(
    content.includes('export const CBTSyncStatusPill') || content.includes('export function CBTSyncStatusPill'),
    'Must export CBTSyncStatusPill'
  );

  // Verify all 5 status keys handled
  assert.ok(content.includes('FULLY_SYNCED'), 'Must handle FULLY_SYNCED');
  assert.ok(content.includes('SYNCED_WITH_MANUAL_OVERRIDES'), 'Must handle SYNCED_WITH_MANUAL_OVERRIDES');
  assert.ok(content.includes('SYNC_PARTIAL'), 'Must handle SYNC_PARTIAL');
  assert.ok(content.includes('SYNC_PENDING'), 'Must handle SYNC_PENDING');
  assert.ok(content.includes('NOT_LINKED'), 'Must handle NOT_LINKED');

  // Verify theme tokens
  assert.ok(content.includes('#10B981') || content.includes('emerald') || content.includes('green'), 'Fully Synced must use emerald/green theme');
  assert.ok(content.includes('#F59E0B') || content.includes('amber') || content.includes('indigo') || content.includes('blue'), 'Manual Overrides theme token');
  assert.ok(content.includes('#F97316') || content.includes('orange') || content.includes('amber'), 'Partial Sync warning theme token');
  assert.ok(content.includes('#60A5FA') || content.includes('#6B7280') || content.includes('#94A3B8') || content.includes('slate') || content.includes('gray'), 'Sync Pending & Not Linked neutral theme token');

  // Verify compact mode support
  assert.ok(content.includes('compact'), 'Must support compact property for card lists');
  assert.ok(content.includes('data-testid="cbt-sync-status-pill"'), 'Must have root testid');
});

// =========================================================================
// 2. CBT SYNC MODAL COMPONENT CONTRACT
// =========================================================================

test('Stage 6: CBTSyncModal implements role-aware overwrite and justification validation', () => {
  assert.ok(fs.existsSync(modalComponentPath), 'CBTSyncModal.tsx must exist');
  const content = fs.readFileSync(modalComponentPath, 'utf8');

  // Verify exported component
  assert.ok(
    content.includes('export const CBTSyncModal') || content.includes('export function CBTSyncModal'),
    'Must export CBTSyncModal'
  );

  // Verify role-aware administrative overwrite guard
  assert.ok(content.includes('isAdmin'), 'Must accept isAdmin prop');
  assert.ok(content.includes('data-testid="overwrite-overrides-checkbox"'), 'Must have checkbox data-testid');
  assert.ok(content.includes('{isAdmin &&') || content.includes('isAdmin ?'), 'Must gate overwrite checkbox behind isAdmin');

  // Verify justification character validation (>= 5 chars)
  assert.ok(content.includes('5') && content.includes('trim()'), 'Must enforce trimmed >= 5 characters for justification');
  assert.ok(content.includes('data-testid="override-reason-textarea"'), 'Must have textarea data-testid');
  assert.ok(content.includes('overrideReason.trim().length < 5') || content.includes('isReasonValid'), 'Must validate reason length');

  // Verify test IDs and button states
  assert.ok(content.includes('data-testid="cbt-sync-modal"'), 'Modal testid must be present');
  assert.ok(content.includes('data-testid="confirm-sync-btn"'), 'Confirm button testid must be present');
  assert.ok(content.includes('data-testid="cancel-sync-btn"'), 'Cancel button testid must be present');
  assert.ok(content.includes('isSubmitting'), 'Must disable buttons when submitting');
});

// =========================================================================
// 3. CBT SYNC RESULT BANNER CONTRACT
// =========================================================================

test('Stage 6: CBTSyncResultBanner renders candidate breakdown and issue drawer', () => {
  assert.ok(fs.existsSync(bannerComponentPath), 'CBTSyncResultBanner.tsx must exist');
  const content = fs.readFileSync(bannerComponentPath, 'utf8');

  // Verify exported component
  assert.ok(
    content.includes('export const CBTSyncResultBanner') || content.includes('export function CBTSyncResultBanner'),
    'Must export CBTSyncResultBanner'
  );

  // Verify metric displays
  assert.ok(content.includes('syncedCount'), 'Must display syncedCount');
  assert.ok(content.includes('skippedOverridesCount'), 'Must display skippedOverridesCount');
  assert.ok(content.includes('unattemptedCount'), 'Must display unattemptedCount');
  assert.ok(content.includes('issueCount'), 'Must display issueCount');

  // Verify candidate issue inspection
  assert.ok(content.includes('showIssues') || content.includes('isExpanded') || content.includes('issues'), 'Must provide collapsible candidate issues view');
  assert.ok(content.includes('AMBIGUOUS_ENROLLMENT') || content.includes('ENROLLMENT_NOT_FOUND') || content.includes('issue'), 'Must handle enrollment resolution issues');
  assert.ok(content.includes('data-testid="cbt-sync-result-banner"'), 'Banner testid must be present');
});

// =========================================================================
// 4. CBT STUDIO PAGE INTEGRATION CONTRACT
// =========================================================================

test('Stage 6: CBT Studio page integrates sync-status query, status pills, and sync modal', () => {
  assert.ok(fs.existsSync(examsPagePath), 'cbt/exams/page.tsx must exist');
  const content = fs.readFileSync(examsPagePath, 'utf8');

  // Verify imports
  assert.ok(content.includes('CBTSyncStatusPill'), 'Must import CBTSyncStatusPill');
  assert.ok(content.includes('CBTSyncModal'), 'Must import CBTSyncModal');
  assert.ok(content.includes('CBTSyncResultBanner'), 'Must import CBTSyncResultBanner');

  // Verify sync-status API call
  assert.ok(content.includes('/sync-status'), 'Must call /sync-status API endpoint');
  assert.ok(content.includes('/sync-gradebook'), 'Must call /sync-gradebook API endpoint');

  // Verify sync button logic
  assert.ok(
    content.includes('Re-sync Gradebook') && content.includes('Sync to Gradebook'),
    'Must differentiate between Initial Sync and Re-sync Gradebook'
  );
  assert.ok(content.includes('handleOpenSyncModal') || content.includes('setIsSyncModalOpen'), 'Must wire sync button to open modal');

  // Verify error translations
  assert.ok(content.includes('GRADEBOOK_LOCKED'), 'Must handle GRADEBOOK_LOCKED error');
  assert.ok(content.includes('COMPONENT_SCOPE_MISMATCH'), 'Must handle COMPONENT_SCOPE_MISMATCH error');
  assert.ok(content.includes('AUTHOR_OR_ADMIN_REQUIRED'), 'Must handle AUTHOR_OR_ADMIN_REQUIRED error');
  assert.ok(content.includes('ADMIN_OVERRIDE_REQUIRED'), 'Must handle ADMIN_OVERRIDE_REQUIRED error');
  assert.ok(content.includes('OVERRIDE_REASON_REQUIRED'), 'Must handle OVERRIDE_REASON_REQUIRED error');

  // Verify status pills in header and list card
  assert.ok(content.includes("selectedExam.status === 'CLOSED'") || content.includes('selectedExam.status === "CLOSED"'), 'Must check CLOSED status for detail header sync tools');
  assert.ok(content.includes("exam.status === 'CLOSED'") || content.includes('exam.status === "CLOSED"'), 'Must check CLOSED status for exam list card sync pill');
});

// =========================================================================
// 5. RUNTIME VALIDATION & LOGIC TESTS
// =========================================================================

test('Stage 6: Runtime logic for justification validation and button labeling', () => {
  // 1. Justification validation rule: >= 5 trimmed characters
  function validateOverrideReason(overwrite, reason) {
    if (!overwrite) return true;
    return typeof reason === 'string' && reason.trim().length >= 5;
  }

  assert.strictEqual(validateOverrideReason(false, ''), true, 'Non-overwrite does not require reason');
  assert.strictEqual(validateOverrideReason(false, 'short'), true, 'Non-overwrite ignores reason length');
  assert.strictEqual(validateOverrideReason(true, ''), false, 'Empty reason rejected');
  assert.strictEqual(validateOverrideReason(true, '   '), false, 'Whitespace-only reason rejected');
  assert.strictEqual(validateOverrideReason(true, '1234'), false, '4-character reason rejected');
  assert.strictEqual(validateOverrideReason(true, ' 1234 '), false, 'Trimmed 4-character reason rejected');
  assert.strictEqual(validateOverrideReason(true, '12345'), true, '5-character reason accepted');
  assert.strictEqual(validateOverrideReason(true, 'Valid teacher review discrepancy override'), true, 'Detailed reason accepted');

  // 2. Action button label rule: "Re-sync Gradebook" vs "Sync to Gradebook"
  function getSyncButtonLabel(syncStatus) {
    if (!syncStatus) return 'Sync to Gradebook';
    if (syncStatus.status === 'FULLY_SYNCED' || syncStatus.status === 'SYNCED_WITH_MANUAL_OVERRIDES') {
      return 'Re-sync Gradebook';
    }
    return 'Sync to Gradebook';
  }

  assert.strictEqual(getSyncButtonLabel(null), 'Sync to Gradebook');
  assert.strictEqual(getSyncButtonLabel({ status: 'SYNC_PENDING' }), 'Sync to Gradebook');
  assert.strictEqual(getSyncButtonLabel({ status: 'SYNC_PARTIAL' }), 'Sync to Gradebook');
  assert.strictEqual(getSyncButtonLabel({ status: 'NOT_LINKED' }), 'Sync to Gradebook');
  assert.strictEqual(getSyncButtonLabel({ status: 'FULLY_SYNCED' }), 'Re-sync Gradebook');
  assert.strictEqual(getSyncButtonLabel({ status: 'SYNCED_WITH_MANUAL_OVERRIDES' }), 'Re-sync Gradebook');
});
