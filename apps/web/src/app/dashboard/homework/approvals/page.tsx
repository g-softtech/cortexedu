'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/auth-context';
import { ReadOnlyGuard } from '@/components/read-only-guard';
import { apiFetch } from '@/lib/api-client';
import {
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Clock,
  BookOpen,
  ArrowLeft,
  Search,
  Check,
  X,
  Eye,
  RefreshCw,
  Sliders,
  FileText,
  Paperclip,
  RotateCcw,
  AlertTriangle,
  Building,
  Send,
  Calendar,
} from 'lucide-react';

export type HomeworkStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'PUBLISHED'
  | 'RETURNED_FOR_REVISION'
  | 'CLOSED'
  | 'ARCHIVED';

interface HomeworkAttachment {
  id: string;
  title: string;
  fileUrl: string;
  fileType?: string | null;
}

interface ApprovalItem {
  id: string;
  tenantId: string;
  schoolId: string;
  academicYearId: string;
  termId: string;
  classId: string;
  classArmId: string;
  subjectId: string;
  title: string;
  description?: string | null;
  dueDate: string;
  maxScore: number;
  passScore?: number | null;
  allowLateSubmission: boolean;
  status: HomeworkStatus;
  approvalStatus?: string;
  rejectionReason?: string;
  createdAt: string;
  teacher?: {
    id: string;
    staffNumber: string;
    firstName: string;
    lastName: string;
  } | null;
  subject?: { id: string; name: string; code: string };
  class?: { id: string; name: string; code: string };
  classArm?: { id: string; name: string; code: string };
  attachments?: HomeworkAttachment[];
}

export default function AdminHomeworkApprovalsPage() {
  const { user, activeWorkspace } = useAuth();

  const currentSchoolId = useMemo(() => {
    return activeWorkspace?.schoolId || user?.schoolId || null;
  }, [activeWorkspace, user]);

  // Tab: PENDING vs SETTINGS vs ALL
  const [activeTab, setActiveTab] = useState<'PENDING' | 'SETTINGS' | 'ALL'>('PENDING');

  // Queue state
  const [queueItems, setQueueItems] = useState<ApprovalItem[]>([]);
  const [allItems, setAllItems] = useState<ApprovalItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Policy state
  const [currentPolicy, setCurrentPolicy] = useState<'DIRECT_PUBLISH' | 'REQUIRE_APPROVAL'>('DIRECT_PUBLISH');
  const [selectedPolicy, setSelectedPolicy] = useState<'DIRECT_PUBLISH' | 'REQUIRE_APPROVAL'>('DIRECT_PUBLISH');
  const [isSavingPolicy, setIsSavingPolicy] = useState<boolean>(false);

  // Detail & Action Drawer
  const [inspectingItem, setInspectingItem] = useState<ApprovalItem | null>(null);
  const [returnReason, setReturnReason] = useState<string>('');
  const [isProcessingAction, setIsProcessingAction] = useState<boolean>(false);

  // Search filter
  const [searchQuery, setSearchQuery] = useState<string>('');

  // 1. Fetch Approvals Queue
  const fetchApprovalsQueue = useCallback(async () => {
    if (!currentSchoolId) return;
    setIsLoading(true);
    setError(null);
    try {
      const res = await apiFetch<any>(
        `api/v1/homework/admin/approvals?schoolId=${currentSchoolId}`
      );
      const items = Array.isArray(res as any) ? (res as any) : Array.isArray(res?.data) ? res.data : [];
      setQueueItems(items);
    } catch (err: any) {
      setError(err.message || 'Failed to retrieve approval queue.');
    } finally {
      setIsLoading(false);
    }
  }, [currentSchoolId]);

  // 2. Fetch School Policy
  const fetchSchoolPolicy = useCallback(async () => {
    if (!currentSchoolId) return;
    try {
      const res = await apiFetch<any>(
        `api/v1/homework/school-policy?schoolId=${currentSchoolId}`
      );
      const policy = (res as any)?.publishingPolicy || res?.data?.publishingPolicy;
      if (policy) {
        setCurrentPolicy(policy);
        setSelectedPolicy(policy);
      }
    } catch {
      // default
    }
  }, [currentSchoolId]);

  // 3. Fetch All Assignments for Registry Tab
  const fetchAllAssignments = useCallback(async () => {
    if (!currentSchoolId) return;
    try {
      const res = await apiFetch<any>(
        `api/v1/homework?schoolId=${currentSchoolId}`
      );
      const items = Array.isArray(res as any) ? (res as any) : Array.isArray(res?.data) ? res.data : [];
      setAllItems(items);
    } catch {
      // ignore
    }
  }, [currentSchoolId]);

  useEffect(() => {
    fetchApprovalsQueue();
    fetchSchoolPolicy();
    fetchAllAssignments();
  }, [fetchApprovalsQueue, fetchSchoolPolicy, fetchAllAssignments]);

  // Save Policy Change
  const handleSavePolicy = async () => {
    if (!currentSchoolId) return;
    setIsSavingPolicy(true);
    setError(null);
    try {
      const res = await apiFetch<any>(
        `api/v1/homework/school-policy?schoolId=${currentSchoolId}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ publishingPolicy: selectedPolicy }),
        }
      );

      if (res.success) {
        setCurrentPolicy(selectedPolicy);
        setSuccessMessage(`Publishing policy updated to: ${selectedPolicy}`);
      } else {
        setError(res.message || 'Failed to update publishing policy.');
      }
    } catch (err: any) {
      setError(err.message || 'Error updating publishing policy.');
    } finally {
      setIsSavingPolicy(false);
    }
  };

  // Approve Assignment
  const handleApprove = async (item: ApprovalItem) => {
    if (!currentSchoolId) return;
    setIsProcessingAction(true);
    try {
      const res = await apiFetch<any>(
        `api/v1/homework/${item.id}/approve?schoolId=${currentSchoolId}`,
        { method: 'POST' }
      );

      if (res?.success || (res as any)?.id) {
        setSuccessMessage(`Assignment "${item.title}" approved and published to students.`);
        setInspectingItem(null);
        fetchApprovalsQueue();
        fetchAllAssignments();
      } else {
        alert(res.message || 'Failed to approve assignment.');
      }
    } catch (err: any) {
      alert(err.message || 'Error approving assignment.');
    } finally {
      setIsProcessingAction(false);
    }
  };

  // Return Assignment for Revision
  const handleReturn = async (item: ApprovalItem) => {
    if (!currentSchoolId) return;
    if (!returnReason.trim()) {
      alert('Please provide feedback explaining why the assignment is being returned.');
      return;
    }

    setIsProcessingAction(true);
    try {
      const res = await apiFetch<any>(
        `api/v1/homework/${item.id}/return?schoolId=${currentSchoolId}`,
        {
          method: 'POST',
          body: JSON.stringify({ reason: returnReason.trim() }),
        }
      );

      if (res?.success || (res as any)?.id) {
        setSuccessMessage(`Assignment "${item.title}" returned to teacher for revision.`);
        setInspectingItem(null);
        setReturnReason('');
        fetchApprovalsQueue();
        fetchAllAssignments();
      } else {
        alert(res.message || 'Failed to return assignment.');
      }
    } catch (err: any) {
      alert(err.message || 'Error returning assignment.');
    } finally {
      setIsProcessingAction(false);
    }
  };

  // Filtered queue items
  const filteredQueue = useMemo(() => {
    return queueItems.filter((item) => {
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      const titleMatch = item.title.toLowerCase().includes(q);
      const subjMatch = item.subject?.name?.toLowerCase().includes(q);
      const teacherMatch = item.teacher
        ? `${item.teacher.firstName} ${item.teacher.lastName}`.toLowerCase().includes(q)
        : false;
      return titleMatch || subjMatch || teacherMatch;
    });
  }, [queueItems, searchQuery]);

  return (
    <div className="min-h-screen bg-slate-50 p-6 md:p-8" data-testid="admin-homework-approvals">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Breadcrumb & Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-5">
          <div>
            <div className="flex items-center gap-2 text-sm text-slate-500 mb-1">
              <Link href="/dashboard" className="hover:text-blue-600 flex items-center gap-1">
                <ArrowLeft className="w-4 h-4" /> Admin Dashboard
              </Link>
              <span>/</span>
              <span className="text-slate-800 font-medium">Homework Approvals & Policy</span>
            </div>
            <h1 className="text-2xl md:text-3xl font-bold text-slate-900 tracking-tight">
              Homework & Assignment Oversight
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Review teacher assignment submissions and configure schoolwide publishing policies.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                fetchApprovalsQueue();
                fetchSchoolPolicy();
                fetchAllAssignments();
              }}
              className="inline-flex items-center gap-2 px-3 py-2 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-medium rounded-lg text-sm transition-colors shadow-xs"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Feedback Banners */}
        {successMessage && (
          <div className="flex items-center justify-between p-4 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg text-sm">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              <span>{successMessage}</span>
            </div>
            <button
              onClick={() => setSuccessMessage(null)}
              className="text-emerald-700 hover:text-emerald-900"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {error && (
          <div className="flex items-center justify-between p-4 bg-rose-50 border border-rose-200 text-rose-800 rounded-lg text-sm">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
              <span>{error}</span>
            </div>
            <button onClick={() => setError(null)} className="text-rose-700 hover:text-rose-900">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex items-center gap-2 border-b border-slate-200">
          <button
            onClick={() => setActiveTab('PENDING')}
            className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors flex items-center gap-2 ${
              activeTab === 'PENDING'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
            data-testid="tab-pending-approvals"
          >
            <Clock className="w-4 h-4" />
            <span>Pending Approvals</span>
            {queueItems.length > 0 && (
              <span className="px-2 py-0.5 text-xs bg-amber-100 text-amber-800 rounded-full font-bold">
                {queueItems.length}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('SETTINGS')}
            className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors flex items-center gap-2 ${
              activeTab === 'SETTINGS'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
            data-testid="tab-publishing-policy"
          >
            <Sliders className="w-4 h-4" />
            <span>Publishing Policy Settings</span>
          </button>

          <button
            onClick={() => setActiveTab('ALL')}
            className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors flex items-center gap-2 ${
              activeTab === 'ALL'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
            data-testid="tab-all-assignments"
          >
            <BookOpen className="w-4 h-4" />
            <span>All Assignments ({allItems.length})</span>
          </button>
        </div>

        {/* ============================================================ */}
        {/* TAB 1: PENDING APPROVALS QUEUE */}
        {/* ============================================================ */}
        {activeTab === 'PENDING' && (
          <div className="space-y-4">
            {/* Search filter */}
            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex items-center justify-between gap-4">
              <div className="relative w-full md:w-80">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Filter by teacher, subject, title..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-700"
                  data-testid="queue-search"
                />
              </div>

              <div className="text-xs text-slate-500">
                Showing {filteredQueue.length} pending submissions
              </div>
            </div>

            {isLoading ? (
              <div className="bg-white rounded-xl border border-slate-200 p-12 text-center">
                <RefreshCw className="w-8 h-8 animate-spin text-blue-600 mx-auto mb-3" />
                <p className="text-slate-600 font-medium">Checking moderation queue...</p>
              </div>
            ) : filteredQueue.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200 p-12 text-center space-y-3">
                <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto" />
                <h3 className="text-base font-semibold text-slate-800">Moderation Queue is Empty</h3>
                <p className="text-sm text-slate-500 max-w-md mx-auto">
                  There are no pending teacher homework assignments awaiting administrator review at
                  this time.
                </p>
              </div>
            ) : (
              <div className="space-y-3" data-testid="pending-approvals-list">
                {filteredQueue.map((item) => (
                  <div
                    key={item.id}
                    className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs hover:border-slate-300 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-4"
                    data-testid={`approval-item-${item.id}`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs px-2.5 py-0.5 rounded-full font-medium bg-amber-100 text-amber-800">
                          Pending Approval
                        </span>
                        <span className="text-xs text-slate-500 font-mono">
                          Max: {item.maxScore} pts
                        </span>
                      </div>

                      <div>
                        <h3 className="text-base font-semibold text-slate-900">{item.title}</h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {item.subject?.name} •{' '}
                          {item.classArm ? item.classArm.name : item.class?.name} • Teacher:{' '}
                          <span className="font-medium text-slate-700">
                            {item.teacher
                              ? `${item.teacher.firstName} ${item.teacher.lastName}`
                              : 'Assigned Staff'}
                          </span>
                        </p>
                      </div>

                      {item.description && (
                        <p className="text-xs text-slate-600 line-clamp-2 max-w-2xl">
                          {item.description}
                        </p>
                      )}

                      <div className="flex items-center gap-4 text-xs text-slate-500 pt-1">
                        <span>Due: {new Date(item.dueDate).toLocaleDateString()}</span>
                        {item.attachments && item.attachments.length > 0 && (
                          <span className="flex items-center gap-1 text-blue-600">
                            <Paperclip className="w-3 h-3" />
                            {item.attachments.length} Attachment(s)
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => {
                          setInspectingItem(item);
                          setReturnReason('');
                        }}
                        className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-medium transition-colors"
                        data-testid={`inspect-btn-${item.id}`}
                      >
                        <Eye className="w-4 h-4 inline mr-1" />
                        Inspect Details
                      </button>

                      <ReadOnlyGuard>
                      <button
                        disabled={isProcessingAction}
                        onClick={() => handleApprove(item)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-medium transition-colors shadow-xs"
                        data-testid={`approve-btn-${item.id}`}
                      >
                        <Check className="w-4 h-4" />
                        <span>Approve & Publish</span>
                      </button>
                      </ReadOnlyGuard>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ============================================================ */}
        {/* TAB 2: PUBLISHING POLICY SETTINGS */}
        {/* ============================================================ */}
        {activeTab === 'SETTINGS' && (
          <div className="bg-white rounded-xl border border-slate-200 p-6 md:p-8 space-y-6 shadow-xs" data-testid="policy-settings-card">
            <div className="space-y-1">
              <h2 className="text-lg font-bold text-slate-900">
                Schoolwide Homework Publishing Policy
              </h2>
              <p className="text-xs text-slate-500">
                Determine whether teacher assignments can be distributed autonomously or require
                administrative approval before publication.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Option 1: DIRECT_PUBLISH */}
              <div
                onClick={() => setSelectedPolicy('DIRECT_PUBLISH')}
                className={`p-5 rounded-xl border-2 cursor-pointer transition-all ${
                  selectedPolicy === 'DIRECT_PUBLISH'
                    ? 'border-blue-600 bg-blue-50/50 ring-2 ring-blue-500/20'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
                data-testid="policy-direct-publish-opt"
              >
                <div className="flex items-center justify-between mb-3">
                  <div className="p-2 rounded-lg bg-emerald-100 text-emerald-700">
                    <Send className="w-5 h-5" />
                  </div>
                  {selectedPolicy === 'DIRECT_PUBLISH' && (
                    <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-blue-600 text-white">
                      Selected
                    </span>
                  )}
                </div>
                <h3 className="font-bold text-slate-900">Direct Publishing (Autonomous)</h3>
                <p className="text-xs text-slate-600 mt-1">
                  Subject teachers can draft and publish assignments immediately to students without
                  administrative review. Best for trusted academic teams requiring high agility.
                </p>
              </div>

              {/* Option 2: REQUIRE_APPROVAL */}
              <div
                onClick={() => setSelectedPolicy('REQUIRE_APPROVAL')}
                className={`p-5 rounded-xl border-2 cursor-pointer transition-all ${
                  selectedPolicy === 'REQUIRE_APPROVAL'
                    ? 'border-blue-600 bg-blue-50/50 ring-2 ring-blue-500/20'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
                data-testid="policy-require-approval-opt"
              >
                <div className="flex items-center justify-between mb-3">
                  <div className="p-2 rounded-lg bg-amber-100 text-amber-700">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  {selectedPolicy === 'REQUIRE_APPROVAL' && (
                    <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-blue-600 text-white">
                      Selected
                    </span>
                  )}
                </div>
                <h3 className="font-bold text-slate-900">Require Approval (Moderated)</h3>
                <p className="text-xs text-slate-600 mt-1">
                  Assignments authored by teachers enter a pending review queue. School
                  administrators must review and approve them before they are released to students.
                </p>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 flex items-center justify-between">
              <div className="text-xs text-slate-500">
                Current School Policy: <span className="font-bold text-slate-800">{currentPolicy}</span>
              </div>

              <button
                disabled={isSavingPolicy || selectedPolicy === currentPolicy}
                onClick={handleSavePolicy}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-medium rounded-lg text-sm transition-colors shadow-xs"
                data-testid="save-policy-btn"
              >
                {isSavingPolicy ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <Check className="w-4 h-4" />
                )}
                <span>Save Publishing Policy</span>
              </button>
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* TAB 3: ALL ASSIGNMENTS REGISTRY */}
        {/* ============================================================ */}
        {activeTab === 'ALL' && (
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
            <div className="p-4 border-b border-slate-200 bg-slate-50">
              <h2 className="text-sm font-bold text-slate-900">
                Schoolwide Assignments Directory (Read-Only Oversight)
              </h2>
              <p className="text-xs text-slate-500">
                Complete list of all assignments across class cohorts and academic terms.
              </p>
            </div>

            {allItems.length === 0 ? (
              <div className="p-12 text-center text-slate-500 text-sm">
                No assignments recorded for this school.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {allItems.map((item) => (
                  <div key={item.id} className="p-4 flex items-center justify-between gap-4">
                    <div>
                      <h4 className="font-semibold text-slate-900 text-sm">{item.title}</h4>
                      <p className="text-xs text-slate-500">
                        {item.subject?.name} •{' '}
                        {item.classArm ? item.classArm.name : item.class?.name} • Due:{' '}
                        {new Date(item.dueDate).toLocaleDateString()}
                      </p>
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="text-xs px-2.5 py-0.5 rounded-full font-medium bg-slate-100 text-slate-700">
                        {item.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ============================================================ */}
        {/* INSPECTION & MODERATION DRAWER */}
        {/* ============================================================ */}
        {inspectingItem && (
          <div className="fixed inset-0 z-50 flex items-center justify-end bg-slate-900/40 backdrop-blur-xs">
            <div className="bg-white w-full max-w-2xl h-full shadow-2xl flex flex-col justify-between overflow-hidden" data-testid="inspection-drawer">
              <div className="p-6 border-b border-slate-200 flex items-start justify-between bg-slate-50">
                <div>
                  <span className="text-xs px-2.5 py-0.5 rounded-full font-medium bg-amber-100 text-amber-800">
                    Assignment Moderation
                  </span>
                  <h2 className="text-xl font-bold text-slate-900 mt-2">{inspectingItem.title}</h2>
                  <p className="text-xs text-slate-500">
                    {inspectingItem.subject?.name} •{' '}
                    {inspectingItem.classArm
                      ? inspectingItem.classArm.name
                      : inspectingItem.class?.name}
                  </p>
                </div>
                <button
                  onClick={() => setInspectingItem(null)}
                  className="p-1 rounded-lg hover:bg-slate-200 text-slate-500"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-6 space-y-5">
                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    Teacher Details
                  </h4>
                  <p className="text-sm font-medium text-slate-800">
                    {inspectingItem.teacher
                      ? `${inspectingItem.teacher.firstName} ${inspectingItem.teacher.lastName}`
                      : 'Assigned Staff'}
                  </p>
                </div>

                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    Instructions & Guidelines
                  </h4>
                  <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 whitespace-pre-wrap">
                    {inspectingItem.description || 'No detailed instructions provided.'}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="p-3 bg-slate-50 rounded-lg border border-slate-100">
                    <span className="text-xs text-slate-500">Due Date</span>
                    <p className="text-sm font-semibold text-slate-800">
                      {new Date(inspectingItem.dueDate).toLocaleString()}
                    </p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-lg border border-slate-100">
                    <span className="text-xs text-slate-500">Scoring</span>
                    <p className="text-sm font-semibold text-slate-800">
                      {inspectingItem.maxScore} points (Pass: {inspectingItem.passScore || 'N/A'})
                    </p>
                  </div>
                </div>

                {inspectingItem.attachments && inspectingItem.attachments.length > 0 && (
                  <div>
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                      Attachments ({inspectingItem.attachments.length})
                    </h4>
                    <div className="space-y-1.5">
                      {inspectingItem.attachments.map((att) => (
                        <a
                          key={att.id}
                          href={att.fileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-2 p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-blue-600 hover:underline"
                        >
                          <Paperclip className="w-4 h-4 text-slate-400" />
                          <span className="font-medium">{att.title}</span>
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                {/* Return for Revision Input */}
                <div className="pt-4 border-t border-slate-200 space-y-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                    Return for Revision Feedback
                  </h4>
                  <textarea
                    rows={2}
                    placeholder="Enter specific feedback or reason for returning this assignment..."
                    value={returnReason}
                    onChange={(e) => setReturnReason(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-rose-500"
                    data-testid="return-reason-input"
                  />
                </div>
              </div>

              {/* Drawer Action Bar */}
              <div className="p-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={isProcessingAction}
                  onClick={() => handleReturn(inspectingItem)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg text-xs font-medium transition-colors"
                  data-testid="return-revision-btn"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Return for Revision</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setInspectingItem(null)}
                    className="px-3 py-2 border border-slate-300 text-slate-700 rounded-lg text-xs font-medium hover:bg-slate-100"
                  >
                    Cancel
                  </button>

                  <button
                    disabled={isProcessingAction}
                    onClick={() => handleApprove(inspectingItem)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-medium transition-colors shadow-xs"
                    data-testid="confirm-approve-btn"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Approve & Publish</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
