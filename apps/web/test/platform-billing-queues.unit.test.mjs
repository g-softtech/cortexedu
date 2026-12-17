import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildSuspenseResolutionRequest,
  buildManualRemittanceActionRequest,
  buildDisputeResolutionRequest,
} from '../src/lib/platform-billing-actions.ts';

const webRoot = path.resolve(import.meta.dirname, '..');

test('PlatformBillingPortalPage uses dedicated PII-free /platform/* queue endpoints, explicit schoolId, and omits depositorName', () => {
  const src = fs.readFileSync(path.join(webRoot, 'src/app/dashboard/finance/platform-billing/page.tsx'), 'utf8');

  for (const endpoint of [
    '/api/v1/finance/platform-billing/platform/overview',
    '/api/v1/finance/platform-billing/platform/schools',
    '/api/v1/finance/platform-billing/platform/allocations',
    '/api/v1/finance/platform-billing/platform/suspense',
    '/api/v1/finance/platform-billing/platform/suspense/summary',
    '/api/v1/finance/platform-billing/platform/disputes',
    '/api/v1/finance/platform-billing/platform/manual-remittance',
  ]) {
    assert.ok(src.includes(endpoint), `Missing dedicated platform endpoint ${endpoint}`);
  }

  assert.ok(src.includes('selectedSuspense.schoolId || schoolId'), 'Suspense resolution must supply schoolId');
  assert.ok(src.includes('selectedDispute.schoolId || schoolId'), 'Dispute resolution must supply schoolId');
  assert.ok(src.includes('selectedRemittance.schoolId || schoolId'), 'Manual remittance verification/rejection must supply schoolId');
  assert.ok(src.includes('buildSuspenseResolutionRequest('), 'Suspense handler must validate and build DTO payload via helper');
  assert.ok(src.includes('buildManualRemittanceActionRequest('), 'Remittance handler must validate and build DTO payload via helper');
  assert.ok(src.includes('buildDisputeResolutionRequest('), 'Dispute handler must validate and build DTO payload via helper');

  assert.ok(!src.includes('bankStatementCreditReference'), 'Legacy invalid DTO field bankStatementCreditReference must not appear in platform-billing page');
  assert.ok(!src.includes('depositorName'), 'Platform-wide billing queue must not display or reference depositorName');
});

test('Manual remittance action builder produces exact VerifyManualRemittanceClaimDto / RejectManualRemittanceClaimDto and rejects incomplete input', () => {
  const assessmentUuid = '11111111-2222-4333-8444-555555555555';

  const verifyReq = buildManualRemittanceActionRequest({
    claimId: 'clm-1',
    targetSchoolId: 'sch-1',
    isReject: false,
    verificationEvidence: '  CBN-CR-2026-001  ',
    targetAssessmentId: ` ${assessmentUuid} `,
    notes: ' Verified against CBN statement ',
  });
  assert.equal(verifyReq.url, '/api/v1/finance/platform-billing/manual-remittance/clm-1/verify?schoolId=sch-1');
  assert.deepEqual(verifyReq.body, {
    verificationEvidence: 'CBN-CR-2026-001',
    targetAssessmentId: assessmentUuid,
    notes: 'Verified against CBN statement',
  });
  assert.equal('bankStatementCreditReference' in verifyReq.body, false);

  const rejectReq = buildManualRemittanceActionRequest({
    claimId: 'clm-2',
    targetSchoolId: 'sch 2',
    isReject: true,
    rejectionReason: ' Duplicate bank teller ',
  });
  assert.equal(rejectReq.url, '/api/v1/finance/platform-billing/manual-remittance/clm-2/reject?schoolId=sch%202');
  assert.deepEqual(rejectReq.body, { rejectionReason: 'Duplicate bank teller' });

  // Reject incomplete/invalid inputs before HTTP call
  assert.throws(() => buildManualRemittanceActionRequest({ claimId: 'clm-1', targetSchoolId: '   ', isReject: false, verificationEvidence: 'REF' }), /schoolId/i);
  assert.throws(() => buildManualRemittanceActionRequest({ claimId: 'clm-1', targetSchoolId: 'sch-1', isReject: false, verificationEvidence: '   ' }), /verification evidence/i);
  assert.throws(() => buildManualRemittanceActionRequest({ claimId: 'clm-1', targetSchoolId: 'sch-1', isReject: false, verificationEvidence: 'REF', targetAssessmentId: 'not-a-uuid' }), /UUID/i);
  assert.throws(() => buildManualRemittanceActionRequest({ claimId: 'clm-1', targetSchoolId: 'sch-1', isReject: true, rejectionReason: '' }), /Rejection reason/i);
});

test('Suspense resolution builder matches Refund, Reallocate, and Credit DTOs and rejects incomplete/invalid inputs', () => {
  const assessmentUuid = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

  const refundReq = buildSuspenseResolutionRequest({
    suspenseId: 'susp-1',
    targetSchoolId: 'sch-1',
    actionType: 'refund',
    amountInput: '150.5',
    maxAvailableAmount: 200,
    refundReference: ' REF-PAYER-99 ',
    reasonNotes: ' Overpayment refunded ',
  });
  assert.equal(refundReq.url, '/api/v1/finance/platform-billing/suspense/susp-1/refund?schoolId=sch-1');
  assert.deepEqual(refundReq.body, {
    resolutionType: 'REFUND',
    refundAmount: 150.5,
    refundReference: 'REF-PAYER-99',
    reasonNotes: 'Overpayment refunded',
  });

  const reallocReq = buildSuspenseResolutionRequest({
    suspenseId: 'susp-2',
    targetSchoolId: 'sch-1',
    actionType: 'reallocate',
    amountInput: 200,
    maxAvailableAmount: 200,
    targetAssessmentId: assessmentUuid,
    clientReference: ' CLI-REALLOC-01 ',
    reasonNotes: ' Applied to sibling term assessment ',
  });
  assert.equal(reallocReq.url, '/api/v1/finance/platform-billing/suspense/susp-2/reallocate?schoolId=sch-1');
  assert.deepEqual(reallocReq.body, {
    resolutionType: 'REALLOCATE_ASSESSMENT',
    targetAssessmentId: assessmentUuid,
    reallocateAmount: 200,
    clientReference: 'CLI-REALLOC-01',
    reasonNotes: 'Applied to sibling term assessment',
  });

  const creditReq = buildSuspenseResolutionRequest({
    suspenseId: 'susp-3',
    targetSchoolId: 'sch-1',
    actionType: 'credit',
    amountInput: '75',
    maxAvailableAmount: 100,
    creditReference: ' CRED-SCH-07 ',
  });
  assert.equal(creditReq.url, '/api/v1/finance/platform-billing/suspense/susp-3/credit?schoolId=sch-1');
  assert.deepEqual(creditReq.body, {
    resolutionType: 'CREDIT_BALANCE',
    creditAmount: 75,
    creditReference: 'CRED-SCH-07',
  });

  // Invalid or incomplete inputs rejected before submission
  assert.throws(() => buildSuspenseResolutionRequest({ suspenseId: 's1', targetSchoolId: '', actionType: 'refund', amountInput: 50, refundReference: 'R' }), /schoolId/i);
  assert.throws(() => buildSuspenseResolutionRequest({ suspenseId: 's1', targetSchoolId: 'sch-1', actionType: 'refund', amountInput: 0, maxAvailableAmount: 100, refundReference: 'R' }), /0\.01/i);
  assert.throws(() => buildSuspenseResolutionRequest({ suspenseId: 's1', targetSchoolId: 'sch-1', actionType: 'refund', amountInput: 250, maxAvailableAmount: 200, refundReference: 'R' }), /exceed/i);
  assert.throws(() => buildSuspenseResolutionRequest({ suspenseId: 's1', targetSchoolId: 'sch-1', actionType: 'refund', amountInput: 50, maxAvailableAmount: 200, refundReference: '  ' }), /Refund reference/i);
  assert.throws(() => buildSuspenseResolutionRequest({ suspenseId: 's1', targetSchoolId: 'sch-1', actionType: 'reallocate', amountInput: 50, maxAvailableAmount: 200, targetAssessmentId: 'bad-id', clientReference: 'CLI' }), /UUID/i);
  assert.throws(() => buildSuspenseResolutionRequest({ suspenseId: 's1', targetSchoolId: 'sch-1', actionType: 'reallocate', amountInput: 50, maxAvailableAmount: 200, targetAssessmentId: assessmentUuid, clientReference: '' }), /client reference/i);
  assert.throws(() => buildSuspenseResolutionRequest({ suspenseId: 's1', targetSchoolId: 'sch-1', actionType: 'credit', amountInput: 50, maxAvailableAmount: 200, creditReference: '   ' }), /Credit reference/i);

  assert.throws(() => buildDisputeResolutionRequest({ disputeId: 'd1', targetSchoolId: 'sch-1', decision: 'ACCEPT_LIABILITY_RESTORED', resolutionNotes: '   ' }), /notes/i);
});

test('PlatformBillingPortalPage Schools Directory displays separate Enrolled and Assessed counts and omits billableChildCount', () => {
  const src = fs.readFileSync(path.join(webRoot, 'src/app/dashboard/finance/platform-billing/page.tsx'), 'utf8');

  assert.ok(!src.includes('billableChildCount'), 'Legacy misleading billableChildCount must not appear in platform-billing page');
  assert.ok(src.includes('sch.enrolledStudentCount'), 'Schools Directory table must render enrolledStudentCount');
  assert.ok(src.includes('sch.assessedChildCount'), 'Schools Directory table must render assessedChildCount');
  assert.ok(src.includes('inspectedSchool.enrolledStudentCount'), 'Inspect School modal must render enrolledStudentCount');
  assert.ok(src.includes('inspectedSchool.assessedChildCount'), 'Inspect School modal must render assessedChildCount');
  assert.ok(src.includes('>Enrolled<'), 'Schools Directory table must include Enrolled column header');
  assert.ok(src.includes('>Assessed<'), 'Schools Directory table must include Assessed column header');
});
