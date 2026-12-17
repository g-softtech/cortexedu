'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { apiFetch } from '@/lib/api-client';
import {
  KeyRound,
  ShieldCheck,
  ShieldAlert,
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Filter,
  Users,
  Lock,
  UserX,
  FileCheck,
  RefreshCw,
  Save,
} from 'lucide-react';
import {
  StudentAccessApprovalPolicy,
  StudentEligibilityMode,
} from '@/types/student-access';

interface ApprovalQueueItem {
  id: string;
  studentId: string;
  studentNumber: string;
  studentName: string;
  className: string;
  guardianName: string;
  guardianEmail: string;
  requestedAt: string;
}

interface AdminStudentAccessGovernanceProps {
  schoolId: string;
  schoolName: string;
}

export function AdminStudentAccessGovernance({
  schoolId,
  schoolName,
}: AdminStudentAccessGovernanceProps) {
  // Policy State
  const [allowGuardianManaged, setAllowGuardianManaged] = useState<boolean>(false);
  const [allowSelfService, setAllowSelfService] = useState<boolean>(false);
  const [approvalPolicy, setApprovalPolicy] = useState<StudentAccessApprovalPolicy>('MANDATORY_ADMIN_APPROVAL');
  const [eligibilityMode, setEligibilityMode] = useState<StudentEligibilityMode>('STAGE_GRADE_FILTER');

  const [isLoadingPolicy, setIsLoadingPolicy] = useState<boolean>(true);
  const [isSavingPolicy, setIsSavingPolicy] = useState<boolean>(false);
  const [policyMessage, setPolicyMessage] = useState<string | null>(null);
  const [policyError, setPolicyError] = useState<string | null>(null);

  const fetchPolicy = useCallback(async () => {
    if (!schoolId) return;
    setIsLoadingPolicy(true);
    setPolicyError(null);
    try {
      const res = await apiFetch<any>(
        `api/v1/portal/admin/student-access/policy?schoolId=${schoolId}`
      );
      if (res.success && res.data) {
        setAllowGuardianManaged(Boolean(res.data.allowGuardianManagedAccess));
        setAllowSelfService(Boolean(res.data.allowStudentSelfServiceAccess));
        if (res.data.approvalPolicy) {
          setApprovalPolicy(res.data.approvalPolicy);
        }
        if (res.data.studentEligibilityMode) {
          setEligibilityMode(res.data.studentEligibilityMode);
        }
      }
    } catch (err: any) {
      setPolicyError(err?.message || 'Failed to load school governance policy');
    } finally {
      setIsLoadingPolicy(false);
    }
  }, [schoolId]);

  useEffect(() => {
    fetchPolicy();
  }, [fetchPolicy]);

  const handleSavePolicy = async () => {
    if (!schoolId) return;
    setIsSavingPolicy(true);
    setPolicyError(null);
    setPolicyMessage(null);
    try {
      const res = await apiFetch<any>(
        `api/v1/portal/admin/student-access/policy?schoolId=${schoolId}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            allowGuardianManagedAccess: allowGuardianManaged,
            allowStudentSelfServiceAccess: allowSelfService,
            approvalPolicy,
            studentEligibilityMode: eligibilityMode,
          }),
        }
      );
      if (res.success) {
        setPolicyMessage('Student access governance policy saved successfully! Changes take effect immediately.');
        if (res.data) {
          setAllowGuardianManaged(Boolean(res.data.allowGuardianManagedAccess));
          setAllowSelfService(Boolean(res.data.allowStudentSelfServiceAccess));
          if (res.data.approvalPolicy) setApprovalPolicy(res.data.approvalPolicy);
          if (res.data.studentEligibilityMode) setEligibilityMode(res.data.studentEligibilityMode);
        }
        setTimeout(() => setPolicyMessage(null), 5000);
      } else {
        setPolicyError(res.message || 'Failed to save governance policy.');
      }
    } catch (err: any) {
      setPolicyError(err?.message || 'Error saving governance policy.');
    } finally {
      setIsSavingPolicy(false);
    }
  };

  // Queue State
  const [queue, setQueue] = useState<ApprovalQueueItem[]>([]);
  const [isLoadingQueue, setIsLoadingQueue] = useState<boolean>(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Deprovisioning Modal State
  const [isDeprovisionOpen, setIsDeprovisionOpen] = useState<boolean>(false);
  const [deprovisionStudentId, setDeprovisionStudentId] = useState<string>('');
  const [deprovisionReason, setDeprovisionReason] = useState<string>('');
  const [isDeprovisioning, setIsDeprovisioning] = useState<boolean>(false);

  const fetchQueue = useCallback(async () => {
    if (!schoolId) return;
    setIsLoadingQueue(true);
    setActionError(null);
    try {
      const res = await apiFetch<ApprovalQueueItem[]>(
        `api/v1/portal/admin/student-access/queue?schoolId=${schoolId}`
      );
      if (res.success && Array.isArray(res.data)) {
        setQueue(res.data);
      }
    } catch (err: any) {
      setActionError(err?.message || 'Failed to load approval queue');
    } finally {
      setIsLoadingQueue(false);
    }
  }, [schoolId]);

  useEffect(() => {
    fetchQueue();
  }, [fetchQueue]);

  // Handle Approve / Decline
  const handleDecision = async (requestId: string, decision: 'APPROVE' | 'DECLINE') => {
    setActionError(null);
    setActionMessage(null);
    try {
      const res = await apiFetch<{ success: boolean; message?: string }>(
        `api/v1/portal/admin/student-access/requests/${requestId}/decision?schoolId=${schoolId}`,
        {
          method: 'POST',
          body: JSON.stringify({ decision }),
        }
      );
      if (res.success) {
        setActionMessage(res.message || `Request successfully ${decision.toLowerCase()}d.`);
        fetchQueue();
      } else {
        setActionError(res.message || `Failed to ${decision.toLowerCase()} request.`);
      }
    } catch (err: any) {
      setActionError(err?.message || `Error processing decision.`);
    }
  };

  // Handle Deprovision
  const handleDeprovision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deprovisionStudentId.trim() || !deprovisionReason.trim()) {
      setActionError('Student ID and institutional reason are required.');
      return;
    }
    setIsDeprovisioning(true);
    setActionError(null);
    setActionMessage(null);
    try {
      const res = await apiFetch<{ success: boolean; message?: string }>(
        `api/v1/portal/admin/student-access/deprovision?schoolId=${schoolId}`,
        {
          method: 'POST',
          body: JSON.stringify({
            studentId: deprovisionStudentId.trim(),
            reason: deprovisionReason.trim(),
          }),
        }
      );
      if (res.success) {
        setActionMessage(res.message || 'Student portal access permanently deprovisioned.');
        setIsDeprovisionOpen(false);
        setDeprovisionStudentId('');
        setDeprovisionReason('');
        fetchQueue();
      } else {
        setActionError(res.message || 'Failed to deprovision account.');
      }
    } catch (err: any) {
      setActionError(err?.message || 'Deprovisioning failed.');
    } finally {
      setIsDeprovisioning(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Policy Governance Section */}
      <section className="glass-panel" style={{ padding: '1.75rem' }}>
        <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <KeyRound className="h-5 w-5 text-purple-600 dark:text-purple-400" />
              <span>Student Access Governance & Authorization Policy</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Configure permitted student activation pathways and institutional approval models for {schoolName}.
            </p>
          </div>
        </div>

        {/* Notices */}
        {policyMessage && (
          <div id="governance-policy-success-alert" className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-xs text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>{policyMessage}</span>
          </div>
        )}

        {policyError && (
          <div id="governance-policy-error-alert" className="mt-4 flex items-center gap-2 rounded-xl bg-rose-50 p-3 text-xs text-rose-800 dark:bg-rose-950/40 dark:text-rose-300 border border-rose-200 dark:border-rose-900">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
            <span>{policyError}</span>
          </div>
        )}

        {actionMessage && (
          <div className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-xs text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>{actionMessage}</span>
          </div>
        )}

        {actionError && (
          <div className="mt-4 flex items-center gap-2 rounded-xl bg-rose-50 p-3 text-xs text-rose-800 dark:bg-rose-950/40 dark:text-rose-300 border border-rose-200 dark:border-rose-900">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
            <span>{actionError}</span>
          </div>
        )}

        <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Pathway A: Guardian-Managed Direct Setup */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 dark:border-slate-800 dark:bg-slate-900/50">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                Guardian-Managed Setup Pathway
              </span>
              <input
                type="checkbox"
                checked={allowGuardianManaged}
                onChange={(e) => setAllowGuardianManaged(e.target.checked)}
                className="h-4 w-4 rounded text-blue-600 focus:ring-blue-500"
              />
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Permits authorized parents to directly provision ward credentials within their Guardian Portal without requiring student email or phone.
            </p>
          </div>

          {/* Pathway B: Independent Slip Activation */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 dark:border-slate-800 dark:bg-slate-900/50">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                Independent Slip Activation Pathway
              </span>
              <input
                type="checkbox"
                checked={allowSelfService}
                onChange={(e) => setAllowSelfService(e.target.checked)}
                className="h-4 w-4 rounded text-purple-600 focus:ring-purple-500"
              />
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Enables issuance of single-use, 48-hour activation slips with 6-digit keyed PINs for independent student activation.
            </p>
          </div>
        </div>

        {/* Approval Model Selection */}
        <div className="mt-6">
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
            Institutional Approval Model
          </label>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label
              className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition ${
                approvalPolicy === 'DIRECT_AUTHORIZATION'
                  ? 'border-blue-500 bg-blue-50/40 dark:border-blue-700 dark:bg-blue-950/20'
                  : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-850'
              }`}
            >
              <input
                type="radio"
                name="approvalPolicy"
                value="DIRECT_AUTHORIZATION"
                checked={approvalPolicy === 'DIRECT_AUTHORIZATION'}
                onChange={() => setApprovalPolicy('DIRECT_AUTHORIZATION')}
                className="mt-0.5 text-blue-600 focus:ring-blue-500"
              />
              <div>
                <span className="text-xs font-semibold text-slate-900 dark:text-white">
                  Direct Authorization (Parent-Driven)
                </span>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Verified legal guardians may activate eligible wards immediately without prior administrator review.
                </p>
              </div>
            </label>

            <label
              className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition ${
                approvalPolicy === 'MANDATORY_ADMIN_APPROVAL'
                  ? 'border-purple-500 bg-purple-50/40 dark:border-purple-700 dark:bg-purple-950/20'
                  : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-850'
              }`}
            >
              <input
                type="radio"
                name="approvalPolicy"
                value="MANDATORY_ADMIN_APPROVAL"
                checked={approvalPolicy === 'MANDATORY_ADMIN_APPROVAL'}
                onChange={() => setApprovalPolicy('MANDATORY_ADMIN_APPROVAL')}
                className="mt-0.5 text-purple-600 focus:ring-purple-500"
              />
              <div>
                <span className="text-xs font-semibold text-slate-900 dark:text-white">
                  Mandatory Administrator Approval
                </span>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  All student access requests must be vetted and authorized in the school approval queue prior to credential creation.
                </p>
              </div>
            </label>
          </div>
        </div>

        {/* Student Eligibility Mode Selection */}
        <div className="mt-6">
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
            Student Eligibility Governance Mode
          </label>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <label
              className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer ${
                eligibilityMode === 'ALL_CURRENT_ENROLLED'
                  ? 'border-emerald-500 bg-emerald-50/40 dark:border-emerald-800 dark:bg-emerald-950/20'
                  : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <input
                type="radio"
                name="eligibilityMode"
                value="ALL_CURRENT_ENROLLED"
                checked={eligibilityMode === 'ALL_CURRENT_ENROLLED'}
                onChange={() => setEligibilityMode('ALL_CURRENT_ENROLLED')}
                className="mt-0.5 text-emerald-600"
              />
              <div>
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  All Current Enrolled
                </span>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Any student with active current enrollment in the school is eligible.
                </p>
              </div>
            </label>

            <label
              className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer ${
                eligibilityMode === 'STAGE_GRADE_FILTER'
                  ? 'border-emerald-500 bg-emerald-50/40 dark:border-emerald-800 dark:bg-emerald-950/20'
                  : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <input
                type="radio"
                name="eligibilityMode"
                value="STAGE_GRADE_FILTER"
                checked={eligibilityMode === 'STAGE_GRADE_FILTER'}
                onChange={() => setEligibilityMode('STAGE_GRADE_FILTER')}
                className="mt-0.5 text-emerald-600"
              />
              <div>
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Stage / Grade Filter
                </span>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Restricts access to specific approved classes (e.g. Primary 5-6, Secondary).
                </p>
              </div>
            </label>

            <label
              className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer ${
                eligibilityMode === 'MANUAL_ADMIN_DESIGNATION'
                  ? 'border-emerald-500 bg-emerald-50/40 dark:border-emerald-800 dark:bg-emerald-950/20'
                  : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <input
                type="radio"
                name="eligibilityMode"
                value="MANUAL_ADMIN_DESIGNATION"
                checked={eligibilityMode === 'MANUAL_ADMIN_DESIGNATION'}
                onChange={() => setEligibilityMode('MANUAL_ADMIN_DESIGNATION')}
                className="mt-0.5 text-emerald-600"
              />
              <div>
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Manual Designation
                </span>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Requires explicit individual administrator designation on file.
                </p>
              </div>
            </label>
          </div>
        </div>

        {/* Policy Save Action Bar */}
        <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {isLoadingPolicy ? (
              <span>Loading saved institutional policy...</span>
            ) : (
              <span>Institutional governance policy saves directly to school configuration.</span>
            )}
          </div>
          <button
            type="button"
            id="save-governance-policy-btn"
            onClick={handleSavePolicy}
            disabled={isSavingPolicy || isLoadingPolicy}
            className="btn-primary"
            style={{ width: 'auto', padding: '0.6rem 1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}
          >
            {isSavingPolicy ? <RefreshCw className="animate-spin" size={15} /> : <Save size={15} />}
            <span>{isSavingPolicy ? 'Saving Governance...' : 'Save Governance Policy'}</span>
          </button>
        </div>

        {/* Deprovision Trigger Action */}
        <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Emergency Institutional Account Termination:
          </span>
          <button
            type="button"
            onClick={() => setIsDeprovisionOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
          >
            <UserX className="h-3.5 w-3.5" />
            <span>Deprovision Student Account</span>
          </button>
        </div>
      </section>

      {/* Approval Queue Section */}
      <section className="glass-panel" style={{ padding: '1.75rem' }}>
        <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-purple-50 text-purple-600 dark:bg-purple-950/50 dark:text-purple-400">
              <Clock className="h-4 w-4" />
            </div>
            <div>
              <h3 className="font-semibold text-slate-900 dark:text-white">
                Student Access Approval Queue
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Pending access requests requiring administrative verification ({queue.length} pending)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={fetchQueue}
            disabled={isLoadingQueue}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoadingQueue ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {queue.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
            <CheckCircle2 className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600 mb-2" />
            <p>No student portal access requests currently pending administrator review.</p>
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="portal-table w-full text-xs">
              <thead>
                <tr>
                  <th className="text-left py-2.5 px-3">Student Name & ID</th>
                  <th className="text-left py-2.5 px-3">Class</th>
                  <th className="text-left py-2.5 px-3">Requesting Guardian</th>
                  <th className="text-left py-2.5 px-3">Request Date</th>
                  <th className="text-right py-2.5 px-3">Actions</th>
                </tr>
              </thead>
              <tbody>
                {queue.map((item) => (
                  <tr key={item.id} className="border-b border-slate-100 dark:border-slate-800">
                    <td className="py-3 px-3">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {item.studentName}
                      </div>
                      <div className="font-mono text-[11px] text-slate-400">
                        {item.studentNumber}
                      </div>
                    </td>
                    <td className="py-3 px-3 font-medium text-slate-700 dark:text-slate-300">
                      {item.className}
                    </td>
                    <td className="py-3 px-3">
                      <div className="text-slate-800 dark:text-slate-200 font-medium">
                        {item.guardianName}
                      </div>
                      <div className="text-[11px] text-slate-400">{item.guardianEmail}</div>
                    </td>
                    <td className="py-3 px-3 text-slate-500">
                      {new Date(item.requestedAt).toLocaleDateString()}
                    </td>
                    <td className="py-3 px-3 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => handleDecision(item.id, 'APPROVE')}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        <span>Approve</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDecision(item.id, 'DECLINE')}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
                      >
                        <XCircle className="h-3 w-3" />
                        <span>Decline</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Deprovisioning Modal */}
      {isDeprovisionOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <h3 className="text-base font-semibold text-rose-600 dark:text-rose-400 flex items-center gap-2">
              <UserX className="h-5 w-5" />
              <span>Deprovision Student Portal Account</span>
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Permanently disassociates user credentials and terminates student portal access. Audit provenance is preserved.
            </p>

            <form onSubmit={handleDeprovision} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Student ID (UUID)
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. 550e8400-e29b-41d4-a716-446655440000"
                  value={deprovisionStudentId}
                  onChange={(e) => setDeprovisionStudentId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Institutional Reason
                </label>
                <textarea
                  required
                  rows={3}
                  placeholder="Official institutional reason for deprovisioning credentials..."
                  value={deprovisionReason}
                  onChange={(e) => setDeprovisionReason(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsDeprovisionOpen(false)}
                  disabled={isDeprovisioning}
                  className="rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isDeprovisioning}
                  className="rounded-lg bg-rose-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  {isDeprovisioning ? 'Deprovisioning...' : 'Confirm Deprovision'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
