'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { usePortal } from '@/context/portal-context';
import { apiFetch } from '@/lib/api-client';
import {
  BookOpen,
  ArrowLeft,
  Calendar,
  Clock,
  CheckCircle2,
  AlertCircle,
  Paperclip,
  Eye,
  RefreshCw,
  Award,
  AlertTriangle,
  RotateCcw,
  X,
  FileCheck,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';

interface HomeworkAttachment {
  id: string;
  title: string;
  fileUrl: string;
  fileType?: string | null;
}

interface GuardianHomeworkItem {
  id: string;
  title: string;
  description?: string | null;
  totalMarks: number;
  dueDate: string;
  subject: {
    id: string;
    name: string;
    code: string;
  };
  teacherName: string;
  submission?: {
    id: string;
    status: string;
    submittedAt?: string | null;
    isLate: boolean;
    score?: number | null;
    feedback?: string | null;
  } | null;
}

export default function GuardianHomeworkPage() {
  const { activeContext, selectedWardId, selectedWard, setSelectedWardId } = usePortal();

  const [homeworkList, setHomeworkList] = useState<GuardianHomeworkItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [subjectFilter, setSubjectFilter] = useState<string>('ALL');

  // Inspection Drawer
  const [inspectingItem, setInspectingItem] = useState<GuardianHomeworkItem | null>(null);

  const wards = activeContext?.guardianData?.wards || [];
  const currentWardId = selectedWardId || wards[0]?.wardId;

  const fetchWardHomework = useCallback(async (wardId: string) => {
    setIsLoading(true);
    setError(null);
    try {
      let url = `api/v1/homework/guardian/ward/${wardId}`;
      if (activeContext?.activeSchool?.id) url += `?schoolId=${activeContext.activeSchool.id}`;
      const res = await apiFetch<any>(url);
      const items = Array.isArray(res as any) ? (res as any) : Array.isArray(res?.data) ? res.data : [];
      setHomeworkList(items);
    } catch (err: any) {
      setError(err.message || 'Error connecting to homework service.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (currentWardId) {
      fetchWardHomework(currentWardId);
    }
  }, [currentWardId, fetchWardHomework]);

  // Derived subjects
  const availableSubjects = useMemo(() => {
    return Array.from(
      new Map(homeworkList.map((h) => [h.subject.id, h.subject])).values()
    );
  }, [homeworkList]);

  // Status metrics
  const metrics = useMemo(() => {
    const total = homeworkList.length;
    const graded = homeworkList.filter((h) => h.submission?.status === 'GRADED').length;
    const submitted = homeworkList.filter(
      (h) => h.submission?.status === 'SUBMITTED' || h.submission?.status === 'LATE_SUBMITTED'
    ).length;
    const pending = total - graded - submitted;
    return { total, graded, submitted, pending };
  }, [homeworkList]);

  // Filtered list
  const filteredList = useMemo(() => {
    return homeworkList.filter((h) => {
      if (subjectFilter !== 'ALL' && h.subject.id !== subjectFilter) return false;
      if (statusFilter !== 'ALL') {
        if (statusFilter === 'GRADED' && h.submission?.status !== 'GRADED') return false;
        if (
          statusFilter === 'SUBMITTED' &&
          h.submission?.status !== 'SUBMITTED' &&
          h.submission?.status !== 'LATE_SUBMITTED'
        )
          return false;
        if (statusFilter === 'PENDING' && h.submission) return false;
      }
      return true;
    });
  }, [homeworkList, subjectFilter, statusFilter]);

  return (
    <div className="min-h-screen bg-slate-50 p-6 md:p-8" data-testid="guardian-homework-workspace">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Breadcrumb & Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-5">
          <div>
            <div className="flex items-center gap-2 text-sm text-slate-500 mb-1">
              <Link href="/portal/guardian" className="hover:text-blue-600 flex items-center gap-1">
                <ArrowLeft className="w-4 h-4" /> Guardian Portal
              </Link>
              <span>/</span>
              <span className="text-slate-800 font-medium">Ward Homework Oversight</span>
            </div>
            <h1 className="text-2xl md:text-3xl font-bold text-slate-900 tracking-tight">
              Homework & Academic Tasks
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Monitor your children&apos;s assignments, deadlines, submitted work, and teacher evaluations.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => currentWardId && fetchWardHomework(currentWardId)}
              className="inline-flex items-center gap-2 px-3 py-2 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-medium rounded-lg text-sm transition-colors shadow-xs"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Ward Selector Bar (if multi-ward) */}
        {wards.length > 1 && (
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex items-center gap-3" data-testid="ward-selector-bar">
            <Users className="w-5 h-5 text-blue-600" />
            <span className="text-sm font-semibold text-slate-700">Select Ward:</span>
            <div className="flex flex-wrap gap-2">
              {wards.map((ward) => (
                <button
                  key={ward.wardId}
                  onClick={() => setSelectedWardId?.(ward.wardId)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    ward.wardId === currentWardId
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                  data-testid={`ward-btn-${ward.wardId}`}
                >
                  {ward.firstName} {ward.lastName}{ward.enrollment?.class?.name ? ` (${ward.enrollment.class.name})` : ''}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Selected Ward Profile Pill */}
        <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold text-sm">
              {selectedWard?.firstName?.[0] || 'W'}
            </div>
            <div>
              <p className="text-xs text-blue-600 font-semibold uppercase tracking-wider">
                Monitoring Ward
              </p>
              <p className="text-base font-bold text-slate-900">
                {selectedWard?.firstName} {selectedWard?.lastName}{' '}
                <span className="text-xs font-normal text-slate-500 font-mono">
                  ({selectedWard?.studentNumber || 'N/A'})
                </span>
              </p>
            </div>
          </div>

          <div className="text-right text-xs text-slate-500 hidden sm:block">
            <span className="font-semibold text-slate-700">
              {selectedWard?.enrollment?.class?.name || 'Enrolled Ward'}
            </span>
            {selectedWard?.enrollment?.classArm?.name && (
              <span> • {selectedWard.enrollment.classArm.name}</span>
            )}
          </div>
        </div>

        {/* Metrics Overview Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
            <div className="flex items-center justify-between text-slate-500 mb-2">
              <span className="text-xs font-medium uppercase tracking-wider">Total Coursework</span>
              <BookOpen className="w-4 h-4 text-blue-600" />
            </div>
            <div className="text-2xl font-bold text-slate-900" data-testid="metric-total">
              {metrics.total}
            </div>
          </div>

          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
            <div className="flex items-center justify-between text-slate-500 mb-2">
              <span className="text-xs font-medium uppercase tracking-wider">Graded</span>
              <Award className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-2xl font-bold text-slate-900" data-testid="metric-graded">
              {metrics.graded}
            </div>
          </div>

          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
            <div className="flex items-center justify-between text-slate-500 mb-2">
              <span className="text-xs font-medium uppercase tracking-wider">Submitted</span>
              <FileCheck className="w-4 h-4 text-indigo-600" />
            </div>
            <div className="text-2xl font-bold text-slate-900" data-testid="metric-submitted">
              {metrics.submitted}
            </div>
          </div>

          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
            <div className="flex items-center justify-between text-slate-500 mb-2">
              <span className="text-xs font-medium uppercase tracking-wider">Pending</span>
              <Clock className="w-4 h-4 text-amber-600" />
            </div>
            <div className="text-2xl font-bold text-slate-900" data-testid="metric-pending">
              {metrics.pending}
            </div>
          </div>
        </div>

        {/* Filters Bar */}
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            {/* Subject Selector */}
            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-700"
              data-testid="filter-guardian-subject"
            >
              <option value="ALL">All Subjects</option>
              {availableSubjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code})
                </option>
              ))}
            </select>

            {/* Status Filter */}
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-700"
              data-testid="filter-guardian-status"
            >
              <option value="ALL">All Statuses</option>
              <option value="PENDING">Pending (Not Submitted)</option>
              <option value="SUBMITTED">Submitted (Awaiting Grade)</option>
              <option value="GRADED">Graded</option>
            </select>
          </div>

          <div className="text-xs text-slate-500">
            Showing {filteredList.length} of {homeworkList.length} assignments
          </div>
        </div>

        {/* Homework Items */}
        {isLoading ? (
          <div className="bg-white rounded-xl border border-slate-200 p-12 text-center">
            <RefreshCw className="w-8 h-8 animate-spin text-blue-600 mx-auto mb-3" />
            <p className="text-slate-600 font-medium">Loading ward homework...</p>
          </div>
        ) : filteredList.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-12 text-center space-y-3">
            <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto" />
            <h3 className="text-base font-semibold text-slate-800">No Assignments Found</h3>
            <p className="text-sm text-slate-500 max-w-md mx-auto">
              No homework items match the active filter criteria for this ward.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5" data-testid="guardian-homework-grid">
            {filteredList.map((item) => {
              const isGraded = item.submission?.status === 'GRADED';
              const isSubmitted =
                item.submission?.status === 'SUBMITTED' ||
                item.submission?.status === 'LATE_SUBMITTED';

              return (
                <div
                  key={item.id}
                  className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex flex-col justify-between hover:border-slate-300 transition-colors"
                  data-testid={`guardian-hw-card-${item.id}`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-blue-100 text-blue-800">
                        {item.subject.name}
                      </span>
                      <span className="text-xs text-slate-500 font-mono">
                        Max: {item.totalMarks} pts
                      </span>
                    </div>

                    <div>
                      <h3 className="font-bold text-slate-900 line-clamp-1">{item.title}</h3>
                      <p className="text-xs text-slate-500 mt-0.5">Teacher: {item.teacherName}</p>
                    </div>

                    {item.description && (
                      <p className="text-xs text-slate-600 line-clamp-2">{item.description}</p>
                    )}

                    {/* Ward Status Box */}
                    <div className="p-3 rounded-lg border text-xs space-y-1 bg-slate-50 border-slate-200">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500">Ward Status:</span>
                        {isGraded ? (
                          <span className="font-bold text-emerald-700">
                            Graded: {item.submission?.score} / {item.totalMarks} pts
                          </span>
                        ) : isSubmitted ? (
                          <span className="font-bold text-indigo-700">Submitted</span>
                        ) : (
                          <span className="font-medium text-amber-700">Not Submitted</span>
                        )}
                      </div>

                      {item.submission?.feedback && (
                        <div className="pt-1 border-t border-slate-200/60 text-slate-600 italic line-clamp-2">
                          Teacher: &quot;{item.submission.feedback}&quot;
                        </div>
                      )}
                    </div>

                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                      <div className="flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        <span>Due: {new Date(item.dueDate).toLocaleDateString()}</span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100">
                    <button
                      onClick={() => setInspectingItem(item)}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-xs font-semibold transition-colors"
                      data-testid={`inspect-ward-hw-${item.id}`}
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>View Assignment Details</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ============================================================ */}
        {/* ASSIGNMENT INSPECTION MODAL */}
        {/* ============================================================ */}
        {inspectingItem && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4 overflow-y-auto">
            <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl border border-slate-200 space-y-4" data-testid="guardian-detail-modal">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <span className="text-xs font-bold text-blue-600 uppercase tracking-wider">
                    {inspectingItem.subject.name}
                  </span>
                  <h3 className="font-bold text-slate-900 mt-0.5">{inspectingItem.title}</h3>
                </div>
                <button
                  onClick={() => setInspectingItem(null)}
                  className="p-1 rounded-lg hover:bg-slate-100 text-slate-500"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <span className="font-bold text-slate-700 block mb-1">Teacher Instructions:</span>
                  <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 text-slate-700 whitespace-pre-wrap">
                    {inspectingItem.description || 'No detailed instructions provided.'}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                    <span className="text-slate-500 block">Due Date:</span>
                    <span className="font-semibold text-slate-800">
                      {new Date(inspectingItem.dueDate).toLocaleString()}
                    </span>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                    <span className="text-slate-500 block">Maximum Score:</span>
                    <span className="font-semibold text-slate-800">
                      {inspectingItem.totalMarks} points
                    </span>
                  </div>
                </div>

                {inspectingItem.submission?.score !== null &&
                  inspectingItem.submission?.score !== undefined && (
                    <div className="p-3 bg-emerald-50 rounded-lg border border-emerald-200 flex items-center justify-between">
                      <span className="font-semibold text-emerald-900">Awarded Score:</span>
                      <span className="font-bold font-mono text-sm text-emerald-800">
                        {inspectingItem.submission.score} / {inspectingItem.totalMarks} pts
                      </span>
                    </div>
                  )}

                {inspectingItem.submission?.feedback && (
                  <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                    <span className="font-bold text-slate-700 block mb-1">Teacher Feedback:</span>
                    <p className="text-slate-600 italic">
                      &quot;{inspectingItem.submission.feedback}&quot;
                    </p>
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-slate-100 flex justify-end">
                <button
                  onClick={() => setInspectingItem(null)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
