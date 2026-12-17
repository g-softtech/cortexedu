'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { usePortal } from '@/context/portal-context';
import { apiFetch } from '@/lib/api-client';
import {
  validateHomeworkFile,
  fileToBase64,
  HOMEWORK_FILE_ACCEPT,
  downloadHomeworkAttachment,
} from '@/components/homework/homework-upload-helpers';
import { StudentPortalDisabledBanner } from '@/components/portal/portal-policy-banner';
import {
  BookOpen,
  ArrowLeft,
  Calendar,
  Clock,
  CheckCircle2,
  AlertCircle,
  Paperclip,
  Send,
  Eye,
  RefreshCw,
  Award,
  AlertTriangle,
  Trash2,
  RotateCcw,
  X,
  FileCheck,
  FileText,
} from 'lucide-react';

export type SubmissionStatus =
  | 'PENDING'
  | 'SUBMITTED'
  | 'RESUBMISSION_REQUESTED'
  | 'GRADED'
  | 'LATE_SUBMITTED';

interface HomeworkAttachment {
  id: string;
  title: string;
  fileUrl: string;
  fileType?: string | null;
}

interface StudentHomeworkItem {
  id: string;
  title: string;
  description?: string | null;
  totalMarks: number;
  passMarks?: number | null;
  dueDate: string;
  allowLateSubmission: boolean;
  subject: {
    id: string;
    name: string;
    code: string;
  };
  teacher: {
    id: string;
    firstName: string;
    lastName: string;
  };
  attachments?: HomeworkAttachment[];
  submission?: {
    id: string;
    status: SubmissionStatus;
    submittedAt?: string | null;
    isLate: boolean;
    textSubmission?: string | null;
    score?: number | null;
    feedback?: string | null;
    attachments?: HomeworkAttachment[];
  } | null;
}

export default function StudentHomeworkPage() {
  const { activeContext } = usePortal();

  const [activeTab, setActiveTab] = useState<'ACTIVE' | 'COMPLETED'>('ACTIVE');
  const [homeworkList, setHomeworkList] = useState<StudentHomeworkItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Submission Modal state
  const [submittingItem, setSubmittingItem] = useState<StudentHomeworkItem | null>(null);
  const [submissionText, setSubmissionText] = useState<string>('');
  const [attachmentTitle, setAttachmentTitle] = useState<string>('');
  const [attachmentUrl, setAttachmentUrl] = useState<string>('');
  const [attachments, setAttachments] = useState<Array<{ title: string; fileUrl: string }>>([]);
  const [pendingLocalFiles, setPendingLocalFiles] = useState<File[]>([]);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Inspect Completed Assignment Modal
  const [inspectingItem, setInspectingItem] = useState<StudentHomeworkItem | null>(null);

  const portalConfig = activeContext?.portalConfig;
  const isStudentPortalEnabled = portalConfig?.isStudentPortalEnabled ?? false;
  const activeSchoolId = activeContext?.activeSchool?.id;

  const fetchHomework = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      let url = 'api/v1/homework/student/my-homework';
      if (activeSchoolId) url += `?schoolId=${activeSchoolId}`;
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
    if (isStudentPortalEnabled) {
      fetchHomework();
    }
  }, [isStudentPortalEnabled, fetchHomework]);

  // Open Submission Modal
  const handleOpenSubmission = (item: StudentHomeworkItem) => {
    setSubmittingItem(item);
    setSubmissionText(item.submission?.textSubmission || '');
    setAttachments(
      item.submission?.attachments?.map((a) => ({ title: a.title, fileUrl: a.fileUrl })) || []
    );
    setAttachmentTitle('');
    setAttachmentUrl('');
    setSubmitError(null);
  };

  // Add Attachment to Deliverable
  const handleAddAttachment = () => {
    if (!attachmentTitle.trim() || !attachmentUrl.trim()) return;
    setAttachments([...attachments, { title: attachmentTitle.trim(), fileUrl: attachmentUrl.trim() }]);
    setAttachmentTitle('');
    setAttachmentUrl('');
  };

  const handleRemoveAttachment = (idx: number) => {
    setAttachments(attachments.filter((_, i) => i !== idx));
  };

  // Submit Homework Deliverable
  const handleSubmitDeliverable = async () => {
    if (!submittingItem) return;
    if (!submissionText.trim() && attachments.length === 0 && pendingLocalFiles.length === 0) {
      setSubmitError('Please provide your written answer or attach a deliverable file.');
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);
    setUploadError(null);
    try {
      const res = await apiFetch<any>(`api/v1/homework/${submittingItem.id}/submit`, {
        method: 'POST',
        body: JSON.stringify({
          textSubmission: submissionText.trim() || undefined,
          attachments: attachments.length > 0 ? attachments : undefined,
        }),
      });

      const submissionId = (res as any)?.id || res?.data?.id || (res as any)?.submission?.id;
      if (res?.success || submissionId) {
        if (pendingLocalFiles.length > 0) {
          for (let i = 0; i < pendingLocalFiles.length; i++) {
            const file = pendingLocalFiles[i];
            setUploadStatus(`Uploading ${file.name} (${i + 1}/${pendingLocalFiles.length})...`);
            const contentBase64 = await fileToBase64(file);
            await apiFetch<any>(`api/v1/homework/${submittingItem.id}/upload-binary`, {
              method: 'POST',
              body: JSON.stringify({
                fileName: file.name,
                mimeType: file.type || 'application/octet-stream',
                contentBase64,
                contextType: 'STUDENT_SUBMISSION',
                submissionId: submissionId || undefined,
              }),
            });
          }
          setUploadStatus(null);
        }
        setSuccessMessage(`Assignment "${submittingItem.title}" submitted successfully!`);
        setPendingLocalFiles([]);
        setSubmittingItem(null);
        fetchHomework();
      } else {
        setSubmitError(res.message || 'Failed to submit homework.');
      }
    } catch (err: any) {
      setSubmitError(err.message || 'Error submitting deliverable.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Filter into Active vs Completed
  const { activeItems, completedItems } = useMemo(() => {
    const active: StudentHomeworkItem[] = [];
    const completed: StudentHomeworkItem[] = [];

    for (const h of homeworkList) {
      if (h.submission?.status === 'GRADED') {
        completed.push(h);
      } else {
        active.push(h);
      }
    }
    return { activeItems: active, completedItems: completed };
  }, [homeworkList]);

  if (!isStudentPortalEnabled) {
    return (
      <div className="min-h-screen bg-slate-50 p-6 md:p-8">
        <div className="max-w-4xl mx-auto space-y-6">
          <StudentPortalDisabledBanner schoolName={activeContext?.activeSchool?.name || 'School'} />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 p-6 md:p-8" data-testid="student-homework-workspace">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Breadcrumb & Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-5">
          <div>
            <div className="flex items-center gap-2 text-sm text-slate-500 mb-1">
              <Link href="/portal/student" className="hover:text-blue-600 flex items-center gap-1">
                <ArrowLeft className="w-4 h-4" /> Student Portal
              </Link>
              <span>/</span>
              <span className="text-slate-800 font-medium">My Homework</span>
            </div>
            <h1 className="text-2xl md:text-3xl font-bold text-slate-900 tracking-tight">
              Assignments & Homework
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Access coursework, download teacher instructions, and submit deliverables on time.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => fetchHomework()}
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

        {/* Tab Selector */}
        <div className="flex items-center gap-2 border-b border-slate-200">
          <button
            onClick={() => setActiveTab('ACTIVE')}
            className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors flex items-center gap-2 ${activeTab === 'ACTIVE'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-500 hover:text-slate-700'
              }`}
            data-testid="tab-active-homework"
          >
            <Clock className="w-4 h-4" />
            <span>Active & Due ({activeItems.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('COMPLETED')}
            className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors flex items-center gap-2 ${activeTab === 'COMPLETED'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-500 hover:text-slate-700'
              }`}
            data-testid="tab-completed-homework"
          >
            <Award className="w-4 h-4" />
            <span>Completed & Graded ({completedItems.length})</span>
          </button>
        </div>

        {/* Loading Indicator */}
        {isLoading ? (
          <div className="bg-white rounded-xl border border-slate-200 p-12 text-center">
            <RefreshCw className="w-8 h-8 animate-spin text-blue-600 mx-auto mb-3" />
            <p className="text-slate-600 font-medium">Loading your homework...</p>
          </div>
        ) : activeTab === 'ACTIVE' ? (
          /* ============================================================ */
          /* TAB 1: ACTIVE / DUE ASSIGNMENTS */
          /* ============================================================ */
          activeItems.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-12 text-center space-y-3">
              <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto" />
              <h3 className="text-base font-semibold text-slate-800">You&apos;re All Caught Up!</h3>
              <p className="text-sm text-slate-500 max-w-md mx-auto">
                No active or pending homework assignments found for your class cohort at this time.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5" data-testid="student-active-list">
              {activeItems.map((item) => {
                const isSubmitted =
                  item.submission?.status === 'SUBMITTED' ||
                  item.submission?.status === 'LATE_SUBMITTED';
                const isResubmitReq = item.submission?.status === 'RESUBMISSION_REQUESTED';
                const isOverdue = new Date(item.dueDate) < new Date();

                return (
                  <div
                    key={item.id}
                    className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex flex-col justify-between hover:border-slate-300 transition-colors"
                    data-testid={`student-hw-card-${item.id}`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-blue-100 text-blue-800">
                          {item.subject.name}
                        </span>
                        <span className="text-xs text-slate-500 font-mono">
                          {item.totalMarks} pts
                        </span>
                      </div>

                      <div>
                        <h3 className="font-bold text-slate-900 line-clamp-1">{item.title}</h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Teacher: {item.teacher.firstName} {item.teacher.lastName}
                        </p>
                      </div>

                      {item.description && (
                        <p className="text-xs text-slate-600 line-clamp-3 bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                          {item.description}
                        </p>
                      )}

                      {/* Attached instructions (Teacher Materials) */}
                      {item.attachments &&
                        item.attachments.filter((att: any) => !att.submissionId).length > 0 && (
                          <div className="space-y-1">
                            <span className="text-[11px] font-medium text-slate-500 block">
                              Teacher Materials:
                            </span>
                            {item.attachments
                              .filter((att: any) => !att.submissionId)
                              .map((att: any) => {
                                const label =
                                  att.title || att.fileName || att.originalFileName || 'Attachment';
                                return (
                                  <button
                                    key={att.id}
                                    type="button"
                                    onClick={async () => {
                                      try {
                                        await downloadHomeworkAttachment(att.fileUrl, label);
                                      } catch (err: any) {
                                        setError(err?.message || 'Failed to download attachment.');
                                      }
                                    }}
                                    className="flex items-center gap-1.5 text-xs text-blue-600 hover:underline text-left"
                                  >
                                    <Paperclip className="w-3.5 h-3.5 shrink-0" />
                                    <span className="truncate">{label}</span>
                                  </button>
                                );
                              })}
                          </div>
                        )}

                      {/* Student Submitted Files */}
                      {item.submission?.attachments && item.submission.attachments.length > 0 && (
                        <div className="space-y-1">
                          <span className="text-[11px] font-medium text-emerald-700 block">
                            Your Submitted Files:
                          </span>
                          {item.submission.attachments.map((att: any) => {
                            const label =
                              att.title || att.fileName || att.originalFileName || 'Submitted File';
                            return (
                              <button
                                key={att.id}
                                type="button"
                                onClick={async () => {
                                  try {
                                    await downloadHomeworkAttachment(att.fileUrl, label);
                                  } catch (err: any) {
                                    setError(err?.message || 'Failed to download attachment.');
                                  }
                                }}
                                className="flex items-center gap-1.5 text-xs text-emerald-700 hover:underline text-left"
                              >
                                <Paperclip className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">{label}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {/* Status & Deadline footer */}
                      <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                        <div
                          className={`flex items-center gap-1 font-medium ${isOverdue && !isSubmitted ? 'text-rose-600' : 'text-slate-500'
                            }`}
                        >
                          <Clock className="w-3.5 h-3.5" />
                          <span>Due: {new Date(item.dueDate).toLocaleDateString()}</span>
                        </div>

                        <div>
                          {isResubmitReq ? (
                            <span className="px-2 py-0.5 rounded-full font-bold text-[11px] bg-rose-100 text-rose-800">
                              Revision Requested
                            </span>
                          ) : isSubmitted ? (
                            <span className="px-2 py-0.5 rounded-full font-bold text-[11px] bg-emerald-100 text-emerald-800">
                              Submitted
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full font-medium text-[11px] bg-slate-100 text-slate-700">
                              Pending
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Action Button */}
                    <div className="mt-4 pt-3 border-t border-slate-100">
                      <button
                        onClick={() => handleOpenSubmission(item)}
                        className={`w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${isResubmitReq
                          ? 'bg-rose-600 hover:bg-rose-700 text-white'
                          : isSubmitted
                            ? 'bg-slate-100 hover:bg-slate-200 text-slate-800'
                            : 'bg-blue-600 hover:bg-blue-700 text-white shadow-xs'
                          }`}
                        data-testid={`submit-btn-${item.id}`}
                      >
                        {isResubmitReq ? (
                          <>
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Resubmit Deliverable</span>
                          </>
                        ) : isSubmitted ? (
                          <>
                            <Eye className="w-3.5 h-3.5" />
                            <span>View / Update Submission</span>
                          </>
                        ) : (
                          <>
                            <Send className="w-3.5 h-3.5" />
                            <span>Submit Homework</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : completedItems.length === 0 ? (
          /* ============================================================ */
          /* TAB 2: COMPLETED & GRADED ASSIGNMENTS */
          /* ============================================================ */
          <div className="bg-white rounded-xl border border-slate-200 p-12 text-center space-y-3">
            <Award className="w-12 h-12 text-slate-300 mx-auto" />
            <h3 className="text-base font-semibold text-slate-800">No Graded Assignments Yet</h3>
            <p className="text-sm text-slate-500 max-w-md mx-auto">
              Once your teacher grades your submitted homework, your score and teacher feedback
              will appear here.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5" data-testid="student-completed-list">
            {completedItems.map((item) => (
              <div
                key={item.id}
                className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-3 hover:border-slate-300 transition-colors"
                data-testid={`completed-card-${item.id}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-blue-100 text-blue-800">
                    {item.subject.name}
                  </span>
                  <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-emerald-100 text-emerald-800 font-mono">
                    {item.submission?.score} / {item.totalMarks} pts
                  </span>
                </div>

                <div>
                  <h3 className="font-bold text-slate-900">{item.title}</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Teacher: {item.teacher.firstName} {item.teacher.lastName}
                  </p>
                </div>

                {item.submission?.feedback && (
                  <div className="p-3 bg-emerald-50/70 border border-emerald-200 rounded-lg text-xs space-y-1">
                    <span className="font-bold text-emerald-900 block">Teacher Feedback:</span>
                    <p className="text-emerald-800 italic">
                      &quot;{item.submission.feedback}&quot;
                    </p>
                  </div>
                )}

                <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                  <span>
                    Submitted:{' '}
                    {item.submission?.submittedAt
                      ? new Date(item.submission.submittedAt).toLocaleDateString()
                      : 'N/A'}
                  </span>
                  <button
                    onClick={() => setInspectingItem(item)}
                    className="text-blue-600 hover:underline font-medium"
                  >
                    View Details
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ============================================================ */}
        {/* SUBMISSION MODAL */}
        {/* ============================================================ */}
        {submittingItem && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4 overflow-y-auto">
            <div className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-xl border border-slate-200 space-y-5 my-8" data-testid="student-submission-modal">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <div>
                  <span className="text-xs font-bold text-blue-600 uppercase tracking-wider">
                    {submittingItem.subject.name}
                  </span>
                  <h2 className="text-xl font-bold text-slate-900 mt-0.5">
                    {submittingItem.title}
                  </h2>
                </div>
                <button
                  onClick={() => setSubmittingItem(null)}
                  className="p-1 rounded-lg hover:bg-slate-100 text-slate-500"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {submitError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{submitError}</span>
                </div>
              )}

              {/* Revision feedback banner if requested */}
              {submittingItem.submission?.status === 'RESUBMISSION_REQUESTED' &&
                submittingItem.submission?.feedback && (
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-900 text-xs space-y-1">
                    <span className="font-bold flex items-center gap-1 text-amber-800">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Teacher Revision Instructions:
                    </span>
                    <p className="italic">&quot;{submittingItem.submission.feedback}&quot;</p>
                  </div>
                )}

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Your Response / Answers (Text Deliverable)
                  </label>
                  <textarea
                    rows={5}
                    placeholder="Type or paste your completed homework answers, essay, or summary here..."
                    value={submissionText}
                    onChange={(e) => setSubmissionText(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    data-testid="input-submission-text"
                  />
                </div>

                {/* Attachments Section */}
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <label className="block text-xs font-medium text-slate-700">
                    File Attachments & Cloud Links (Optional)
                  </label>
                  <div className="space-y-2">
                    <label className="flex items-center justify-between gap-2 px-3 py-2 border border-dashed border-slate-300 rounded-lg bg-slate-50/70 hover:bg-slate-100/70 cursor-pointer text-xs text-slate-700">
                      <span className="flex items-center gap-2 font-medium">
                        <Paperclip className="w-3.5 h-3.5 text-slate-500" />
                        Upload from computer (PDF, Images, Office, TXT • max 15 MB)
                      </span>
                      <input
                        type="file"
                        accept={HOMEWORK_FILE_ACCEPT}
                        multiple
                        className="hidden"
                        data-testid="input-student-local-file"
                        onChange={(e) => {
                          setUploadError(null);
                          const files = Array.from(e.target.files || []);
                          const validFiles: File[] = [];
                          for (const file of files) {
                            const check = validateHomeworkFile(file);
                            if (!check.valid) {
                              setUploadError(check.error || 'Invalid file.');
                              continue;
                            }
                            validFiles.push(file);
                          }
                          if (validFiles.length > 0) {
                            setPendingLocalFiles((prev) => [...prev, ...validFiles]);
                          }
                          e.target.value = '';
                        }}
                      />
                    </label>
                    {uploadError && (
                      <p className="text-xs text-rose-600 font-medium">{uploadError}</p>
                    )}
                    {uploadStatus && (
                      <p className="text-xs text-indigo-600 font-medium">{uploadStatus}</p>
                    )}
                    {pendingLocalFiles.length > 0 && (
                      <div className="space-y-1.5">
                        {pendingLocalFiles.map((file, idx) => (
                          <div
                            key={`${file.name}-${idx}`}
                            className="flex items-center justify-between p-2 bg-indigo-50/60 border border-indigo-200 rounded-lg text-xs text-slate-700"
                          >
                            <div className="flex items-center gap-2 truncate">
                              <Paperclip className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                              <span className="font-medium truncate">{file.name}</span>
                              <span className="text-slate-500 text-[11px] shrink-0">
                                ({(file.size / 1024).toFixed(1)} KB)
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setPendingLocalFiles((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="text-rose-500 hover:text-rose-700 ml-2"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="File Title (e.g. Essay Draft DOCX)"
                      value={attachmentTitle}
                      onChange={(e) => setAttachmentTitle(e.target.value)}
                      className="flex-1 px-3 py-1.5 border border-slate-300 rounded-lg text-xs"
                      data-testid="input-student-att-title"
                    />
                    <input
                      type="url"
                      placeholder="https://... file url"
                      value={attachmentUrl}
                      onChange={(e) => setAttachmentUrl(e.target.value)}
                      className="flex-1 px-3 py-1.5 border border-slate-300 rounded-lg text-xs"
                      data-testid="input-student-att-url"
                    />
                    <button
                      type="button"
                      onClick={handleAddAttachment}
                      className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-medium"
                      data-testid="add-student-att-btn"
                    >
                      Add
                    </button>
                  </div>

                  {attachments.length > 0 && (
                    <div className="space-y-1 mt-2">
                      {attachments.map((att, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700"
                        >
                          <div className="flex items-center gap-2 truncate">
                            <Paperclip className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span className="font-medium truncate">{att.title}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveAttachment(idx)}
                            className="text-rose-500 hover:text-rose-700 text-xs ml-2"
                          >
                            Remove
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Modal Actions */}
              <div className="flex items-center justify-between pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setSubmittingItem(null)}
                  className="px-4 py-2 border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg text-sm font-medium"
                  data-testid="cancel-student-submit-btn"
                >
                  Cancel
                </button>

                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleSubmitDeliverable}
                  className="inline-flex items-center gap-2 px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-semibold transition-colors shadow-xs"
                  data-testid="confirm-submit-btn"
                >
                  {isSubmitting ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  <span>Submit Deliverable</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* COMPLETED ASSIGNMENT INSPECTION MODAL */}
        {/* ============================================================ */}
        {inspectingItem && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4 overflow-y-auto">
            <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl border border-slate-200 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="font-bold text-slate-900">{inspectingItem.title}</h3>
                <button
                  onClick={() => setInspectingItem(null)}
                  className="p-1 rounded-lg hover:bg-slate-100 text-slate-500"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between p-3 bg-emerald-50 rounded-lg border border-emerald-200">
                  <span className="font-medium text-emerald-900">Awarded Score:</span>
                  <span className="font-bold font-mono text-sm text-emerald-800">
                    {inspectingItem.submission?.score} / {inspectingItem.totalMarks} points
                  </span>
                </div>

                {inspectingItem.submission?.feedback && (
                  <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                    <span className="font-bold text-slate-700 block mb-1">Teacher Feedback:</span>
                    <p className="text-slate-600 italic">
                      &quot;{inspectingItem.submission.feedback}&quot;
                    </p>
                  </div>
                )}

                <div>
                  <span className="font-bold text-slate-700 block mb-1">Your Submitted Response:</span>
                  <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 text-slate-700 whitespace-pre-wrap">
                    {inspectingItem.submission?.textSubmission || 'No text content.'}
                  </div>
                </div>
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
