'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/auth-context';
import { apiFetch } from '@/lib/api-client';
import {
  BookOpen,
  Clock,
  Plus,
  Edit3,
  Trash2,
  CheckCircle2,
  CheckCircle,
  MessageSquare,
  AlertOctagon,
  Inbox,
  AlertCircle,
  AlertTriangle,
  Send,
  Lock,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  Filter,
  Search,
  Award,
  ListOrdered,
  Eye,
  X,
  Check,
  Loader2,
  Shield,
  ArrowLeft,
  Calendar,
  Sparkles,
  HelpCircle,
  BarChart3,
  CheckSquare,
  Square,
  Radio,
  FileText,
  Settings,
  RotateCw,
  KeyRound,
} from 'lucide-react';
import { ExamCredentialsModal } from '@/components/cbt/exam-credentials-modal';
import { CBTResultsModal } from '@/components/cbt/cbt-results-modal';
import { CBTSyncStatusPill, CBTSyncStatus } from '@/components/cbt/CBTSyncStatusPill';
import { CBTSyncModal } from '@/components/cbt/CBTSyncModal';
import { CBTSyncResultBanner } from '@/components/cbt/CBTSyncResultBanner';

export type CBTQuestionType = 'SINGLE_CHOICE' | 'MULTIPLE_CHOICE' | 'TRUE_FALSE';
export type CBTExamStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'RETURNED_FOR_CORRECTION'
  | 'PUBLISHED'
  | 'CLOSED'
  | 'ARCHIVED';

export type CBTPublishingPolicy = 'REQUIRE_APPROVAL' | 'DIRECT_PUBLISH';

export interface CBTApprovalQueueItem {
  id: string;
  title: string;
  instructions: string | null;
  status: CBTExamStatus;
  durationMinutes: number;
  totalMarks: number;
  passMarks: number | null;
  startDateTime: string;
  endDateTime: string;
  version: number;
  submittedBy: string | null;
  submittedAt: string | null;
  author: {
    id: string;
    userId: string;
    firstName: string;
    lastName: string;
    staffNumber: string | null;
    email?: string | null;
  };
  class: { id: string; name: string; code: string } | null;
  classArm: { id: string; name: string; code: string } | null;
  subject: { id: string; name: string; code: string };
  academicYear: { id: string; name: string };
  term: { id: string; name: string };
  assessmentComponent: { id: string; title: string; maxScore: number } | null;
  questions: Array<{ id: string; points: number; questionType: string }>;
  canApprove: boolean;
  selfReviewBlocked: boolean;
  selfReviewReason: string | null;
}

export interface CBTOptionItem {
  id?: string;
  content: string;
  isCorrect: boolean;
  orderIndex?: number;
}

export interface CBTQuestionItem {
  id?: string;
  questionType: CBTQuestionType;
  questionText: string;
  explanation?: string;
  points: number;
  orderIndex: number;
  options: CBTOptionItem[];
}

export interface CBTExamListItem {
  id: string;
  title: string;
  instructions: string | null;
  status: CBTExamStatus;
  durationMinutes: number;
  totalMarks: number;
  passMarks: number | null;
  startDateTime: string;
  endDateTime: string;
  randomizeQuestions: boolean;
  randomizeOptions: boolean;
  allowReview: boolean;
  showScoreImmediate: boolean;
  version?: number;
  submittedBy?: string | null;
  submittedAt?: string | null;
  approvedBy?: string | null;
  approvedAt?: string | null;
  returnedBy?: string | null;
  returnedAt?: string | null;
  returnReason?: string | null;
  academicYearId: string;
  termId: string;
  subjectId: string;
  classId: string | null;
  classArmId: string | null;
  assessmentComponentId: string | null;
  author?: {
    id: string;
    firstName: string;
    lastName: string;
    staffNumber: string | null;
  };
  assessmentComponent?: {
    id: string;
    title: string;
    maxScore: number;
  } | null;
  _count?: {
    questions: number;
    attempts: number;
  };
  createdAt: string;
  updatedAt: string;
}

export interface ExamFormData {
  title: string;
  instructions: string;
  academicYearId: string;
  termId: string;
  subjectId: string;
  classId: string;
  classArmId: string;
  assessmentComponentId: string;
  durationMinutes: number;
  totalMarks: number;
  passMarks: string;
  startDateTime: string;
  endDateTime: string;
  randomizeQuestions: boolean;
  randomizeOptions: boolean;
  allowReview: boolean;
  showScoreImmediate: boolean;
}

const DEFAULT_FORM_DATA: ExamFormData = {
  title: '',
  instructions: '',
  academicYearId: '',
  termId: '',
  subjectId: '',
  classId: '',
  classArmId: '',
  assessmentComponentId: '',
  durationMinutes: 45,
  totalMarks: 40,
  passMarks: '20',
  startDateTime: '',
  endDateTime: '',
  randomizeQuestions: true,
  randomizeOptions: true,
  allowReview: true,
  showScoreImmediate: true,
};

interface TeacherAssignment {
  id: string;
  role: string;
  status: string;
  academicYearId?: string;
  subjectId: string;
  classId?: string | null;
  classArmId?: string | null;
  subject?: { id: string; name: string; code: string };
  class?: { id: string; name: string; code?: string };
  classArm?: { id: string; name: string };
}

export default function CBTExamStudioPage() {
  const router = useRouter();
  const { user, activeWorkspace, isAuthenticated, isLoading: authLoading } = useAuth();

  // Guard: Students should use the dedicated candidate CBT Hub, not the exam authoring studio
  useEffect(() => {
    if (user && (user.platformRole === 'STUDENT' || user.roles?.includes('STUDENT'))) {
      router.replace('/dashboard/cbt');
    }
  }, [user, router]);

  // State
  const [exams, setExams] = useState<CBTExamListItem[]>([]);
  const [loadingExams, setLoadingExams] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Filters
  const [statusFilter, setStatusFilter] = useState<'ALL' | CBTExamStatus>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Selected Exam for editing / question composer
  const [selectedExam, setSelectedExam] = useState<CBTExamListItem | null>(null);
  const [loadingSelectedExam, setLoadingSelectedExam] = useState(false);
  const [examQuestions, setExamQuestions] = useState<CBTQuestionItem[]>([]);
  const [isSavingQuestions, setIsSavingQuestions] = useState(false);

  // CBT Publishing Policy & Tab View
  const [schoolPolicy, setSchoolPolicy] = useState<CBTPublishingPolicy>('REQUIRE_APPROVAL');
  const [activeTab, setActiveTab] = useState<'STUDIO' | 'QUEUE'>('STUDIO');
  const [approvalQueue, setApprovalQueue] = useState<CBTApprovalQueueItem[]>([]);
  const [loadingQueue, setLoadingQueue] = useState(false);

  // Workflow Action Modals
  const [isSubmitModalOpen, setIsSubmitModalOpen] = useState(false);
  const [submitComments, setSubmitComments] = useState('');
  const [isResubmitAction, setIsResubmitAction] = useState(false);

  const [isApproveModalOpen, setIsApproveModalOpen] = useState(false);
  const [approvingExam, setApprovingExam] = useState<CBTApprovalQueueItem | null>(null);
  const [approveComments, setApproveComments] = useState('');

  const [isReturnModalOpen, setIsReturnModalOpen] = useState(false);
  const [returningExam, setReturningExam] = useState<CBTApprovalQueueItem | null>(null);
  const [returnReason, setReturnReason] = useState('');
  const [returnReasonError, setReturnReasonError] = useState<string | null>(null);

  // Modals
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isPublishModalOpen, setIsPublishModalOpen] = useState(false);
  const [isCloseModalOpen, setIsCloseModalOpen] = useState(false);
  const [isCredentialsModalOpen, setIsCredentialsModalOpen] = useState(false);
  const [isResultsModalOpen, setIsResultsModalOpen] = useState(false);
  const [isSubmittingForm, setIsSubmittingForm] = useState(false);

  // Form State
  const [formData, setFormData] = useState<ExamFormData>(DEFAULT_FORM_DATA);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  // Academic Dropdown Options
  const [academicYears, setAcademicYears] = useState<Array<{ id: string; name: string }>>([]);
  const [terms, setTerms] = useState<Array<{ id: string; name: string; academicYearId: string }>>([]);
  const [subjects, setSubjects] = useState<Array<{ id: string; name: string; code: string }>>([]);
  const [teacherAssignments, setTeacherAssignments] = useState<TeacherAssignment[]>([]);
  const [loadingSubjects, setLoadingSubjects] = useState(false);
  const [subjectsError, setSubjectsError] = useState<string | null>(null);
  const [classes, setClasses] = useState<Array<{ id: string; name: string }>>([]);
  const [classArms, setClassArms] = useState<Array<{ id: string; name: string; classId: string }>>([]);
  const [assessmentComponents, setAssessmentComponents] = useState<Array<{ id: string; title: string; maxScore: number; subjectId?: string; classId?: string | null }>>([]);
  const [loadingComponents, setLoadingComponents] = useState(false);
  const [componentError, setComponentError] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  // Stage 6 CBT Sync State
  const [syncStatus, setSyncStatus] = useState<any | null>(null);
  const [loadingSyncStatus, setLoadingSyncStatus] = useState(false);
  const [isSyncModalOpen, setIsSyncModalOpen] = useState(false);
  const [isSubmittingSync, setIsSubmittingSync] = useState(false);
  const [syncModalError, setSyncModalError] = useState<string | null>(null);

  const currentSchoolId = useMemo(() => {
    return activeWorkspace?.schoolId || user?.schoolId || null;
  }, [activeWorkspace, user]);

  const userRoles = useMemo(() => {
    return (user?.roles || []).map((r: any) => (typeof r === 'string' ? r : r.code || r.role?.code));
  }, [user]);
  const isAdmin = useMemo(() => {
    return (
      user?.platformRole === 'SUPER_ADMIN' ||
      userRoles.includes('SUPER_ADMIN') ||
      userRoles.includes('TENANT_ADMIN') ||
      userRoles.includes('SCHOOL_ADMIN')
    );
  }, [user, userRoles]);

  // Scoped Subjects for Create/Edit Modal:
  // For teachers: if classId is selected, narrow subjects to those taught in that class (if specific).
  // Deduplicated list.
  const selectableSubjects = useMemo(() => {
    if (isAdmin || !teacherAssignments.length) {
      return subjects;
    }
    if (formData.classId) {
      const assignedSubjectIdsForClass = new Set(
        teacherAssignments
          .filter((a) => !a.classId || a.classId === formData.classId)
          .map((a) => a.subjectId)
      );
      if (assignedSubjectIdsForClass.size > 0) {
        return subjects.filter((s) => assignedSubjectIdsForClass.has(s.id));
      }
    }
    return subjects;
  }, [isAdmin, subjects, teacherAssignments, formData.classId]);

  // Scoped Classes for Create/Edit Modal:
  // For teachers: if subjectId is selected, only show classes assigned for that subject.
  const availableClasses = useMemo(() => {
    if (isAdmin || !teacherAssignments.length) {
      return classes;
    }
    if (formData.subjectId) {
      const assignedClassIds = new Set(
        teacherAssignments
          .filter((a) => a.subjectId === formData.subjectId && a.classId)
          .map((a) => a.classId!)
      );
      if (assignedClassIds.size > 0) {
        return classes.filter((c) => assignedClassIds.has(c.id));
      }
    }
    const allAssignedClassIds = new Set(
      teacherAssignments.filter((a) => a.classId).map((a) => a.classId!)
    );
    if (allAssignedClassIds.size > 0) {
      return classes.filter((c) => allAssignedClassIds.has(c.id));
    }
    return classes;
  }, [isAdmin, classes, teacherAssignments, formData.subjectId]);

  // Scoped Class Arms for Create/Edit Modal:
  // For teachers: if subjectId and classId are selected, scope to assigned arms.
  const availableClassArms = useMemo(() => {
    if (isAdmin || !teacherAssignments.length) {
      return classArms.filter((a) => !formData.classId || a.classId === formData.classId);
    }
    if (formData.subjectId && formData.classId) {
      const relevantAssignments = teacherAssignments.filter(
        (a) => a.subjectId === formData.subjectId && a.classId === formData.classId
      );
      const specificArmIds = new Set(
        relevantAssignments.filter((a) => a.classArmId).map((a) => a.classArmId!)
      );
      if (specificArmIds.size > 0) {
        return classArms.filter((a) => a.classId === formData.classId && specificArmIds.has(a.id));
      }
    }
    return classArms.filter((a) => !formData.classId || a.classId === formData.classId);
  }, [isAdmin, classArms, teacherAssignments, formData.subjectId, formData.classId]);

  // Cascading form updates for subject and class changes
  const handleSubjectChange = (newSubjectId: string) => {
    setFormData((prev) => {
      let nextClassId = prev.classId;
      if (!isAdmin && teacherAssignments.length > 0 && nextClassId && newSubjectId) {
        const isValidClass = teacherAssignments.some(
          (a) => a.subjectId === newSubjectId && (!a.classId || a.classId === nextClassId)
        );
        if (!isValidClass) {
          nextClassId = '';
        }
      }
      return {
        ...prev,
        subjectId: newSubjectId,
        classId: nextClassId,
        classArmId: '',
        assessmentComponentId: '',
      };
    });
  };

  const handleClassChange = (newClassId: string) => {
    setFormData((prev) => {
      let nextSubjectId = prev.subjectId;
      if (!isAdmin && teacherAssignments.length > 0 && newClassId && nextSubjectId) {
        const isValidSubject = teacherAssignments.some(
          (a) => (!a.classId || a.classId === newClassId) && a.subjectId === nextSubjectId
        );
        if (!isValidSubject) {
          nextSubjectId = '';
        }
      }
      return {
        ...prev,
        classId: newClassId,
        subjectId: nextSubjectId,
        classArmId: '',
        assessmentComponentId: '',
      };
    });
  };

  const loadApprovalQueue = useCallback(async () => {
    if (!currentSchoolId || !isAdmin) return;
    setLoadingQueue(true);
    try {
      const res = await apiFetch<CBTApprovalQueueItem[]>(
        `api/v1/cbt/exams/approval-queue?schoolId=${currentSchoolId}`
      );
      if (res?.data) {
        setApprovalQueue(res.data);
      }
    } catch (err: any) {
      console.warn('Failed to load approval queue:', err?.message);
    } finally {
      setLoadingQueue(false);
    }
  }, [currentSchoolId, isAdmin]);

  // Load Metadata
  const loadMetadata = useCallback(async () => {
    if (!currentSchoolId) return;
    setLoadingSubjects(true);
    setSubjectsError(null);
    try {
      // Branch between administrator catalog and teacher assigned subjects (DEF-CBT-04)
      const subjectsFetch = isAdmin
        ? apiFetch(`api/v1/subjects?schoolId=${currentSchoolId}&status=ACTIVE&limit=100`)
            .then((res: any) => {
              const items = Array.isArray(res?.data) ? res.data : (res?.data as any)?.items || [];
              return {
                type: 'admin' as const,
                subjects: items as Array<{ id: string; name: string; code: string }>,
                assignments: [] as TeacherAssignment[],
                error: null,
              };
            })
            .catch((err: any) => {
              console.warn('Failed to load admin subjects:', err?.message);
              return {
                type: 'admin' as const,
                subjects: [] as Array<{ id: string; name: string; code: string }>,
                assignments: [] as TeacherAssignment[],
                error: err?.message || 'Failed to load subjects',
              };
            })
        : apiFetch(`api/v1/teacher-assignments/my-assignments?schoolId=${currentSchoolId}`)
            .then((res: any) => {
              const rawItems: any[] = Array.isArray(res?.data)
                ? res.data
                : Array.isArray((res?.data as any)?.items)
                ? (res?.data as any).items
                : [];
              const activeAssignments: TeacherAssignment[] = rawItems.filter(
                (a: any) => a.status === 'ACTIVE' && a.subject && a.subject.id
              );
              // Deduplicate subjects by subject.id
              const subjectMap = new Map<string, { id: string; name: string; code: string }>();
              activeAssignments.forEach((a) => {
                if (a.subject && !subjectMap.has(a.subject.id)) {
                  subjectMap.set(a.subject.id, {
                    id: a.subject.id,
                    name: a.subject.name,
                    code: a.subject.code,
                  });
                }
              });
              return {
                type: 'teacher' as const,
                subjects: Array.from(subjectMap.values()),
                assignments: activeAssignments,
                error: null,
              };
            })
            .catch((err: any) => {
              console.warn('Failed to load teacher assignments:', err?.message);
              return {
                type: 'teacher' as const,
                subjects: [] as Array<{ id: string; name: string; code: string }>,
                assignments: [] as TeacherAssignment[],
                error: err?.message || 'Failed to load assigned subjects',
              };
            });

      const [yearsRes, subjectsResult, classesRes] = await Promise.all([
        apiFetch(`api/v1/academics/years?schoolId=${currentSchoolId}`).catch(() => ({ data: [] })),
        subjectsFetch,
        apiFetch(`api/v1/academics/classes?schoolId=${currentSchoolId}&status=ACTIVE`).catch(() => ({ data: [] })),
      ]);

      const loadedYears = Array.isArray(yearsRes?.data) ? yearsRes.data : (yearsRes?.data as any)?.items || [];
      const loadedClasses = Array.isArray(classesRes?.data) ? classesRes.data : (classesRes?.data as any)?.items || [];

      if (loadedYears.length > 0) setAcademicYears(loadedYears);
      if (loadedClasses.length > 0) {
        setClasses(loadedClasses);
        const allArms = loadedClasses.flatMap((c: any) => c.arms || []);
        setClassArms(allArms);
      }

      setTeacherAssignments(subjectsResult.assignments);
      setSubjects(subjectsResult.subjects);
      setSubjectsError(subjectsResult.error);

      // Load terms if years available
      if (loadedYears.length > 0) {
        const termsRes = await apiFetch(`api/v1/academics/terms?schoolId=${currentSchoolId}`).catch(() => ({ data: [] }));
        const loadedTerms = Array.isArray(termsRes?.data) ? termsRes.data : (termsRes?.data as any)?.items || [];
        if (loadedTerms.length > 0) setTerms(loadedTerms);
      }

      // Fetch School CBT Publishing Policy
      apiFetch(`api/v1/cbt/schools/${currentSchoolId}/policy`)
        .then((pRes: any) => {
          if (pRes?.data?.publishingPolicy) {
            setSchoolPolicy(pRes.data.publishingPolicy);
          }
        })
        .catch(() => {});

      // Fetch Approval Queue if administrator
      if (isAdmin) {
        loadApprovalQueue();
      }
    } catch (err: any) {
      console.warn('Metadata loading warning:', err?.message);
    } finally {
      setLoadingSubjects(false);
    }
  }, [currentSchoolId, isAdmin, loadApprovalQueue]);

  // Load Assessment Components dynamically when required parameters are present in formData
  useEffect(() => {
    if (!currentSchoolId || !formData.academicYearId || !formData.termId || !formData.subjectId) {
      setAssessmentComponents([]);
      setComponentError(null);
      setLoadingComponents(false);
      return;
    }
    if (!formData.classId) {
      setAssessmentComponents([]);
      setComponentError(null);
      setLoadingComponents(false);
      return;
    }

    let isCurrent = true;
    setLoadingComponents(true);
    setComponentError(null);

    const query = new URLSearchParams({
      schoolId: currentSchoolId,
      academicYearId: formData.academicYearId,
      termId: formData.termId,
      classId: formData.classId,
      subjectId: formData.subjectId,
    });
    if (formData.classArmId) query.set('classArmId', formData.classArmId);

    apiFetch(`api/v1/academics/assessment-components?${query.toString()}`)
      .then((res) => {
        if (!isCurrent) return;
        const comps = Array.isArray(res?.data)
          ? res.data
          : Array.isArray((res?.data as any)?.components)
          ? (res?.data as any).components
          : (res?.data as any)?.items || [];
        setAssessmentComponents(comps);
        setComponentError(null);
      })
      .catch((err: any) => {
        if (!isCurrent) return;
        console.error('Failed to load assessment components:', err);
        setAssessmentComponents([]);
        setComponentError(err?.message || 'Failed to load gradebook components');
      })
      .finally(() => {
        if (isCurrent) setLoadingComponents(false);
      });

    return () => {
      isCurrent = false;
    };
  }, [currentSchoolId, formData.academicYearId, formData.termId, formData.classId, formData.subjectId, formData.classArmId]);

  // Load Exams
  const loadExams = useCallback(async () => {
    if (!currentSchoolId) return;
    setLoadingExams(true);
    setError(null);
    try {
      const queryParams = new URLSearchParams({ schoolId: currentSchoolId });
      if (statusFilter !== 'ALL') {
        queryParams.set('status', statusFilter);
      }
      const res = await apiFetch<CBTExamListItem[]>(`api/v1/cbt/exams?${queryParams.toString()}`);
      if (res.data) {
        setExams(res.data);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load examinations');
    } finally {
      setLoadingExams(false);
    }
  }, [currentSchoolId, statusFilter]);

  useEffect(() => {
    if (!authLoading && isAuthenticated && currentSchoolId) {
      loadMetadata();
      loadExams();
    }
  }, [authLoading, isAuthenticated, currentSchoolId, loadMetadata, loadExams]);

  // Stage 6 Load Synchronization Status for Closed Exams
  const loadSyncStatus = useCallback(
    async (examId: string) => {
      if (!currentSchoolId) return;
      setLoadingSyncStatus(true);
      try {
        const res = await apiFetch<any>(`api/v1/cbt/exams/${examId}/sync-status?schoolId=${currentSchoolId}`);
        if (res.data) {
          setSyncStatus(res.data);
        }
      } catch (err: any) {
        console.warn('[CBT SYNC STATUS]', err?.message);
        setSyncStatus(null);
      } finally {
        setLoadingSyncStatus(false);
      }
    },
    [currentSchoolId]
  );

  // Select Exam Details & Load Questions
  const handleSelectExam = async (exam: CBTExamListItem) => {
    if (!currentSchoolId) return;
    setLoadingSelectedExam(true);
    setSelectedExam(exam);
    setError(null);
    setSyncStatus(null);
    try {
      const res = await apiFetch<any>(`api/v1/cbt/exams/${exam.id}?schoolId=${currentSchoolId}`);
      if (res.data) {
        setSelectedExam(res.data);
        if (Array.isArray(res.data.questions)) {
          setExamQuestions(res.data.questions);
        } else {
          setExamQuestions([]);
        }
        if (res.data.status === 'CLOSED') {
          loadSyncStatus(res.data.id);
        }
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load exam details');
    } finally {
      setLoadingSelectedExam(false);
    }
  };

  // Open Create Exam Modal
  const handleOpenCreateModal = () => {
    setFormData({
      ...DEFAULT_FORM_DATA,
      academicYearId: academicYears[0]?.id || '',
      termId: terms[0]?.id || '',
      subjectId: selectableSubjects[0]?.id || subjects[0]?.id || '',
      startDateTime: new Date(Date.now() + 3600000).toISOString().slice(0, 16),
      endDateTime: new Date(Date.now() + 86400000).toISOString().slice(0, 16),
    });
    setFormErrors({});
    setModalError(null);
    setIsCreateModalOpen(true);
  };

  // Open Edit Exam Modal
  const handleOpenEditModal = () => {
    if (!selectedExam) return;
    if (!isEditable) {
      setError('Cannot edit examination metadata: exam is locked in current status.');
      return;
    }
    setFormData({
      title: selectedExam.title,
      instructions: selectedExam.instructions || '',
      academicYearId: selectedExam.academicYearId,
      termId: selectedExam.termId,
      subjectId: selectedExam.subjectId,
      classId: selectedExam.classId || '',
      classArmId: selectedExam.classArmId || '',
      assessmentComponentId: selectedExam.assessmentComponentId || '',
      durationMinutes: selectedExam.durationMinutes,
      totalMarks: Number(selectedExam.totalMarks),
      passMarks: selectedExam.passMarks !== null ? String(selectedExam.passMarks) : '',
      startDateTime: new Date(selectedExam.startDateTime).toISOString().slice(0, 16),
      endDateTime: new Date(selectedExam.endDateTime).toISOString().slice(0, 16),
      randomizeQuestions: selectedExam.randomizeQuestions,
      randomizeOptions: selectedExam.randomizeOptions,
      allowReview: selectedExam.allowReview,
      showScoreImmediate: selectedExam.showScoreImmediate,
    });
    setFormErrors({});
    setModalError(null);
    setIsEditModalOpen(true);
  };

  // Validate Exam Form
  const validateExamForm = (): boolean => {
    const errors: Record<string, string> = {};
    if (!formData.title.trim()) errors.title = 'Title is required';
    if (!formData.academicYearId) errors.academicYearId = 'Academic year is required';
    if (!formData.termId) errors.termId = 'Academic term is required';
    if (!formData.subjectId) errors.subjectId = 'Subject is required';
    if (!formData.durationMinutes || formData.durationMinutes < 1) {
      errors.durationMinutes = 'Duration must be at least 1 minute';
    }
    if (!formData.totalMarks || formData.totalMarks <= 0) {
      errors.totalMarks = 'Total marks must be greater than 0';
    }
    if (formData.passMarks) {
      const pm = Number(formData.passMarks);
      if (isNaN(pm) || pm <= 0) errors.passMarks = 'Pass marks must be a positive number';
      if (pm > formData.totalMarks) errors.passMarks = 'Pass marks cannot exceed total marks';
    }
    if (!formData.startDateTime) errors.startDateTime = 'Start date/time is required';
    if (!formData.endDateTime) errors.endDateTime = 'End date/time is required';
    if (formData.startDateTime && formData.endDateTime) {
      if (new Date(formData.startDateTime) >= new Date(formData.endDateTime)) {
        errors.endDateTime = 'End date/time must be strictly after start date/time';
      }
    }
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  // Submit Create Exam
  const handleCreateExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateExamForm() || !currentSchoolId) return;

    setIsSubmittingForm(true);
    setError(null);
    setModalError(null);
    try {
      const payload: any = {
        schoolId: currentSchoolId,
        academicYearId: formData.academicYearId,
        termId: formData.termId,
        subjectId: formData.subjectId,
        title: formData.title.trim(),
        instructions: formData.instructions.trim() || undefined,
        durationMinutes: Number(formData.durationMinutes),
        totalMarks: Number(formData.totalMarks),
        passMarks: formData.passMarks ? Number(formData.passMarks) : undefined,
        startDateTime: new Date(formData.startDateTime).toISOString(),
        endDateTime: new Date(formData.endDateTime).toISOString(),
        randomizeQuestions: formData.randomizeQuestions,
        randomizeOptions: formData.randomizeOptions,
        allowReview: formData.allowReview,
        showScoreImmediate: formData.showScoreImmediate,
      };

      payload.classId = formData.classId || null;
      payload.classArmId = formData.classArmId || null;
      payload.assessmentComponentId = formData.assessmentComponentId || null;

      const res = await apiFetch<CBTExamListItem>('api/v1/cbt/exams', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      if (res.data) {
        setSuccessMessage(`Examination draft "${res.data.title}" created successfully!`);
        setIsCreateModalOpen(false);
        await loadExams();
        handleSelectExam(res.data);
      }
    } catch (err: any) {
      const errMsg = err?.message || 'Failed to create examination';
      setError(errMsg);
      setModalError(errMsg);
    } finally {
      setIsSubmittingForm(false);
    }
  };

  // Submit Update Exam
  const handleUpdateExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateExamForm() || !currentSchoolId || !selectedExam) return;
    if (!isEditable) {
      setModalError('Cannot update examination metadata: exam is locked in current status.');
      return;
    }

    setIsSubmittingForm(true);
    setError(null);
    setModalError(null);
    try {
      const payload: any = {
        schoolId: currentSchoolId,
        title: formData.title.trim(),
        instructions: formData.instructions.trim() || undefined,
        durationMinutes: Number(formData.durationMinutes),
        totalMarks: Number(formData.totalMarks),
        passMarks: formData.passMarks ? Number(formData.passMarks) : undefined,
        startDateTime: new Date(formData.startDateTime).toISOString(),
        endDateTime: new Date(formData.endDateTime).toISOString(),
        randomizeQuestions: formData.randomizeQuestions,
        randomizeOptions: formData.randomizeOptions,
        allowReview: formData.allowReview,
        showScoreImmediate: formData.showScoreImmediate,
      };

      payload.classId = formData.classId || null;
      payload.classArmId = formData.classArmId || null;
      payload.assessmentComponentId = formData.assessmentComponentId || null;

      const res = await apiFetch<CBTExamListItem>(`api/v1/cbt/exams/${selectedExam.id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });

      if (res.data) {
        setSuccessMessage('Examination metadata updated successfully!');
        setIsEditModalOpen(false);
        await loadExams();
        handleSelectExam(res.data);
      }
    } catch (err: any) {
      const errMsg = err?.message || 'Failed to update examination';
      setError(errMsg);
      setModalError(errMsg);
    } finally {
      setIsSubmittingForm(false);
    }
  };

  // Question Authoring Helpers
  const handleAddQuestion = (type: CBTQuestionType) => {
    const newOrderIndex = examQuestions.length + 1;
    let initialOptions: CBTOptionItem[] = [];

    if (type === 'TRUE_FALSE') {
      initialOptions = [
        { content: 'True', isCorrect: true, orderIndex: 1 },
        { content: 'False', isCorrect: false, orderIndex: 2 },
      ];
    } else {
      initialOptions = [
        { content: 'Option A', isCorrect: true, orderIndex: 1 },
        { content: 'Option B', isCorrect: false, orderIndex: 2 },
        { content: 'Option C', isCorrect: false, orderIndex: 3 },
        { content: 'Option D', isCorrect: false, orderIndex: 4 },
      ];
    }

    const newQuestion: CBTQuestionItem = {
      questionType: type,
      questionText: `Question ${newOrderIndex}`,
      points: 2.0,
      orderIndex: newOrderIndex,
      options: initialOptions,
    };

    setExamQuestions([...examQuestions, newQuestion]);
  };

  const handleUpdateQuestion = (index: number, updates: Partial<CBTQuestionItem>) => {
    const updated = [...examQuestions];
    updated[index] = { ...updated[index], ...updates };
    setExamQuestions(updated);
  };

  const handleRemoveQuestion = (index: number) => {
    const updated = examQuestions.filter((_, i) => i !== index).map((q, i) => ({
      ...q,
      orderIndex: i + 1,
    }));
    setExamQuestions(updated);
  };

  const handleMoveQuestion = (index: number, direction: 'UP' | 'DOWN') => {
    if ((direction === 'UP' && index === 0) || (direction === 'DOWN' && index === examQuestions.length - 1)) {
      return;
    }
    const targetIndex = direction === 'UP' ? index - 1 : index + 1;
    const updated = [...examQuestions];
    const temp = updated[index];
    updated[index] = updated[targetIndex];
    updated[targetIndex] = temp;

    // Recalculate order indices
    setExamQuestions(updated.map((q, i) => ({ ...q, orderIndex: i + 1 })));
  };

  // Option Authoring Helpers
  const handleAddOption = (qIndex: number) => {
    const q = examQuestions[qIndex];
    const newOptionIndex = q.options.length + 1;
    const newOption: CBTOptionItem = {
      content: `Option ${String.fromCharCode(65 + q.options.length)}`,
      isCorrect: false,
      orderIndex: newOptionIndex,
    };
    handleUpdateQuestion(qIndex, { options: [...q.options, newOption] });
  };

  const handleRemoveOption = (qIndex: number, optIndex: number) => {
    const q = examQuestions[qIndex];
    if (q.options.length <= 2) {
      setError('A question must have at least 2 options.');
      return;
    }
    const updatedOptions = q.options.filter((_, i) => i !== optIndex).map((opt, i) => ({
      ...opt,
      orderIndex: i + 1,
    }));
    handleUpdateQuestion(qIndex, { options: updatedOptions });
  };

  const handleOptionContentChange = (qIndex: number, optIndex: number, content: string) => {
    const q = examQuestions[qIndex];
    const updatedOptions = [...q.options];
    updatedOptions[optIndex] = { ...updatedOptions[optIndex], content };
    handleUpdateQuestion(qIndex, { options: updatedOptions });
  };

  const handleOptionCorrectToggle = (qIndex: number, optIndex: number) => {
    const q = examQuestions[qIndex];
    const updatedOptions = [...q.options];

    if (q.questionType === 'SINGLE_CHOICE' || q.questionType === 'TRUE_FALSE') {
      // Radio behavior: exactly one correct
      for (let i = 0; i < updatedOptions.length; i++) {
        updatedOptions[i] = { ...updatedOptions[i], isCorrect: i === optIndex };
      }
    } else {
      // MULTIPLE_CHOICE: toggle checkbox
      updatedOptions[optIndex] = {
        ...updatedOptions[optIndex],
        isCorrect: !updatedOptions[optIndex].isCorrect,
      };
    }
    handleUpdateQuestion(qIndex, { options: updatedOptions });
  };

  // Live Point Sum & Validation
  const totalQuestionPoints = useMemo(() => {
    return examQuestions.reduce((sum, q) => sum + (Number(q.points) || 0), 0);
  }, [examQuestions]);

  const targetTotalMarks = useMemo(() => {
    return selectedExam ? Number(selectedExam.totalMarks) : 0;
  }, [selectedExam]);

  const pointsMatchDifference = useMemo(() => {
    return Math.abs(totalQuestionPoints - targetTotalMarks);
  }, [totalQuestionPoints, targetTotalMarks]);

  const isPointsBalanced = pointsMatchDifference <= 0.01;

  // Sync Questions to Backend
  const handleSaveQuestions = async () => {
    if (!currentSchoolId || !selectedExam) return;

    // Check basic client validation
    for (let i = 0; i < examQuestions.length; i++) {
      const q = examQuestions[i];
      if (!q.questionText.trim()) {
        setError(`Question #${i + 1} text cannot be blank.`);
        return;
      }
      if (q.options.length < 2) {
        setError(`Question #${i + 1} must have at least 2 options.`);
        return;
      }
      const hasCorrect = q.options.some((o) => o.isCorrect);
      if (!hasCorrect) {
        setError(`Question #${i + 1} must have at least one correct option selected.`);
        return;
      }
      if (Number(q.points) <= 0) {
        setError(`Question #${i + 1} points must be greater than 0.`);
        return;
      }
    }

    setIsSavingQuestions(true);
    setError(null);
    try {
      const payload = {
        schoolId: currentSchoolId,
        questions: examQuestions.map((q) => ({
          id: q.id,
          questionType: q.questionType,
          questionText: q.questionText.trim(),
          explanation: q.explanation?.trim() || undefined,
          points: Number(q.points),
          orderIndex: q.orderIndex,
          options: q.options.map((opt) => ({
            id: opt.id,
            content: opt.content.trim(),
            isCorrect: opt.isCorrect,
            orderIndex: opt.orderIndex,
          })),
        })),
      };

      const res = await apiFetch(`api/v1/cbt/exams/${selectedExam.id}/questions`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });

      if (res.data) {
        setSuccessMessage('Questions saved and synchronized successfully!');
        if (Array.isArray(res.data.questions)) {
          setExamQuestions(res.data.questions);
        }
        await loadExams();
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to sync questions');
    } finally {
      setIsSavingQuestions(false);
    }
  };

  // Publish Exam
  const handlePublishExam = async () => {
    if (!currentSchoolId || !selectedExam) return;
    setIsSubmittingForm(true);
    setError(null);
    setModalError(null);
    try {
      const res = await apiFetch<any>(`api/v1/cbt/exams/${selectedExam.id}/publish`, {
        method: 'POST',
        body: JSON.stringify({ schoolId: currentSchoolId }),
      });

      if (res.data) {
        setSuccessMessage(`Examination "${res.data.title}" published successfully! Answer keys compiled and exam is locked.`);
        setIsPublishModalOpen(false);
        await loadExams();
        handleSelectExam(res.data);
      }
    } catch (err: any) {
      setError(err?.message || 'Publication failed');
    } finally {
      setIsSubmittingForm(false);
    }
  };

  // Close Exam
  const handleCloseExam = async () => {
    if (!currentSchoolId || !selectedExam) return;
    setIsSubmittingForm(true);
    setError(null);
    setModalError(null);
    try {
      const res = await apiFetch<any>(`api/v1/cbt/exams/${selectedExam.id}/close`, {
        method: 'POST',
        body: JSON.stringify({ schoolId: currentSchoolId }),
      });

      if (res.data) {
        setSuccessMessage(`Examination "${res.data.title}" has been closed.`);
        setIsCloseModalOpen(false);
        await loadExams();
        handleSelectExam(res.data);
      }
    } catch (err: any) {
      setError(err?.message || 'Closure failed');
    } finally {
      setIsSubmittingForm(false);
    }
  };

  // Open Sync Modal
  const handleOpenSyncModal = () => {
    setSyncModalError(null);
    setIsSyncModalOpen(true);
  };

  // Execute Synchronization
  const handleConfirmSync = async (options: {
    overwriteManualOverrides: boolean;
    overrideReason?: string;
  }) => {
    if (!currentSchoolId || !selectedExam) return;
    setIsSubmittingSync(true);
    setSyncModalError(null);
    try {
      const res = await apiFetch<any>(`api/v1/cbt/exams/${selectedExam.id}/sync-gradebook`, {
        method: 'POST',
        body: JSON.stringify({
          schoolId: currentSchoolId,
          overwriteManualOverrides: options.overwriteManualOverrides,
          overrideReason: options.overrideReason,
        }),
      });

      if (res.data) {
        setIsSyncModalOpen(false);
        const { syncedCount, skippedOverridesCount, issueCount, status } = res.data;
        if (status === 'FULLY_SYNCED') {
          setSuccessMessage(
            `Scores successfully synchronized to Gradebook (${syncedCount} synced).`
          );
        } else if (status === 'SYNCED_WITH_MANUAL_OVERRIDES') {
          setSuccessMessage(
            `Scores synchronized to Gradebook (${syncedCount} synced, ${skippedOverridesCount} manual override(s) preserved).`
          );
        } else if (status === 'SYNC_PARTIAL') {
          setSuccessMessage(
            `Partial synchronization: ${syncedCount} candidate(s) synced, ${issueCount} issue(s) remain.`
          );
        } else {
          setSuccessMessage(`Synchronization completed with status: ${status}`);
        }
        await loadSyncStatus(selectedExam.id);
      }
    } catch (err: any) {
      let friendlyMsg = err?.message || 'Failed to synchronize scores';
      const code = err?.response?.code || err?.code;
      if (code === 'GRADEBOOK_LOCKED' || friendlyMsg.includes('locked')) {
        friendlyMsg = 'Gradebook is currently locked (Submitted, Approved, or Published). Request an administrator to reopen the Gradebook before syncing.';
      } else if (code === 'COMPONENT_SCOPE_MISMATCH' || friendlyMsg.includes('scope')) {
        friendlyMsg = 'Linked assessment component scope does not match this examination\'s class or subject.';
      } else if (code === 'EXAM_NOT_CLOSED') {
        friendlyMsg = 'Examination must be closed before scores can be synchronized.';
      } else if (code === 'AUTHOR_OR_ADMIN_REQUIRED') {
        friendlyMsg = 'Only the examination author or an administrator is authorized to synchronize scores.';
      } else if (code === 'ADMIN_OVERRIDE_REQUIRED') {
        friendlyMsg = 'Only administrators are authorized to overwrite manual teacher edits.';
      } else if (code === 'OVERRIDE_REASON_REQUIRED') {
        friendlyMsg = 'A justification of at least 5 characters is required to overwrite manual teacher edits.';
      }
      setSyncModalError(friendlyMsg);
    } finally {
      setIsSubmittingSync(false);
    }
  };


  // Submit / Resubmit Exam for Approval
  const handleOpenSubmitModal = (isResubmit: boolean = false) => {
    setIsResubmitAction(isResubmit);
    setSubmitComments('');
    setModalError(null);
    setIsSubmitModalOpen(true);
  };

  const handleSubmitExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentSchoolId || !selectedExam) return;

    setIsSubmittingForm(true);
    setError(null);
    setModalError(null);
    try {
      const endpoint = isResubmitAction
        ? `api/v1/cbt/exams/${selectedExam.id}/resubmit`
        : `api/v1/cbt/exams/${selectedExam.id}/submit`;

      const res = await apiFetch<any>(endpoint, {
        method: 'POST',
        body: JSON.stringify({
          schoolId: currentSchoolId,
          comments: submitComments.trim() || undefined,
          expectedVersion: selectedExam.version,
        }),
      });

      if (res?.data) {
        setSuccessMessage(
          isResubmitAction
            ? `Examination "${res.data.title}" has been resubmitted for administrative approval!`
            : `Examination "${res.data.title}" submitted for approval successfully!`
        );
        setIsSubmitModalOpen(false);
        await loadExams();
        await loadApprovalQueue();
        handleSelectExam(res.data);
      }
    } catch (err: any) {
      const errMsg = err?.message || 'Submission failed';
      setError(errMsg);
      setModalError(errMsg);
    } finally {
      setIsSubmittingForm(false);
    }
  };

  // Approve Exam (Admin Action)
  const handleOpenApproveModal = (exam: CBTApprovalQueueItem) => {
    setApprovingExam(exam);
    setApproveComments('');
    setModalError(null);
    setIsApproveModalOpen(true);
  };

  const handleApproveExam = async () => {
    if (!currentSchoolId || !approvingExam) return;

    setIsSubmittingForm(true);
    setError(null);
    setModalError(null);
    try {
      const res = await apiFetch<any>(`api/v1/cbt/exams/${approvingExam.id}/approve`, {
        method: 'POST',
        body: JSON.stringify({
          schoolId: currentSchoolId,
          comments: approveComments.trim() || undefined,
          expectedVersion: approvingExam.version,
        }),
      });

      if (res?.data) {
        setSuccessMessage(
          `Examination "${approvingExam.title}" approved successfully! It is now ready for explicit publication.`
        );
        setIsApproveModalOpen(false);
        setApprovingExam(null);
        await loadApprovalQueue();
        await loadExams();
        if (selectedExam?.id === approvingExam.id) {
          handleSelectExam(res.data);
        }
      }
    } catch (err: any) {
      const errMsg = err?.message || 'Approval failed';
      setError(errMsg);
      setModalError(errMsg);
    } finally {
      setIsSubmittingForm(false);
    }
  };

  // Return Exam for Correction (Admin Action)
  const handleOpenReturnModal = (exam: CBTApprovalQueueItem) => {
    setReturningExam(exam);
    setReturnReason('');
    setReturnReasonError(null);
    setModalError(null);
    setIsReturnModalOpen(true);
  };

  const handleReturnExam = async () => {
    if (!currentSchoolId || !returningExam) return;

    const trimmedReason = returnReason.trim();
    if (trimmedReason.length < 5) {
      setReturnReasonError('A return reason of at least 5 characters is mandatory.');
      return;
    }

    setIsSubmittingForm(true);
    setError(null);
    setModalError(null);
    try {
      const res = await apiFetch<any>(`api/v1/cbt/exams/${returningExam.id}/return`, {
        method: 'POST',
        body: JSON.stringify({
          schoolId: currentSchoolId,
          reason: trimmedReason,
          expectedVersion: returningExam.version,
        }),
      });

      if (res?.data) {
        setSuccessMessage(
          `Examination "${returningExam.title}" returned for teacher correction with feedback.`
        );
        setIsReturnModalOpen(false);
        setReturningExam(null);
        await loadApprovalQueue();
        await loadExams();
        if (selectedExam?.id === returningExam.id) {
          handleSelectExam(res.data);
        }
      }
    } catch (err: any) {
      const errMsg = err?.message || 'Return action failed';
      setError(errMsg);
      setModalError(errMsg);
    } finally {
      setIsSubmittingForm(false);
    }
  };

  // Filtered Exams
  const filteredExams = useMemo(() => {
    return exams.filter((e) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchTitle = e.title.toLowerCase().includes(q);
        const matchSubject = e.subjectId.toLowerCase().includes(q);
        if (!matchTitle && !matchSubject) return false;
      }
      return true;
    });
  }, [exams, searchQuery]);

  useEffect(() => {
    if (!authLoading && (!isAuthenticated || !user)) {
      router.push('/login');
    }
  }, [authLoading, isAuthenticated, user, router]);

  // Auth Loading Screen
  if (authLoading || !isAuthenticated || !user) {
    return (
      <main style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Loader2 className="animate-spin" size={32} color="#D2AD36" />
      </main>
    );
  }

  const isDraft = selectedExam?.status === 'DRAFT';
  const isPending = selectedExam?.status === 'PENDING_APPROVAL';
  const isApproved = selectedExam?.status === 'APPROVED';
  const isReturned = selectedExam?.status === 'RETURNED_FOR_CORRECTION';
  const isPublished = selectedExam?.status === 'PUBLISHED';
  const isClosed = selectedExam?.status === 'CLOSED';
  const isEditable = isDraft || isReturned;

  return (
    <main style={{ minHeight: '100vh', padding: '1.5rem', maxWidth: '1400px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Top Header */}
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '1.25rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <button
            onClick={() => router.push('/dashboard')}
            className="btn-secondary"
            style={{ padding: '0.5rem 0.75rem', display: 'flex', alignItems: 'center', gap: '0.4rem', borderRadius: '8px' }}
            title="Back to Dashboard"
          >
            <ArrowLeft size={16} />
            <span>Dashboard</span>
          </button>
          <div>
            <h1 style={{ fontSize: '1.5rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <BookOpen size={24} color="#D2AD36" />
              Teacher CBT <span className="gold-gradient-text">Exam Studio</span>
            </h1>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              Author, configure, balance, and publish objective computer-based tests
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          {isAdmin && (
            <div style={{ display: 'flex', gap: '0.35rem', background: 'rgba(15, 23, 42, 0.6)', padding: '4px', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
              <button
                id="tab-studio-btn"
                data-testid="tab-studio-btn"
                onClick={() => setActiveTab('STUDIO')}
                style={{
                  padding: '6px 12px',
                  borderRadius: '6px',
                  border: 'none',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  background: activeTab === 'STUDIO' ? 'var(--gold-primary)' : 'transparent',
                  color: activeTab === 'STUDIO' ? '#070B14' : 'var(--text-secondary)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                }}
              >
                <BookOpen size={14} />
                <span>Exam Studio</span>
              </button>
              <button
                id="tab-approval-queue-btn"
                data-testid="tab-approval-queue-btn"
                onClick={() => {
                  setActiveTab('QUEUE');
                  loadApprovalQueue();
                }}
                style={{
                  padding: '6px 12px',
                  borderRadius: '6px',
                  border: 'none',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  background: activeTab === 'QUEUE' ? 'var(--gold-primary)' : 'transparent',
                  color: activeTab === 'QUEUE' ? '#070B14' : 'var(--text-secondary)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                }}
              >
                <Inbox size={14} />
                <span>Approval Queue</span>
                {approvalQueue.length > 0 && (
                  <span style={{
                    padding: '2px 6px',
                    borderRadius: '10px',
                    background: activeTab === 'QUEUE' ? '#070B14' : '#EF4444',
                    color: activeTab === 'QUEUE' ? 'var(--gold-primary)' : '#FFFFFF',
                    fontSize: '0.7rem',
                    fontWeight: 700,
                  }}>
                    {approvalQueue.length}
                  </span>
                )}
              </button>
            </div>
          )}

          {isAdmin && (
            <div style={{ display: 'flex', gap: '0.4rem' }}>
              <button
                id="nav-approvals-page-btn"
                data-testid="nav-approvals-page-btn"
                onClick={() => router.push('/dashboard/cbt/approvals')}
                className="btn-secondary"
                style={{ fontSize: '0.8rem', padding: '0.5rem 0.85rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}
                title="Open Dedicated Admin Approval Queue"
              >
                <Inbox size={15} color="#D2AD36" />
                <span>Approvals Hub</span>
              </button>
              <button
                id="nav-settings-page-btn"
                data-testid="nav-settings-page-btn"
                onClick={() => router.push('/dashboard/cbt/settings')}
                className="btn-secondary"
                style={{ fontSize: '0.8rem', padding: '0.5rem 0.85rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}
                title="Open CBT School Policy Settings"
              >
                <Settings size={15} color="#D2AD36" />
                <span>Policy Settings</span>
              </button>
            </div>
          )}

          <button
            id="create-exam-btn"
            onClick={handleOpenCreateModal}
            className="btn-primary"
            style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.65rem 1.25rem' }}
          >
            <Plus size={16} />
            <span>New Examination Draft</span>
          </button>
        </div>
      </header>

      {/* Feedback Alerts */}
      {successMessage && (
        <div style={{
          background: 'rgba(16, 185, 129, 0.15)',
          border: '1px solid #10B981',
          color: '#6EE7B7',
          padding: '0.75rem 1.25rem',
          borderRadius: '10px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontSize: '0.9rem',
          fontWeight: 600,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <CheckCircle2 size={18} />
            <span>{successMessage}</span>
          </div>
          <button onClick={() => setSuccessMessage(null)} style={{ background: 'transparent', border: 'none', color: '#6EE7B7', cursor: 'pointer' }}>
            <X size={16} />
          </button>
        </div>
      )}

      {error && (
        <div style={{
          background: 'var(--danger-bg)',
          border: '1px solid var(--danger)',
          color: 'var(--danger-text)',
          padding: '0.75rem 1.25rem',
          borderRadius: '10px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontSize: '0.9rem',
          fontWeight: 600,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
          <button onClick={() => setError(null)} style={{ background: 'transparent', border: 'none', color: 'var(--danger-text)', cursor: 'pointer' }}>
            <X size={16} />
          </button>
        </div>
      )}

      {/* Main Content: Approval Queue View vs Studio Grid */}
      {activeTab === 'QUEUE' ? (
        <div className="glass-panel" style={{ padding: '1.75rem', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '1rem' }}>
            <div>
              <h2 style={{ fontSize: '1.3rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <Inbox size={22} color="#D2AD36" />
                <span>Administrative Approval Queue</span>
                <span style={{ fontSize: '0.8rem', padding: '2px 8px', borderRadius: '12px', background: 'rgba(210, 173, 54, 0.2)', color: '#D2AD36', marginLeft: '0.4rem' }}>
                  {approvalQueue.length} Pending
                </span>
              </h2>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '0.2rem' }}>
                Review objective computer-based tests submitted by teachers. Enforces strict separation of duties: authors and submitters cannot approve their own examinations.
              </p>
            </div>
            <button
              onClick={loadApprovalQueue}
              className="btn-secondary"
              style={{ padding: '0.5rem 0.9rem', fontSize: '0.85rem' }}
            >
              Refresh Queue
            </button>
          </div>

          {loadingQueue ? (
            <div style={{ padding: '4rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
              <Loader2 className="animate-spin" size={32} style={{ margin: '0 auto 0.75rem' }} />
              <p>Loading approval queue...</p>
            </div>
          ) : approvalQueue.length === 0 ? (
            <div style={{ padding: '4rem 1.5rem', textAlign: 'center', border: '1px dashed var(--border-subtle)', borderRadius: '12px' }}>
              <CheckCircle size={44} color="#10B981" style={{ margin: '0 auto 0.75rem', opacity: 0.8 }} />
              <h3 style={{ fontSize: '1.15rem', fontWeight: 700 }}>Approval Queue Empty</h3>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '0.35rem' }}>
                There are no examinations awaiting review at this time.
              </p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              {approvalQueue.map((item) => (
                <div
                  key={item.id}
                  id={`queue-item-${item.id}`}
                  data-testid={`queue-item-${item.id}`}
                  style={{
                    background: 'rgba(15, 23, 42, 0.65)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '12px',
                    padding: '1.25rem 1.5rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '1rem',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.35rem' }}>
                        <span style={{
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: '6px',
                          background: 'rgba(96, 165, 250, 0.2)',
                          color: '#60A5FA',
                          textTransform: 'uppercase',
                        }}>
                          {item.status}
                        </span>
                        <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                          ID: {item.id.slice(0, 8)}...
                        </span>
                        {item.assessmentComponent && (
                          <span style={{ fontSize: '0.75rem', color: '#2DD4BF', background: 'rgba(45, 212, 191, 0.1)', padding: '2px 6px', borderRadius: '4px' }}>
                            Linked: {item.assessmentComponent.title} ({Number(item.assessmentComponent.maxScore)} pts)
                          </span>
                        )}
                      </div>
                      <h3 style={{ fontSize: '1.2rem', fontWeight: 800 }}>{item.title}</h3>
                      {item.instructions && (
                        <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                          {item.instructions}
                        </p>
                      )}
                    </div>

                    <div style={{ display: 'flex', gap: '1.25rem', fontSize: '0.85rem', color: 'var(--text-secondary)', flexWrap: 'wrap' }}>
                      <div>
                        <span style={{ color: 'var(--text-muted)' }}>Duration: </span>
                        <strong>{item.durationMinutes}m</strong>
                      </div>
                      <div>
                        <span style={{ color: 'var(--text-muted)' }}>Total Marks: </span>
                        <strong>{Number(item.totalMarks)}</strong>
                      </div>
                      <div>
                        <span style={{ color: 'var(--text-muted)' }}>Questions: </span>
                        <strong>{item.questions?.length || 0}</strong>
                      </div>
                    </div>
                  </div>

                  <div style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '1rem',
                    background: 'rgba(0, 0, 0, 0.25)',
                    padding: '0.75rem 1rem',
                    borderRadius: '8px',
                    fontSize: '0.85rem',
                  }}>
                    <div>
                      <span style={{ color: 'var(--text-muted)' }}>Author: </span>
                      <strong>{item.author.firstName} {item.author.lastName}</strong>
                      {item.author.staffNumber && (
                        <span style={{ color: 'var(--text-muted)', marginLeft: '0.4rem' }}>
                          ({item.author.staffNumber})
                        </span>
                      )}
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-muted)' }}>Subject & Cohort: </span>
                      <strong>{item.subject.name}</strong>
                      {item.class && <span> &bull; {item.class.name}</span>}
                      {item.classArm && <span> ({item.classArm.name})</span>}
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-muted)' }}>Submitted: </span>
                      <span>{item.submittedAt ? new Date(item.submittedAt).toLocaleString() : 'Recently'}</span>
                    </div>
                  </div>

                  {item.selfReviewBlocked && (
                    <div
                      id={`anti-self-approval-banner-${item.id}`}
                      data-testid={`anti-self-approval-banner-${item.id}`}
                      style={{
                        background: 'rgba(239, 68, 68, 0.1)',
                        border: '1px solid #EF4444',
                        borderRadius: '8px',
                        padding: '0.75rem 1rem',
                        fontSize: '0.85rem',
                        color: '#FECACA',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.6rem',
                      }}
                    >
                      <AlertOctagon size={18} color="#F87171" />
                      <div>
                        <strong>Strict Separation of Duties Enforced: </strong>
                        <span>
                          You cannot approve this examination because {item.selfReviewReason}. An independent administrator must review and approve.
                        </span>
                      </div>
                    </div>
                  )}

                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', alignItems: 'center' }}>
                    <button
                      id={`return-btn-${item.id}`}
                      data-testid={`return-exam-btn-${item.id}`}
                      onClick={() => handleOpenReturnModal(item)}
                      className="btn-secondary"
                      style={{
                        padding: '0.5rem 1rem',
                        fontSize: '0.85rem',
                        color: '#F87171',
                        borderColor: '#EF4444',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.4rem',
                      }}
                    >
                      <MessageSquare size={15} />
                      <span>Return for Correction</span>
                    </button>

                    <button
                      id={`approve-btn-${item.id}`}
                      data-testid={`approve-exam-btn-${item.id}`}
                      onClick={() => handleOpenApproveModal(item)}
                      disabled={item.selfReviewBlocked}
                      className="btn-primary"
                      style={{
                        padding: '0.5rem 1.25rem',
                        fontSize: '0.85rem',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.4rem',
                        opacity: item.selfReviewBlocked ? 0.5 : 1,
                        cursor: item.selfReviewBlocked ? 'not-allowed' : 'pointer',
                      }}
                      title={item.selfReviewBlocked ? 'Author or submitter cannot approve this examination (Strict Separation of Duties)' : 'Approve examination'}
                    >
                      <CheckCircle2 size={15} />
                      <span>Approve Examination</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
      /* Main Studio Two-Column Grid */
      <div style={{ display: 'grid', gridTemplateColumns: selectedExam ? '340px 1fr' : '1fr', gap: '1.5rem', alignItems: 'start' }}>
        {/* Left Column: Examination List & Filters */}
        <div className="glass-panel" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ fontSize: '1.1rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <ListOrdered size={18} color="#D2AD36" />
              <span>Examinations</span>
              <span style={{ fontSize: '0.75rem', padding: '2px 8px', borderRadius: '12px', background: 'rgba(210, 173, 54, 0.2)', color: '#D2AD36', marginLeft: '0.4rem' }}>
                {filteredExams.length}
              </span>
            </h2>
          </div>

          {/* Search Box */}
          <div style={{ position: 'relative' }}>
            <Search size={16} color="var(--text-muted)" style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)' }} />
            <input
              type="text"
              placeholder="Search by title..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="form-control"
              style={{ width: '100%', paddingLeft: '2.25rem', fontSize: '0.85rem' }}
            />
          </div>

          {/* Status Filter Tabs */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', background: 'rgba(15, 23, 42, 0.6)', padding: '4px', borderRadius: '8px' }}>
            {([
              { key: 'ALL', label: 'All' },
              { key: 'DRAFT', label: 'Draft' },
              { key: 'PENDING_APPROVAL', label: 'Pending' },
              { key: 'APPROVED', label: 'Approved' },
              { key: 'RETURNED_FOR_CORRECTION', label: 'Returned' },
              { key: 'PUBLISHED', label: 'Published' },
              { key: 'CLOSED', label: 'Closed' },
            ] as const).map((st) => (
              <button
                key={st.key}
                onClick={() => setStatusFilter(st.key as any)}
                style={{
                  padding: '4px 8px',
                  borderRadius: '6px',
                  border: 'none',
                  fontSize: '0.72rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  background: statusFilter === st.key ? 'var(--gold-primary)' : 'transparent',
                  color: statusFilter === st.key ? '#070B14' : 'var(--text-secondary)',
                  transition: 'all 0.2s',
                }}
              >
                {st.label}
              </button>
            ))}
          </div>

          {/* Exam Cards List */}
          {loadingExams ? (
            <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
              <Loader2 className="animate-spin" size={24} style={{ margin: '0 auto 0.5rem' }} />
              <p style={{ fontSize: '0.85rem' }}>Loading exams...</p>
            </div>
          ) : filteredExams.length === 0 ? (
            <div style={{ padding: '2rem 1rem', textAlign: 'center', color: 'var(--text-muted)', border: '1px dashed var(--border-subtle)', borderRadius: '10px' }}>
              <HelpCircle size={32} style={{ margin: '0 auto 0.5rem', opacity: 0.5 }} />
              <p style={{ fontSize: '0.9rem', fontWeight: 600 }}>No examinations found</p>
              <p style={{ fontSize: '0.75rem', marginTop: '0.25rem' }}>Create a new draft to get started.</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', maxHeight: 'calc(100vh - 280px)', overflowY: 'auto', paddingRight: '4px' }}>
              {filteredExams.map((exam) => {
                const isSelected = selectedExam?.id === exam.id;
                let badgeColor = '#94A3B8';
                let badgeBg = 'rgba(148, 163, 184, 0.15)';
                if (exam.status === 'PUBLISHED') {
                  badgeColor = '#34D399';
                  badgeBg = 'rgba(52, 211, 153, 0.15)';
                } else if (exam.status === 'DRAFT') {
                  badgeColor = '#FBBF24';
                  badgeBg = 'rgba(251, 191, 36, 0.15)';
                } else if (exam.status === 'PENDING_APPROVAL') {
                  badgeColor = '#60A5FA';
                  badgeBg = 'rgba(96, 165, 250, 0.15)';
                } else if (exam.status === 'APPROVED') {
                  badgeColor = '#2DD4BF';
                  badgeBg = 'rgba(45, 212, 191, 0.15)';
                } else if (exam.status === 'RETURNED_FOR_CORRECTION') {
                  badgeColor = '#F87171';
                  badgeBg = 'rgba(248, 113, 113, 0.15)';
                } else if (exam.status === 'CLOSED') {
                  badgeColor = '#94A3B8';
                  badgeBg = 'rgba(148, 163, 184, 0.15)';
                }

                return (
                  <div
                    key={exam.id}
                    onClick={() => handleSelectExam(exam)}
                    style={{
                      padding: '1rem',
                      borderRadius: '10px',
                      border: isSelected ? '1px solid var(--gold-primary)' : '1px solid var(--border-subtle)',
                      background: isSelected ? 'rgba(217, 119, 6, 0.12)' : 'rgba(15, 23, 42, 0.5)',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.5rem',
                      transition: 'all 0.2s',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                      <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: isSelected ? '#FDE68A' : 'var(--text-primary)' }}>
                        {exam.title}
                      </h3>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                        <span style={{
                          fontSize: '0.7rem',
                          fontWeight: 700,
                          padding: '2px 6px',
                          borderRadius: '4px',
                          background: badgeBg,
                          color: badgeColor,
                          textTransform: 'uppercase',
                          whiteSpace: 'nowrap',
                        }}>
                          {exam.status}
                        </span>
                        {exam.status === 'CLOSED' && (
                          <CBTSyncStatusPill
                            status={
                              isSelected && syncStatus
                                ? syncStatus.status
                                : (!exam.assessmentComponentId ? 'NOT_LINKED' : 'SYNC_PENDING')
                            }
                            compact
                          />
                        )}
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '0.8rem', fontSize: '0.75rem', color: 'var(--text-secondary)', flexWrap: 'wrap' }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                        <Clock size={12} /> {exam.durationMinutes}m
                      </span>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                        <Award size={12} /> {Number(exam.totalMarks)} Marks
                      </span>
                      {exam._count && (
                        <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                          <FileText size={12} /> {exam._count.questions} Qs
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Column: Question Composer & Exam Workspace */}
        {selectedExam ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            {/* Return for Correction Banner */}
            {isReturned && (
              <div
                id="cbt-returned-banner"
                data-testid="cbt-returned-banner"
                style={{
                  background: 'rgba(239, 68, 68, 0.12)',
                  border: '1px solid #EF4444',
                  borderRadius: '10px',
                  padding: '1.25rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.75rem',
                  color: '#FECACA',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                    <AlertTriangle size={20} color="#F87171" />
                    <span style={{ fontWeight: 800, fontSize: '1.05rem', color: '#F87171' }}>
                      Returned for Correction
                    </span>
                  </div>
                  {selectedExam.returnedAt && (
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                      Returned on {new Date(selectedExam.returnedAt).toLocaleString()}
                    </span>
                  )}
                </div>
                <div style={{ background: 'rgba(0, 0, 0, 0.3)', padding: '0.85rem 1rem', borderRadius: '8px', borderLeft: '3px solid #EF4444' }}>
                  <p style={{ fontSize: '0.8rem', color: '#94A3B8', marginBottom: '0.35rem', fontWeight: 600 }}>
                    Reviewer Verbatim Feedback:
                  </p>
                  <p style={{ fontSize: '0.95rem', color: '#FFFFFF', fontStyle: 'italic', lineHeight: 1.5 }}>
                    &ldquo;{selectedExam.returnReason || 'Please review and correct the questions before resubmission.'}&rdquo;
                  </p>
                </div>
                <p style={{ fontSize: '0.8rem', color: '#CBD5E1' }}>
                  You may edit question text, adjust point distributions, update metadata, and resubmit this examination when ready.
                </p>
                <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', marginTop: '0.25rem' }}>
                  <button
                    onClick={handleOpenEditModal}
                    className="btn-secondary"
                    style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.45rem 0.85rem', fontSize: '0.85rem' }}
                  >
                    <Edit3 size={14} />
                    <span>Edit Metadata</span>
                  </button>
                  <button
                    id="cbt-resubmit-btn"
                    data-testid="resubmit-exam-btn"
                    onClick={() => handleOpenSubmitModal(true)}
                    disabled={!isPointsBalanced || examQuestions.length === 0}
                    className="btn-primary"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      padding: '0.45rem 1rem',
                      fontSize: '0.85rem',
                      opacity: !isPointsBalanced || examQuestions.length === 0 ? 0.6 : 1,
                      cursor: !isPointsBalanced || examQuestions.length === 0 ? 'not-allowed' : 'pointer',
                    }}
                  >
                    <Send size={14} />
                    <span>Resubmit for Approval</span>
                  </button>
                </div>
              </div>
            )}

            {/* Pending Approval Banner */}
            {isPending && (
              <div
                id="cbt-pending-banner"
                data-testid="cbt-pending-banner"
                style={{
                  background: 'rgba(59, 130, 246, 0.12)',
                  border: '1px solid #3B82F6',
                  borderRadius: '10px',
                  padding: '1.1rem 1.25rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '1rem',
                  color: '#BFDBFE',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <Clock size={22} color="#60A5FA" />
                  <div>
                    <span style={{ fontWeight: 700, fontSize: '0.95rem', color: '#93C5FD' }}>
                      Pending Administrative Approval
                    </span>
                    <p style={{ fontSize: '0.8rem', color: '#94A3B8', marginTop: '0.15rem' }}>
                      Submitted for review{selectedExam.submittedAt ? ` on ${new Date(selectedExam.submittedAt).toLocaleString()}` : ''}. Examination content and metadata are locked while undergoing review.
                    </p>
                  </div>
                </div>
                <span style={{
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  padding: '4px 8px',
                  borderRadius: '6px',
                  background: 'rgba(96, 165, 250, 0.2)',
                  color: '#60A5FA',
                  whiteSpace: 'nowrap',
                }}>
                  LOCKED &bull; UNDER REVIEW
                </span>
              </div>
            )}

            {/* Approved Banner */}
            {isApproved && (
              <div
                id="cbt-approved-banner"
                data-testid="cbt-approved-banner"
                style={{
                  background: 'rgba(16, 185, 129, 0.12)',
                  border: '1px solid #10B981',
                  borderRadius: '10px',
                  padding: '1.1rem 1.25rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '1rem',
                  color: '#A7F3D0',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <CheckCircle2 size={22} color="#34D399" />
                  <div>
                    <span style={{ fontWeight: 700, fontSize: '0.95rem', color: '#6EE7B7' }}>
                      Examination Approved
                    </span>
                    <p style={{ fontSize: '0.8rem', color: '#94A3B8', marginTop: '0.15rem' }}>
                      Approved by administrator review{selectedExam.approvedAt ? ` on ${new Date(selectedExam.approvedAt).toLocaleString()}` : ''}.
                      {schoolPolicy === 'REQUIRE_APPROVAL'
                        ? ' Ready for an administrator to publish to student candidates.'
                        : ' Ready for publication.'}
                    </p>
                  </div>
                </div>
                <span style={{
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  padding: '4px 8px',
                  borderRadius: '6px',
                  background: 'rgba(52, 211, 153, 0.2)',
                  color: '#34D399',
                  whiteSpace: 'nowrap',
                }}>
                  READY TO PUBLISH
                </span>
              </div>
            )}
            {/* Exam Header Card */}
            <div className="glass-panel" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.35rem' }}>
                    <span style={{
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      padding: '3px 8px',
                      borderRadius: '6px',
                      background: selectedExam.status === 'PUBLISHED' ? 'rgba(52, 211, 153, 0.2)' : 'rgba(251, 191, 36, 0.2)',
                      color: selectedExam.status === 'PUBLISHED' ? '#34D399' : '#FBBF24',
                    }}>
                      {selectedExam.status}
                    </span>
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                      ID: {selectedExam.id.slice(0, 8)}...
                    </span>
                  </div>
                  <h2 style={{ fontSize: '1.4rem', fontWeight: 800 }}>{selectedExam.title}</h2>
                  {selectedExam.instructions && (
                    <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '0.25rem' }}>
                      {selectedExam.instructions}
                    </p>
                  )}
                </div>

                {/* Lifecycle Actions */}
                <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
                  {isEditable && (
                    <>
                      <button
                        onClick={handleOpenEditModal}
                        className="btn-secondary"
                        style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.5rem 0.9rem', fontSize: '0.85rem' }}
                      >
                        <Edit3 size={15} />
                        <span>Edit Metadata</span>
                      </button>

                      {schoolPolicy === 'REQUIRE_APPROVAL' ? (
                        <button
                          id="cbt-submit-btn"
                          data-testid={isReturned ? 'resubmit-exam-btn' : 'submit-exam-btn'}
                          onClick={() => handleOpenSubmitModal(isReturned)}
                          disabled={!isPointsBalanced || examQuestions.length === 0}
                          className="btn-primary"
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.4rem',
                            padding: '0.5rem 1rem',
                            fontSize: '0.85rem',
                            opacity: !isPointsBalanced || examQuestions.length === 0 ? 0.6 : 1,
                            cursor: !isPointsBalanced || examQuestions.length === 0 ? 'not-allowed' : 'pointer',
                          }}
                          title={!isPointsBalanced ? 'Points must match total marks before submission' : 'Submit examination for administrative approval'}
                        >
                          <Send size={15} />
                          <span>{isReturned ? 'Resubmit for Approval' : 'Submit for Approval'}</span>
                        </button>
                      ) : (
                        <button
                          id="cbt-publish-btn"
                          data-testid="publish-exam-btn"
                          onClick={() => setIsPublishModalOpen(true)}
                          disabled={!isPointsBalanced || examQuestions.length === 0}
                          className="btn-primary"
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.4rem',
                            padding: '0.5rem 1rem',
                            fontSize: '0.85rem',
                            opacity: !isPointsBalanced || examQuestions.length === 0 ? 0.6 : 1,
                            cursor: !isPointsBalanced || examQuestions.length === 0 ? 'not-allowed' : 'pointer',
                          }}
                          title={!isPointsBalanced ? 'Points must match total marks before publication' : 'Publish examination'}
                        >
                          <Send size={15} />
                          <span>Publish Exam</span>
                        </button>
                      )}
                    </>
                  )}

                  {isApproved && (
                    <>
                      {(isAdmin || schoolPolicy === 'DIRECT_PUBLISH') ? (
                        <button
                          id="cbt-publish-btn"
                          data-testid="publish-exam-btn"
                          onClick={() => setIsPublishModalOpen(true)}
                          disabled={!isPointsBalanced || examQuestions.length === 0}
                          className="btn-primary"
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.4rem',
                            padding: '0.5rem 1rem',
                            fontSize: '0.85rem',
                            opacity: !isPointsBalanced || examQuestions.length === 0 ? 0.6 : 1,
                            cursor: !isPointsBalanced || examQuestions.length === 0 ? 'not-allowed' : 'pointer',
                          }}
                          title="Publish approved examination"
                        >
                          <Send size={15} />
                          <span>Publish Exam</span>
                        </button>
                      ) : (
                        <span style={{
                          fontSize: '0.8rem',
                          padding: '6px 12px',
                          borderRadius: '6px',
                          background: 'rgba(45, 212, 191, 0.15)',
                          color: '#2DD4BF',
                          fontWeight: 600,
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.4rem',
                        }}>
                          <CheckCircle2 size={15} />
                          <span>Approved &mdash; Awaiting Administrator Publication</span>
                        </span>
                      )}
                    </>
                  )}

                  {isPending && (
                    <span style={{
                      fontSize: '0.8rem',
                      padding: '6px 12px',
                      borderRadius: '6px',
                      background: 'rgba(96, 165, 250, 0.15)',
                      color: '#60A5FA',
                      fontWeight: 600,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                    }}>
                      <Clock size={15} />
                      <span>Pending Administrative Review</span>
                    </span>
                  )}

                  {selectedExam.status === 'PUBLISHED' && (
                    <>
                      <button
                        id="exam-results-btn"
                        onClick={() => setIsResultsModalOpen(true)}
                        className="btn-secondary"
                        style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.5rem 0.9rem', fontSize: '0.85rem', color: 'var(--gold-glow)', borderColor: 'rgba(217, 119, 6, 0.4)' }}
                      >
                        <BarChart3 size={15} />
                        <span>View Results</span>
                      </button>
                      <button
                        id="exam-credentials-btn"
                        onClick={() => setIsCredentialsModalOpen(true)}
                        className="btn-secondary"
                        style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.5rem 0.9rem', fontSize: '0.85rem', color: '#10B981', borderColor: 'rgba(16, 185, 129, 0.4)' }}
                      >
                        <KeyRound size={15} />
                        <span>Credentials &amp; Access</span>
                      </button>
                      <button
                        id="close-exam-btn"
                        onClick={() => setIsCloseModalOpen(true)}
                        className="btn-secondary"
                        style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.5rem 0.9rem', fontSize: '0.85rem', color: 'var(--danger-text)', borderColor: 'var(--danger)' }}
                      >
                        <Lock size={15} />
                        <span>Close Exam</span>
                      </button>
                    </>
                  )}

                  {selectedExam.status === 'CLOSED' && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                      <button
                        id="exam-results-btn-closed"
                        onClick={() => setIsResultsModalOpen(true)}
                        className="btn-secondary"
                        style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.5rem 0.9rem', fontSize: '0.85rem', color: 'var(--gold-glow)', borderColor: 'rgba(217, 119, 6, 0.4)' }}
                      >
                        <BarChart3 size={15} />
                        <span>View Results</span>
                      </button>
                      <CBTSyncStatusPill
                        status={
                          syncStatus?.status ||
                          (!selectedExam.assessmentComponentId ? 'NOT_LINKED' : 'SYNC_PENDING')
                        }
                      />

                      {selectedExam.assessmentComponentId && (
                        <button
                          id="sync-gradebook-btn"
                          data-testid="sync-gradebook-btn"
                          onClick={handleOpenSyncModal}
                          className={
                            syncStatus?.status === 'FULLY_SYNCED' || syncStatus?.status === 'SYNCED_WITH_MANUAL_OVERRIDES'
                              ? 'btn-secondary'
                              : 'btn-primary'
                          }
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.4rem',
                            padding: '0.5rem 0.9rem',
                            fontSize: '0.85rem',
                            fontWeight: 600,
                          }}
                        >
                          {syncStatus?.status === 'FULLY_SYNCED' || syncStatus?.status === 'SYNCED_WITH_MANUAL_OVERRIDES' ? (
                            <>
                              <RotateCw size={14} />
                              <span>Re-sync Gradebook</span>
                            </>
                          ) : (
                            <>
                              <Send size={14} />
                              <span>Sync to Gradebook</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Exam Metadata Badges */}
              <div style={{ display: 'flex', gap: '1.25rem', flexWrap: 'wrap', paddingTop: '0.75rem', borderTop: '1px solid var(--border-subtle)', fontSize: '0.85rem' }}>
                <div>
                  <span style={{ color: 'var(--text-muted)' }}>Duration: </span>
                  <strong>{selectedExam.durationMinutes} Minutes</strong>
                </div>
                <div>
                  <span style={{ color: 'var(--text-muted)' }}>Total Marks: </span>
                  <strong>{Number(selectedExam.totalMarks)}</strong>
                </div>
                <div>
                  <span style={{ color: 'var(--text-muted)' }}>Pass Marks: </span>
                  <strong>{selectedExam.passMarks !== null ? Number(selectedExam.passMarks) : '50% (Default)'}</strong>
                </div>
                <div>
                  <span style={{ color: 'var(--text-muted)' }}>Window: </span>
                  <span>{new Date(selectedExam.startDateTime).toLocaleDateString()} &rarr; {new Date(selectedExam.endDateTime).toLocaleDateString()}</span>
                </div>
                <div>
                  <span style={{ color: 'var(--text-muted)' }}>Shuffle: </span>
                  <span>{selectedExam.randomizeQuestions ? 'Qs: Yes' : 'Qs: No'} / {selectedExam.randomizeOptions ? 'Opts: Yes' : 'Opts: No'}</span>
                </div>
                <div>
                  <span style={{ color: 'var(--text-muted)' }}>Component: </span>
                  {selectedExam.assessmentComponent ? (
                    <span style={{ color: 'var(--teal-accent)', fontWeight: 600 }}>
                      {selectedExam.assessmentComponent.title} (Max: {Number(selectedExam.assessmentComponent.maxScore)})
                    </span>
                  ) : (
                    <span style={{ color: '#F59E0B', fontWeight: 600 }}>None (Unlinked)</span>
                  )}
                </div>
              </div>

              {/* CBT Sync Result Banner for CLOSED Exams */}
              {selectedExam.status === 'CLOSED' && (
                <div style={{ marginTop: '0.75rem' }}>
                  <CBTSyncResultBanner
                    status={
                      syncStatus?.status ||
                      (!selectedExam.assessmentComponentId ? 'NOT_LINKED' : 'SYNC_PENDING')
                    }
                    syncedCount={syncStatus?.syncedCount || 0}
                    skippedOverridesCount={syncStatus?.skippedOverridesCount || 0}
                    unattemptedCount={syncStatus?.unattemptedCount || 0}
                    issueCount={syncStatus?.issueCount || 0}
                    totalEligible={syncStatus?.totalEligible || 0}
                    candidateIssues={
                      syncStatus?.candidates?.filter(
                        (c: any) =>
                          c.status === 'UNRECONCILED' ||
                          c.status === 'AMBIGUOUS_ENROLLMENT' ||
                          c.status === 'ENROLLMENT_NOT_FOUND'
                      ) || []
                    }
                  />
                </div>
              )}

              {/* Point Sum Validator Bar */}
              <div style={{
                background: isPointsBalanced ? 'rgba(16, 185, 129, 0.12)' : 'rgba(217, 119, 6, 0.15)',
                border: isPointsBalanced ? '1px solid #10B981' : '1px solid var(--gold-primary)',
                borderRadius: '8px',
                padding: '0.75rem 1rem',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '0.75rem',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                  {isPointsBalanced ? (
                    <CheckCircle2 size={20} color="#10B981" />
                  ) : (
                    <AlertTriangle size={20} color="#F59E0B" />
                  )}
                  <div>
                    <p style={{ fontSize: '0.9rem', fontWeight: 700, color: isPointsBalanced ? '#6EE7B7' : '#FDE68A' }}>
                      {isPointsBalanced
                        ? `Points Balanced: ${totalQuestionPoints.toFixed(2)} / ${targetTotalMarks.toFixed(2)}`
                        : `Point Mismatch: Questions Sum = ${totalQuestionPoints.toFixed(2)}, Target = ${targetTotalMarks.toFixed(2)}`}
                    </p>
                    {!isPointsBalanced && (
                      <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                        {totalQuestionPoints < targetTotalMarks
                          ? `Add ${(targetTotalMarks - totalQuestionPoints).toFixed(2)} more points across questions to enable publication.`
                          : `Reduce ${(totalQuestionPoints - targetTotalMarks).toFixed(2)} points to match the examination target.`}
                      </p>
                    )}
                  </div>
                </div>

                {isEditable && (
                  <button
                    id="cbt-save-exam-btn"
                    data-testid="cbt-save-questions-btn"
                    onClick={handleSaveQuestions}
                    disabled={isSavingQuestions}
                    className="btn-primary"
                    style={{ padding: '0.45rem 1rem', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}
                  >
                    {isSavingQuestions ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                    <span>Save Questions</span>
                  </button>
                )}
              </div>
            </div>

            {/* Questions Composer Container */}
            <div className="glass-panel" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              {!isEditable && (
                <div
                  id="cbt-editor-locked-banner"
                  data-testid="cbt-editor-locked-banner"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.75rem',
                    background: 'rgba(239, 68, 68, 0.1)',
                    border: '1px solid rgba(239, 68, 68, 0.3)',
                    borderRadius: '8px',
                    padding: '0.85rem 1.25rem',
                    color: '#F87171',
                  }}
                >
                  <Lock size={18} color="#EF4444" />
                  <div>
                    <h5 style={{ fontWeight: 700, fontSize: '0.9rem', margin: 0 }}>
                      Examination Content Locked
                    </h5>
                    <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: '0.2rem 0 0 0' }}>
                      This examination status is <strong>{selectedExam.status}</strong>. Question authoring, scoring adjustments, and metadata edits are strictly locked.
                    </p>
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
                <h3 style={{ fontSize: '1.2rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <FileText size={20} color="#D2AD36" />
                  <span>Objective Questions</span>
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>({examQuestions.length})</span>
                </h3>

                {isEditable && (
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <button
                      id="cbt-add-question-btn"
                      data-testid="cbt-add-single-choice-btn"
                      onClick={() => handleAddQuestion('SINGLE_CHOICE')}
                      className="btn-secondary"
                      style={{ fontSize: '0.8rem', padding: '0.4rem 0.8rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}
                    >
                      <Plus size={14} /> <span>Single Choice</span>
                    </button>
                    <button
                      data-testid="cbt-add-multiple-choice-btn"
                      onClick={() => handleAddQuestion('MULTIPLE_CHOICE')}
                      className="btn-secondary"
                      style={{ fontSize: '0.8rem', padding: '0.4rem 0.8rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}
                    >
                      <Plus size={14} /> <span>Multiple Choice</span>
                    </button>
                    <button
                      data-testid="cbt-add-true-false-btn"
                      onClick={() => handleAddQuestion('TRUE_FALSE')}
                      className="btn-secondary"
                      style={{ fontSize: '0.8rem', padding: '0.4rem 0.8rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}
                    >
                      <Plus size={14} /> <span>True / False</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Questions List */}
              {loadingSelectedExam ? (
                <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
                  <Loader2 className="animate-spin" size={28} style={{ margin: '0 auto 0.5rem' }} />
                  <p>Loading questions...</p>
                </div>
              ) : examQuestions.length === 0 ? (
                <div style={{ padding: '3rem 1.5rem', textAlign: 'center', border: '1px dashed var(--border-subtle)', borderRadius: '12px' }}>
                  <HelpCircle size={40} color="var(--gold-primary)" style={{ margin: '0 auto 0.75rem', opacity: 0.6 }} />
                  <h4 style={{ fontSize: '1.05rem', fontWeight: 700 }}>No Questions Authored</h4>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '0.35rem', maxWidth: '400px', margin: '0.35rem auto 1rem' }}>
                    Click one of the buttons above to add Single Choice, Multiple Choice, or True/False questions.
                  </p>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                  {examQuestions.map((q, qIndex) => (
                    <div
                      key={q.id || `q-${qIndex}`}
                      style={{
                        background: 'rgba(15, 23, 42, 0.7)',
                        border: '1px solid var(--border-card)',
                        borderRadius: '12px',
                        padding: '1.25rem',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '1rem',
                      }}
                    >
                      {/* Question Item Header */}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                          <span style={{
                            width: '28px',
                            height: '28px',
                            borderRadius: '50%',
                            background: 'rgba(217, 119, 6, 0.2)',
                            color: '#FDE68A',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: '0.85rem',
                            fontWeight: 700,
                          }}>
                            {q.orderIndex}
                          </span>
                          <span style={{
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: '4px',
                            background: 'rgba(13, 148, 136, 0.2)',
                            color: '#5EEAD4',
                          }}>
                            {q.questionType.replace('_', ' ')}
                          </span>
                        </div>

                        {/* Controls (Order, Delete, Points) */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Points:</span>
                            {isEditable ? (
                              <input
                                type="number"
                                step="0.25"
                                min="0.25"
                                value={q.points}
                                onChange={(e) => handleUpdateQuestion(qIndex, { points: Number(e.target.value) })}
                                className="form-control"
                                style={{ width: '70px', padding: '4px 6px', fontSize: '0.85rem', textAlign: 'center' }}
                              />
                            ) : (
                              <strong>{q.points}</strong>
                            )}
                          </div>

                          {isEditable && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.2rem' }}>
                              <button
                                onClick={() => handleMoveQuestion(qIndex, 'UP')}
                                disabled={qIndex === 0}
                                style={{ background: 'transparent', border: 'none', color: qIndex === 0 ? 'var(--text-muted)' : 'var(--text-primary)', cursor: qIndex === 0 ? 'default' : 'pointer', padding: '4px' }}
                                title="Move up"
                              >
                                <ChevronUp size={16} />
                              </button>
                              <button
                                onClick={() => handleMoveQuestion(qIndex, 'DOWN')}
                                disabled={qIndex === examQuestions.length - 1}
                                style={{ background: 'transparent', border: 'none', color: qIndex === examQuestions.length - 1 ? 'var(--text-muted)' : 'var(--text-primary)', cursor: qIndex === examQuestions.length - 1 ? 'default' : 'pointer', padding: '4px' }}
                                title="Move down"
                              >
                                <ChevronDown size={16} />
                              </button>
                              <button
                                onClick={() => handleRemoveQuestion(qIndex)}
                                style={{ background: 'transparent', border: 'none', color: 'var(--danger-text)', cursor: 'pointer', padding: '4px', marginLeft: '0.25rem' }}
                                title="Delete question"
                              >
                                <Trash2 size={16} />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Question Text */}
                      {isEditable ? (
                        <textarea
                          id={`cbt-question-text-${qIndex}`}
                          data-testid="cbt-question-text"
                          placeholder="Enter question prompt..."
                          value={q.questionText}
                          onChange={(e) => handleUpdateQuestion(qIndex, { questionText: e.target.value })}
                          rows={2}
                          className="form-control cbt-question-text"
                          style={{ width: '100%', fontSize: '0.95rem' }}
                        />
                      ) : (
                        <p style={{ fontSize: '1rem', fontWeight: 600 }}>{q.questionText}</p>
                      )}

                      {/* Options Section */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', marginTop: '0.25rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                            Options ({q.options.length}) &bull; Mark correct answer{q.questionType === 'MULTIPLE_CHOICE' ? 's' : ''}:
                          </span>
                          {isEditable && q.questionType !== 'TRUE_FALSE' && (
                            <button
                              onClick={() => handleAddOption(qIndex)}
                              style={{ background: 'transparent', border: 'none', color: 'var(--gold-glow)', cursor: 'pointer', fontSize: '0.75rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.2rem' }}
                            >
                              <Plus size={12} /> <span>Add Option</span>
                            </button>
                          )}
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                          {q.options.map((opt, optIndex) => (
                            <div
                              key={opt.id || `opt-${optIndex}`}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.75rem',
                                padding: '0.5rem 0.75rem',
                                borderRadius: '8px',
                                background: opt.isCorrect ? 'rgba(16, 185, 129, 0.12)' : 'rgba(15, 23, 42, 0.5)',
                                border: opt.isCorrect ? '1px solid #10B981' : '1px solid var(--border-subtle)',
                              }}
                            >
                              {/* Correct Answer Selector */}
                              {isEditable ? (
                                <button
                                  type="button"
                                  onClick={() => handleOptionCorrectToggle(qIndex, optIndex)}
                                  style={{
                                    background: 'transparent',
                                    border: 'none',
                                    cursor: 'pointer',
                                    color: opt.isCorrect ? '#10B981' : 'var(--text-muted)',
                                    display: 'flex',
                                    alignItems: 'center',
                                  }}
                                  title={opt.isCorrect ? 'Correct option' : 'Mark as correct'}
                                >
                                  {q.questionType === 'MULTIPLE_CHOICE' ? (
                                    opt.isCorrect ? <CheckSquare size={18} /> : <Square size={18} />
                                  ) : (
                                    <div style={{
                                      width: '18px',
                                      height: '18px',
                                      borderRadius: '50%',
                                      border: opt.isCorrect ? '5px solid #10B981' : '2px solid var(--text-muted)',
                                      background: 'transparent',
                                    }} />
                                  )}
                                </button>
                              ) : (
                                <div style={{ color: opt.isCorrect ? '#10B981' : 'var(--text-muted)' }}>
                                  {opt.isCorrect ? <CheckCircle2 size={18} /> : <div style={{ width: '18px' }} />}
                                </div>
                              )}

                              {/* Option Content Input or Text */}
                              {isEditable ? (
                                <input
                                  type="text"
                                  value={opt.content}
                                  onChange={(e) => handleOptionContentChange(qIndex, optIndex, e.target.value)}
                                  className="form-control"
                                  style={{ flex: 1, fontSize: '0.85rem', padding: '4px 8px' }}
                                />
                              ) : (
                                <span style={{ flex: 1, fontSize: '0.9rem', color: opt.isCorrect ? '#6EE7B7' : 'var(--text-primary)' }}>
                                  {opt.content}
                                </span>
                              )}

                              {/* Remove Option Button */}
                              {isEditable && q.questionType !== 'TRUE_FALSE' && q.options.length > 2 && (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveOption(qIndex, optIndex)}
                                  style={{ background: 'transparent', border: 'none', color: 'var(--danger-text)', cursor: 'pointer', padding: '2px' }}
                                  title="Remove option"
                                >
                                  <X size={14} />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="glass-panel" style={{ padding: '4rem 2rem', textAlign: 'center', color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
            <BookOpen size={48} color="var(--gold-primary)" style={{ opacity: 0.5, marginBottom: '1rem' }} />
            <h3 style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--text-primary)' }}>Select an Examination</h3>
            <p style={{ maxWidth: '420px', fontSize: '0.9rem', marginTop: '0.5rem' }}>
              Choose an examination from the list on the left to edit questions, validate marks, or publish. Or create a new draft.
            </p>
          </div>
        )}
      </div>
      )}

      {/* CREATE EXAM MODAL */}
      {isCreateModalOpen && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(0, 0, 0, 0.75)',
          backdropFilter: 'blur(8px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 999,
          padding: '1rem',
        }}>
          <div className="glass-panel" style={{
            maxWidth: '650px',
            width: '100%',
            maxHeight: '90vh',
            overflowY: 'auto',
            padding: '2rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1.25rem',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ fontSize: '1.3rem', fontWeight: 800 }}>Create New Examination Draft</h2>
              <button onClick={() => setIsCreateModalOpen(false)} style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleCreateExam} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {modalError && (
                <div style={{
                  background: 'rgba(239, 68, 68, 0.15)',
                  color: '#F87171',
                  border: '1px solid rgba(239, 68, 68, 0.4)',
                  borderRadius: '8px',
                  padding: '0.75rem 1rem',
                  fontSize: '0.85rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                }}>
                  <AlertCircle size={16} />
                  <span>{modalError}</span>
                </div>
              )}
              <div>
                <label className="form-label">Examination Title *</label>
                <input
                  id="cbt-exam-title"
                  data-testid="cbt-exam-title"
                  type="text"
                  placeholder="e.g. SS1 Mathematics First Term Midterm CBT"
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  className="form-control"
                  style={{ width: '100%' }}
                />
                {formErrors.title && <span style={{ color: 'var(--danger-text)', fontSize: '0.75rem' }}>{formErrors.title}</span>}
              </div>

              <div>
                <label className="form-label">Candidate Instructions</label>
                <textarea
                  placeholder="Instructions displayed to students before starting..."
                  value={formData.instructions}
                  onChange={(e) => setFormData({ ...formData, instructions: e.target.value })}
                  rows={2}
                  className="form-control"
                  style={{ width: '100%' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div>
                  <label className="form-label">Academic Year *</label>
                  <select
                    value={formData.academicYearId}
                    onChange={(e) => setFormData({ ...formData, academicYearId: e.target.value })}
                    className="form-control"
                    style={{ width: '100%' }}
                  >
                    <option value="">Select Year...</option>
                    {academicYears.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
                  </select>
                  {formErrors.academicYearId && <span style={{ color: 'var(--danger-text)', fontSize: '0.75rem' }}>{formErrors.academicYearId}</span>}
                </div>

                <div>
                  <label className="form-label">Academic Term *</label>
                  <select
                    value={formData.termId}
                    onChange={(e) => setFormData({ ...formData, termId: e.target.value })}
                    className="form-control"
                    style={{ width: '100%' }}
                  >
                    <option value="">Select Term...</option>
                    {terms.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                  {formErrors.termId && <span style={{ color: 'var(--danger-text)', fontSize: '0.75rem' }}>{formErrors.termId}</span>}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div>
                  <label className="form-label">Subject *</label>
                  <select
                    value={formData.subjectId}
                    onChange={(e) => handleSubjectChange(e.target.value)}
                    className="form-control"
                    style={{ width: '100%' }}
                    disabled={loadingSubjects}
                  >
                    {loadingSubjects ? (
                      <option value="">Loading assigned subjects...</option>
                    ) : subjectsError ? (
                      <option value="">Error: {subjectsError}</option>
                    ) : selectableSubjects.length === 0 ? (
                      <option value="">
                        {isAdmin
                          ? 'No active subjects found'
                          : 'No subjects assigned to your profile in this school'}
                      </option>
                    ) : (
                      <option value="">Select Subject...</option>
                    )}
                    {selectableSubjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.code})
                      </option>
                    ))}
                  </select>
                  {formErrors.subjectId && (
                    <span style={{ color: 'var(--danger-text)', fontSize: '0.75rem' }}>
                      {formErrors.subjectId}
                    </span>
                  )}
                  {!isAdmin && selectableSubjects.length === 0 && !loadingSubjects && !subjectsError && (
                    <span style={{ color: 'var(--text-secondary)', fontSize: '0.72rem', marginTop: '0.25rem', display: 'block' }}>
                      Contact your school administrator to assign subjects to your teacher profile.
                    </span>
                  )}
                </div>

                <div>
                  <label className="form-label">Class Cohort (Optional)</label>
                  <select
                    value={formData.classId}
                    onChange={(e) => handleClassChange(e.target.value)}
                    className="form-control"
                    style={{ width: '100%' }}
                  >
                    <option value="">{isAdmin ? 'All Classes / School-wide' : 'All Assigned Classes'}</option>
                    {availableClasses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div>
                  <label className="form-label">Class Arm (Optional)</label>
                  <select
                    value={formData.classArmId}
                    onChange={(e) => setFormData({ ...formData, classArmId: e.target.value })}
                    className="form-control"
                    style={{ width: '100%' }}
                  >
                    <option value="">All Class Arms</option>
                    {availableClassArms.map((a) => (
                      <option key={a.id} value={a.id}>{a.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="form-label">Gradebook Component Link</label>
                  <select
                    value={formData.assessmentComponentId}
                    onChange={(e) => setFormData({ ...formData, assessmentComponentId: e.target.value })}
                    className="form-control"
                    style={{ width: '100%' }}
                    disabled={loadingComponents}
                  >
                    {loadingComponents ? (
                      <option value="">Loading assessment components...</option>
                    ) : !formData.subjectId ? (
                      <option value="">Select a Subject above to view Gradebook components</option>
                    ) : !formData.classId ? (
                      <option value="">Select a Class Cohort above to view Gradebook components</option>
                    ) : componentError ? (
                      <option value="">Error: {componentError}</option>
                    ) : assessmentComponents.length === 0 ? (
                      <option value="">No components configured for this cohort in Gradebook</option>
                    ) : (
                      <option value="">Standalone CBT (No component link)</option>
                    )}
                    {formData.assessmentComponentId && !assessmentComponents.some((c) => c.id === formData.assessmentComponentId) && (
                      <option value={formData.assessmentComponentId}>
                        {selectedExam?.assessmentComponent ? `${selectedExam.assessmentComponent.title} (Current)` : 'Currently linked component'}
                      </option>
                    )}
                    {assessmentComponents.map((c) => (
                      <option key={c.id} value={c.id}>{c.title} (Max: {c.maxScore} marks)</option>
                    ))}
                  </select>
                  {componentError && (
                    <span style={{ fontSize: '0.72rem', color: 'var(--danger-text)', marginTop: '0.25rem', display: 'block' }}>
                      {componentError}
                    </span>
                  )}
                  {formData.assessmentComponentId && (
                    <span style={{
                      fontSize: '0.72rem',
                      color: (assessmentComponents.find((c) => c.id === formData.assessmentComponentId)?.maxScore ?? selectedExam?.assessmentComponent?.maxScore) !== formData.totalMarks ? 'var(--warning-text, #f59e0b)' : 'var(--teal-accent)',
                      marginTop: '0.25rem',
                      display: 'block'
                    }}>
                      Linked component max: {assessmentComponents.find((c) => c.id === formData.assessmentComponentId)?.maxScore ?? (selectedExam?.assessmentComponent?.maxScore ?? '—')} marks. {(assessmentComponents.find((c) => c.id === formData.assessmentComponentId)?.maxScore ?? selectedExam?.assessmentComponent?.maxScore) !== formData.totalMarks ? `(Exam total marks is currently ${formData.totalMarks}. Must match component max score before publishing).` : '(Matches exam total marks)'}
                    </span>
                  )}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1rem' }}>
                <div>
                  <label className="form-label">Duration (Mins) *</label>
                  <input
                    type="number"
                    min="1"
                    value={formData.durationMinutes}
                    onChange={(e) => setFormData({ ...formData, durationMinutes: Number(e.target.value) })}
                    className="form-control"
                    style={{ width: '100%' }}
                  />
                  {formErrors.durationMinutes && <span style={{ color: 'var(--danger-text)', fontSize: '0.75rem' }}>{formErrors.durationMinutes}</span>}
                </div>

                <div>
                  <label className="form-label">Total Marks *</label>
                  <input
                    type="number"
                    min="1"
                    value={formData.totalMarks}
                    onChange={(e) => setFormData({ ...formData, totalMarks: Number(e.target.value) })}
                    className="form-control"
                    style={{ width: '100%' }}
                  />
                  {formErrors.totalMarks && <span style={{ color: 'var(--danger-text)', fontSize: '0.75rem' }}>{formErrors.totalMarks}</span>}
                </div>

                <div>
                  <label className="form-label">Pass Marks</label>
                  <input
                    type="number"
                    placeholder="e.g. 20"
                    value={formData.passMarks}
                    onChange={(e) => setFormData({ ...formData, passMarks: e.target.value })}
                    className="form-control"
                    style={{ width: '100%' }}
                  />
                  {formErrors.passMarks && <span style={{ color: 'var(--danger-text)', fontSize: '0.75rem' }}>{formErrors.passMarks}</span>}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div>
                  <label className="form-label">Start Date & Time *</label>
                  <input
                    type="datetime-local"
                    value={formData.startDateTime}
                    onChange={(e) => setFormData({ ...formData, startDateTime: e.target.value })}
                    className="form-control"
                    style={{ width: '100%' }}
                  />
                  {formErrors.startDateTime && <span style={{ color: 'var(--danger-text)', fontSize: '0.75rem' }}>{formErrors.startDateTime}</span>}
                </div>

                <div>
                  <label className="form-label">End Date & Time *</label>
                  <input
                    type="datetime-local"
                    value={formData.endDateTime}
                    onChange={(e) => setFormData({ ...formData, endDateTime: e.target.value })}
                    className="form-control"
                    style={{ width: '100%' }}
                  />
                  {formErrors.endDateTime && <span style={{ color: 'var(--danger-text)', fontSize: '0.75rem' }}>{formErrors.endDateTime}</span>}
                </div>
              </div>

              {/* Toggles */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', padding: '0.75rem', background: 'rgba(15, 23, 42, 0.4)', borderRadius: '8px' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={formData.randomizeQuestions}
                    onChange={(e) => setFormData({ ...formData, randomizeQuestions: e.target.checked })}
                  />
                  <span>Randomize Question Order</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={formData.randomizeOptions}
                    onChange={(e) => setFormData({ ...formData, randomizeOptions: e.target.checked })}
                  />
                  <span>Randomize Options Order</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={formData.allowReview}
                    onChange={(e) => setFormData({ ...formData, allowReview: e.target.checked })}
                  />
                  <span>Allow Review Navigation</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={formData.showScoreImmediate}
                    onChange={(e) => setFormData({ ...formData, showScoreImmediate: e.target.checked })}
                  />
                  <span>Show Scores Immediately</span>
                </label>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="btn-secondary"
                  style={{ padding: '0.6rem 1.25rem' }}
                >
                  Cancel
                </button>
                <button
                  id="confirm-create-exam-btn"
                  type="submit"
                  disabled={isSubmittingForm}
                  className="btn-primary"
                  style={{ padding: '0.6rem 1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}
                >
                  {isSubmittingForm && <Loader2 size={16} className="animate-spin" />}
                  <span>Create Draft</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT METADATA MODAL */}
      {isEditModalOpen && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(0, 0, 0, 0.75)',
          backdropFilter: 'blur(8px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 999,
          padding: '1rem',
        }}>
          <div className="glass-panel" style={{
            maxWidth: '650px',
            width: '100%',
            maxHeight: '90vh',
            overflowY: 'auto',
            padding: '2rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1.25rem',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ fontSize: '1.3rem', fontWeight: 800 }}>Edit Examination Metadata</h2>
              <button onClick={() => setIsEditModalOpen(false)} style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleUpdateExam} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {modalError && (
                <div style={{
                  background: 'rgba(239, 68, 68, 0.15)',
                  color: '#F87171',
                  border: '1px solid rgba(239, 68, 68, 0.4)',
                  borderRadius: '8px',
                  padding: '0.75rem 1rem',
                  fontSize: '0.85rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                }}>
                  <AlertCircle size={16} />
                  <span>{modalError}</span>
                </div>
              )}
              <div>
                <label className="form-label">Examination Title *</label>
                <input
                  type="text"
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  className="form-control"
                  style={{ width: '100%' }}
                />
                {formErrors.title && <span style={{ color: 'var(--danger-text)', fontSize: '0.75rem' }}>{formErrors.title}</span>}
              </div>

              <div>
                <label className="form-label">Candidate Instructions</label>
                <textarea
                  value={formData.instructions}
                  onChange={(e) => setFormData({ ...formData, instructions: e.target.value })}
                  rows={2}
                  className="form-control"
                  style={{ width: '100%' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1rem' }}>
                <div>
                  <label className="form-label">Class Cohort (Optional)</label>
                  <select
                    value={formData.classId}
                    onChange={(e) => setFormData({ ...formData, classId: e.target.value })}
                    className="form-control"
                    style={{ width: '100%' }}
                  >
                    <option value="">{isAdmin ? 'All Classes / School-wide' : 'All Assigned Classes'}</option>
                    {availableClasses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>

                <div>
                  <label className="form-label">Class Arm (Optional)</label>
                  <select
                    value={formData.classArmId}
                    onChange={(e) => setFormData({ ...formData, classArmId: e.target.value })}
                    className="form-control"
                    style={{ width: '100%' }}
                  >
                    <option value="">All Class Arms</option>
                    {availableClassArms.map((a) => (
                      <option key={a.id} value={a.id}>{a.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="form-label">Gradebook Component Link</label>
                  <select
                    value={formData.assessmentComponentId}
                    onChange={(e) => setFormData({ ...formData, assessmentComponentId: e.target.value })}
                    className="form-control"
                    style={{ width: '100%' }}
                    disabled={loadingComponents}
                  >
                    {loadingComponents ? (
                      <option value="">Loading assessment components...</option>
                    ) : !formData.subjectId ? (
                      <option value="">Select a Subject above to view Gradebook components</option>
                    ) : !formData.classId ? (
                      <option value="">Select a Class Cohort above to view Gradebook components</option>
                    ) : componentError ? (
                      <option value="">Error: {componentError}</option>
                    ) : assessmentComponents.length === 0 ? (
                      <option value="">No components configured for this cohort in Gradebook</option>
                    ) : (
                      <option value="">Standalone CBT (No component link)</option>
                    )}
                    {formData.assessmentComponentId && !assessmentComponents.some((c) => c.id === formData.assessmentComponentId) && (
                      <option value={formData.assessmentComponentId}>
                        {selectedExam?.assessmentComponent ? `${selectedExam.assessmentComponent.title} (Current)` : 'Currently linked component'}
                      </option>
                    )}
                    {assessmentComponents.map((c) => (
                      <option key={c.id} value={c.id}>{c.title} (Max: {c.maxScore} marks)</option>
                    ))}
                  </select>
                  {componentError && (
                    <span style={{ fontSize: '0.72rem', color: 'var(--danger-text)', marginTop: '0.25rem', display: 'block' }}>
                      {componentError}
                    </span>
                  )}
                  {formData.assessmentComponentId && (
                    <span style={{
                      fontSize: '0.72rem',
                      color: (assessmentComponents.find((c) => c.id === formData.assessmentComponentId)?.maxScore ?? selectedExam?.assessmentComponent?.maxScore) !== formData.totalMarks ? 'var(--warning-text, #f59e0b)' : 'var(--teal-accent)',
                      marginTop: '0.25rem',
                      display: 'block'
                    }}>
                      Linked component max: {assessmentComponents.find((c) => c.id === formData.assessmentComponentId)?.maxScore ?? (selectedExam?.assessmentComponent?.maxScore ?? '—')} marks. {(assessmentComponents.find((c) => c.id === formData.assessmentComponentId)?.maxScore ?? selectedExam?.assessmentComponent?.maxScore) !== formData.totalMarks ? `(Exam total marks is currently ${formData.totalMarks}. Must match component max score before publishing).` : '(Matches exam total marks)'}
                    </span>
                  )}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1rem' }}>
                <div>
                  <label className="form-label">Duration (Mins) *</label>
                  <input
                    type="number"
                    min="1"
                    value={formData.durationMinutes}
                    onChange={(e) => setFormData({ ...formData, durationMinutes: Number(e.target.value) })}
                    className="form-control"
                    style={{ width: '100%' }}
                  />
                </div>

                <div>
                  <label className="form-label">Total Marks *</label>
                  <input
                    type="number"
                    min="1"
                    value={formData.totalMarks}
                    onChange={(e) => setFormData({ ...formData, totalMarks: Number(e.target.value) })}
                    className="form-control"
                    style={{ width: '100%' }}
                  />
                </div>

                <div>
                  <label className="form-label">Pass Marks</label>
                  <input
                    type="number"
                    value={formData.passMarks}
                    onChange={(e) => setFormData({ ...formData, passMarks: e.target.value })}
                    className="form-control"
                    style={{ width: '100%' }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div>
                  <label className="form-label">Start Date & Time *</label>
                  <input
                    type="datetime-local"
                    value={formData.startDateTime}
                    onChange={(e) => setFormData({ ...formData, startDateTime: e.target.value })}
                    className="form-control"
                    style={{ width: '100%' }}
                  />
                </div>

                <div>
                  <label className="form-label">End Date & Time *</label>
                  <input
                    type="datetime-local"
                    value={formData.endDateTime}
                    onChange={(e) => setFormData({ ...formData, endDateTime: e.target.value })}
                    className="form-control"
                    style={{ width: '100%' }}
                  />
                </div>
              </div>

              {/* Toggles */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', padding: '0.75rem', background: 'rgba(15, 23, 42, 0.4)', borderRadius: '8px' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={formData.randomizeQuestions}
                    onChange={(e) => setFormData({ ...formData, randomizeQuestions: e.target.checked })}
                  />
                  <span>Randomize Question Order</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={formData.randomizeOptions}
                    onChange={(e) => setFormData({ ...formData, randomizeOptions: e.target.checked })}
                  />
                  <span>Randomize Options Order</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={formData.allowReview}
                    onChange={(e) => setFormData({ ...formData, allowReview: e.target.checked })}
                  />
                  <span>Allow Review Navigation</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={formData.showScoreImmediate}
                    onChange={(e) => setFormData({ ...formData, showScoreImmediate: e.target.checked })}
                  />
                  <span>Show Scores Immediately</span>
                </label>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => setIsEditModalOpen(false)}
                  className="btn-secondary"
                  style={{ padding: '0.6rem 1.25rem' }}
                >
                  Cancel
                </button>
                <button
                  id="confirm-update-exam-btn"
                  type="submit"
                  disabled={isSubmittingForm || !isEditable}
                  className="btn-primary"
                  style={{ padding: '0.6rem 1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}
                >
                  {isSubmittingForm && <Loader2 size={16} className="animate-spin" />}
                  <span>Save Changes</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PUBLISH CONFIRMATION MODAL */}
      {isPublishModalOpen && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(0, 0, 0, 0.75)',
          backdropFilter: 'blur(8px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 999,
          padding: '1rem',
        }}>
          <div className="glass-panel" style={{
            maxWidth: '480px',
            width: '100%',
            padding: '2rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1.25rem',
            textAlign: 'center',
          }}>
            <div style={{
              width: '52px',
              height: '52px',
              borderRadius: '50%',
              background: 'rgba(217, 119, 6, 0.2)',
              color: 'var(--gold-primary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto',
            }}>
              <Send size={26} />
            </div>

            <h2 style={{ fontSize: '1.25rem', fontWeight: 800 }}>Confirm Examination Publication</h2>

            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', lineHeight: 1.5 }}>
              Are you sure you want to publish <strong>&quot;{selectedExam?.title}&quot;</strong>?
            </p>

            <div style={{
              background: 'rgba(15, 23, 42, 0.6)',
              padding: '0.85rem',
              borderRadius: '8px',
              fontSize: '0.8rem',
              color: 'var(--text-muted)',
              textAlign: 'left',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.35rem',
            }}>
              <div>&bull; Question count: <strong>{examQuestions.length}</strong></div>
              <div>&bull; Total points: <strong>{totalQuestionPoints.toFixed(2)} / {targetTotalMarks.toFixed(2)}</strong></div>
              <div>&bull; <strong>Strict Immutability:</strong> Once published, questions and answer keys are permanently frozen.</div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'center', gap: '0.75rem', marginTop: '0.5rem' }}>
              <button
                type="button"
                onClick={() => setIsPublishModalOpen(false)}
                className="btn-secondary"
                style={{ padding: '0.6rem 1.25rem' }}
              >
                Cancel
              </button>
              <button
                id="confirm-publish-btn"
                type="button"
                onClick={handlePublishExam}
                disabled={isSubmittingForm}
                className="btn-primary"
                style={{ padding: '0.6rem 1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}
              >
                {isSubmittingForm && <Loader2 size={16} className="animate-spin" />}
                <span>Confirm & Publish</span>
              </button>
            </div>
          </div>
        </div>
      )}

            {/* SUBMIT FOR APPROVAL MODAL */}
      {isSubmitModalOpen && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(0, 0, 0, 0.75)',
          backdropFilter: 'blur(8px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 999,
          padding: '1rem',
        }}>
          <div className="glass-panel" style={{
            maxWidth: '500px',
            width: '100%',
            padding: '2rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1.25rem',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ fontSize: '1.25rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Send size={20} color="#D2AD36" />
                <span>{isResubmitAction ? 'Resubmit for Approval' : 'Submit for Approval'}</span>
              </h2>
              <button onClick={() => setIsSubmitModalOpen(false)} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', lineHeight: 1.5 }}>
              Submit <strong>&quot;{selectedExam?.title}&quot;</strong> for administrative review.
              Once submitted, examination content is locked from modifications until reviewed.
            </p>

            <div style={{
              background: 'rgba(15, 23, 42, 0.6)',
              padding: '0.85rem 1rem',
              borderRadius: '8px',
              fontSize: '0.8rem',
              color: 'var(--text-muted)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.35rem',
            }}>
              <div>&bull; Questions: <strong>{examQuestions.length}</strong></div>
              <div>&bull; Total Marks: <strong>{targetTotalMarks.toFixed(2)}</strong> (Balanced)</div>
              <div>&bull; Linked Component: <strong>{selectedExam?.assessmentComponent?.title || 'None'}</strong></div>
            </div>

            {modalError && (
              <div style={{
                background: 'var(--danger-bg)',
                border: '1px solid var(--danger)',
                color: 'var(--danger-text)',
                padding: '0.65rem 1rem',
                borderRadius: '8px',
                fontSize: '0.85rem',
              }}>
                {modalError}
              </div>
            )}

            <form onSubmit={handleSubmitExam} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>
                  Submission Notes / Comments (Optional)
                </label>
                <textarea
                  value={submitComments}
                  onChange={(e) => setSubmitComments(e.target.value)}
                  placeholder="Add any context or instructions for the administrator reviewing this exam..."
                  rows={3}
                  className="form-control"
                  style={{ width: '100%', fontSize: '0.85rem' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => setIsSubmitModalOpen(false)}
                  className="btn-secondary"
                  style={{ padding: '0.6rem 1.25rem' }}
                >
                  Cancel
                </button>
                <button
                  id="confirm-submit-exam-btn"
                  data-testid="confirm-submit-exam-btn"
                  type="submit"
                  disabled={isSubmittingForm}
                  className="btn-primary"
                  style={{ padding: '0.6rem 1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}
                >
                  {isSubmittingForm && <Loader2 size={16} className="animate-spin" />}
                  <span>{isResubmitAction ? 'Resubmit for Review' : 'Submit for Review'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* APPROVE CONFIRMATION MODAL */}
      {isApproveModalOpen && approvingExam && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(0, 0, 0, 0.75)',
          backdropFilter: 'blur(8px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 999,
          padding: '1rem',
        }}>
          <div className="glass-panel" style={{
            maxWidth: '500px',
            width: '100%',
            padding: '2rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1.25rem',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ fontSize: '1.25rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <CheckCircle2 size={20} color="#34D399" />
                <span>Approve Examination</span>
              </h2>
              <button onClick={() => setIsApproveModalOpen(false)} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', lineHeight: 1.5 }}>
              Are you sure you want to approve <strong>&quot;{approvingExam.title}&quot;</strong> authored by <strong>{approvingExam.author.firstName} {approvingExam.author.lastName}</strong>?
            </p>

            <div style={{
              background: 'rgba(15, 23, 42, 0.6)',
              padding: '0.85rem 1rem',
              borderRadius: '8px',
              fontSize: '0.8rem',
              color: 'var(--text-muted)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.35rem',
            }}>
              <div>&bull; Subject: <strong>{approvingExam.subject.name}</strong></div>
              <div>&bull; Questions: <strong>{approvingExam.questions?.length || 0}</strong></div>
              <div>&bull; Total Marks: <strong>{Number(approvingExam.totalMarks)}</strong></div>
              <div>&bull; <strong>Publication Note:</strong> Approved exams remain unpublished until explicitly published.</div>
            </div>

            {modalError && (
              <div style={{
                background: 'var(--danger-bg)',
                border: '1px solid var(--danger)',
                color: 'var(--danger-text)',
                padding: '0.65rem 1rem',
                borderRadius: '8px',
                fontSize: '0.85rem',
              }}>
                {modalError}
              </div>
            )}

            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>
                Approval Comments (Optional)
              </label>
              <textarea
                value={approveComments}
                onChange={(e) => setApproveComments(e.target.value)}
                placeholder="Optional notes regarding approval verification..."
                rows={2}
                className="form-control"
                style={{ width: '100%', fontSize: '0.85rem' }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
              <button
                type="button"
                onClick={() => setIsApproveModalOpen(false)}
                className="btn-secondary"
                style={{ padding: '0.6rem 1.25rem' }}
              >
                Cancel
              </button>
              <button
                id="confirm-approve-exam-btn"
                data-testid="confirm-approve-exam-btn"
                type="button"
                onClick={handleApproveExam}
                disabled={isSubmittingForm}
                className="btn-primary"
                style={{ padding: '0.6rem 1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}
              >
                {isSubmittingForm && <Loader2 size={16} className="animate-spin" />}
                <span>Confirm & Approve</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* RETURN FOR CORRECTION MODAL */}
      {isReturnModalOpen && returningExam && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(0, 0, 0, 0.75)',
          backdropFilter: 'blur(8px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 999,
          padding: '1rem',
        }}>
          <div className="glass-panel" style={{
            maxWidth: '520px',
            width: '100%',
            padding: '2rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1.25rem',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ fontSize: '1.25rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#F87171' }}>
                <MessageSquare size={20} color="#F87171" />
                <span>Return Examination for Correction</span>
              </h2>
              <button onClick={() => setIsReturnModalOpen(false)} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', lineHeight: 1.5 }}>
              Return <strong>&quot;{returningExam.title}&quot;</strong> to <strong>{returningExam.author.firstName} {returningExam.author.lastName}</strong> for revision.
              Please provide clear and actionable review feedback.
            </p>

            {returnReasonError && (
              <div style={{
                background: 'var(--danger-bg)',
                border: '1px solid var(--danger)',
                color: 'var(--danger-text)',
                padding: '0.65rem 1rem',
                borderRadius: '8px',
                fontSize: '0.85rem',
              }}>
                {returnReasonError}
              </div>
            )}

            {modalError && (
              <div style={{
                background: 'var(--danger-bg)',
                border: '1px solid var(--danger)',
                color: 'var(--danger-text)',
                padding: '0.65rem 1rem',
                borderRadius: '8px',
                fontSize: '0.85rem',
              }}>
                {modalError}
              </div>
            )}

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                <label style={{ fontSize: '0.85rem', fontWeight: 600 }}>
                  Mandatory Review Reason *
                </label>
                <span style={{ fontSize: '0.75rem', color: returnReason.trim().length >= 5 ? '#34D399' : '#F87171' }}>
                  {returnReason.trim().length} / 5 min chars
                </span>
              </div>
              <textarea
                id="return-reason-input"
                data-testid="return-reason-input"
                value={returnReason}
                onChange={(e) => {
                  setReturnReason(e.target.value);
                  if (returnReasonError && e.target.value.trim().length >= 5) {
                    setReturnReasonError(null);
                  }
                }}
                placeholder="Explain what needs to be changed (e.g., Question 3 option B contains a typo; marks must be rebalanced)..."
                rows={4}
                className="form-control"
                style={{ width: '100%', fontSize: '0.85rem' }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
              <button
                type="button"
                onClick={() => setIsReturnModalOpen(false)}
                className="btn-secondary"
                style={{ padding: '0.6rem 1.25rem' }}
              >
                Cancel
              </button>
              <button
                id="confirm-return-exam-btn"
                data-testid="confirm-return-exam-btn"
                type="button"
                onClick={handleReturnExam}
                disabled={isSubmittingForm || returnReason.trim().length < 5}
                className="btn-secondary"
                style={{
                  padding: '0.6rem 1.5rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  color: '#F87171',
                  borderColor: '#EF4444',
                  opacity: returnReason.trim().length < 5 ? 0.5 : 1,
                  cursor: returnReason.trim().length < 5 ? 'not-allowed' : 'pointer',
                }}
              >
                {isSubmittingForm && <Loader2 size={16} className="animate-spin" />}
                <span>Confirm & Return</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CLOSE CONFIRMATION MODAL */}
      {isCloseModalOpen && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(0, 0, 0, 0.75)',
          backdropFilter: 'blur(8px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 999,
          padding: '1rem',
        }}>
          <div className="glass-panel" style={{
            maxWidth: '460px',
            width: '100%',
            padding: '2rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1.25rem',
            textAlign: 'center',
          }}>
            <div style={{
              width: '52px',
              height: '52px',
              borderRadius: '50%',
              background: 'var(--danger-bg)',
              color: 'var(--danger-text)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto',
            }}>
              <Lock size={26} />
            </div>

            <h2 style={{ fontSize: '1.25rem', fontWeight: 800 }}>Close Examination</h2>

            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', lineHeight: 1.5 }}>
              Closing <strong>&quot;{selectedExam?.title}&quot;</strong> will prevent candidates from starting new attempts or submitting answers.
            </p>

            <div style={{ display: 'flex', justifyContent: 'center', gap: '0.75rem', marginTop: '0.5rem' }}>
              <button
                type="button"
                onClick={() => setIsCloseModalOpen(false)}
                className="btn-secondary"
                style={{ padding: '0.6rem 1.25rem' }}
              >
                Cancel
              </button>
              <button
                id="confirm-close-btn"
                type="button"
                onClick={handleCloseExam}
                disabled={isSubmittingForm}
                className="btn-secondary"
                style={{ padding: '0.6rem 1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--danger-text)', borderColor: 'var(--danger)' }}
              >
                {isSubmittingForm && <Loader2 size={16} className="animate-spin" />}
                <span>Close Exam</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CBTSyncModal */}
      {selectedExam && (
        <CBTSyncModal
          isOpen={isSyncModalOpen}
          onClose={() => {
            setIsSyncModalOpen(false);
            setSyncModalError(null);
          }}
          onConfirm={handleConfirmSync}
          examTitle={selectedExam.title}
          componentTitle={selectedExam.assessmentComponent?.title || null}
          componentMaxScore={selectedExam.assessmentComponent ? Number(selectedExam.assessmentComponent.maxScore) : null}
          cohortName={
            classes.find((c) => c.id === selectedExam.classId)?.name || undefined
          }
          totalEligible={syncStatus?.totalEligible}
          isExistingSync={
            syncStatus?.status === 'FULLY_SYNCED' ||
            syncStatus?.status === 'SYNCED_WITH_MANUAL_OVERRIDES'
          }
          isAdmin={isAdmin}
          isSubmitting={isSubmittingSync}
          error={syncModalError}
        />
      )}
      {isCredentialsModalOpen && selectedExam && currentSchoolId && (
        <ExamCredentialsModal
          examId={selectedExam.id}
          examTitle={selectedExam.title}
          schoolId={currentSchoolId}
          onClose={() => setIsCredentialsModalOpen(false)}
        />
      )}
      {isResultsModalOpen && selectedExam && currentSchoolId && (
        <CBTResultsModal
          examId={selectedExam.id}
          schoolId={currentSchoolId}
          onClose={() => setIsResultsModalOpen(false)}
        />
      )}
    </main>
  );
}
