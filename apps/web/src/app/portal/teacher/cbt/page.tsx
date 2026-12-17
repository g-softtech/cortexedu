'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { usePortal } from '@/context/portal-context';
import { apiFetch } from '@/lib/api-client';
import {
  Laptop,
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
  FileQuestion,
  CheckSquare,
  PlayCircle,
  StopCircle,
  FileSpreadsheet,
  ChevronRight,
  ShieldCheck,
  Check,
  Eye,
  Sliders,
  Link2,
  X,
  KeyRound,
  BarChart3,
} from 'lucide-react';
import { ExamCredentialsModal } from '@/components/cbt/exam-credentials-modal';
import { CBTResultsModal } from '@/components/cbt/cbt-results-modal';

interface GradebookComponentOption {
  id: string;
  title: string;
  maxScore: number;
  weight: number;
  assessmentTypeCode?: string;
  assessmentTypeName?: string;
}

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

export type CBTExamStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'RETURNED_FOR_CORRECTION'
  | 'PUBLISHED'
  | 'CLOSED';

interface CBTOption {
  id?: string;
  content: string;
  isCorrect: boolean;
  orderIndex?: number;
}

interface CBTQuestion {
  id?: string;
  questionType: string;
  questionText: string;
  explanation?: string;
  points: number;
  orderIndex?: number;
  options: CBTOption[];
}

interface CBTExam {
  id: string;
  tenantId: string;
  schoolId: string;
  academicYearId: string;
  termId: string;
  subjectId: string;
  classId?: string | null;
  classArmId?: string | null;
  assessmentComponentId?: string | null;
  title: string;
  instructions?: string | null;
  durationMinutes: number;
  totalMarks: number;
  passMarks?: number | null;
  startDateTime: string;
  endDateTime: string;
  randomizeQuestions: boolean;
  randomizeOptions: boolean;
  allowReview: boolean;
  showScoreImmediate: boolean;
  status: CBTExamStatus;
  isGradebookSynced: boolean;
  approvalStatus?: string;
  rejectionReason?: string;
  createdAt: string;
  updatedAt: string;
  subject?: { id: string; name: string; code: string };
  class?: { id: string; name: string; code: string };
  classArm?: { id: string; name: string; code: string };
  questions?: CBTQuestion[];
  _count?: { questions: number; attempts: number };
}

export default function TeacherCbtPage() {
  const { activeContext } = usePortal();

  // Cohorts & Context
  const [cohorts, setCohorts] = useState<AssignedCohort[]>([]);
  const [selectedCohortKey, setSelectedCohortKey] = useState<string>('ALL');
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('ALL');

  // Exams state
  const [exams, setExams] = useState<CBTExam[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // Modals state
  const [isCreateModalOpen, setIsCreateModalOpen] = useState<boolean>(false);
  const [isQuestionDrawerOpen, setIsQuestionDrawerOpen] = useState<boolean>(false);
  const [activeExam, setActiveExam] = useState<CBTExam | null>(null);
  const [activeQuestions, setActiveQuestions] = useState<CBTQuestion[]>([]);
  const [isSavingQuestions, setIsSavingQuestions] = useState<boolean>(false);
  const [isPerformingAction, setIsPerformingAction] = useState<boolean>(false);

  // Create Form State
  const [newTitle, setNewTitle] = useState<string>('');
  const [newInstructions, setNewInstructions] = useState<string>('');
  const [newCohortKey, setNewCohortKey] = useState<string>('');
  const [newSubjectId, setNewSubjectId] = useState<string>('');
  const [newDuration, setNewDuration] = useState<number>(30);
  const [newTotalMarks, setNewTotalMarks] = useState<number>(20);
  const [newPassMarks, setNewPassMarks] = useState<number>(10);
  const [newStartDate, setNewStartDate] = useState<string>('');
  const [newEndDate, setNewEndDate] = useState<string>('');
  const [newRandomizeQ, setNewRandomizeQ] = useState<boolean>(true);
  const [newRandomizeOpt, setNewRandomizeOpt] = useState<boolean>(true);
  const [newAllowReview, setNewAllowReview] = useState<boolean>(true);
  const [newShowScoreImmediate, setNewShowScoreImmediate] = useState<boolean>(false);
  const [newAssessmentComponentId, setNewAssessmentComponentId] = useState<string>('');
  const [createModalComponents, setCreateModalComponents] = useState<GradebookComponentOption[]>([]);
  const [createError, setCreateError] = useState<string | null>(null);

  // Link Component Modal State (for existing draft exams)
  const [linkExam, setLinkExam] = useState<CBTExam | null>(null);
  const [linkComponents, setLinkComponents] = useState<GradebookComponentOption[]>([]);
  const [selectedLinkComponentId, setSelectedLinkComponentId] = useState<string>('');
  const [isLoadingLinkComponents, setIsLoadingLinkComponents] = useState<boolean>(false);
  const [isSavingLinkComponent, setIsSavingLinkComponent] = useState<boolean>(false);
  const [linkComponentError, setLinkComponentError] = useState<string | null>(null);
  const [credentialsExam, setCredentialsExam] = useState<CBTExam | null>(null);
  const [resultsExam, setResultsExam] = useState<CBTExam | null>(null);

  const activeSchoolId = activeContext?.activeSchool?.id;
  const activeTerm = activeContext?.activeTerm;
  const activeYear = activeContext?.activeTerm?.academicYear;

  // Initialize dates
  useEffect(() => {
    const now = new Date();
    const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    setNewStartDate(now.toISOString().slice(0, 16));
    setNewEndDate(tomorrow.toISOString().slice(0, 16));
  }, []);

  // 1. Fetch Teacher Cohorts & Assignments
  const fetchCohorts = useCallback(async () => {
    if (!activeSchoolId) return;
    try {
      const res = await apiFetch<any>(`api/v1/portal/teacher/cohorts?schoolId=${activeSchoolId}`);
      if (res.success && res.data) {
        const assignedCohorts: AssignedCohort[] = res.data.cohorts || res.data.assignedCohorts || [];
        setCohorts(assignedCohorts);
        if (assignedCohorts.length > 0) {
          setNewCohortKey(assignedCohorts[0].cohortKey);
          if (assignedCohorts[0].subjects.length > 0) {
            setNewSubjectId(assignedCohorts[0].subjects[0].subjectId);
          }
        }
      }
    } catch {
      // Ignore
    }
  }, [activeSchoolId]);

  useEffect(() => {
    fetchCohorts();
  }, [fetchCohorts]);

  // 2. Fetch Exams List
  const fetchExams = useCallback(async () => {
    if (!activeSchoolId) return;
    setIsLoading(true);
    setError(null);
    try {
      const url = `api/v1/cbt/exams?schoolId=${activeSchoolId}`;
      const res = await apiFetch<any>(url);
      if (res.success && res.data) {
        const items = Array.isArray(res.data) ? res.data : res.data.items || [];
        setExams(items);
      } else {
        setError(res.message || 'Failed to retrieve assessment list');
      }
    } catch (err: any) {
      setError(err.message || 'Error connecting to CBT service');
    } finally {
      setIsLoading(false);
    }
  }, [activeSchoolId]);

  useEffect(() => {
    fetchExams();
  }, [fetchExams]);

  // Available subjects for selected cohort in create modal
  const createModalSubjects = useMemo(() => {
    const found = cohorts.find((c) => c.cohortKey === newCohortKey);
    return found ? found.subjects : [];
  }, [cohorts, newCohortKey]);

  useEffect(() => {
    if (createModalSubjects.length > 0 && !createModalSubjects.some((s) => s.subjectId === newSubjectId)) {
      setNewSubjectId(createModalSubjects[0].subjectId);
    }
  }, [createModalSubjects, newSubjectId]);

  // Helper: fetch authoritative gradebook components for a cohort + subject
  const fetchGradebookComponentsForCohort = useCallback(
    async (classId: string, classArmId: string | null | undefined, subjectId: string): Promise<GradebookComponentOption[]> => {
      if (!activeSchoolId || !activeYear?.id || !activeTerm?.id || !classId || !subjectId) return [];
      let url = `api/v1/academics/teacher-gradebook/matrix?schoolId=${activeSchoolId}&academicYearId=${activeYear.id}&termId=${activeTerm.id}&classId=${classId}&subjectId=${subjectId}`;
      if (classArmId) url += `&classArmId=${classArmId}`;
      const res = await apiFetch<any>(url);
      if (res.success && res.data?.components) {
        return res.data.components;
      }
      return [];
    },
    [activeSchoolId, activeYear?.id, activeTerm?.id]
  );

  useEffect(() => {
    if (!isCreateModalOpen) return;
    const cohort = cohorts.find((c) => c.cohortKey === newCohortKey);
    if (!cohort || !newSubjectId) {
      setCreateModalComponents([]);
      setNewAssessmentComponentId('');
      return;
    }
    let cancelled = false;
    fetchGradebookComponentsForCohort(cohort.classId, cohort.classArmId, newSubjectId)
      .then((comps) => {
        if (cancelled) return;
        setCreateModalComponents(comps);
        const cbtComp =
          comps.find((c) => c.assessmentTypeCode?.includes('CBT') || c.title.toLowerCase().includes('cbt')) || comps[0];
        if (cbtComp) {
          setNewAssessmentComponentId(cbtComp.id);
        } else {
          setNewAssessmentComponentId('');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setCreateModalComponents([]);
          setNewAssessmentComponentId('');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isCreateModalOpen, cohorts, newCohortKey, newSubjectId, fetchGradebookComponentsForCohort]);

  // Summary Metrics
  const metrics = useMemo(() => {
    const total = exams.length;
    let draft = 0;
    let pending = 0;
    let approved = 0;
    let published = 0;
    let closed = 0;

    for (const e of exams) {
      if (e.status === 'DRAFT') draft++;
      else if (e.status === 'PENDING_APPROVAL') pending++;
      else if (e.status === 'APPROVED') approved++;
      else if (e.status === 'PUBLISHED') published++;
      else if (e.status === 'CLOSED') closed++;
    }

    return { total, draft, pending, approved, published, closed };
  }, [exams]);

  // Filtered Exams
  const filteredExams = useMemo(() => {
    return exams.filter((e) => {
      const q = searchQuery.toLowerCase();
      const matchesSearch =
        !q ||
        e.title.toLowerCase().includes(q) ||
        (e.subject && e.subject.name.toLowerCase().includes(q)) ||
        (e.class && e.class.name.toLowerCase().includes(q));

      if (!matchesSearch) return false;

      if (statusFilter !== 'ALL' && e.status !== statusFilter) return false;

      if (selectedCohortKey !== 'ALL') {
        const cohort = cohorts.find((c) => c.cohortKey === selectedCohortKey);
        if (cohort) {
          if (e.classId !== cohort.classId) return false;
          if (cohort.classArmId && e.classArmId !== cohort.classArmId) return false;
        }
      }

      if (selectedSubjectId !== 'ALL' && e.subjectId !== selectedSubjectId) return false;

      return true;
    });
  }, [exams, searchQuery, statusFilter, selectedCohortKey, selectedSubjectId, cohorts]);

  // Handle Create Draft Exam
  const handleCreateExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSchoolId || !activeYear?.id || !activeTerm?.id) {
      setCreateError('Active school session and term context required.');
      return;
    }

    if (!newTitle.trim()) {
      setCreateError('Exam title is required.');
      return;
    }

    const cohort = cohorts.find((c) => c.cohortKey === newCohortKey);
    if (!cohort || !newSubjectId) {
      setCreateError('Valid class and subject assignment required.');
      return;
    }

    setCreateError(null);
    setIsPerformingAction(true);

    try {
      const payload = {
        schoolId: activeSchoolId,
        academicYearId: activeYear.id,
        termId: activeTerm.id,
        subjectId: newSubjectId,
        classId: cohort.classId,
        classArmId: cohort.classArmId || undefined,
        assessmentComponentId: newAssessmentComponentId || undefined,
        title: newTitle.trim(),
        instructions: newInstructions.trim() || undefined,
        durationMinutes: Number(newDuration),
        totalMarks: Number(newTotalMarks),
        passMarks: Number(newPassMarks) || undefined,
        startDateTime: new Date(newStartDate).toISOString(),
        endDateTime: new Date(newEndDate).toISOString(),
        randomizeQuestions: newRandomizeQ,
        randomizeOptions: newRandomizeOpt,
        allowReview: newAllowReview,
        showScoreImmediate: newShowScoreImmediate,
      };

      const res = await apiFetch<any>('api/v1/cbt/exams', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      if (res.success && res.data) {
        setSuccessMessage(`Assessment draft "${newTitle}" created successfully.`);
        setIsCreateModalOpen(false);
        setNewTitle('');
        setNewInstructions('');
        await fetchExams();
      } else {
        setCreateError(res.message || 'Failed to create assessment draft.');
      }
    } catch (err: any) {
      setCreateError(err.message || 'Error creating assessment draft.');
    } finally {
      setIsPerformingAction(false);
    }
  };

  // Open Question Authoring Drawer
  const handleOpenQuestions = async (exam: CBTExam) => {
    setActiveExam(exam);
    setIsQuestionDrawerOpen(true);
    setIsSavingQuestions(false);

    try {
      const res = await apiFetch<any>(`api/v1/cbt/exams/${exam.id}?schoolId=${activeSchoolId}`);
      if (res.success && res.data) {
        const fullExam = res.data;
        setActiveExam(fullExam);
        setActiveQuestions(fullExam.questions || []);
      }
    } catch {
      setActiveQuestions(exam.questions || []);
    }
  };

  // Open Link Gradebook Component Modal for existing draft exam
  const handleOpenLinkComponentModal = async (exam: CBTExam) => {
    setLinkExam(exam);
    setLinkComponentError(null);
    setSelectedLinkComponentId(exam.assessmentComponentId || '');
    setIsLoadingLinkComponents(true);
    try {
      const comps = await fetchGradebookComponentsForCohort(
        exam.classId || '',
        exam.classArmId,
        exam.subjectId
      );
      setLinkComponents(comps);
      if (!exam.assessmentComponentId && comps.length > 0) {
        const preferred =
          comps.find((c) => c.assessmentTypeCode?.includes('CBT') || c.title.toLowerCase().includes('cbt')) || comps[0];
        setSelectedLinkComponentId(preferred.id);
      }
    } catch (err: any) {
      setLinkComponentError(err?.message || 'Failed to load gradebook components.');
    } finally {
      setIsLoadingLinkComponents(false);
    }
  };

  const handleSaveLinkComponent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkExam || !activeSchoolId || !selectedLinkComponentId) {
      setLinkComponentError('Please select a gradebook assessment component.');
      return;
    }
    const chosen = linkComponents.find((c) => c.id === selectedLinkComponentId);
    setIsSavingLinkComponent(true);
    setLinkComponentError(null);
    try {
      const res = await apiFetch<any>(`api/v1/cbt/exams/${linkExam.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          schoolId: activeSchoolId,
          assessmentComponentId: selectedLinkComponentId,
          ...(chosen ? { totalMarks: Number(chosen.maxScore) } : {}),
        }),
      });
      if (res.success) {
        setSuccessMessage(
          `Linked "${linkExam.title}" to gradebook component "${chosen?.title || 'Selected Component'}".`
        );
        setLinkExam(null);
        await fetchExams();
      } else {
        setLinkComponentError(res.message || 'Failed to link gradebook component.');
      }
    } catch (err: any) {
      setLinkComponentError(err?.message || 'Error linking gradebook component.');
    } finally {
      setIsSavingLinkComponent(false);
    }
  };

  // Add Question Template
  const handleAddQuestion = () => {
    const newQ: CBTQuestion = {
      questionType: 'SINGLE_CHOICE',
      questionText: '',
      points: 2,
      orderIndex: activeQuestions.length + 1,
      options: [
        { content: '', isCorrect: true, orderIndex: 1 },
        { content: '', isCorrect: false, orderIndex: 2 },
        { content: '', isCorrect: false, orderIndex: 3 },
        { content: '', isCorrect: false, orderIndex: 4 },
      ],
    };
    setActiveQuestions([...activeQuestions, newQ]);
  };

  // Save / Sync Questions to Backend
  const handleSyncQuestions = async () => {
    if (!activeExam || !activeSchoolId) return;

    for (let i = 0; i < activeQuestions.length; i++) {
      const q = activeQuestions[i];
      if (!q.questionText.trim()) {
        setError(`Question #${i + 1} has empty question text.`);
        return;
      }
      if (q.options.length < 2) {
        setError(`Question #${i + 1} must have at least 2 options.`);
        return;
      }
      if (!q.options.some((o) => o.isCorrect)) {
        setError(`Question #${i + 1} must have at least one correct option.`);
        return;
      }
    }

    setIsSavingQuestions(true);
    setError(null);

    try {
      const payload = {
        schoolId: activeSchoolId,
        questions: activeQuestions.map((q, qIdx) => ({
          id: q.id,
          questionType: q.questionType,
          questionText: q.questionText.trim(),
          explanation: q.explanation?.trim() || undefined,
          points: Number(q.points),
          orderIndex: qIdx + 1,
          options: q.options.map((opt, optIdx) => ({
            id: opt.id,
            content: opt.content.trim(),
            isCorrect: opt.isCorrect,
            orderIndex: optIdx + 1,
          })),
        })),
      };

      const res = await apiFetch<any>(`api/v1/cbt/exams/${activeExam.id}/questions`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });

      if (res.success) {
        setSuccessMessage(`Saved ${activeQuestions.length} questions for "${activeExam.title}".`);
        setIsQuestionDrawerOpen(false);
        await fetchExams();
      } else {
        setError(res.message || 'Failed to sync questions.');
      }
    } catch (err: any) {
      setError(err.message || 'Error saving questions.');
    } finally {
      setIsSavingQuestions(false);
    }
  };

  // Submit Exam for Approval
  const handleSubmitForApproval = async (exam: CBTExam) => {
    if (!activeSchoolId) return;
    setIsPerformingAction(true);
    setError(null);
    try {
      const res = await apiFetch<any>(`api/v1/cbt/exams/${exam.id}/submit`, {
        method: 'POST',
        body: JSON.stringify({ schoolId: activeSchoolId }),
      });

      if (res.success) {
        setSuccessMessage(`Assessment "${exam.title}" submitted for administrative approval.`);
        await fetchExams();
      } else {
        setError(res.message || 'Failed to submit assessment for approval.');
      }
    } catch (err: any) {
      setError(err.message || 'Error submitting assessment.');
    } finally {
      setIsPerformingAction(false);
    }
  };

  // Publish Exam (if Approved)
  const handlePublishExam = async (exam: CBTExam) => {
    if (!activeSchoolId) return;
    setIsPerformingAction(true);
    setError(null);
    try {
      const res = await apiFetch<any>(`api/v1/cbt/exams/${exam.id}/publish`, {
        method: 'POST',
        body: JSON.stringify({ schoolId: activeSchoolId }),
      });

      if (res.success) {
        setSuccessMessage(`Assessment "${exam.title}" published and activated for candidate taking.`);
        await fetchExams();
      } else {
        setError(res.message || 'Failed to publish assessment.');
      }
    } catch (err: any) {
      setError(err.message || 'Error publishing assessment.');
    } finally {
      setIsPerformingAction(false);
    }
  };

  // Close Exam
  const handleCloseExam = async (exam: CBTExam) => {
    if (!activeSchoolId) return;
    setIsPerformingAction(true);
    setError(null);
    try {
      const res = await apiFetch<any>(`api/v1/cbt/exams/${exam.id}/close`, {
        method: 'POST',
        body: JSON.stringify({ schoolId: activeSchoolId, reason: 'Teacher concluded examination window' }),
      });

      if (res.success) {
        setSuccessMessage(`Assessment "${exam.title}" concluded and closed.`);
        await fetchExams();
      } else {
        setError(res.message || 'Failed to close assessment.');
      }
    } catch (err: any) {
      setError(err.message || 'Error closing assessment.');
    } finally {
      setIsPerformingAction(false);
    }
  };

  // Sync to Gradebook
  const handleSyncGradebook = async (exam: CBTExam) => {
    if (!activeSchoolId) return;
    setIsPerformingAction(true);
    setError(null);
    try {
      const res = await apiFetch<any>(`api/v1/cbt/exams/${exam.id}/sync-gradebook`, {
        method: 'POST',
        body: JSON.stringify({ schoolId: activeSchoolId }),
      });

      if (res.success) {
        setSuccessMessage(`Scores for "${exam.title}" successfully synced to academic gradebook.`);
        await fetchExams();
      } else {
        setError(res.message || 'Failed to sync scores to gradebook.');
      }
    } catch (err: any) {
      setError(err.message || 'Error syncing to gradebook.');
    } finally {
      setIsPerformingAction(false);
    }
  };

  return (
    <div className="portal-page-container" id="teacher-cbt-studio">
      {/* 1. Page Header */}
      <div className="portal-header-section">
        <Link
          href="/portal/teacher"
          className="back-link"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.5rem',
            color: 'var(--gold-glow)',
            textDecoration: 'none',
            fontSize: '0.875rem',
            marginBottom: '0.75rem',
          }}
        >
          <ArrowLeft size={16} />
          <span>Back to Teacher Dashboard</span>
        </Link>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <h1 className="portal-page-title">CBT Assessment Studio & Question Bank</h1>
            <p className="portal-page-subtitle">
              Author continuous assessments, manage question banks, dispatch for administrative approval, and synchronize scores
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
            <button
              onClick={fetchExams}
              className="portal-refresh-btn"
              title="Refresh assessment list"
              disabled={isLoading}
            >
              <RefreshCw size={16} className={isLoading ? 'animate-spin' : ''} />
              <span className="hide-mobile">Refresh</span>
            </button>
            <button
              onClick={() => setIsCreateModalOpen(true)}
              className="btn btn-primary"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.5rem 1rem',
                borderRadius: '6px',
                background: 'var(--gold-glow)',
                color: '#0A192E',
                fontWeight: 700,
                fontSize: '0.85rem',
                border: 'none',
                cursor: 'pointer',
              }}
            >
              <Plus size={16} />
              <span>New Assessment</span>
            </button>
          </div>
        </div>
      </div>

      {/* Global Alerts */}
      {error && (
        <div className="portal-alert error" style={{ marginTop: '1rem' }}>
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}
      {successMessage && (
        <div className="portal-alert success" style={{ marginTop: '1rem' }}>
          <CheckCircle2 size={18} />
          <span>{successMessage}</span>
        </div>
      )}

      {/* 2. Summary Metric Cards */}
      <div className="portal-metrics-grid" style={{ marginTop: '1.25rem' }}>
        <div className="metric-card gold">
          <div className="metric-card-header">
            <span className="metric-label">Total Assessments</span>
            <div className="metric-icon-box">
              <Laptop size={18} className="text-gold" />
            </div>
          </div>
          <div className="metric-card-body">
            <span className="metric-value">{metrics.total}</span>
            <span className="metric-subtext">Authored CBT evaluations</span>
          </div>
        </div>

        <div className="metric-card teal">
          <div className="metric-card-header">
            <span className="metric-label">Drafts & Editing</span>
            <div className="metric-icon-box">
              <Edit size={18} className="text-teal" />
            </div>
          </div>
          <div className="metric-card-body">
            <span className="metric-value">{metrics.draft}</span>
            <span className="metric-subtext">Questions in authoring</span>
          </div>
        </div>

        <div className="metric-card gold">
          <div className="metric-card-header">
            <span className="metric-label">Pending Approval</span>
            <div className="metric-icon-box">
              <Clock size={18} className="text-gold" />
            </div>
          </div>
          <div className="metric-card-body">
            <span className="metric-value">{metrics.pending}</span>
            <span className="metric-subtext">Dispatched to administration</span>
          </div>
        </div>

        <div className="metric-card emerald">
          <div className="metric-card-header">
            <span className="metric-label">Approved & Active</span>
            <div className="metric-icon-box">
              <PlayCircle size={18} className="text-emerald" />
            </div>
          </div>
          <div className="metric-card-body">
            <span className="metric-value">{metrics.approved + metrics.published}</span>
            <span className="metric-subtext">Approved or currently live</span>
          </div>
        </div>
      </div>

      {/* 3. Toolbar & Cohort Filtering */}
      <div className="portal-section-card" style={{ marginTop: '1.25rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
          {/* Search & Status */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', flex: 1 }}>
            <div className="search-input-wrapper" style={{ position: 'relative', minWidth: '220px', maxWidth: '320px', flex: 1 }}>
              <Search size={14} style={{ position: 'absolute', left: '10px', top: '10px', color: 'var(--text-secondary)' }} />
              <input
                type="text"
                placeholder="Search assessment title or subject..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{
                  width: '100%',
                  padding: '0.45rem 0.75rem 0.45rem 2rem',
                  borderRadius: '6px',
                  background: 'rgba(10, 25, 47, 0.7)',
                  border: '1px solid var(--border-color)',
                  color: 'var(--text-primary)',
                  fontSize: '0.85rem',
                  outline: 'none',
                }}
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              style={{
                background: 'rgba(10, 25, 47, 0.7)',
                border: '1px solid var(--border-color)',
                color: 'var(--text-primary)',
                padding: '0.45rem 0.75rem',
                borderRadius: '6px',
                fontSize: '0.85rem',
                outline: 'none',
              }}
            >
              <option value="ALL">All Statuses ({exams.length})</option>
              <option value="DRAFT">Drafts ({metrics.draft})</option>
              <option value="PENDING_APPROVAL">Pending Approval ({metrics.pending})</option>
              <option value="APPROVED">Approved ({metrics.approved})</option>
              <option value="PUBLISHED">Published Live ({metrics.published})</option>
              <option value="CLOSED">Closed ({metrics.closed})</option>
            </select>
          </div>

          {/* Academic Context Indicators */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
              <Calendar size={14} className="text-gold" />
              <span>{activeYear?.name || 'Active Session'}</span>
            </span>
            <span>•</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
              <Clock size={14} className="text-teal" />
              <span>{activeTerm?.name || 'Active Term'}</span>
            </span>
          </div>
        </div>
      </div>

      {/* 4. Assessment Cards Grid / List */}
      <div style={{ marginTop: '1.25rem' }}>
        {isLoading ? (
          <div className="portal-section-card" style={{ padding: '3rem 1.5rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
            <RefreshCw size={24} className="animate-spin" style={{ margin: '0 auto 0.75rem', color: 'var(--gold-glow)' }} />
            <p>Loading CBT assessments...</p>
          </div>
        ) : filteredExams.length === 0 ? (
          <div className="portal-section-card" style={{ padding: '3rem 1.5rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
            <Laptop size={36} style={{ margin: '0 auto 0.75rem', opacity: 0.5 }} />
            <p>No CBT assessments match your current filters.</p>
            <button
              onClick={() => setIsCreateModalOpen(true)}
              className="btn btn-secondary"
              style={{
                marginTop: '1rem',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.45rem 0.85rem',
                borderRadius: '6px',
                background: 'rgba(3, 151, 113, 0.15)',
                color: 'var(--teal-primary)',
                border: '1px solid rgba(3, 151, 113, 0.3)',
                fontSize: '0.85rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <Plus size={15} />
              <span>Create First Assessment</span>
            </button>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))', gap: '1.25rem' }}>
            {filteredExams.map((exam) => {
              const questionCount = exam._count?.questions ?? (exam.questions ? exam.questions.length : 0);
              const isDraft = exam.status === 'DRAFT' || exam.status === 'RETURNED_FOR_CORRECTION';
              const isApproved = exam.status === 'APPROVED';
              const isPublished = exam.status === 'PUBLISHED';
              const isClosed = exam.status === 'CLOSED';

              return (
                <div
                  key={exam.id}
                  className="portal-section-card"
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    padding: '1.25rem',
                    borderRadius: '10px',
                    position: 'relative',
                  }}
                >
                  <div>
                    {/* Top Row: Subject & Status Pill */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem', marginBottom: '0.75rem' }}>
                      <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--gold-glow)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                        {exam.subject?.name || 'Subject Assessment'}
                      </span>

                      {exam.status === 'PUBLISHED' ? (
                        <span className="status-pill success" style={{ fontSize: '0.75rem' }}>
                          <PlayCircle size={11} /> Live
                        </span>
                      ) : exam.status === 'APPROVED' ? (
                        <span className="status-pill emerald" style={{ fontSize: '0.75rem' }}>
                          <CheckCircle2 size={11} /> Approved
                        </span>
                      ) : exam.status === 'PENDING_APPROVAL' ? (
                        <span className="status-pill warning" style={{ fontSize: '0.75rem' }}>
                          <Clock size={11} /> Pending Approval
                        </span>
                      ) : exam.status === 'RETURNED_FOR_CORRECTION' ? (
                        <span className="status-pill danger" style={{ fontSize: '0.75rem' }}>
                          <AlertTriangle size={11} /> Returned
                        </span>
                      ) : exam.status === 'CLOSED' ? (
                        <span className="status-pill neutral" style={{ fontSize: '0.75rem' }}>
                          <StopCircle size={11} /> Concluded
                        </span>
                      ) : (
                        <span className="status-pill neutral" style={{ fontSize: '0.75rem' }}>
                          <Edit size={11} /> Draft
                        </span>
                      )}
                    </div>

                    {/* Title */}
                    <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '0.5rem' }}>
                      {exam.title}
                    </h3>

                    {/* Cohort Allocation */}
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.75rem' }}>
                      Target Cohort:{' '}
                      <strong style={{ color: 'var(--text-primary)' }}>
                        {exam.class?.name || 'Assigned Class'} {exam.classArm?.name ? `(${exam.classArm.name})` : ''}
                      </strong>
                    </div>

                    {/* Specs Grid */}
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '1fr 1fr',
                        gap: '0.5rem',
                        background: 'rgba(255, 255, 255, 0.02)',
                        padding: '0.65rem 0.75rem',
                        borderRadius: '6px',
                        border: '1px solid rgba(255, 255, 255, 0.05)',
                        fontSize: '0.8rem',
                        marginBottom: '1rem',
                      }}
                    >
                      <div>
                        <span style={{ color: 'var(--text-muted)' }}>Duration:</span>{' '}
                        <strong>{exam.durationMinutes} mins</strong>
                      </div>
                      <div>
                        <span style={{ color: 'var(--text-muted)' }}>Total Marks:</span>{' '}
                        <strong>{exam.totalMarks} pts</strong>
                      </div>
                      <div>
                        <span style={{ color: 'var(--text-muted)' }}>Questions:</span>{' '}
                        <strong>{questionCount} item(s)</strong>
                      </div>
                      <div>
                        <span style={{ color: 'var(--text-muted)' }}>Gradebook:</span>{' '}
                        <strong style={{ color: exam.isGradebookSynced ? 'var(--teal-primary)' : 'var(--text-muted)' }}>
                          {exam.isGradebookSynced ? 'Synced' : 'Not Synced'}
                        </strong>
                      </div>
                    </div>
                  </div>

                  {/* Action Buttons Row */}
                  <div
                    style={{
                      borderTop: '1px solid var(--border-color)',
                      paddingTop: '0.85rem',
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: '0.5rem',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    {/* Question Authoring Button */}
                    <button
                      onClick={() => handleOpenQuestions(exam)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.35rem',
                        padding: '0.4rem 0.75rem',
                        borderRadius: '6px',
                        background: 'rgba(3, 151, 113, 0.15)',
                        color: 'var(--teal-primary)',
                        border: '1px solid rgba(3, 151, 113, 0.3)',
                        fontSize: '0.8rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      <FileQuestion size={13} />
                      <span>Questions ({questionCount})</span>
                    </button>

                    {/* Link Gradebook Component (for Draft / Returned exams) */}
                    {(isDraft || exam.status === 'RETURNED_FOR_CORRECTION') && (
                      <button
                        type="button"
                        onClick={() => handleOpenLinkComponentModal(exam)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          padding: '0.4rem 0.75rem',
                          borderRadius: '6px',
                          background: exam.assessmentComponentId
                            ? 'rgba(16, 185, 129, 0.14)'
                            : 'rgba(245, 158, 11, 0.15)',
                          color: exam.assessmentComponentId ? '#34D399' : '#FBBF24',
                          border: exam.assessmentComponentId
                            ? '1px solid rgba(52, 211, 153, 0.35)'
                            : '1px solid rgba(251, 191, 36, 0.35)',
                          fontSize: '0.8rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                        title={
                          exam.assessmentComponentId
                            ? 'Gradebook component linked (click to change)'
                            : 'Link an authoritative gradebook component before submitting'
                        }
                      >
                        <Link2 size={13} />
                        <span>{exam.assessmentComponentId ? 'Component Linked' : 'Link Component'}</span>
                      </button>
                    )}

                    {/* Workflow State Action */}
                    {isDraft ? (
                      <button
                        onClick={() => handleSubmitForApproval(exam)}
                        disabled={isPerformingAction || questionCount === 0}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          padding: '0.4rem 0.75rem',
                          borderRadius: '6px',
                          background: questionCount > 0 ? 'var(--gold-glow)' : 'var(--border-color)',
                          color: questionCount > 0 ? '#0A192E' : 'var(--text-muted)',
                          border: 'none',
                          fontSize: '0.8rem',
                          fontWeight: 700,
                          cursor: questionCount > 0 ? 'pointer' : 'not-allowed',
                        }}
                        title={questionCount === 0 ? 'Add questions before submitting' : 'Submit for approval'}
                      >
                        <Send size={13} />
                        <span>Submit for Approval</span>
                      </button>
                    ) : isApproved ? (
                      <button
                        onClick={() => handlePublishExam(exam)}
                        disabled={isPerformingAction}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          padding: '0.4rem 0.75rem',
                          borderRadius: '6px',
                          background: 'var(--teal-primary)',
                          color: '#FFFFFF',
                          border: 'none',
                          fontSize: '0.8rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        <PlayCircle size={13} />
                        <span>Publish Exam</span>
                      </button>
                    ) : isPublished ? (
                      <>
                        <button
                          onClick={() => setResultsExam(exam)}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.35rem',
                            padding: '0.4rem 0.75rem',
                            borderRadius: '6px',
                            background: 'rgba(217, 119, 6, 0.16)',
                            color: 'var(--gold-glow)',
                            border: '1px solid rgba(217, 119, 6, 0.35)',
                            fontSize: '0.8rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          <BarChart3 size={13} />
                          <span>View Results</span>
                        </button>
                        <button
                          onClick={() => setCredentialsExam(exam)}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.35rem',
                            padding: '0.4rem 0.75rem',
                            borderRadius: '6px',
                            background: 'rgba(16, 185, 129, 0.16)',
                            color: '#10B981',
                            border: '1px solid rgba(16, 185, 129, 0.35)',
                            fontSize: '0.8rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          <KeyRound size={13} />
                          <span>Credentials &amp; Access</span>
                        </button>
                        <button
                          onClick={() => handleCloseExam(exam)}
                          disabled={isPerformingAction}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.35rem',
                            padding: '0.4rem 0.75rem',
                            borderRadius: '6px',
                            background: 'rgba(239, 68, 68, 0.2)',
                            color: '#EF4444',
                            border: '1px solid rgba(239, 68, 68, 0.4)',
                            fontSize: '0.8rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          <StopCircle size={13} />
                          <span>Close Exam</span>
                        </button>
                      </>
                    ) : isClosed ? (
                      <div style={{ display: 'inline-flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                        <button
                          onClick={() => setResultsExam(exam)}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.35rem',
                            padding: '0.4rem 0.75rem',
                            borderRadius: '6px',
                            background: 'rgba(217, 119, 6, 0.16)',
                            color: 'var(--gold-glow)',
                            border: '1px solid rgba(217, 119, 6, 0.35)',
                            fontSize: '0.8rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          <BarChart3 size={13} />
                          <span>View Results</span>
                        </button>
                        {!exam.isGradebookSynced && (
                          <button
                            onClick={() => handleSyncGradebook(exam)}
                            disabled={isPerformingAction}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.35rem',
                              padding: '0.4rem 0.75rem',
                              borderRadius: '6px',
                              background: 'var(--gold-glow)',
                              color: '#0A192E',
                              border: 'none',
                              fontSize: '0.8rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            <FileSpreadsheet size={13} />
                            <span>Sync to Gradebook</span>
                          </button>
                        )}
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 5. Create Draft Exam Modal */}
      {isCreateModalOpen && (
        <div
          className="portal-modal-backdrop"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.75)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '1rem',
          }}
          onClick={() => setIsCreateModalOpen(false)}
        >
          <div
            className="portal-modal-card"
            style={{
              background: '#0F1E36',
              border: '1px solid var(--border-color)',
              borderRadius: '12px',
              width: '100%',
              maxWidth: '640px',
              maxHeight: '90vh',
              overflowY: 'auto',
              padding: '1.5rem',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.85rem', marginBottom: '1.25rem' }}>
              <h2 style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
                Create New CBT Assessment
              </h2>
              <button
                onClick={() => setIsCreateModalOpen(false)}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', fontSize: '1.2rem' }}
              >
                &times;
              </button>
            </div>

            {createError && (
              <div className="portal-alert error" style={{ marginBottom: '1rem' }}>
                <AlertCircle size={16} />
                <span>{createError}</span>
              </div>
            )}

            <form onSubmit={handleCreateExam} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {/* Title */}
              <div>
                <label style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-primary)', display: 'block', marginBottom: '0.35rem' }}>
                  Assessment Title *
                </label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Mid-Term Continuous Assessment Test (CA-2)"
                  style={{
                    width: '100%',
                    padding: '0.55rem 0.75rem',
                    borderRadius: '6px',
                    background: 'rgba(10, 25, 47, 0.7)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-primary)',
                    fontSize: '0.875rem',
                    outline: 'none',
                  }}
                />
              </div>

              {/* Cohort & Subject Selection */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div>
                  <label style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-primary)', display: 'block', marginBottom: '0.35rem' }}>
                    Target Cohort *
                  </label>
                  <select
                    value={newCohortKey}
                    onChange={(e) => setNewCohortKey(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '0.55rem 0.75rem',
                      borderRadius: '6px',
                      background: 'rgba(10, 25, 47, 0.7)',
                      border: '1px solid var(--border-color)',
                      color: 'var(--text-primary)',
                      fontSize: '0.875rem',
                      outline: 'none',
                    }}
                  >
                    {cohorts.map((c) => (
                      <option key={c.cohortKey} value={c.cohortKey}>
                        {c.className} {c.classArmName ? `(${c.classArmName})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-primary)', display: 'block', marginBottom: '0.35rem' }}>
                    Subject *
                  </label>
                  <select
                    value={newSubjectId}
                    onChange={(e) => setNewSubjectId(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '0.55rem 0.75rem',
                      borderRadius: '6px',
                      background: 'rgba(10, 25, 47, 0.7)',
                      border: '1px solid var(--border-color)',
                      color: 'var(--text-primary)',
                      fontSize: '0.875rem',
                      outline: 'none',
                    }}
                  >
                    {createModalSubjects.map((s) => (
                      <option key={s.subjectId} value={s.subjectId}>
                        {s.subjectName} ({s.subjectCode})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Linked Gradebook Component */}
              <div>
                <label style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-primary)', display: 'block', marginBottom: '0.35rem' }}>
                  Linked Gradebook Component *
                </label>
                <select
                  value={newAssessmentComponentId}
                  onChange={(e) => {
                    const compId = e.target.value;
                    setNewAssessmentComponentId(compId);
                    const comp = createModalComponents.find((c) => c.id === compId);
                    if (comp) {
                      setNewTotalMarks(Number(comp.maxScore));
                      setNewPassMarks(Math.ceil(Number(comp.maxScore) / 2));
                    }
                  }}
                  style={{
                    width: '100%',
                    padding: '0.55rem 0.75rem',
                    borderRadius: '6px',
                    background: 'rgba(10, 25, 47, 0.7)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-primary)',
                    fontSize: '0.875rem',
                    outline: 'none',
                  }}
                >
                  <option value="">-- Select Gradebook Component --</option>
                  {createModalComponents.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title} (Max: {c.maxScore} | Weight: {c.weight}%)
                    </option>
                  ))}
                </select>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'block', marginTop: '0.25rem' }}>
                  Required for submission. Exam Total Marks must match the linked component Max Score.
                </span>
              </div>

              {/* Marks & Duration */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1rem' }}>
                <div>
                  <label style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-primary)', display: 'block', marginBottom: '0.35rem' }}>
                    Duration (Minutes)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="300"
                    value={newDuration}
                    onChange={(e) => setNewDuration(Number(e.target.value))}
                    style={{
                      width: '100%',
                      padding: '0.55rem 0.75rem',
                      borderRadius: '6px',
                      background: 'rgba(10, 25, 47, 0.7)',
                      border: '1px solid var(--border-color)',
                      color: 'var(--text-primary)',
                      fontSize: '0.875rem',
                      outline: 'none',
                    }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-primary)', display: 'block', marginBottom: '0.35rem' }}>
                    Total Marks
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    value={newTotalMarks}
                    onChange={(e) => setNewTotalMarks(Number(e.target.value))}
                    style={{
                      width: '100%',
                      padding: '0.55rem 0.75rem',
                      borderRadius: '6px',
                      background: 'rgba(10, 25, 47, 0.7)',
                      border: '1px solid var(--border-color)',
                      color: 'var(--text-primary)',
                      fontSize: '0.875rem',
                      outline: 'none',
                    }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-primary)', display: 'block', marginBottom: '0.35rem' }}>
                    Pass Marks
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    value={newPassMarks}
                    onChange={(e) => setNewPassMarks(Number(e.target.value))}
                    style={{
                      width: '100%',
                      padding: '0.55rem 0.75rem',
                      borderRadius: '6px',
                      background: 'rgba(10, 25, 47, 0.7)',
                      border: '1px solid var(--border-color)',
                      color: 'var(--text-primary)',
                      fontSize: '0.875rem',
                      outline: 'none',
                    }}
                  />
                </div>
              </div>

              {/* Start & End Dates */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div>
                  <label style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-primary)', display: 'block', marginBottom: '0.35rem' }}>
                    Start Date & Time
                  </label>
                  <input
                    type="datetime-local"
                    value={newStartDate}
                    onChange={(e) => setNewStartDate(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '0.55rem 0.75rem',
                      borderRadius: '6px',
                      background: 'rgba(10, 25, 47, 0.7)',
                      border: '1px solid var(--border-color)',
                      color: 'var(--text-primary)',
                      fontSize: '0.85rem',
                      outline: 'none',
                    }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-primary)', display: 'block', marginBottom: '0.35rem' }}>
                    End Date & Time
                  </label>
                  <input
                    type="datetime-local"
                    value={newEndDate}
                    onChange={(e) => setNewEndDate(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '0.55rem 0.75rem',
                      borderRadius: '6px',
                      background: 'rgba(10, 25, 47, 0.7)',
                      border: '1px solid var(--border-color)',
                      color: 'var(--text-primary)',
                      fontSize: '0.85rem',
                      outline: 'none',
                    }}
                  />
                </div>
              </div>

              {/* Instructions */}
              <div>
                <label style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-primary)', display: 'block', marginBottom: '0.35rem' }}>
                  Instructions for Candidates (Optional)
                </label>
                <textarea
                  rows={3}
                  value={newInstructions}
                  onChange={(e) => setNewInstructions(e.target.value)}
                  placeholder="e.g. Read each question carefully. Select the most appropriate option..."
                  style={{
                    width: '100%',
                    padding: '0.55rem 0.75rem',
                    borderRadius: '6px',
                    background: 'rgba(10, 25, 47, 0.7)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-primary)',
                    fontSize: '0.85rem',
                    outline: 'none',
                    resize: 'vertical',
                  }}
                />
              </div>

              {/* Options Checkboxes */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={newRandomizeQ}
                    onChange={(e) => setNewRandomizeQ(e.target.checked)}
                  />
                  <span>Randomize Question Order</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={newRandomizeOpt}
                    onChange={(e) => setNewRandomizeOpt(e.target.checked)}
                  />
                  <span>Randomize Options Order</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={newAllowReview}
                    onChange={(e) => setNewAllowReview(e.target.checked)}
                  />
                  <span>Allow Review before Submit</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={newShowScoreImmediate}
                    onChange={(e) => setNewShowScoreImmediate(e.target.checked)}
                  />
                  <span>Show Score Immediately</span>
                </label>
              </div>

              {/* Modal Buttons */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1rem', borderTop: '1px solid var(--border-color)', paddingTop: '1rem' }}>
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  style={{
                    padding: '0.5rem 1rem',
                    borderRadius: '6px',
                    background: 'transparent',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-secondary)',
                    fontSize: '0.85rem',
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPerformingAction}
                  style={{
                    padding: '0.5rem 1.25rem',
                    borderRadius: '6px',
                    background: 'var(--gold-glow)',
                    color: '#0A192E',
                    border: 'none',
                    fontWeight: 700,
                    fontSize: '0.85rem',
                    cursor: 'pointer',
                  }}
                >
                  {isPerformingAction ? 'Creating...' : 'Create Draft Assessment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 6. Question Bank & Editor Modal */}
      {isQuestionDrawerOpen && activeExam && (
        <div
          className="portal-modal-backdrop"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.75)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '1rem',
          }}
          onClick={() => setIsQuestionDrawerOpen(false)}
        >
          <div
            className="portal-modal-card"
            style={{
              background: '#0F1E36',
              border: '1px solid var(--border-color)',
              borderRadius: '12px',
              width: '100%',
              maxWidth: '840px',
              maxHeight: '92vh',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.6)',
              overflow: 'hidden',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drawer Header */}
            <div style={{ padding: '1.25rem 1.5rem', borderBottom: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h2 style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
                  Question Authoring: {activeExam.title}
                </h2>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: '0.25rem 0 0' }}>
                  {activeExam.subject?.name} • {activeQuestions.length} Questions • Total Weight: {activeQuestions.reduce((acc, q) => acc + Number(q.points), 0)} pts
                </p>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                {activeExam.status === 'DRAFT' || activeExam.status === 'RETURNED_FOR_CORRECTION' ? (
                  <button
                    onClick={handleAddQuestion}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      padding: '0.45rem 0.85rem',
                      borderRadius: '6px',
                      background: 'rgba(3, 151, 113, 0.2)',
                      color: 'var(--teal-primary)',
                      border: '1px solid rgba(3, 151, 113, 0.4)',
                      fontSize: '0.85rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    <Plus size={15} />
                    <span>Add Question</span>
                  </button>
                ) : (
                  <span className="status-pill success" style={{ fontSize: '0.75rem' }}>
                    <Lock size={11} /> Exam Locked
                  </span>
                )}
              </div>
            </div>

            {/* Questions Body */}
            <div style={{ padding: '1.25rem 1.5rem', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              {activeQuestions.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--text-secondary)' }}>
                  <FileQuestion size={40} style={{ margin: '0 auto 0.75rem', opacity: 0.5 }} />
                  <p>No questions have been authored for this assessment yet.</p>
                  <button
                    onClick={handleAddQuestion}
                    style={{
                      marginTop: '0.75rem',
                      padding: '0.5rem 1rem',
                      borderRadius: '6px',
                      background: 'var(--gold-glow)',
                      color: '#0A192E',
                      fontWeight: 700,
                      fontSize: '0.85rem',
                      border: 'none',
                      cursor: 'pointer',
                    }}
                  >
                    Add Question #1
                  </button>
                </div>
              ) : (
                activeQuestions.map((q, qIndex) => {
                  const isLocked = activeExam.status !== 'DRAFT' && activeExam.status !== 'RETURNED_FOR_CORRECTION';

                  return (
                    <div
                      key={qIndex}
                      style={{
                        background: 'rgba(10, 25, 47, 0.6)',
                        border: '1px solid var(--border-color)',
                        borderRadius: '8px',
                        padding: '1rem',
                      }}
                    >
                      {/* Question Header */}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                        <span style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--gold-glow)' }}>
                          Question #{qIndex + 1}
                        </span>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                            <span>Points:</span>
                            <input
                              type="number"
                              min="0.5"
                              step="0.5"
                              disabled={isLocked}
                              value={q.points}
                              onChange={(e) => {
                                const updated = [...activeQuestions];
                                updated[qIndex].points = Number(e.target.value);
                                setActiveQuestions(updated);
                              }}
                              style={{
                                width: '55px',
                                padding: '0.2rem 0.4rem',
                                borderRadius: '4px',
                                background: 'rgba(255, 255, 255, 0.05)',
                                border: '1px solid var(--border-color)',
                                color: 'var(--text-primary)',
                                textAlign: 'center',
                                outline: 'none',
                              }}
                            />
                          </div>

                          {!isLocked && (
                            <button
                              onClick={() => {
                                const updated = activeQuestions.filter((_, idx) => idx !== qIndex);
                                setActiveQuestions(updated);
                              }}
                              title="Delete Question"
                              style={{ background: 'transparent', border: 'none', color: '#EF4444', cursor: 'pointer' }}
                            >
                              <Trash2 size={16} />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Question Text */}
                      <textarea
                        rows={2}
                        disabled={isLocked}
                        value={q.questionText}
                        onChange={(e) => {
                          const updated = [...activeQuestions];
                          updated[qIndex].questionText = e.target.value;
                          setActiveQuestions(updated);
                        }}
                        placeholder="Type question prompt here..."
                        style={{
                          width: '100%',
                          padding: '0.55rem 0.75rem',
                          borderRadius: '6px',
                          background: 'rgba(10, 25, 47, 0.9)',
                          border: '1px solid var(--border-color)',
                          color: 'var(--text-primary)',
                          fontSize: '0.85rem',
                          marginBottom: '0.75rem',
                          outline: 'none',
                          resize: 'vertical',
                        }}
                      />

                      {/* Options */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                        {q.options.map((opt, optIndex) => (
                          <div key={optIndex} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <input
                              type="radio"
                              name={`correct-opt-${qIndex}`}
                              checked={opt.isCorrect}
                              disabled={isLocked}
                              onChange={() => {
                                const updated = [...activeQuestions];
                                updated[qIndex].options = updated[qIndex].options.map((o, idx) => ({
                                  ...o,
                                  isCorrect: idx === optIndex,
                                }));
                                setActiveQuestions(updated);
                              }}
                              title="Mark as Correct Answer"
                              style={{ cursor: 'pointer' }}
                            />
                            <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', width: '20px' }}>
                              {String.fromCharCode(65 + optIndex)}.
                            </span>
                            <input
                              type="text"
                              disabled={isLocked}
                              value={opt.content}
                              onChange={(e) => {
                                const updated = [...activeQuestions];
                                updated[qIndex].options[optIndex].content = e.target.value;
                                setActiveQuestions(updated);
                              }}
                              placeholder={`Option ${String.fromCharCode(65 + optIndex)}`}
                              style={{
                                flex: 1,
                                padding: '0.4rem 0.65rem',
                                borderRadius: '4px',
                                background: opt.isCorrect ? 'rgba(3, 151, 113, 0.1)' : 'rgba(255, 255, 255, 0.03)',
                                border: `1px solid ${opt.isCorrect ? 'rgba(3, 151, 113, 0.4)' : 'var(--border-color)'}`,
                                color: 'var(--text-primary)',
                                fontSize: '0.85rem',
                                outline: 'none',
                              }}
                            />
                            {opt.isCorrect && (
                              <span style={{ fontSize: '0.7rem', color: 'var(--teal-primary)', fontWeight: 700 }}>
                                Correct
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Drawer Footer */}
            <div style={{ padding: '1rem 1.5rem', borderTop: '1px solid var(--border-color)', display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button
                onClick={() => setIsQuestionDrawerOpen(false)}
                style={{
                  padding: '0.5rem 1rem',
                  borderRadius: '6px',
                  background: 'transparent',
                  border: '1px solid var(--border-color)',
                  color: 'var(--text-secondary)',
                  fontSize: '0.85rem',
                  cursor: 'pointer',
                }}
              >
                Close
              </button>

              {(activeExam.status === 'DRAFT' || activeExam.status === 'RETURNED_FOR_CORRECTION') && (
                <button
                  onClick={handleSyncQuestions}
                  disabled={isSavingQuestions || activeQuestions.length === 0}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    padding: '0.5rem 1.25rem',
                    borderRadius: '6px',
                    background: 'var(--gold-glow)',
                    color: '#0A192E',
                    border: 'none',
                    fontWeight: 700,
                    fontSize: '0.85rem',
                    cursor: 'pointer',
                  }}
                >
                  <Save size={15} />
                  <span>{isSavingQuestions ? 'Saving...' : 'Save & Sync Questions'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 7. Link Gradebook Component Modal */}
      {linkExam && (
        <div
          className="portal-modal-backdrop"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.75)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1100,
            padding: '1rem',
          }}
        >
          <div
            className="glass-panel"
            style={{
              width: '100%',
              maxWidth: '480px',
              padding: '1.5rem',
              borderRadius: '12px',
              border: '1px solid rgba(255, 255, 255, 0.12)',
              background: '#0A192F',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <div>
                <h3 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0 }}>Link Gradebook Component</h3>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: '0.2rem 0 0' }}>
                  {linkExam.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLinkExam(null)}
                style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
              >
                <X size={18} />
              </button>
            </div>

            {linkComponentError && (
              <div
                style={{
                  padding: '0.65rem 0.85rem',
                  borderRadius: '6px',
                  background: 'rgba(239, 68, 68, 0.12)',
                  border: '1px solid rgba(239, 68, 68, 0.35)',
                  color: '#FCA5A5',
                  fontSize: '0.82rem',
                  marginBottom: '1rem',
                }}
              >
                {linkComponentError}
              </div>
            )}

            <form onSubmit={handleSaveLinkComponent} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-primary)', display: 'block', marginBottom: '0.4rem' }}>
                  Authoritative Assessment Component *
                </label>
                {isLoadingLinkComponents ? (
                  <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>Loading cohort components...</p>
                ) : (
                  <select
                    required
                    value={selectedLinkComponentId}
                    onChange={(e) => setSelectedLinkComponentId(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '0.55rem 0.75rem',
                      borderRadius: '6px',
                      background: 'rgba(15, 23, 42, 0.9)',
                      border: '1px solid var(--border-color)',
                      color: 'var(--text-primary)',
                      fontSize: '0.875rem',
                      outline: 'none',
                    }}
                  >
                    <option value="">-- Select Component --</option>
                    {linkComponents.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title} (Max: {c.maxScore} | Weight: {c.weight}%)
                      </option>
                    ))}
                  </select>
                )}
                <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)', display: 'block', marginTop: '0.35rem' }}>
                  Linking automatically aligns Total Marks to the selected component&apos;s Max Score.
                </span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', paddingTop: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => setLinkExam(null)}
                  className="btn-secondary"
                  style={{ width: 'auto', padding: '0.5rem 1rem' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingLinkComponent || isLoadingLinkComponents || !selectedLinkComponentId}
                  className="btn-primary"
                  style={{ width: 'auto', padding: '0.5rem 1.25rem' }}
                >
                  {isSavingLinkComponent ? 'Linking...' : 'Save Component Link'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {credentialsExam && activeSchoolId && (
        <ExamCredentialsModal
          examId={credentialsExam.id}
          examTitle={credentialsExam.title}
          schoolId={activeSchoolId}
          onClose={() => setCredentialsExam(null)}
        />
      )}
      {resultsExam && activeSchoolId && (
        <CBTResultsModal
          examId={resultsExam.id}
          schoolId={activeSchoolId}
          onClose={() => setResultsExam(null)}
        />
      )}
    </div>
  );
}
