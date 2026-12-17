'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { usePortal } from '@/context/portal-context';
import { apiFetch } from '@/lib/api-client';
import {
  FileText,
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
  Sparkles,
  ChevronRight,
  Filter,
  Check,
  Edit3,
  Eye,
  ShieldCheck,
} from 'lucide-react';

interface AssignedSubject {
  assignmentId: string;
  subjectId: string;
  subjectName: string;
  subjectCode: string;
  role: 'PRIMARY' | 'CO_TEACHER' | 'ASSISTANT' | string;
}

interface AssignedCohort {
  cohortKey: string;
  classId: string;
  className: string;
  classCode: string;
  classArmId: string | null;
  classArmName: string | null;
  campusName: string | null;
  enrolledStudents: number;
  subjects: AssignedSubject[];
}

interface CohortStudent {
  enrollmentId: string;
  studentId: string;
  studentNumber: string;
  firstName: string;
  lastName: string;
  middleName?: string | null;
}

interface ReportCardComment {
  id: string;
  tenantId: string;
  schoolId: string;
  academicYearId: string;
  termId: string;
  studentId: string;
  classId: string;
  classArmId: string | null;
  commentText: string;
  academicSummary: string | null;
  strengthsNarrative: string | null;
  areasForGrowth: string | null;
  recommendation: string | null;
  status: 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'NEEDS_REVISION';
  isEdited: boolean;
  isStale: boolean;
  staleReason: string | null;
  createdAt: string;
  updatedAt: string;
  student?: {
    id: string;
    studentNumber: string;
    firstName: string;
    lastName: string;
  };
}

export default function TeacherRemarksPage() {
  const { activeContext } = usePortal();
  const searchParams = useSearchParams();

  // Cohorts & Context state
  const [cohorts, setCohorts] = useState<AssignedCohort[]>([]);
  const [selectedCohortKey, setSelectedCohortKey] = useState<string>('');
  const [students, setStudents] = useState<CohortStudent[]>([]);
  const [comments, setComments] = useState<ReportCardComment[]>([]);

  // UI & Loading state
  const [isLoadingCohorts, setIsLoadingCohorts] = useState<boolean>(true);
  const [isLoadingData, setIsLoadingData] = useState<boolean>(false);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [isSubmittingCohort, setIsSubmittingCohort] = useState<boolean>(false);
  const [isSavingComment, setIsSavingComment] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // Active Editor Modal state
  const [activeEditingStudent, setActiveEditingStudent] = useState<CohortStudent | null>(null);
  const [editingComment, setEditingComment] = useState<ReportCardComment | null>(null);
  const [commentText, setCommentText] = useState<string>('');
  const [recommendation, setRecommendation] = useState<string>('');
  const [modalError, setModalError] = useState<string | null>(null);

  const activeSchoolId = activeContext?.activeSchool?.id;
  const activeTerm = activeContext?.activeTerm;
  const activeYear = activeContext?.activeTerm?.academicYear;

  // Selected cohort object
  const selectedCohort = useMemo(() => {
    return cohorts.find((c) => c.cohortKey === selectedCohortKey) || null;
  }, [cohorts, selectedCohortKey]);

  // Is primary teacher for selected cohort
  const isPrimaryTeacher = useMemo(() => {
    if (!selectedCohort) return false;
    return selectedCohort.subjects.some((s) => s.role === 'PRIMARY');
  }, [selectedCohort]);

  // 1. Fetch Teacher Cohorts
  const fetchCohorts = useCallback(async () => {
    setIsLoadingCohorts(true);
    setError(null);
    try {
      const url = activeSchoolId
        ? `api/v1/portal/teacher/cohorts?schoolId=${activeSchoolId}`
        : 'api/v1/portal/teacher/cohorts';
      const res = await apiFetch<any>(url);

      if (res.success && res.data) {
        const cohortData: any = (res.data as any)?.data || res.data;
        const assignedCohorts: AssignedCohort[] =
          cohortData.cohorts || cohortData.assignedCohorts || (Array.isArray(cohortData) ? cohortData : []);
        setCohorts(assignedCohorts);

        if (assignedCohorts.length > 0) {
          const paramClassId = searchParams.get('classId');
          const paramArmId = searchParams.get('classArmId');

          let match = assignedCohorts[0];
          if (paramClassId) {
            const found = assignedCohorts.find(
              (c) =>
                c.classId === paramClassId &&
                (!paramArmId || c.classArmId === paramArmId || (!c.classArmId && paramArmId === 'none'))
            );
            if (found) match = found;
          }
          setSelectedCohortKey(match.cohortKey);
        }
      } else {
        setError(res.message || 'Failed to load assigned cohorts');
      }
    } catch (err: any) {
      setError(err.message || 'Error connecting to cohort service');
    } finally {
      setIsLoadingCohorts(false);
    }
  }, [activeSchoolId, searchParams]);

  useEffect(() => {
    fetchCohorts();
  }, [fetchCohorts]);

  // 2. Fetch Students & Comments for selected cohort
  const fetchCohortData = useCallback(async () => {
    if (!selectedCohort || !activeSchoolId) return;

    setIsLoadingData(true);
    setError(null);
    setSuccessMessage(null);

    try {
      // A. Fetch Students Roster
      const armParam = selectedCohort.classArmId
        ? `&classArmId=${selectedCohort.classArmId}`
        : '';
      const rosterUrl = `api/v1/portal/teacher/cohorts/${selectedCohort.classId}/roster?schoolId=${activeSchoolId}${armParam}`;
      const rosterRes = await apiFetch<any>(rosterUrl);

      if (rosterRes.success && rosterRes.data) {
        const rosterPayload = (rosterRes.data as any)?.data || rosterRes.data;
        const rawStudents = rosterPayload?.students || (Array.isArray(rosterPayload) ? rosterPayload : []);
        setStudents(rawStudents);
      }

      // B. Fetch Existing Comments
      const yearQuery = activeYear?.id ? `&academicYearId=${activeYear.id}` : '';
      const termQuery = activeTerm?.id ? `&termId=${activeTerm.id}` : '';
      const commentsUrl = `api/v1/academics/report-cards/comments/cohort?schoolId=${activeSchoolId}&classId=${selectedCohort.classId}${armParam}${yearQuery}${termQuery}`;
      const commentsRes = await apiFetch<any>(commentsUrl);

      if (commentsRes.success && commentsRes.data) {
        setComments(commentsRes.data || []);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to retrieve cohort remarks roster');
    } finally {
      setIsLoadingData(false);
    }
  }, [selectedCohort, activeSchoolId, activeYear?.id, activeTerm?.id]);

  useEffect(() => {
    if (selectedCohortKey) {
      fetchCohortData();
    }
  }, [selectedCohortKey, fetchCohortData]);

  // Map of studentId -> ReportCardComment
  const commentsMap = useMemo(() => {
    const map = new Map<string, ReportCardComment>();
    for (const c of comments) {
      map.set(c.studentId, c);
    }
    return map;
  }, [comments]);

  // Summary Metrics
  const metrics = useMemo(() => {
    const total = students.length;
    let draft = 0;
    let submitted = 0;
    let approved = 0;
    let needsRevision = 0;

    for (const s of students) {
      const c = commentsMap.get(s.studentId);
      if (!c) continue;
      if (c.status === 'DRAFT') draft++;
      else if (c.status === 'SUBMITTED') submitted++;
      else if (c.status === 'APPROVED') approved++;
      else if (c.status === 'NEEDS_REVISION') needsRevision++;
    }

    const unremarked = total - (draft + submitted + approved + needsRevision);

    return { total, draft, submitted, approved, needsRevision, unremarked };
  }, [students, commentsMap]);

  // Filtered Student List
  const filteredStudents = useMemo(() => {
    return students.filter((s) => {
      const q = searchQuery.toLowerCase();
      const matchesSearch =
        !q ||
        s.firstName.toLowerCase().includes(q) ||
        s.lastName.toLowerCase().includes(q) ||
        s.studentNumber.toLowerCase().includes(q);

      if (!matchesSearch) return false;

      if (statusFilter === 'ALL') return true;

      const comment = commentsMap.get(s.studentId);
      if (statusFilter === 'UNREMARKED') return !comment;
      return comment?.status === statusFilter;
    });
  }, [students, commentsMap, searchQuery, statusFilter]);

  // Generate All Drafts
  const handleGenerateDrafts = async () => {
    if (!selectedCohort || !activeSchoolId || !activeYear?.id || !activeTerm?.id) {
      setError('Active academic session and cohort context required');
      return;
    }

    setIsGenerating(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const payload: any = {
        schoolId: activeSchoolId,
        academicYearId: activeYear.id,
        termId: activeTerm.id,
        classId: selectedCohort.classId,
      };
      if (selectedCohort.classArmId) {
        payload.classArmId = selectedCohort.classArmId;
      }

      const res = await apiFetch<any>('api/v1/academics/report-cards/comments/generate', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      if (res.success) {
        setSuccessMessage(res.message || 'Draft remarks generated successfully based on grading scale.');
        await fetchCohortData();
      } else {
        setError(res.message || 'Failed to generate comments');
      }
    } catch (err: any) {
      setError(err.message || 'Error executing automated remark generation');
    } finally {
      setIsGenerating(false);
    }
  };

  // Submit Cohort Remarks
  const handleSubmitCohort = async () => {
    if (!selectedCohort || !activeSchoolId || !activeYear?.id || !activeTerm?.id) return;

    if (!isPrimaryTeacher) {
      setError('Only primary class teachers are authorized to submit cohort remarks for approval.');
      return;
    }

    if (metrics.draft === 0 && metrics.needsRevision === 0) {
      setError('No draft or revision-pending remarks to submit.');
      return;
    }

    setIsSubmittingCohort(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const payload: any = {
        schoolId: activeSchoolId,
        academicYearId: activeYear.id,
        termId: activeTerm.id,
        classId: selectedCohort.classId,
      };
      if (selectedCohort.classArmId) {
        payload.classArmId = selectedCohort.classArmId;
      }

      const res = await apiFetch<any>('api/v1/academics/report-cards/comments/cohort/submit', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      if (res.success) {
        setSuccessMessage(res.message || 'Cohort remarks submitted successfully for administrative approval.');
        await fetchCohortData();
      } else {
        setError(res.message || 'Failed to submit cohort remarks');
      }
    } catch (err: any) {
      setError(err.message || 'Error submitting cohort remarks');
    } finally {
      setIsSubmittingCohort(false);
    }
  };

  // Open Editor Modal for a Student
  const handleOpenEditor = (student: CohortStudent) => {
    setActiveEditingStudent(student);
    const existing = commentsMap.get(student.studentId) || null;
    setEditingComment(existing);
    setCommentText(existing?.commentText || '');
    setRecommendation(existing?.recommendation || '');
    setModalError(null);
  };

  const handleCloseEditor = () => {
    setActiveEditingStudent(null);
    setEditingComment(null);
    setCommentText('');
    setRecommendation('');
    setModalError(null);
  };

  // Save Single Student Remark (as DRAFT or SUBMITTED)
  const handleSaveStudentRemark = async (targetStatus: 'DRAFT' | 'SUBMITTED') => {
    if (!activeEditingStudent || !selectedCohort || !activeSchoolId || !activeYear?.id || !activeTerm?.id) return;

    if (commentText.trim().length < 10) {
      setModalError('Comment narrative must be at least 10 characters long.');
      return;
    }
    if (commentText.trim().length > 2500) {
      setModalError('Comment narrative cannot exceed 2500 characters.');
      return;
    }
    if (recommendation.trim().length > 1000) {
      setModalError('Recommendation cannot exceed 1000 characters.');
      return;
    }

    if (targetStatus === 'SUBMITTED' && !isPrimaryTeacher) {
      setModalError('Only primary assigned teachers can submit remarks for administrative approval.');
      return;
    }

    setIsSavingComment(true);
    setModalError(null);

    try {
      const payload: any = {
        schoolId: activeSchoolId,
        academicYearId: activeYear.id,
        termId: activeTerm.id,
        classId: selectedCohort.classId,
        classArmId: selectedCohort.classArmId || undefined,
        studentId: activeEditingStudent.studentId,
        commentText: commentText.trim(),
        recommendation: recommendation.trim() || undefined,
        status: targetStatus,
      };

      const res = await apiFetch<any>('api/v1/academics/report-cards/comments', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      if (res.success) {
        setSuccessMessage(`Remark saved for ${activeEditingStudent.firstName} ${activeEditingStudent.lastName}.`);
        handleCloseEditor();
        await fetchCohortData();
      } else {
        setModalError(res.message || 'Failed to save remark');
      }
    } catch (err: any) {
      setModalError(err.message || 'Error saving remark');
    } finally {
      setIsSavingComment(false);
    }
  };

  return (
    <div className="portal-page-container" id="teacher-remarks-page">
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
            <h1 className="portal-page-title">Report Card Remarks & Evaluations</h1>
            <p className="portal-page-subtitle">
              Individualized performance commentary, grading-scale evaluations, and administrative approval workflow
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            <button
              onClick={fetchCohortData}
              className="portal-refresh-btn"
              title="Refresh roster and remarks"
              disabled={isLoadingData}
            >
              <RefreshCw size={16} className={isLoadingData ? 'animate-spin' : ''} />
              <span className="hide-mobile">Refresh</span>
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

      {/* 2. Operational Cohort & Term Bar */}
      <div className="portal-section-card" style={{ marginTop: '1.25rem' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '1rem' }}>
          {/* Cohort Selector */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <label htmlFor="cohort-select" style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
              Assigned Cohort:
            </label>
            {isLoadingCohorts ? (
              <span style={{ fontSize: '0.875rem', color: 'var(--text-muted)' }}>Loading cohorts...</span>
            ) : cohorts.length === 0 ? (
              <span style={{ fontSize: '0.875rem', color: 'var(--text-muted)' }}>No assigned cohorts found</span>
            ) : (
              <select
                id="cohort-select"
                value={selectedCohortKey}
                onChange={(e) => setSelectedCohortKey(e.target.value)}
                style={{
                  background: 'rgba(10, 25, 47, 0.7)',
                  border: '1px solid var(--border-color)',
                  color: 'var(--text-primary)',
                  padding: '0.5rem 0.85rem',
                  borderRadius: '6px',
                  fontSize: '0.875rem',
                  fontWeight: 600,
                  outline: 'none',
                }}
              >
                {cohorts.map((c) => (
                  <option key={c.cohortKey} value={c.cohortKey}>
                    {c.className} {c.classArmName ? `(${c.classArmName})` : ''} • {c.enrolledStudents} students
                  </option>
                ))}
              </select>
            )}

            {/* Role Badge */}
            {selectedCohort && (
              <span
                className={`status-pill ${isPrimaryTeacher ? 'success' : 'neutral'}`}
                style={{ fontSize: '0.75rem', padding: '0.25rem 0.65rem' }}
                title={
                  isPrimaryTeacher
                    ? 'Primary Class Teacher: Authorized to submit cohort remarks for approval'
                    : 'Co-Teacher / Assistant: Can draft and review comments'
                }
              >
                <ShieldCheck size={12} />
                {isPrimaryTeacher ? 'Primary Teacher' : 'Co-Teacher / Assistant'}
              </span>
            )}
          </div>

          {/* Session & Term Context */}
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

      {/* 3. Summary Metric Cards */}
      <div className="portal-metrics-grid" style={{ marginTop: '1.25rem' }}>
        <div className="metric-card gold">
          <div className="metric-card-header">
            <span className="metric-label">Enrolled Pupils</span>
            <div className="metric-icon-box">
              <Users size={18} className="text-gold" />
            </div>
          </div>
          <div className="metric-card-body">
            <span className="metric-value">{metrics.total}</span>
            <span className="metric-subtext">Students in selected cohort</span>
          </div>
        </div>

        <div className="metric-card teal">
          <div className="metric-card-header">
            <span className="metric-label">Draft Remarks</span>
            <div className="metric-icon-box">
              <Edit3 size={18} className="text-teal" />
            </div>
          </div>
          <div className="metric-card-body">
            <span className="metric-value">{metrics.draft}</span>
            <span className="metric-subtext">Drafts in progress or unsubmitted</span>
          </div>
        </div>

        <div className="metric-card gold">
          <div className="metric-card-header">
            <span className="metric-label">Submitted</span>
            <div className="metric-icon-box">
              <Send size={18} className="text-gold" />
            </div>
          </div>
          <div className="metric-card-body">
            <span className="metric-value">{metrics.submitted}</span>
            <span className="metric-subtext">Pending administrative sign-off</span>
          </div>
        </div>

        <div className="metric-card emerald">
          <div className="metric-card-header">
            <span className="metric-label">Approved & Locked</span>
            <div className="metric-icon-box">
              <Lock size={18} className="text-emerald" />
            </div>
          </div>
          <div className="metric-card-body">
            <span className="metric-value">{metrics.approved}</span>
            <span className="metric-subtext">Official remarks for report cards</span>
          </div>
        </div>
      </div>

      {/* 4. Action Toolbar & Filtering */}
      <div className="portal-section-card" style={{ marginTop: '1.25rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
          {/* Search & Filter */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', flex: 1 }}>
            <div className="search-input-wrapper" style={{ position: 'relative', minWidth: '220px', maxWidth: '320px', flex: 1 }}>
              <Search size={14} style={{ position: 'absolute', left: '10px', top: '10px', color: 'var(--text-secondary)' }} />
              <input
                type="text"
                placeholder="Search pupil name or reg no..."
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
              <option value="ALL">All Statuses ({students.length})</option>
              <option value="DRAFT">Drafts ({metrics.draft})</option>
              <option value="SUBMITTED">Submitted ({metrics.submitted})</option>
              <option value="APPROVED">Approved ({metrics.approved})</option>
              <option value="NEEDS_REVISION">Needs Revision ({metrics.needsRevision})</option>
              <option value="UNREMARKED">Unremarked ({metrics.unremarked})</option>
            </select>
          </div>

          {/* Action Buttons */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <button
              onClick={handleGenerateDrafts}
              disabled={isGenerating || students.length === 0}
              className="btn btn-secondary"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.5rem 0.9rem',
                borderRadius: '6px',
                background: 'rgba(3, 151, 113, 0.15)',
                color: 'var(--teal-primary)',
                border: '1px solid rgba(3, 151, 113, 0.3)',
                fontSize: '0.85rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
              title="Automatically derive performance mastery bands and draft narratives from current scores"
            >
              <Sparkles size={15} className={isGenerating ? 'animate-spin' : ''} />
              <span>{isGenerating ? 'Evaluating...' : 'Generate All Drafts'}</span>
            </button>

            <button
              onClick={handleSubmitCohort}
              disabled={isSubmittingCohort || !isPrimaryTeacher || (metrics.draft === 0 && metrics.needsRevision === 0)}
              className="btn btn-primary"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.5rem 1rem',
                borderRadius: '6px',
                background: isPrimaryTeacher ? 'var(--gold-glow)' : 'var(--border-color)',
                color: isPrimaryTeacher ? '#0A192E' : 'var(--text-muted)',
                fontWeight: 700,
                fontSize: '0.85rem',
                cursor: isPrimaryTeacher ? 'pointer' : 'not-allowed',
                border: 'none',
              }}
              title={
                !isPrimaryTeacher
                  ? 'Only primary class teacher can submit cohort remarks'
                  : 'Submit all draft comments for administrative sign-off'
              }
            >
              <Send size={15} className={isSubmittingCohort ? 'animate-spin' : ''} />
              <span>{isSubmittingCohort ? 'Submitting...' : 'Submit Cohort Remarks'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* 5. Remarks Roster Table */}
      <div className="portal-section-card" style={{ marginTop: '1.25rem', padding: 0, overflow: 'hidden' }}>
        {isLoadingData ? (
          <div style={{ padding: '3rem 1.5rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
            <RefreshCw size={24} className="animate-spin" style={{ margin: '0 auto 0.75rem', color: 'var(--gold-glow)' }} />
            <p>Loading pupil remarks roster...</p>
          </div>
        ) : filteredStudents.length === 0 ? (
          <div style={{ padding: '3rem 1.5rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
            <FileText size={32} style={{ margin: '0 auto 0.75rem', opacity: 0.5 }} />
            <p>No students match the selected filter criteria.</p>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="portal-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
              <thead>
                <tr style={{ background: 'rgba(255, 255, 255, 0.02)', borderBottom: '1px solid var(--border-color)' }}>
                  <th style={{ padding: '0.85rem 1rem', textAlign: 'left', fontWeight: 600, color: 'var(--text-secondary)' }}>Student</th>
                  <th style={{ padding: '0.85rem 1rem', textAlign: 'left', fontWeight: 600, color: 'var(--text-secondary)' }}>Status</th>
                  <th style={{ padding: '0.85rem 1rem', textAlign: 'left', fontWeight: 600, color: 'var(--text-secondary)' }}>Narrative Preview</th>
                  <th style={{ padding: '0.85rem 1rem', textAlign: 'left', fontWeight: 600, color: 'var(--text-secondary)' }}>Recommendation</th>
                  <th style={{ padding: '0.85rem 1rem', textAlign: 'right', fontWeight: 600, color: 'var(--text-secondary)' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredStudents.map((student) => {
                  const comment = commentsMap.get(student.studentId);
                  const isApproved = comment?.status === 'APPROVED';
                  const isSubmitted = comment?.status === 'SUBMITTED';
                  const isNeedsRevision = comment?.status === 'NEEDS_REVISION';

                  return (
                    <tr
                      key={student.studentId}
                      style={{
                        borderBottom: '1px solid rgba(255, 255, 255, 0.05)',
                        background: isApproved ? 'rgba(3, 151, 113, 0.03)' : undefined,
                      }}
                    >
                      {/* Student info */}
                      <td style={{ padding: '0.85rem 1rem' }}>
                        <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                          {student.lastName}, {student.firstName} {student.middleName || ''}
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                          {student.studentNumber}
                        </div>
                      </td>

                      {/* Status */}
                      <td style={{ padding: '0.85rem 1rem' }}>
                        {isApproved ? (
                          <span className="status-pill success" style={{ fontSize: '0.75rem' }}>
                            <Lock size={11} /> Approved
                          </span>
                        ) : isSubmitted ? (
                          <span className="status-pill warning" style={{ fontSize: '0.75rem' }}>
                            <Send size={11} /> Submitted
                          </span>
                        ) : isNeedsRevision ? (
                          <span className="status-pill danger" style={{ fontSize: '0.75rem' }}>
                            <AlertTriangle size={11} /> Needs Revision
                          </span>
                        ) : comment ? (
                          <span className="status-pill neutral" style={{ fontSize: '0.75rem' }}>
                            <Edit3 size={11} /> Draft
                          </span>
                        ) : (
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                            Unremarked
                          </span>
                        )}

                        {comment?.isStale && (
                          <div style={{ marginTop: '0.25rem' }}>
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.25rem',
                                fontSize: '0.7rem',
                                color: '#F59E0B',
                              }}
                              title={comment.staleReason || 'Score changed post-generation'}
                            >
                              <AlertCircle size={10} /> Stale Scores
                            </span>
                          </div>
                        )}
                      </td>

                      {/* Narrative Preview */}
                      <td style={{ padding: '0.85rem 1rem', maxWidth: '300px' }}>
                        {comment?.commentText ? (
                          <div
                            style={{
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                              color: 'var(--text-secondary)',
                            }}
                            title={comment.commentText}
                          >
                            {comment.commentText}
                          </div>
                        ) : (
                          <span style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>No comment recorded</span>
                        )}
                      </td>

                      {/* Recommendation */}
                      <td style={{ padding: '0.85rem 1rem', maxWidth: '200px' }}>
                        {comment?.recommendation ? (
                          <div
                            style={{
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                              color: 'var(--text-secondary)',
                            }}
                            title={comment.recommendation}
                          >
                            {comment.recommendation}
                          </div>
                        ) : (
                          <span style={{ color: 'var(--text-muted)' }}>—</span>
                        )}
                      </td>

                      {/* Action */}
                      <td style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>
                        <button
                          onClick={() => handleOpenEditor(student)}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.35rem',
                            padding: '0.4rem 0.75rem',
                            borderRadius: '6px',
                            background: isApproved ? 'rgba(255, 255, 255, 0.05)' : 'rgba(217, 119, 6, 0.15)',
                            color: isApproved ? 'var(--text-secondary)' : 'var(--gold-glow)',
                            border: `1px solid ${isApproved ? 'rgba(255, 255, 255, 0.1)' : 'rgba(217, 119, 6, 0.3)'}`,
                            fontSize: '0.8rem',
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          {isApproved ? <Eye size={13} /> : <Edit3 size={13} />}
                          <span>{isApproved ? 'View' : comment ? 'Edit' : 'Add Remark'}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 6. Student Remark Editor Modal */}
      {activeEditingStudent && (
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
          onClick={handleCloseEditor}
        >
          <div
            className="portal-modal-card"
            style={{
              background: '#0F1E36',
              border: '1px solid var(--border-color)',
              borderRadius: '12px',
              width: '100%',
              maxWidth: '680px',
              maxHeight: '90vh',
              overflowY: 'auto',
              padding: '1.5rem',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.5)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '1px solid var(--border-color)', paddingBottom: '1rem', marginBottom: '1.25rem' }}>
              <div>
                <h2 style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
                  Report Card Remark: {activeEditingStudent.firstName} {activeEditingStudent.lastName}
                </h2>
                <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', margin: '0.25rem 0 0' }}>
                  Reg No: <strong className="text-gold">{activeEditingStudent.studentNumber}</strong> • {selectedCohort?.className} {selectedCohort?.classArmName ? `(${selectedCohort.classArmName})` : ''}
                </p>
              </div>

              {editingComment?.status === 'APPROVED' ? (
                <span className="status-pill success" style={{ fontSize: '0.75rem' }}>
                  <Lock size={12} /> Approved (Locked)
                </span>
              ) : editingComment?.status === 'SUBMITTED' ? (
                <span className="status-pill warning" style={{ fontSize: '0.75rem' }}>
                  <Send size={12} /> Submitted
                </span>
              ) : (
                <span className="status-pill neutral" style={{ fontSize: '0.75rem' }}>
                  <Edit3 size={12} /> Draft
                </span>
              )}
            </div>

            {/* Modal Alert */}
            {modalError && (
              <div className="portal-alert error" style={{ marginBottom: '1rem' }}>
                <AlertCircle size={16} />
                <span>{modalError}</span>
              </div>
            )}

            {/* Approved Locked Banner */}
            {editingComment?.status === 'APPROVED' && (
              <div
                style={{
                  background: 'rgba(3, 151, 113, 0.1)',
                  border: '1px solid rgba(3, 151, 113, 0.3)',
                  padding: '0.75rem 1rem',
                  borderRadius: '8px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.75rem',
                  fontSize: '0.85rem',
                  color: 'var(--teal-primary)',
                  marginBottom: '1.25rem',
                }}
              >
                <Lock size={18} />
                <div>
                  <strong>Official Report Card Remark Locked</strong>
                  <div style={{ fontSize: '0.75rem', opacity: 0.9 }}>
                    This remark has been formally approved for publication and cannot be edited.
                  </div>
                </div>
              </div>
            )}

            {/* Form Inputs */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              {/* Narrative Comment */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                  <label style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                    Teacher's Performance Narrative:
                  </label>
                  <span
                    style={{
                      fontSize: '0.75rem',
                      color:
                        commentText.length < 10
                          ? 'var(--text-muted)'
                          : commentText.length > 2500
                          ? '#EF4444'
                          : 'var(--teal-primary)',
                    }}
                  >
                    {commentText.length} / 2500 chars (min 10)
                  </span>
                </div>
                <textarea
                  rows={5}
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  disabled={editingComment?.status === 'APPROVED'}
                  placeholder="Enter individualized academic and behavioral assessment narrative..."
                  style={{
                    width: '100%',
                    background: 'rgba(10, 25, 47, 0.7)',
                    border: '1px solid var(--border-color)',
                    borderRadius: '8px',
                    padding: '0.75rem',
                    color: 'var(--text-primary)',
                    fontSize: '0.875rem',
                    lineHeight: 1.5,
                    resize: 'vertical',
                    outline: 'none',
                  }}
                />
              </div>

              {/* Recommendation */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                  <label style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                    Action Plan / Recommendation (Optional):
                  </label>
                  <span
                    style={{
                      fontSize: '0.75rem',
                      color: recommendation.length > 1000 ? '#EF4444' : 'var(--text-muted)',
                    }}
                  >
                    {recommendation.length} / 1000 chars
                  </span>
                </div>
                <textarea
                  rows={3}
                  value={recommendation}
                  onChange={(e) => setRecommendation(e.target.value)}
                  disabled={editingComment?.status === 'APPROVED'}
                  placeholder="e.g. Recommended for academic extension in Mathematics; maintain current study consistency..."
                  style={{
                    width: '100%',
                    background: 'rgba(10, 25, 47, 0.7)',
                    border: '1px solid var(--border-color)',
                    borderRadius: '8px',
                    padding: '0.75rem',
                    color: 'var(--text-primary)',
                    fontSize: '0.875rem',
                    lineHeight: 1.5,
                    resize: 'vertical',
                    outline: 'none',
                  }}
                />
              </div>
            </div>

            {/* Modal Actions */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'flex-end',
                alignItems: 'center',
                gap: '0.75rem',
                marginTop: '1.75rem',
                paddingTop: '1rem',
                borderTop: '1px solid var(--border-color)',
              }}
            >
              <button
                onClick={handleCloseEditor}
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

              {editingComment?.status !== 'APPROVED' && (
                <>
                  <button
                    onClick={() => handleSaveStudentRemark('DRAFT')}
                    disabled={isSavingComment}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      padding: '0.5rem 1rem',
                      borderRadius: '6px',
                      background: 'rgba(3, 151, 113, 0.2)',
                      border: '1px solid rgba(3, 151, 113, 0.4)',
                      color: 'var(--teal-primary)',
                      fontSize: '0.85rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    <Save size={15} />
                    <span>Save Draft</span>
                  </button>

                  <button
                    onClick={() => handleSaveStudentRemark('SUBMITTED')}
                    disabled={isSavingComment || !isPrimaryTeacher}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      padding: '0.5rem 1.15rem',
                      borderRadius: '6px',
                      background: isPrimaryTeacher ? 'var(--gold-glow)' : 'var(--border-color)',
                      color: isPrimaryTeacher ? '#0A192E' : 'var(--text-muted)',
                      border: 'none',
                      fontSize: '0.85rem',
                      fontWeight: 700,
                      cursor: isPrimaryTeacher ? 'pointer' : 'not-allowed',
                    }}
                    title={
                      !isPrimaryTeacher
                        ? 'Only primary class teachers can submit remarks for administrative approval'
                        : 'Submit remark for administrative approval'
                    }
                  >
                    <Send size={15} />
                    <span>Submit Remark</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
