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
import {
  BookOpen,
  ArrowLeft,
  Users,
  Calendar,
  Lock,
  Save,
  Send,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Clock,
  Award,
  AlertTriangle,
  Building,
  Search,
  Plus,
  Edit,
  Trash2,
  FileText,
  ChevronRight,
  ShieldCheck,
  Check,
  Eye,
  Filter,
  Paperclip,
  Upload,
  MessageSquare,
  FileCheck,
  RotateCcw,
  X,
} from 'lucide-react';

interface AssignedSubject {
  assignmentId: string;
  subjectId: string;
  subjectName: string;
  subjectCode: string;
  role: string;
}

interface AssignedCohort {
  cohortKey: string;
  classId: string;
  className: string;
  classCode: string;
  classArmId: string | null;
  classArmName: string | null;
  subjects: AssignedSubject[];
}

export type HomeworkStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'PUBLISHED'
  | 'RETURNED_FOR_REVISION'
  | 'CLOSED'
  | 'ARCHIVED';

export type SubmissionStatus =
  | 'PENDING'
  | 'SUBMITTED'
  | 'RESUBMITTED'
  | 'GRADED'
  | 'LATE'
  | 'RETURNED';

interface HomeworkAttachment {
  id: string;
  title: string;
  fileUrl: string;
  fileType?: string | null;
  fileSizeBytes?: number | null;
}

interface HomeworkSubmission {
  id: string;
  studentId: string;
  status: SubmissionStatus;
  submittedAt?: string | null;
  isLate: boolean;
  content?: string | null;
  score?: number | null;
  feedback?: string | null;
  gradedAt?: string | null;
  resubmissionCount: number;
  student?: {
    id: string;
    admissionNumber: string;
    user?: {
      firstName: string;
      lastName: string;
      email: string;
    } | null;
  } | null;
  attachments?: HomeworkAttachment[];
}

interface HomeworkItem {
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
  subject?: { id: string; name: string; code: string };
  class?: { id: string; name: string; code: string };
  classArm?: { id: string; name: string; code: string };
  attachments?: HomeworkAttachment[];
  _count?: { submissions: number };
}

export default function TeacherHomeworkStudioPage() {
  const { activeContext } = usePortal();

  // Teacher context & cohorts
  const [cohorts, setCohorts] = useState<AssignedCohort[]>([]);
  const [selectedCohortKey, setSelectedCohortKey] = useState<string>('ALL');
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('ALL');

  // Homework list state
  const [homeworkList, setHomeworkList] = useState<HomeworkItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // School Publishing Policy
  const [schoolPolicy, setSchoolPolicy] = useState<'DIRECT_PUBLISH' | 'REQUIRE_APPROVAL'>('DIRECT_PUBLISH');

  // Create / Edit Modal
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [isEditing, setIsEditing] = useState<boolean>(false);
  const [activeEditingId, setActiveEditingId] = useState<string | null>(null);

  // Form Fields
  const [formCohortKey, setFormCohortKey] = useState<string>('');
  const [formSubjectId, setFormSubjectId] = useState<string>('');
  const [formTitle, setFormTitle] = useState<string>('');
  const [formDescription, setFormDescription] = useState<string>('');
  const [formDueDate, setFormDueDate] = useState<string>('');
  const [formMaxScore, setFormMaxScore] = useState<number>(20);
  const [formPassScore, setFormPassScore] = useState<number>(10);
  const [formAllowLate, setFormAllowLate] = useState<boolean>(true);
  const [formAttachmentTitle, setFormAttachmentTitle] = useState<string>('');
  const [formAttachmentUrl, setFormAttachmentUrl] = useState<string>('');
  const [formAttachments, setFormAttachments] = useState<Array<{ title: string; fileUrl: string }>>([]);
  const [pendingLocalFiles, setPendingLocalFiles] = useState<File[]>([]);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Submissions Review Drawer
  const [selectedHomework, setSelectedHomework] = useState<HomeworkItem | null>(null);
  const [submissions, setSubmissions] = useState<HomeworkSubmission[]>([]);
  const [isLoadingSubmissions, setIsLoadingSubmissions] = useState<boolean>(false);
  const [activeSubmission, setActiveSubmission] = useState<HomeworkSubmission | null>(null);

  // Grading form state
  const [gradeScore, setGradeScore] = useState<string>('');
  const [gradeFeedback, setGradeFeedback] = useState<string>('');
  const [resubmitReason, setResubmitReason] = useState<string>('');
  const [isGrading, setIsGrading] = useState<boolean>(false);

  const activeSchoolId = activeContext?.activeSchool?.id;
  const activeTerm = activeContext?.activeTerm;
  const activeYear = activeContext?.activeTerm?.academicYear;

  // Initialize dates
  useEffect(() => {
    const now = new Date();
    const nextWeek = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    setFormDueDate(nextWeek.toISOString().slice(0, 16));
  }, []);

  // 1. Fetch Teacher Cohorts
  const fetchCohorts = useCallback(async () => {
    if (!activeSchoolId) return;
    try {
      const res = await apiFetch<any>(`api/v1/portal/teacher/cohorts?schoolId=${activeSchoolId}`);
      if (res.success && res.data) {
        const assignedCohorts: AssignedCohort[] = res.data.cohorts || res.data.assignedCohorts || [];
        setCohorts(assignedCohorts);
        if (assignedCohorts.length > 0) {
          setFormCohortKey(assignedCohorts[0].cohortKey);
          if (assignedCohorts[0].subjects.length > 0) {
            setFormSubjectId(assignedCohorts[0].subjects[0].subjectId);
          }
        }
      }
    } catch {
      // Non-blocking
    }
  }, [activeSchoolId]);

  // 2. Fetch School Policy
  const fetchSchoolPolicy = useCallback(async () => {
    if (!activeSchoolId) return;
    try {
      const res = await apiFetch<any>(`api/v1/homework/school-policy?schoolId=${activeSchoolId}`);
      const policy = (res as any)?.publishingPolicy || res?.data?.publishingPolicy;
      if (policy) {
        setSchoolPolicy(policy);
      }
    } catch {
      // default
    }
  }, [activeSchoolId]);

  // 3. Fetch Homework List
  const fetchHomework = useCallback(async () => {
    if (!activeSchoolId) return;
    setIsLoading(true);
    setError(null);
    try {
      let url = `api/v1/homework?schoolId=${activeSchoolId}`;
      if (selectedSubjectId !== 'ALL') url += `&subjectId=${selectedSubjectId}`;
      if (statusFilter !== 'ALL') url += `&status=${statusFilter}`;

      const res = await apiFetch<any>(url);
      const items = Array.isArray(res as any) ? (res as any) : Array.isArray(res?.data) ? res.data : [];
      setHomeworkList(items);
    } catch (err: any) {
      setError(err.message || 'Error connecting to homework service.');
    } finally {
      setIsLoading(false);
    }
  }, [activeSchoolId, selectedSubjectId, statusFilter]);

  useEffect(() => {
    fetchCohorts();
    fetchSchoolPolicy();
  }, [fetchCohorts, fetchSchoolPolicy]);

  useEffect(() => {
    fetchHomework();
  }, [fetchHomework]);

  // Available subjects for selected cohort in form
  const formAvailableSubjects = useMemo(() => {
    const found = cohorts.find((c) => c.cohortKey === formCohortKey);
    return found ? found.subjects : [];
  }, [cohorts, formCohortKey]);

  // Handle Cohort Change in Form
  const handleFormCohortChange = (cohortKey: string) => {
    setFormCohortKey(cohortKey);
    const found = cohorts.find((c) => c.cohortKey === cohortKey);
    if (found && found.subjects.length > 0) {
      setFormSubjectId(found.subjects[0].subjectId);
    } else {
      setFormSubjectId('');
    }
  };

  // Add Attachment to Form
  const handleAddAttachment = () => {
    if (!formAttachmentTitle.trim() || !formAttachmentUrl.trim()) return;
    setFormAttachments([
      ...formAttachments,
      { title: formAttachmentTitle.trim(), fileUrl: formAttachmentUrl.trim() },
    ]);
    setFormAttachmentTitle('');
    setFormAttachmentUrl('');
  };

  const handleRemoveAttachment = (idx: number) => {
    setFormAttachments(formAttachments.filter((_, i) => i !== idx));
  };

  // Save Homework Draft or Publish
  const handleSaveHomework = async (action: 'DRAFT' | 'PUBLISH') => {
    if (!activeSchoolId) return;
    setFormError(null);

    const cohort = cohorts.find((c) => c.cohortKey === formCohortKey);
    if (!cohort) {
      setFormError('Please select a valid class cohort.');
      return;
    }
    if (!formSubjectId) {
      setFormError('Please select a subject you are assigned to teach.');
      return;
    }
    if (!formTitle.trim()) {
      setFormError('Title is required.');
      return;
    }
    if (!formDueDate) {
      setFormError('Due date is required.');
      return;
    }

    setIsSubmitting(true);
    try {
      const payload: any = {
        title: formTitle.trim(),
        description: formDescription.trim() || 'No description provided.',
        classId: cohort.classId,
        classArmId: cohort.classArmId || undefined,
        subjectId: formSubjectId,
        academicYearId: activeYear?.id,
        termId: activeTerm?.id,
        dueDate: new Date(formDueDate).toISOString(),
        totalMarks: Number(formMaxScore) || 20,
        allowLateSubmission: formAllowLate,
      };

      const endpoint = `api/v1/homework?schoolId=${activeSchoolId}`;
      const res = await apiFetch<any>(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      const createdId = (res as any)?.id || res?.data?.id;
      if (!createdId && !res?.success) {
        throw new Error(res?.message || 'Failed to save homework.');
      }

      if (createdId && pendingLocalFiles.length > 0) {
        for (let i = 0; i < pendingLocalFiles.length; i++) {
          const file = pendingLocalFiles[i];
          setUploadStatus(`Uploading ${file.name} (${i + 1}/${pendingLocalFiles.length})...`);
          const contentBase64 = await fileToBase64(file);
          await apiFetch<any>(`api/v1/homework/${createdId}/upload-binary?schoolId=${activeSchoolId}`, {
            method: 'POST',
            body: JSON.stringify({
              fileName: file.name,
              mimeType: file.type || 'application/octet-stream',
              contentBase64,
              contextType: 'TEACHER_INSTRUCTION',
            }),
          });
        }
        setUploadStatus(null);
      }

      if (action === 'PUBLISH' && createdId) {
        const pubRes = await apiFetch<any>(
          `api/v1/homework/${createdId}/publish?schoolId=${activeSchoolId}`,
          { method: 'POST' }
        );
        if (!(pubRes as any)?.id && !pubRes?.success && !/published successfully/i.test(pubRes?.message || '')) {
          throw new Error(pubRes?.message || 'Draft saved, but failed to publish.');
        }
        setSuccessMessage(
          schoolPolicy === 'REQUIRE_APPROVAL'
            ? 'Assignment submitted for administrator approval.'
            : 'Assignment published directly to students!'
        );
      } else {
        setSuccessMessage('Homework draft saved successfully.');
      }

      setIsModalOpen(false);
      resetForm();
      fetchHomework();
    } catch (err: any) {
      setFormError(err.message || 'Failed to save assignment.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Publish existing draft
  const handlePublishDraft = async (hwId: string) => {
    if (!activeSchoolId) return;
    try {
      const res = await apiFetch<any>(
        `api/v1/homework/${hwId}/publish?schoolId=${activeSchoolId}`,
        { method: 'POST' }
      );
      if (res?.success || (res as any)?.id || /published successfully/i.test(res?.message || '')) {
        setSuccessMessage(
          schoolPolicy === 'REQUIRE_APPROVAL'
            ? 'Assignment submitted for administrator review.'
            : 'Assignment published directly to students.'
        );
        fetchHomework();
      } else {
        setError(res?.message || 'Failed to publish assignment.');
      }
    } catch (err: any) {
      setError(err.message || 'Error publishing assignment.');
    }
  };

  // Close assignment
  const handleCloseAssignment = async (hwId: string) => {
    if (!activeSchoolId) return;
    try {
      const res = await apiFetch<any>(
        `api/v1/homework/${hwId}/close?schoolId=${activeSchoolId}`,
        { method: 'POST' }
      );
      if (res?.success || (res as any)?.id || /published successfully/i.test(res?.message || '')) {
        setSuccessMessage('Assignment marked as closed.');
        fetchHomework();
      } else {
        setError(res?.message || 'Failed to close assignment.');
      }
    } catch (err: any) {
      setError(err.message || 'Error closing assignment.');
    }
  };

  // Open Submissions Drawer
  const handleOpenSubmissions = async (item: HomeworkItem) => {
    setSelectedHomework(item);
    setActiveSubmission(null);
    setIsLoadingSubmissions(true);
    try {
      const res = await apiFetch<any>(
        `api/v1/homework/${item.id}/submissions?schoolId=${activeSchoolId}`
      );
      const items = Array.isArray(res)
        ? res
        : Array.isArray(res?.data)
        ? res.data
        : [];
      setSubmissions(items);
    } catch {
      setSubmissions([]);
    } finally {
      setIsLoadingSubmissions(false);
    }
  };

  // Select a submission to grade
  const handleSelectSubmission = (sub: HomeworkSubmission) => {
    setActiveSubmission(sub);
    setGradeScore(sub.score !== null && sub.score !== undefined ? String(sub.score) : '');
    setGradeFeedback(sub.feedback || '');
    setResubmitReason('');
  };

  // Submit Grade
  const handleSaveGrade = async () => {
    if (!selectedHomework || !activeSubmission || !activeSchoolId) return;
    const scoreNum = parseFloat(gradeScore);
    if (isNaN(scoreNum) || scoreNum < 0 || scoreNum > selectedHomework.maxScore) {
      alert(`Please enter a valid score between 0 and ${selectedHomework.maxScore}`);
      return;
    }

    setIsGrading(true);
    try {
      const res = await apiFetch<any>(
        `api/v1/homework/${selectedHomework.id}/submissions/${activeSubmission.id}/grade?schoolId=${activeSchoolId}`,
        {
          method: 'POST',
          body: JSON.stringify({
            score: scoreNum,
            feedback: gradeFeedback.trim() || undefined,
          }),
        }
      );

      if (res?.success || (res as any)?.id || (res as any)?.submission || (res as any)?.data) {
        setSuccessMessage('Grade recorded and synced to gradebook.');
        // Refresh submissions
        handleOpenSubmissions(selectedHomework);
      } else {
        alert(res.message || 'Failed to record grade.');
      }
    } catch (err: any) {
      alert(err.message || 'Error recording grade.');
    } finally {
      setIsGrading(false);
    }
  };

  // Request Resubmission
  const handleRequestResubmission = async () => {
    if (!selectedHomework || !activeSubmission || !activeSchoolId) return;
    if (!resubmitReason.trim()) {
      alert('Please provide instructions/feedback for why revision is required.');
      return;
    }

    setIsGrading(true);
    try {
      const res = await apiFetch<any>(
        `api/v1/homework/${selectedHomework.id}/submissions/${activeSubmission.id}/resubmit-request?schoolId=${activeSchoolId}`,
        {
          method: 'POST',
          body: JSON.stringify({
            feedback: resubmitReason.trim(),
          }),
        }
      );

      if (res?.success || (res as any)?.id || (res as any)?.submission || (res as any)?.data) {
        setSuccessMessage('Revision requested. Student has been notified.');
        handleOpenSubmissions(selectedHomework);
      } else {
        alert(res.message || 'Failed to request revision.');
      }
    } catch (err: any) {
      alert(err.message || 'Error requesting revision.');
    } finally {
      setIsGrading(false);
    }
  };

  const resetForm = () => {
    setFormTitle('');
    setFormDescription('');
    setFormAttachments([]);
    setFormAttachmentTitle('');
    setFormAttachmentUrl('');
    setPendingLocalFiles([]);
    setUploadStatus(null);
    setUploadError(null);
    setFormMaxScore(20);
    setFormPassScore(10);
    setFormAllowLate(true);
    setIsEditing(false);
    setActiveEditingId(null);
    setFormError(null);
  };

  // Stats calculation
  const stats = useMemo(() => {
    const published = homeworkList.filter((h) => h.status === 'PUBLISHED').length;
    const drafts = homeworkList.filter((h) => h.status === 'DRAFT').length;
    const pendingApproval = homeworkList.filter((h) => h.status === 'PENDING_APPROVAL').length;
    const totalSubmissions = homeworkList.reduce((acc, h) => acc + (h._count?.submissions || 0), 0);
    return { published, drafts, pendingApproval, totalSubmissions };
  }, [homeworkList]);

  // Filtered list
  const filteredHomework = useMemo(() => {
    return homeworkList.filter((h) => {
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const titleMatch = h.title.toLowerCase().includes(query);
        const subjMatch = h.subject?.name?.toLowerCase().includes(query);
        if (!titleMatch && !subjMatch) return false;
      }
      return true;
    });
  }, [homeworkList, searchQuery]);

  return (
    <div className="min-h-screen bg-slate-50 p-6 md:p-8" data-testid="teacher-homework-studio">
      {/* Top Breadcrumb & School Branding */}
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-5">
          <div>
            <div className="flex items-center gap-2 text-sm text-slate-500 mb-1">
              <Link href="/portal/teacher" className="hover:text-blue-600 flex items-center gap-1">
                <ArrowLeft className="w-4 h-4" /> Teacher Portal
              </Link>
              <span>/</span>
              <span className="text-slate-800 font-medium">Homework Studio</span>
            </div>
            <h1 className="text-2xl md:text-3xl font-bold text-slate-900 tracking-tight">
              Assignments & Homework Studio
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Create, distribute, and grade assignments with automated Gradebook synchronization.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                resetForm();
                setIsModalOpen(true);
              }}
              data-testid="create-homework-btn"
              className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg shadow-sm transition-colors text-sm"
            >
              <Plus className="w-4 h-4" />
              <span>Create Assignment</span>
            </button>
          </div>
        </div>

        {/* Alerts & Feedback */}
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

        {/* Policy Notice Badge */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-3">
            <div
              className={`p-2 rounded-lg ${
                schoolPolicy === 'REQUIRE_APPROVAL'
                  ? 'bg-amber-100 text-amber-700'
                  : 'bg-emerald-100 text-emerald-700'
              }`}
            >
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                School Publishing Policy
              </p>
              <p className="text-sm font-medium text-slate-900">
                {schoolPolicy === 'REQUIRE_APPROVAL'
                  ? 'Administrative Approval Required — New assignments undergo review before student dispatch.'
                  : 'Direct Publishing Permitted — Assignments publish immediately upon submission.'}
              </p>
            </div>
          </div>
          <span
            className={`text-xs px-2.5 py-1 rounded-full font-medium ${
              schoolPolicy === 'REQUIRE_APPROVAL'
                ? 'bg-amber-100 text-amber-800'
                : 'bg-emerald-100 text-emerald-800'
            }`}
          >
            {schoolPolicy === 'REQUIRE_APPROVAL' ? 'MODERATED WORKFLOW' : 'AUTONOMOUS WORKFLOW'}
          </span>
        </div>

        {/* Studio Summary Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
            <div className="flex items-center justify-between text-slate-500 mb-2">
              <span className="text-xs font-medium uppercase tracking-wider">Active Published</span>
              <BookOpen className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-2xl font-bold text-slate-900" data-testid="stat-published">
              {stats.published}
            </div>
          </div>

          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
            <div className="flex items-center justify-between text-slate-500 mb-2">
              <span className="text-xs font-medium uppercase tracking-wider">Submissions</span>
              <FileCheck className="w-4 h-4 text-blue-600" />
            </div>
            <div className="text-2xl font-bold text-slate-900" data-testid="stat-submissions">
              {stats.totalSubmissions}
            </div>
          </div>

          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
            <div className="flex items-center justify-between text-slate-500 mb-2">
              <span className="text-xs font-medium uppercase tracking-wider">Under Review</span>
              <Clock className="w-4 h-4 text-amber-600" />
            </div>
            <div className="text-2xl font-bold text-slate-900" data-testid="stat-pending">
              {stats.pendingApproval}
            </div>
          </div>

          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
            <div className="flex items-center justify-between text-slate-500 mb-2">
              <span className="text-xs font-medium uppercase tracking-wider">Drafts</span>
              <Edit className="w-4 h-4 text-slate-500" />
            </div>
            <div className="text-2xl font-bold text-slate-900" data-testid="stat-drafts">
              {stats.drafts}
            </div>
          </div>
        </div>

        {/* Filter & Control Bar */}
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            {/* Subject Selector */}
            <select
              value={selectedSubjectId}
              onChange={(e) => setSelectedSubjectId(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-700"
              data-testid="filter-subject"
            >
              <option value="ALL">All Assigned Subjects</option>
              {Array.from(
                new Map(
                  cohorts.flatMap((c) => c.subjects).map((s) => [s.subjectId, s])
                ).values()
              ).map((s) => (
                <option key={s.subjectId} value={s.subjectId}>
                  {s.subjectName} ({s.subjectCode})
                </option>
              ))}
            </select>

            {/* Status Filter */}
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-700"
              data-testid="filter-status"
            >
              <option value="ALL">All Statuses</option>
              <option value="PUBLISHED">Published</option>
              <option value="PENDING_APPROVAL">Pending Approval</option>
              <option value="DRAFT">Draft</option>
              <option value="RETURNED_FOR_REVISION">Revision Required</option>
              <option value="CLOSED">Closed</option>
            </select>

            <button
              onClick={() => fetchHomework()}
              className="p-2 border border-slate-300 rounded-lg hover:bg-slate-50 text-slate-600 transition-colors"
              title="Refresh assignments"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>

          {/* Search Box */}
          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by title or subject..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-700"
              data-testid="search-input"
            />
          </div>
        </div>

        {/* Homework Items Grid / List */}
        {isLoading ? (
          <div className="bg-white rounded-xl border border-slate-200 p-12 text-center">
            <RefreshCw className="w-8 h-8 animate-spin text-blue-600 mx-auto mb-3" />
            <p className="text-slate-600 font-medium">Loading homework assignments...</p>
          </div>
        ) : filteredHomework.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-12 text-center space-y-4">
            <BookOpen className="w-12 h-12 text-slate-300 mx-auto" />
            <div className="space-y-1">
              <h3 className="text-base font-semibold text-slate-800">No Assignments Found</h3>
              <p className="text-sm text-slate-500 max-w-md mx-auto">
                No homework items match your active filters. Click &quot;Create Assignment&quot; to author a
                new assignment for your class arms.
              </p>
            </div>
            <button
              onClick={() => {
                resetForm();
                setIsModalOpen(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700"
            >
              <Plus className="w-4 h-4" />
              <span>Create First Assignment</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5" data-testid="homework-cards-grid">
            {filteredHomework.map((hw) => {
              const statusColors: Record<HomeworkStatus, { bg: string; text: string; label: string }> = {
                DRAFT: { bg: 'bg-slate-100', text: 'text-slate-700', label: 'Draft' },
                PENDING_APPROVAL: { bg: 'bg-amber-100', text: 'text-amber-800', label: 'Pending Approval' },
                APPROVED: { bg: 'bg-indigo-100', text: 'text-indigo-800', label: 'Approved' },
                PUBLISHED: { bg: 'bg-emerald-100', text: 'text-emerald-800', label: 'Published' },
                RETURNED_FOR_REVISION: { bg: 'bg-rose-100', text: 'text-rose-800', label: 'Revision Needed' },
                CLOSED: { bg: 'bg-slate-200', text: 'text-slate-800', label: 'Closed' },
                ARCHIVED: { bg: 'bg-slate-200', text: 'text-slate-600', label: 'Archived' },
              };
              const badge = statusColors[hw.status] || statusColors.DRAFT;

              return (
                <div
                  key={hw.id}
                  className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex flex-col justify-between hover:border-slate-300 transition-colors"
                  data-testid={`homework-card-${hw.id}`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <span className={`text-xs px-2.5 py-0.5 rounded-full font-medium ${badge.bg} ${badge.text}`}>
                        {badge.label}
                      </span>
                      <span className="text-xs text-slate-500 font-mono">
                        Max: {(hw as any).totalMarks ?? hw.maxScore} pts
                      </span>
                    </div>

                    <div>
                      <h3 className="font-semibold text-slate-900 line-clamp-1">{hw.title}</h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {hw.subject?.name} • {hw.classArm ? hw.classArm.name : hw.class?.name}
                      </p>
                    </div>

                    {hw.description && (
                      <p className="text-xs text-slate-600 line-clamp-2">{hw.description}</p>
                    )}

                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                      <div className="flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        <span>Due: {new Date(hw.dueDate).toLocaleDateString()}</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <FileCheck className="w-3.5 h-3.5 text-blue-600" />
                        <span>{hw._count?.submissions || 0} Submissions</span>
                      </div>
                    </div>
                  </div>

                  {/* Actions Bar */}
                  <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                    <button
                      onClick={() => handleOpenSubmissions(hw)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded-lg text-xs transition-colors"
                      data-testid={`view-submissions-${hw.id}`}
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Review Submissions</span>
                    </button>

                    <div className="flex items-center gap-1.5">
                      {hw.status === 'DRAFT' && (
                        <button
                          onClick={() => handlePublishDraft(hw.id)}
                          className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-medium transition-colors"
                          title="Publish / Submit for Review"
                          data-testid={`publish-btn-${hw.id}`}
                        >
                          <Send className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {hw.status === 'PUBLISHED' && (
                        <button
                          onClick={() => handleCloseAssignment(hw.id)}
                          className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-medium transition-colors"
                          title="Close Assignment"
                        >
                          <Lock className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ============================================================ */}
        {/* CREATE / EDIT HOMEWORK MODAL */}
        {/* ============================================================ */}
        {isModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4 overflow-y-auto">
            <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-xl border border-slate-200 space-y-5 my-8">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">
                    {isEditing ? 'Edit Assignment' : 'Create New Homework Assignment'}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Assign coursework with gradebook component alignment and attachment options.
                  </p>
                </div>
                <button
                  onClick={() => setIsModalOpen(false)}
                  className="p-1 rounded-lg hover:bg-slate-100 text-slate-500"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {formError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="space-y-4 max-h-[70vh] overflow-y-auto pr-2">
                {/* Cohort & Subject Selection */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Target Class Arm <span className="text-rose-500">*</span>
                    </label>
                    <select
                      value={formCohortKey}
                      onChange={(e) => handleFormCohortChange(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                      data-testid="input-cohort"
                    >
                      {cohorts.map((c) => (
                        <option key={c.cohortKey} value={c.cohortKey}>
                          {c.className} {c.classArmName ? `(${c.classArmName})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Assigned Subject <span className="text-rose-500">*</span>
                    </label>
                    <select
                      value={formSubjectId}
                      onChange={(e) => setFormSubjectId(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                      data-testid="input-subject"
                    >
                      {formAvailableSubjects.map((s) => (
                        <option key={s.subjectId} value={s.subjectId}>
                          {s.subjectName} ({s.subjectCode})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Assignment Title */}
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Assignment Title <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Chapter 4: Quadratic Equations Problem Set"
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    data-testid="input-title"
                  />
                </div>

                {/* Description & Instructions */}
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Instructions & Deliverable Guidelines
                  </label>
                  <textarea
                    rows={3}
                    placeholder="Detailed steps, reading references, or specific questions students must complete..."
                    value={formDescription}
                    onChange={(e) => setFormDescription(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    data-testid="input-description"
                  />
                </div>

                {/* Due Date & Scoring */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Submission Deadline <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="datetime-local"
                      value={formDueDate}
                      onChange={(e) => setFormDueDate(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                      data-testid="input-duedate"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Maximum Score
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={formMaxScore}
                      onChange={(e) => setFormMaxScore(Number(e.target.value))}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                      data-testid="input-maxscore"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Pass Score
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={formMaxScore}
                      value={formPassScore}
                      onChange={(e) => setFormPassScore(Number(e.target.value))}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                      data-testid="input-passscore"
                    />
                  </div>
                </div>

                {/* Late Submission Toggle */}
                <div className="flex items-center gap-2 pt-2">
                  <input
                    type="checkbox"
                    id="allowLateCheck"
                    checked={formAllowLate}
                    onChange={(e) => setFormAllowLate(e.target.checked)}
                    className="rounded text-blue-600 focus:ring-blue-500 h-4 w-4"
                  />
                  <label htmlFor="allowLateCheck" className="text-xs text-slate-700 font-medium">
                    Allow late submissions after deadline (flagged as LATE)
                  </label>
                </div>

                {/* Attachments Section */}
                <div className="pt-3 border-t border-slate-100 space-y-3">
                  <label className="block text-xs font-medium text-slate-700">
                    Instructional Attachments & Resource Links (Optional)
                  </label>
                  <div className="space-y-2">
                    <label className="flex items-center justify-between gap-2 px-3 py-2 border border-dashed border-slate-300 rounded-lg bg-slate-50/70 hover:bg-slate-100/70 cursor-pointer text-xs text-slate-700">
                      <span className="flex items-center gap-2 font-medium">
                        <Upload className="w-3.5 h-3.5 text-slate-500" />
                        Upload from computer (PDF, Images, Office, TXT • max 15 MB)
                      </span>
                      <input
                        type="file"
                        accept={HOMEWORK_FILE_ACCEPT}
                        multiple
                        className="hidden"
                        data-testid="input-teacher-local-file"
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
                              <FileText className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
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
                      placeholder="Resource Title (e.g. Worksheet PDF)"
                      value={formAttachmentTitle}
                      onChange={(e) => setFormAttachmentTitle(e.target.value)}
                      className="flex-1 px-3 py-1.5 border border-slate-300 rounded-lg text-xs"
                      data-testid="input-att-title"
                    />
                    <input
                      type="url"
                      placeholder="https://... file url"
                      value={formAttachmentUrl}
                      onChange={(e) => setFormAttachmentUrl(e.target.value)}
                      className="flex-1 px-3 py-1.5 border border-slate-300 rounded-lg text-xs"
                      data-testid="input-att-url"
                    />
                    <button
                      type="button"
                      onClick={handleAddAttachment}
                      className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-medium"
                      data-testid="add-att-btn"
                    >
                      Add Link
                    </button>
                  </div>

                  {formAttachments.length > 0 && (
                    <div className="space-y-1.5 mt-2">
                      {formAttachments.map((att, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700"
                        >
                          <div className="flex items-center gap-2 truncate">
                            <Paperclip className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span className="font-medium truncate">{att.title}</span>
                            <span className="text-slate-400 font-mono text-[11px] truncate">
                              ({att.fileUrl})
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveAttachment(idx)}
                            className="text-rose-500 hover:text-rose-700 ml-2"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Modal Footer Controls */}
              <div className="flex items-center justify-between border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg text-sm font-medium"
                  data-testid="cancel-create-btn"
                >
                  Cancel
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => handleSaveHomework('DRAFT')}
                    className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-sm font-medium transition-colors"
                    data-testid="save-draft-btn"
                  >
                    Save as Draft
                  </button>

                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => handleSaveHomework('PUBLISH')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-medium transition-colors"
                    data-testid="publish-submit-btn"
                  >
                    <Send className="w-4 h-4" />
                    <span>
                      {schoolPolicy === 'REQUIRE_APPROVAL'
                        ? 'Submit for Approval'
                        : 'Publish to Students'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* SUBMISSIONS REVIEW DRAWER / WORKSPACE */}
        {/* ============================================================ */}
        {selectedHomework && (
          <div className="fixed inset-0 z-50 flex items-center justify-end bg-slate-900/40 backdrop-blur-xs">
            <div className="bg-white w-full max-w-3xl h-full shadow-2xl flex flex-col justify-between overflow-hidden" data-testid="submissions-drawer">
              {/* Drawer Header */}
              <div className="p-6 border-b border-slate-200 flex items-start justify-between bg-slate-50">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs px-2.5 py-0.5 rounded-full font-medium bg-blue-100 text-blue-800">
                      Submissions Roster
                    </span>
                    <span className="text-xs text-slate-500 font-mono">
                      Max: {(selectedHomework as any).totalMarks ?? selectedHomework.maxScore} pts
                    </span>
                  </div>
                  <h2 className="text-xl font-bold text-slate-900 mt-1">{selectedHomework.title}</h2>
                  <p className="text-xs text-slate-500">
                    {selectedHomework.subject?.name} •{' '}
                    {selectedHomework.classArm ? selectedHomework.classArm.name : selectedHomework.class?.name}
                  </p>
                </div>
                <button
                  onClick={() => setSelectedHomework(null)}
                  className="p-1 rounded-lg hover:bg-slate-200 text-slate-500"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Drawer Content */}
              <div className="flex-1 overflow-y-auto p-6 space-y-6">
                {isLoadingSubmissions ? (
                  <div className="text-center py-12">
                    <RefreshCw className="w-8 h-8 animate-spin text-blue-600 mx-auto mb-2" />
                    <p className="text-sm text-slate-500">Loading student submissions...</p>
                  </div>
                ) : submissions.length === 0 ? (
                  <div className="text-center py-12 border border-dashed border-slate-200 rounded-xl">
                    <FileCheck className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                    <p className="text-sm font-medium text-slate-700">No Submissions Recorded Yet</p>
                    <p className="text-xs text-slate-400 mt-1">
                      Students enrolled in this cohort will appear here as they submit their deliverables.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Student Deliverables ({submissions.length})
                    </h3>

                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                      {submissions.map((sub) => {
                        const isSelected = activeSubmission?.id === sub.id;
                        return (
                          <div
                            key={sub.id}
                            onClick={() => handleSelectSubmission(sub)}
                            className={`p-4 cursor-pointer transition-colors ${
                              isSelected ? 'bg-blue-50/70 border-l-4 border-l-blue-600' : 'hover:bg-slate-50'
                            }`}
                            data-testid={`submission-row-${sub.id}`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div>
                                <p className="text-sm font-semibold text-slate-900">
                                  {sub.student?.user
                                    ? `${sub.student.user.firstName} ${sub.student.user.lastName}`
                                    : (sub.student as any)?.firstName
                                    ? `${(sub.student as any).firstName} ${(sub.student as any).lastName}`
                                    : 'Student'}
                                </p>
                                <p className="text-xs text-slate-500">
                                  Adm: {sub.student?.admissionNumber || (sub.student as any)?.studentNumber || 'N/A'} • Submitted:{' '}
                                  {sub.submittedAt ? new Date(sub.submittedAt).toLocaleString() : 'Pending'}
                                </p>
                              </div>

                              <div className="flex items-center gap-2">
                                {sub.isLate && (
                                  <span className="text-[11px] px-2 py-0.5 rounded-full font-medium bg-amber-100 text-amber-800">
                                    LATE
                                  </span>
                                )}
                                <span
                                  className={`text-xs px-2.5 py-0.5 rounded-full font-medium ${
                                    sub.status === 'GRADED'
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : sub.status === 'RETURNED'
                                      ? 'bg-rose-100 text-rose-800'
                                      : 'bg-blue-100 text-blue-800'
                                  }`}
                                >
                                  {sub.status === 'GRADED'
                                    ? `${sub.score} / ${(selectedHomework as any).totalMarks ?? selectedHomework.maxScore}`
                                    : sub.status}
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Active Submission Review Panel */}
                    {activeSubmission && (
                      <div className="mt-6 p-5 border border-slate-200 bg-slate-50 rounded-xl space-y-4" data-testid="grading-panel">
                        <div className="border-b border-slate-200 pb-3 flex items-center justify-between">
                          <h4 className="text-sm font-bold text-slate-900">
                            Reviewing:{' '}
                            {activeSubmission.student?.user?.firstName || (activeSubmission.student as any)?.firstName}{' '}
                            {activeSubmission.student?.user?.lastName || (activeSubmission.student as any)?.lastName}
                          </h4>
                          <span className="text-xs text-slate-500">
                            Resubmissions: {activeSubmission.resubmissionCount}
                          </span>
                        </div>

                        {/* Student Deliverable Content */}
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">
                            Student Response / Text Deliverable:
                          </label>
                          <div className="p-3 bg-white border border-slate-200 rounded-lg text-sm text-slate-800 whitespace-pre-wrap">
                            {(activeSubmission as any).textSubmission || activeSubmission.content || (
                              <span className="text-slate-400 italic">No text notes provided.</span>
                            )}
                          </div>
                        </div>

                        {/* Student Attachments */}
                        {activeSubmission.attachments && activeSubmission.attachments.length > 0 && (
                          <div>
                            <label className="block text-xs font-medium text-slate-600 mb-1">
                              Student Attachments:
                            </label>
                            <div className="space-y-1">
                              {activeSubmission.attachments.map((att: any) => {
                                const label =
                                  att.title || att.fileName || att.originalFileName || 'Attachment';
                                return (
                                  <button
                                    key={att.id}
                                    type="button"
                                    onClick={async () => {
                                      try {
                                        await downloadHomeworkAttachment(att.fileUrl, label, {
                                          schoolId: activeSchoolId || undefined,
                                        });
                                      } catch (err: any) {
                                        setError(err?.message || 'Failed to download attachment.');
                                      }
                                    }}
                                    className="w-full flex items-center gap-2 p-2 bg-white border border-slate-200 rounded-lg text-xs text-blue-600 hover:underline text-left"
                                  >
                                    <Paperclip className="w-3.5 h-3.5 shrink-0" />
                                    <span className="truncate">{label}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {/* Grading Form */}
                        <div className="pt-3 border-t border-slate-200 space-y-3">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-xs font-medium text-slate-700 mb-1">
                                Awarded Score (Max {(selectedHomework as any).totalMarks ?? selectedHomework.maxScore})
                              </label>
                              <input
                                type="number"
                                min={0}
                                max={selectedHomework.maxScore}
                                value={gradeScore}
                                onChange={(e) => setGradeScore(e.target.value)}
                                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                data-testid="input-awarded-score"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-slate-700 mb-1">
                                Feedback / Teacher Notes
                              </label>
                              <input
                                type="text"
                                placeholder="Praise or areas for improvement..."
                                value={gradeFeedback}
                                onChange={(e) => setGradeFeedback(e.target.value)}
                                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                data-testid="input-teacher-feedback"
                              />
                            </div>
                          </div>

                          <div className="flex items-center justify-between pt-2">
                            <button
                              type="button"
                              disabled={isGrading}
                              onClick={handleSaveGrade}
                              className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-medium rounded-lg text-xs transition-colors"
                              data-testid="save-grade-btn"
                            >
                              <Save className="w-3.5 h-3.5" />
                              <span>Save Grade & Sync Gradebook</span>
                            </button>

                            <button
                              type="button"
                              disabled={isGrading}
                              onClick={() => {
                                const reason = prompt('Enter instructions for revision:');
                                if (reason) {
                                  setResubmitReason(reason);
                                  handleRequestResubmission();
                                }
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 font-medium rounded-lg text-xs border border-rose-200 transition-colors"
                              data-testid="request-resubmit-btn"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Request Resubmission</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Drawer Footer */}
              <div className="p-4 border-t border-slate-200 bg-slate-50 flex justify-end">
                <button
                  onClick={() => setSelectedHomework(null)}
                  className="px-4 py-2 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 rounded-lg text-xs font-medium"
                  data-testid="close-submissions-roster-btn"
                >
                  Close Roster
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
