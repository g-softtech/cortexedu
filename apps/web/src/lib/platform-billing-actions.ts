const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type SuspenseResolutionActionType = 'refund' | 'reallocate' | 'credit';

export interface BuildSuspenseResolutionParams {
  suspenseId: string;
  targetSchoolId: string;
  actionType: SuspenseResolutionActionType;
  amountInput: string | number;
  maxAvailableAmount?: number;
  refundReference?: string;
  targetAssessmentId?: string;
  clientReference?: string;
  creditReference?: string;
  reasonNotes?: string;
}

export interface BuiltApiRequest<TBody = Record<string, unknown>> {
  url: string;
  body: TBody;
}

/**
 * Validates Suspense Resolution modal inputs against backend DTO constraints
 * before any HTTP request is issued.
 */
export function buildSuspenseResolutionRequest(
  params: BuildSuspenseResolutionParams
): BuiltApiRequest {
  const schoolId = (params.targetSchoolId || '').trim();
  if (!schoolId) {
    throw new Error('Target schoolId is required to resolve a suspense entry.');
  }

  const suspenseId = (params.suspenseId || '').trim();
  if (!suspenseId) {
    throw new Error('Suspense entry ID is required.');
  }

  const parsedAmount =
    typeof params.amountInput === 'number'
      ? params.amountInput
      : Number(String(params.amountInput ?? '').trim());
  if (!Number.isFinite(parsedAmount) || parsedAmount < 0.01) {
    throw new Error('Resolution amount must be at least ₦0.01.');
  }

  const roundedAmount = Math.round(parsedAmount * 100) / 100;
  if (
    params.maxAvailableAmount !== undefined &&
    Number.isFinite(params.maxAvailableAmount) &&
    roundedAmount > Number(params.maxAvailableAmount)
  ) {
    throw new Error(
      `Resolution amount cannot exceed available suspense balance (₦${Number(params.maxAvailableAmount).toFixed(2)}).`
    );
  }

  const reasonNotes = params.reasonNotes?.trim() || undefined;
  const qs = `?schoolId=${encodeURIComponent(schoolId)}`;

  if (params.actionType === 'refund') {
    const refundReference = (params.refundReference || '').trim();
    if (!refundReference) {
      throw new Error('Refund reference is required.');
    }
    return {
      url: `/api/v1/finance/platform-billing/suspense/${suspenseId}/refund${qs}`,
      body: {
        resolutionType: 'REFUND',
        refundAmount: roundedAmount,
        refundReference,
        ...(reasonNotes ? { reasonNotes } : {}),
      },
    };
  }

  if (params.actionType === 'reallocate') {
    const targetAssessmentId = (params.targetAssessmentId || '').trim();
    if (!UUID_PATTERN.test(targetAssessmentId)) {
      throw new Error('Valid target assessment UUID is required for reallocation.');
    }
    const clientReference = (params.clientReference || '').trim();
    if (!clientReference) {
      throw new Error('Allocation client reference is required for reallocation.');
    }
    return {
      url: `/api/v1/finance/platform-billing/suspense/${suspenseId}/reallocate${qs}`,
      body: {
        resolutionType: 'REALLOCATE_ASSESSMENT',
        targetAssessmentId,
        reallocateAmount: roundedAmount,
        clientReference,
        ...(reasonNotes ? { reasonNotes } : {}),
      },
    };
  }

  const creditReference = (params.creditReference || '').trim();
  if (!creditReference) {
    throw new Error('Credit reference is required to apply credit balance.');
  }
  return {
    url: `/api/v1/finance/platform-billing/suspense/${suspenseId}/credit${qs}`,
    body: {
      resolutionType: 'CREDIT_BALANCE',
      creditAmount: roundedAmount,
      creditReference,
      ...(reasonNotes ? { reasonNotes } : {}),
    },
  };
}

export interface BuildManualRemittanceActionParams {
  claimId: string;
  targetSchoolId: string;
  isReject: boolean;
  verificationEvidence?: string;
  targetAssessmentId?: string;
  notes?: string;
  rejectionReason?: string;
}

/**
 * Validates Manual Remittance Verify/Reject modal inputs against backend DTO constraints
 * (`VerifyManualRemittanceClaimDto` / `RejectManualRemittanceClaimDto`).
 */
export function buildManualRemittanceActionRequest(
  params: BuildManualRemittanceActionParams
): BuiltApiRequest {
  const schoolId = (params.targetSchoolId || '').trim();
  if (!schoolId) {
    throw new Error('Target schoolId is required to process manual remittance claims.');
  }

  const claimId = (params.claimId || '').trim();
  if (!claimId) {
    throw new Error('Manual remittance claim ID is required.');
  }

  const qs = `?schoolId=${encodeURIComponent(schoolId)}`;

  if (params.isReject) {
    const rejectionReason = (params.rejectionReason || '').trim();
    if (!rejectionReason) {
      throw new Error('Rejection reason is required when rejecting a remittance claim.');
    }
    return {
      url: `/api/v1/finance/platform-billing/manual-remittance/${claimId}/reject${qs}`,
      body: { rejectionReason },
    };
  }

  const verificationEvidence = (params.verificationEvidence || '').trim();
  if (!verificationEvidence) {
    throw new Error('Bank statement verification evidence is required.');
  }

  const targetAssessmentId = (params.targetAssessmentId || '').trim();
  if (targetAssessmentId && !UUID_PATTERN.test(targetAssessmentId)) {
    throw new Error('Target assessment ID must be a valid UUID.');
  }

  const notes = params.notes?.trim() || undefined;

  return {
    url: `/api/v1/finance/platform-billing/manual-remittance/${claimId}/verify${qs}`,
    body: {
      verificationEvidence,
      ...(targetAssessmentId ? { targetAssessmentId } : {}),
      ...(notes ? { notes } : {}),
    },
  };
}

export interface BuildDisputeResolutionParams {
  disputeId: string;
  targetSchoolId: string;
  decision: 'ACCEPT_LIABILITY_RESTORED' | 'REJECT_MAINTAIN_RECOVERY';
  resolutionNotes: string;
}

/**
 * Validates Dispute Adjudication modal inputs against `ResolveDisputeDto`.
 */
export function buildDisputeResolutionRequest(
  params: BuildDisputeResolutionParams
): BuiltApiRequest {
  const schoolId = (params.targetSchoolId || '').trim();
  if (!schoolId) {
    throw new Error('Target schoolId is required to adjudicate a dispute.');
  }

  const disputeId = (params.disputeId || '').trim();
  if (!disputeId) {
    throw new Error('Dispute ID is required.');
  }

  const resolutionNotes = (params.resolutionNotes || '').trim();
  if (!resolutionNotes) {
    throw new Error('Adjudication resolution notes are required.');
  }

  return {
    url: `/api/v1/finance/platform-billing/disputes/${disputeId}/resolve?schoolId=${encodeURIComponent(schoolId)}`,
    body: {
      decision: params.decision,
      resolutionNotes,
    },
  };
}
