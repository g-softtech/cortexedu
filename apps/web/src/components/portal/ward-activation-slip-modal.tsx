'use client';

import React, { useState } from 'react';
import { Ticket, Printer, Clock, X, Lock, Copy, Check, ExternalLink } from 'lucide-react';
import { ActivationSlipData } from '@/types/student-access';

interface WardActivationSlipModalProps {
  isOpen: boolean;
  onClose: () => void;
  slip: ActivationSlipData;
}

export function WardActivationSlipModal({ isOpen, onClose, slip }: WardActivationSlipModalProps) {
  const [copiedUrl, setCopiedUrl] = useState(false);

  if (!isOpen) return null;

  const activationUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/activate/student` : '/activate/student';

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(activationUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Clipboard API unavailable in restricted contexts
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const formattedExpiry = new Date(slip.expiresAt).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-50 text-purple-600 dark:bg-purple-950/50 dark:text-purple-400">
              <Ticket className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-semibold text-slate-900 dark:text-white">Student Activation Slip</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Single-use credentials for independent student activation
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Printable Slip Container */}
        <div className="my-5 rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/70 p-5 dark:border-slate-800 dark:bg-slate-950/50 print:border-solid print:border-black print:bg-white">
          <div className="flex items-center justify-between border-b border-slate-200/80 pb-3 dark:border-slate-800">
            <div>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Institution
              </span>
              <p className="text-sm font-semibold text-slate-900 dark:text-white">{slip.schoolName}</p>
            </div>
            <div className="text-right">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Reference Code
              </span>
              <p className="font-mono text-sm font-bold text-slate-800 dark:text-slate-200">{slip.referenceCode}</p>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
            <div>
              <span className="text-[10px] font-medium text-slate-400 dark:text-slate-500">Student Name</span>
              <p className="font-semibold text-slate-800 dark:text-slate-200">{slip.studentName}</p>
            </div>
            <div>
              <span className="text-[10px] font-medium text-slate-400 dark:text-slate-500">Student Number</span>
              <p className="font-mono font-semibold text-slate-800 dark:text-slate-200">{slip.studentNumber}</p>
            </div>
          </div>

          {/* Keyed PIN Highlight Card */}
          <div className="my-4 rounded-xl bg-white p-4 text-center shadow-sm border border-slate-200/80 dark:bg-slate-900 dark:border-slate-800">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              One-Time 6-Digit Activation PIN
            </span>
            <div className="mt-2 font-mono text-3xl font-extrabold tracking-widest text-purple-600 dark:text-purple-400">
              {slip.pin}
            </div>
            <div className="mt-2 flex items-center justify-center gap-1.5 text-[11px] text-amber-600 dark:text-amber-400">
              <Clock className="h-3.5 w-3.5 shrink-0" />
              <span>Valid until {formattedExpiry} (Locked after 5 failed attempts)</span>
            </div>
          </div>

          {/* Instructions */}
          <div className="rounded-xl bg-purple-50/50 p-3 text-[11px] text-purple-900 dark:bg-purple-950/30 dark:text-purple-300 border border-purple-100 dark:border-purple-900/40">
            <p className="font-semibold flex items-center gap-1">
              <Lock className="h-3.5 w-3.5" />
              How your child activates their Student Portal:
            </p>
            <ol className="mt-1.5 list-decimal pl-4 space-y-1.5">
              <li>
                Open the Student Activation page:{' '}
                <span className="inline-flex flex-wrap items-center gap-1.5 align-middle">
                  <a
                    href={activationUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-mono font-semibold underline text-purple-700 hover:text-purple-900 dark:text-purple-300 dark:hover:text-white break-all"
                  >
                    <span>{activationUrl}</span>
                    <ExternalLink className="h-3 w-3 shrink-0" />
                  </a>
                  <button
                    type="button"
                    onClick={handleCopyUrl}
                    title="Copy activation link"
                    className="inline-flex items-center gap-1 rounded border border-purple-200 bg-white/80 px-1.5 py-0.5 text-[10px] font-medium text-purple-700 hover:bg-white dark:border-purple-800 dark:bg-slate-900 dark:text-purple-300 print:hidden"
                  >
                    {copiedUrl ? <Check className="h-2.5 w-2.5" /> : <Copy className="h-2.5 w-2.5" />}
                    <span>{copiedUrl ? 'Copied' : 'Copy'}</span>
                  </button>
                </span>
                {' '}(or click <strong>Activate Account</strong> at login).
              </li>
              <li>Enter Reference Code: <strong>{slip.referenceCode}</strong>.</li>
              <li>Enter the 6-digit PIN: <strong>{slip.pin}</strong>.</li>
              <li>Create their own private password to complete activation.</li>
            </ol>
          </div>
        </div>

        <div className="flex items-center justify-between pt-1">
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print Slip</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-purple-600 px-4 py-2 text-xs font-medium text-white hover:bg-purple-700 focus:outline-none focus:ring-2 focus:ring-purple-500/20"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
