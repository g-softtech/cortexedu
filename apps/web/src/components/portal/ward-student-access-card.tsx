'use client';

import React, { useState } from 'react';
import {
  KeyRound,
  ShieldAlert,
  ShieldCheck,
  CheckCircle2,
  Clock,
  Ticket,
  PauseCircle,
  PlayCircle,
  RotateCcw,
  AlertCircle,
  Lock,
  UserCheck,
  Sparkles,
} from 'lucide-react';
import { WardAccessGovernanceSummary, ActivationSlipData } from '@/types/student-access';
import { WardDirectActivationModal } from './ward-direct-activation-modal';
import { WardActivationSlipModal } from './ward-activation-slip-modal';

interface WardStudentAccessCardProps {
  data: WardAccessGovernanceSummary;
  onRequestAccess: () => Promise<void>;
  onDirectActivate: (password: string, confirmPassword: string) => Promise<void>;
  onGenerateSlip: () => Promise<ActivationSlipData>;
  onToggleHold: (hold: boolean, reason?: string) => Promise<void>;
  onPasswordRecovery: () => Promise<ActivationSlipData>;
}

export function WardStudentAccessCard({
  data,
  onRequestAccess,
  onDirectActivate,
  onGenerateSlip,
  onToggleHold,
  onPasswordRecovery,
}: WardStudentAccessCardProps) {
  const [isDirectModalOpen, setIsDirectModalOpen] = useState(false);
  const [isSlipModalOpen, setIsSlipModalOpen] = useState(false);
  const [currentSlip, setCurrentSlip] = useState<ActivationSlipData | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const { eligibility, custodyAuthority, access, schoolPolicy, firstName, lastName, studentNumber } = data;
  const fullName = `${firstName} ${lastName}`;

  // Handle Generate Slip
  const handleGenerateSlipClick = async () => {
    try {
      setIsLoading(true);
      setActionError(null);
      const slipData = await onGenerateSlip();
      setCurrentSlip(slipData);
      setIsSlipModalOpen(true);
    } catch (err: any) {
      setActionError(err?.message || 'Failed to issue activation slip');
    } finally {
      setIsLoading(false);
    }
  };

  // Handle Recovery Slip
  const handleRecoveryClick = async () => {
    try {
      setIsLoading(true);
      setActionError(null);
      const slipData = await onPasswordRecovery();
      setCurrentSlip(slipData);
      setIsSlipModalOpen(true);
    } catch (err: any) {
      setActionError(err?.message || 'Failed to generate recovery PIN');
    } finally {
      setIsLoading(false);
    }
  };

  // Handle Toggle Hold
  const handleToggleHoldClick = async (hold: boolean, reason?: string) => {
    try {
      setIsLoading(true);
      setActionError(null);
      await onToggleHold(hold, reason);
    } catch (err: any) {
      setActionError(err?.message || 'Failed to update parental hold status');
    } finally {
      setIsLoading(false);
    }
  };

  // Handle Request Access
  const handleRequestAccessClick = async () => {
    try {
      setIsLoading(true);
      setActionError(null);
      await onRequestAccess();
    } catch (err: any) {
      setActionError(err?.message || 'Failed to submit student login request');
    } finally {
      setIsLoading(false);
    }
  };

  // Determine can proceed with activation
  const isApproved =
    schoolPolicy.approvalPolicy === 'DIRECT_AUTHORIZATION' ||
    Boolean(access.authorizedAt);

  const canActivate =
    custodyAuthority.canManageCredentials &&
    eligibility.isEligible &&
    !access.isSuspended &&
    !access.isParentHold &&
    access.status !== 'ACTIVE' &&
    access.status !== 'SUSPENDED' &&
    access.status !== 'DEPROVISIONED' &&
    access.status !== 'PENDING_APPROVAL' &&
    isApproved;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-50 text-purple-600 dark:bg-purple-950/50 dark:text-purple-400">
            <KeyRound className="h-5 w-5" />
          </div>
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-white">Independent Student Portal Access</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Parent-managed access and optional independent login for {fullName}
            </p>
          </div>
        </div>

        {/* Live Badges Cluster */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Eligibility Badge */}
          {eligibility.isEligible ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900">
              <CheckCircle2 className="h-3 w-3" />
              Eligible
            </span>
          ) : (
            <span
              title={eligibility.reason}
              className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-400 border border-slate-200 dark:border-slate-700"
            >
              <AlertCircle className="h-3 w-3" />
              Ineligible
            </span>
          )}

          {/* Legal Custody Credential Authority Badge */}
          {custodyAuthority.canManageCredentials ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-blue-700 dark:bg-blue-950/50 dark:text-blue-400 border border-blue-200 dark:border-blue-900">
              <ShieldCheck className="h-3 w-3" />
              Verified Legal Custody
            </span>
          ) : (
            <span
              title={custodyAuthority.reason}
              className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-700 dark:bg-amber-950/50 dark:text-amber-400 border border-amber-200 dark:border-amber-900"
            >
              <ShieldAlert className="h-3 w-3" />
              Authority Not Granted
            </span>
          )}

          {/* Governance Status Badge */}
          {access.status === 'ACTIVE' && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
              <UserCheck className="h-3 w-3" />
              Active
            </span>
          )}
          {access.status === 'PARENT_HOLD' && (
            <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2.5 py-1 text-[11px] font-semibold text-orange-800 dark:bg-orange-950 dark:text-orange-300">
              <PauseCircle className="h-3 w-3" />
              Parental Hold
            </span>
          )}
          {access.status === 'PENDING_APPROVAL' && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
              <Clock className="h-3 w-3" />
              Pending Admin Review
            </span>
          )}
          {isApproved &&
            access.status !== 'ACTIVE' &&
            access.status !== 'PARENT_HOLD' &&
            access.status !== 'SUSPENDED' &&
            access.status !== 'DEPROVISIONED' &&
            access.status !== 'DECLINED' && (
              <span className="inline-flex items-center gap-1 rounded-full bg-purple-100 px-2.5 py-1 text-[11px] font-semibold text-purple-800 dark:bg-purple-950 dark:text-purple-300">
                <Sparkles className="h-3 w-3" />
                Approved / Ready for Activation
              </span>
            )}
          {access.status === 'DECLINED' && (
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-1 text-[11px] font-semibold text-rose-800 dark:bg-rose-950 dark:text-rose-300">
              <AlertCircle className="h-3 w-3" />
              Declined by School
            </span>
          )}
          {access.status === 'SUSPENDED' && (
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-1 text-[11px] font-semibold text-rose-800 dark:bg-rose-950 dark:text-rose-300">
              <AlertCircle className="h-3 w-3" />
              Suspended by School
            </span>
          )}
          {access.status === 'DEPROVISIONED' && (
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-800 dark:bg-slate-800 dark:text-slate-300">
              <Lock className="h-3 w-3" />
              Deprovisioned
            </span>
          )}
        </div>
      </div>

      {/* Explanatory Notices & Errors */}
      {actionError && (
        <div className="mt-3 flex items-start gap-2 rounded-xl bg-rose-50 p-3 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-400 border border-rose-200 dark:border-rose-900">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{actionError}</span>
        </div>
      )}

      {!custodyAuthority.canManageCredentials && (
        <div className="mt-3 rounded-xl bg-amber-50/70 p-3 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-200 dark:border-amber-900/50">
          <div className="flex items-center gap-1.5 font-semibold">
            <ShieldAlert className="h-4 w-4 text-amber-600 dark:text-amber-400" />
            <span>Credential Management Requires Verified Legal Custody</span>
          </div>
          <p className="mt-1 text-amber-700 dark:text-amber-400">
            {custodyAuthority.reason} Under institutional security policy, guardian relationship designation alone does
            not authorize student credential creation or password changes.
          </p>
        </div>
      )}

      {!eligibility.isEligible && (
        <div className="mt-3 rounded-xl bg-slate-50 p-3 text-xs text-slate-700 dark:bg-slate-850 dark:text-slate-300 border border-slate-200 dark:border-slate-800">
          <p className="font-semibold text-slate-800 dark:text-slate-200">Independent Access Not Permitted for Class</p>
          <p className="mt-0.5 text-slate-500 dark:text-slate-400">{eligibility.reason}</p>
        </div>
      )}

      {/* Parental Hold / Admin Suspension / Deprovisioned Notices */}
      {(access.isParentHold || access.status === 'PARENT_HOLD') && (
        <div className="mt-3 rounded-xl bg-orange-50 p-3 text-xs text-orange-900 dark:bg-orange-950/50 dark:text-orange-300 border border-orange-200 dark:border-orange-900">
          <div className="flex items-center gap-1.5 font-semibold">
            <PauseCircle className="h-4 w-4 text-orange-600 dark:text-orange-400" />
            <span>Parental Hold Applied</span>
          </div>
          <p className="mt-0.5 text-orange-700 dark:text-orange-400">
            Student portal logins for {firstName} are temporarily paused by guardian request. (Reason:{' '}
            {access.parentHoldReason || 'Parental discretion'}).
          </p>
        </div>
      )}

      {(access.isSuspended || access.status === 'SUSPENDED') && (
        <div className="mt-3 rounded-xl bg-rose-50 p-3 text-xs text-rose-900 dark:bg-rose-950/50 dark:text-rose-300 border border-rose-200 dark:border-rose-900">
          <div className="flex items-center gap-1.5 font-semibold">
            <AlertCircle className="h-4 w-4 text-rose-600 dark:text-rose-400" />
            <span>Administratively Suspended by School</span>
          </div>
          <p className="mt-0.5 text-rose-700 dark:text-rose-400">
            Student portal access has been suspended by school administration. (Reason:{' '}
            {access.suspendedReason || 'Institutional policy'}).
          </p>
        </div>
      )}

      {access.status === 'DEPROVISIONED' && (
        <div className="mt-3 rounded-xl bg-slate-100 p-3 text-xs text-slate-800 dark:bg-slate-800/80 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
          <div className="flex items-center gap-1.5 font-semibold">
            <Lock className="h-4 w-4 text-slate-600 dark:text-slate-400" />
            <span>Account Deprovisioned</span>
          </div>
          <p className="mt-0.5 text-slate-600 dark:text-slate-400">
            Student portal access was permanently deprovisioned by school administration
            {access.deprovisionedAt ? ` on ${new Date(access.deprovisionedAt).toLocaleDateString()}` : ''}.
            To re-enable student access, contact school administration.
          </p>
        </div>
      )}

      {/* Action Buttons Row */}
      <div className="mt-5 flex flex-wrap items-center gap-2.5 pt-1">
        {/* State: NOT_INVITED or DECLINED under Mandatory Approval */}
        {schoolPolicy.approvalPolicy === 'MANDATORY_ADMIN_APPROVAL' &&
          !access.authorizedAt &&
          (access.status === 'NOT_INVITED' || access.status === 'DECLINED') && (
            <button
              type="button"
              disabled={!custodyAuthority.canManageCredentials || !eligibility.isEligible || isLoading}
              onClick={handleRequestAccessClick}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:opacity-50"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>Request Student Login</span>
            </button>
          )}

        {/* State: PENDING_APPROVAL under Mandatory Approval */}
        {access.status === 'PENDING_APPROVAL' && (
          <div className="flex items-center gap-2 rounded-xl bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-500 dark:bg-slate-800/50 dark:text-slate-400 border border-slate-200 dark:border-slate-800">
            <Clock className="h-3.5 w-3.5" />
            <span>Awaiting Administrator Review</span>
          </div>
        )}

        {/* Pathway A: Guardian-Managed Direct Setup */}
        {canActivate && schoolPolicy.allowGuardianManagedAccess && (
          <button
            type="button"
            onClick={() => setIsDirectModalOpen(true)}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:opacity-50"
          >
            <Lock className="h-3.5 w-3.5" />
            <span>Set Up Ward Account</span>
          </button>
        )}

        {/* Pathway B: Issue Single-Use Activation Slip */}
        {canActivate && schoolPolicy.allowStudentSelfServiceAccess && (
          <button
            type="button"
            onClick={handleGenerateSlipClick}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-purple-200 bg-purple-50 px-4 py-2 text-xs font-semibold text-purple-700 hover:bg-purple-100 focus:outline-none focus:ring-2 focus:ring-purple-500/20 dark:border-purple-900 dark:bg-purple-950/40 dark:text-purple-300 disabled:opacity-50"
          >
            <Ticket className="h-3.5 w-3.5" />
            <span>Generate Activation Slip</span>
          </button>
        )}

        {/* Operational State: ACTIVE / PARENT_HOLD (Parental Hold & Recovery) */}
        {(access.status === 'ACTIVE' || access.status === 'PARENT_HOLD') && (
          <>
            {access.isParentHold || access.status === 'PARENT_HOLD' ? (
              <button
                type="button"
                onClick={() => handleToggleHoldClick(false)}
                disabled={!custodyAuthority.canManageCredentials || isLoading}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300 disabled:opacity-50"
              >
                <PlayCircle className="h-3.5 w-3.5" />
                <span>Resume Student Access</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleToggleHoldClick(true, 'Parental hold applied by guardian')}
                disabled={!custodyAuthority.canManageCredentials || isLoading}
                className="inline-flex items-center gap-1.5 rounded-xl border border-orange-200 bg-orange-50 px-3.5 py-2 text-xs font-semibold text-orange-700 hover:bg-orange-100 dark:border-orange-900 dark:bg-orange-950/40 dark:text-orange-300 disabled:opacity-50"
              >
                <PauseCircle className="h-3.5 w-3.5" />
                <span>Pause Student Access</span>
              </button>
            )}

            {access.status === 'ACTIVE' && (
              <button
                type="button"
                onClick={handleRecoveryClick}
                disabled={!custodyAuthority.canManageCredentials || isLoading}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset Ward Password</span>
              </button>
            )}
          </>
        )}
      </div>

      {/* Pathway A Modal: Guardian-Managed Direct Activation */}
      <WardDirectActivationModal
        isOpen={isDirectModalOpen}
        onClose={() => setIsDirectModalOpen(false)}
        wardName={fullName}
        studentNumber={studentNumber}
        onConfirm={onDirectActivate}
      />

      {/* Pathway B / Recovery Modal: Slip with PIN */}
      {currentSlip && (
        <WardActivationSlipModal
          isOpen={isSlipModalOpen}
          onClose={() => {
            setIsSlipModalOpen(false);
            setCurrentSlip(null);
          }}
          slip={currentSlip}
        />
      )}
    </div>
  );
}
