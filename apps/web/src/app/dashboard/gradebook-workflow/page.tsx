'use client';

import React, { useState, useEffect, useCallback, useMemo, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth, TenantWorkspace } from '@/context/auth-context';
import { ReadOnlyGuard } from '@/components/read-only-guard';
import { apiFetch } from '@/lib/api-client';
import {
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Eye,
  Check,
  X,
  Clock,
  BookOpen,
  Award,
  RefreshCw,
  School,
  Lock,
  Unlock,
  Send,
  MessageSquare,
} from 'lucide-react';

interface SubmissionItem {
  id: string;
  academicYearId: string;
  termId: string;
  classId: string;
  classArmId: string | null;
  subjectId: string;
  teacherId: string;
  status: 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'PUBLISHED';
  submittedAt: string | null;
  approvedAt: string | null;
  publishedAt: string | null;
  version: number;
  updatedAt: string;
  class?: { id: string; name: string };
  arm?: { id: string; name: string } | null;
  subject?: { id: string; name: string; code: string };
  academicYear?: { id: string; name: string };
  term?: { id: string; name: string };
  totalStudents?: number;
  completedResults?: number;
  incompleteResults?: number;
}

interface ComponentItem {
  id: string;
  title: string;
  maxScore: number;
  weight: number;
  sequenceOrder: number;
  classArmId: string | null;
}

interface StudentDetailRow {
  studentId: string;
  studentNumber: string;
  firstName: string;
  lastName: string;
  armName: string | null;
  totalScore: number | null;
  letterGrade: string | null;
  remark: string | null;
  classRank: number | null;
  armRank: number | null;
  isIncomplete: boolean;
  scores: Array<{
    assessmentComponentId: string;
    score: number | null;
    isAbsent: boolean;
    isExempt: boolean;
  }>;
}

interface AuditLogItem {
  id: string;
  action: string;
  reason: string | null;
  userId: string;
  createdAt: string;
}

interface SubmissionDetail {
  submission: SubmissionItem & { auditLogs?: AuditLogItem[] };
  components: ComponentItem[];
  studentRows?: StudentDetailRow[];
  students?: StudentDetailRow[];
}

interface TermOption {
  id: string;
  name: string;
  isCurrent?: boolean;
}

interface YearOption {
  id: string;
  name: string;
  isCurrent?: boolean;
  terms: TermOption[];
}

interface ClassOption {
  id: string;
  name: string;
}


function GradebookWorkflowContent() {
  const { workspaces } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const querySchoolId = searchParams.get('schoolId');

  // Multi-school selection
  const availableSchools = useMemo(() => {
    const list: { id: string; name: string; code: string }[] = [];
    for (const ws of workspaces) {
      if (ws.type === 'TENANT') {
        const tw = ws as TenantWorkspace;
        for (const s of tw.schools) {
          if (!list.some((item) => item.id === s.schoolId)) {
            list.push({ id: s.schoolId, name: s.schoolName, code: s.schoolCode });
          }
        }
      }
    }
    return list;
  }, [workspaces]);

  const [selectedSchoolId, setSelectedSchoolId] = useState<string>('');

  // Filters
  const [years, setYears] = useState<YearOption[]>([]);
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [selectedYearId, setSelectedYearId] = useState<string>('');
  const [selectedTermId, setSelectedTermId] = useState<string>('');
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [selectedStatus, setSelectedStatus] = useState<string>('');

  // Submissions State
  const [submissions, setSubmissions] = useState<SubmissionItem[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [actionLoading, setActionLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Inspect Modal State
  const [inspectModalOpen, setInspectModalOpen] = useState<boolean>(false);
  const [selectedDetail, setSelectedDetail] = useState<SubmissionDetail | null>(null);
  const [inspectLoading, setInspectLoading] = useState<boolean>(false);

  // Reason Modal State (for Rejection / Reopen)
  const [reasonModalOpen, setReasonModalOpen] = useState<boolean>(false);
  const [reasonMode, setReasonMode] = useState<'REJECT' | 'REOPEN'>('REJECT');
  const [targetSubmissionId, setTargetSubmissionId] = useState<string>('');
  const [reasonText, setReasonText] = useState<string>('');
  const [reasonError, setReasonError] = useState<string | null>(null);

  // Initialize selected school
  useEffect(() => {
    if (querySchoolId) {
      setSelectedSchoolId(querySchoolId);
    } else if (availableSchools.length > 0 && !selectedSchoolId) {
      setSelectedSchoolId(availableSchools[0].id);
    }
  }, [querySchoolId, availableSchools, selectedSchoolId]);

  // Load Filter Metadata (Years, Classes)
  useEffect(() => {
    if (!selectedSchoolId) return;

    async function loadMetadata() {
      try {
        const [yearsRes, classesRes] = await Promise.all([
          apiFetch(`/api/v1/academics/years?schoolId=${selectedSchoolId}`),
          apiFetch(`/api/v1/academics/classes?schoolId=${selectedSchoolId}`),
        ]);

        if (yearsRes.success && yearsRes.data) {
          setYears(yearsRes.data);
          if (!selectedYearId && yearsRes.data.length > 0) {
            const curYear = yearsRes.data.find((y: any) => y.isCurrent) || yearsRes.data[0];
            setSelectedYearId(curYear.id);
            if (curYear.terms?.length > 0) {
              const curTerm = curYear.terms.find((t: any) => t.isCurrent) || curYear.terms[0];
              setSelectedTermId(curTerm.id);
            }
          }
        }

        if (classesRes.success && classesRes.data) {
          setClasses(classesRes.data);
        }
      } catch (err: any) {
        setErrorMessage(err.message || 'Failed to load filter metadata.');
      }
    }

    loadMetadata();
  }, [selectedSchoolId]);

  // Load Submissions List
  const loadSubmissions = useCallback(async () => {
    if (!selectedSchoolId) return;
    setLoading(true);
    setErrorMessage(null);

    try {
      const q = new URLSearchParams({ schoolId: selectedSchoolId });
      if (selectedYearId) q.set('academicYearId', selectedYearId);
      if (selectedTermId) q.set('termId', selectedTermId);
      if (selectedClassId) q.set('classId', selectedClassId);
      if (selectedStatus) q.set('status', selectedStatus);

      const res = await apiFetch(`/api/v1/academics/gradebook-workflow/submissions?${q.toString()}`);
      if (res.success && res.data) {
        setSubmissions(res.data);
      } else {
        setErrorMessage(res.message || 'Failed to fetch gradebook submissions.');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'An error occurred while loading submissions.');
    } finally {
      setLoading(false);
    }
  }, [selectedSchoolId, selectedYearId, selectedTermId, selectedClassId, selectedStatus]);

  useEffect(() => {
    loadSubmissions();
  }, [loadSubmissions]);

  // Fetch Full Submission Details for Inspect Modal
  const openInspectModal = async (submissionId: string) => {
    setInspectModalOpen(true);
    setInspectLoading(true);
    try {
      const res = await apiFetch(
        `/api/v1/academics/gradebook-workflow/submissions/${submissionId}?schoolId=${selectedSchoolId}`
      );
      if (res.success && res.data) {
        setSelectedDetail(res.data);
      } else {
        setErrorMessage(res.message || 'Failed to inspect submission.');
        setInspectModalOpen(false);
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'An error occurred while loading submission details.');
      setInspectModalOpen(false);
    } finally {
      setInspectLoading(false);
    }
  };

  // Workflow Actions
  const handleApprove = async (submissionId: string) => {
    setActionLoading(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const res = await apiFetch(`/api/v1/academics/gradebook-workflow/submissions/${submissionId}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ schoolId: selectedSchoolId }),
      });
      if (res.success) {
        setSuccessMessage('Gradebook approved successfully.');
        loadSubmissions();
        if (inspectModalOpen) setInspectModalOpen(false);
      } else {
        setErrorMessage(res.message || 'Approval failed.');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Error executing approval action.');
    } finally {
      setActionLoading(false);
    }
  };

  const handlePublish = async (submissionId: string) => {
    setActionLoading(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const res = await apiFetch(`/api/v1/academics/gradebook-workflow/submissions/${submissionId}/publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ schoolId: selectedSchoolId }),
      });
      if (res.success) {
        setSuccessMessage('Gradebook published and official student ranks generated successfully.');
        loadSubmissions();
        if (inspectModalOpen) setInspectModalOpen(false);
      } else {
        setErrorMessage(res.message || 'Publishing failed.');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Error executing publication action.');
    } finally {
      setActionLoading(false);
    }
  };

  const openReasonModal = (submissionId: string, mode: 'REJECT' | 'REOPEN') => {
    setTargetSubmissionId(submissionId);
    setReasonMode(mode);
    setReasonText('');
    setReasonError(null);
    setReasonModalOpen(true);
  };

  const submitReasonAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reasonText || reasonText.trim().length < 5) {
      setReasonError('Please provide a substantive justification (minimum 5 characters).');
      return;
    }

    setActionLoading(true);
    setReasonError(null);
    try {
      const endpoint =
        reasonMode === 'REJECT'
          ? `/api/v1/academics/gradebook-workflow/submissions/${targetSubmissionId}/reject`
          : `/api/v1/academics/gradebook-workflow/submissions/${targetSubmissionId}/reopen`;

      const res = await apiFetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          schoolId: selectedSchoolId,
          reason: reasonText.trim(),
        }),
      });

      if (res.success) {
        setSuccessMessage(
          reasonMode === 'REJECT'
            ? 'Gradebook returned to teacher for corrections.'
            : 'Published gradebook reopened and reverted to Draft.'
        );
        setReasonModalOpen(false);
        loadSubmissions();
        if (inspectModalOpen) setInspectModalOpen(false);
      } else {
        setReasonError(res.message || 'Action failed.');
      }
    } catch (err: any) {
      setReasonError(err.message || 'Error submitting reason.');
    } finally {
      setActionLoading(false);
    }
  };

  // Status Badge Helper
  const renderStatusBadge = (status: SubmissionItem['status']) => {
    switch (status) {
      case 'SUBMITTED':
        return (
          <span style={{
            padding: '0.25rem 0.65rem',
            borderRadius: '9999px',
            fontSize: '0.75rem',
            fontWeight: 700,
            background: 'rgba(210, 173, 54, 0.2)',
            color: '#FBBF24',
            border: '1px solid rgba(210, 173, 54, 0.4)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.35rem',
          }}>
            <Clock size={12} />
            Pending Review
          </span>
        );
      case 'APPROVED':
        return (
          <span style={{
            padding: '0.25rem 0.65rem',
            borderRadius: '9999px',
            fontSize: '0.75rem',
            fontWeight: 700,
            background: 'rgba(3, 151, 113, 0.2)',
            color: '#34D399',
            border: '1px solid rgba(3, 151, 113, 0.4)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.35rem',
          }}>
            <CheckCircle2 size={12} />
            Approved
          </span>
        );
      case 'PUBLISHED':
        return (
          <span style={{
            padding: '0.25rem 0.65rem',
            borderRadius: '9999px',
            fontSize: '0.75rem',
            fontWeight: 700,
            background: 'rgba(99, 102, 241, 0.2)',
            color: '#818CF8',
            border: '1px solid rgba(99, 102, 241, 0.4)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.35rem',
          }}>
            <Lock size={12} />
            Published & Sealed
          </span>
        );
      case 'REJECTED':
        return (
          <span style={{
            padding: '0.25rem 0.65rem',
            borderRadius: '9999px',
            fontSize: '0.75rem',
            fontWeight: 700,
            background: 'rgba(239, 68, 68, 0.2)',
            color: '#F87171',
            border: '1px solid rgba(239, 68, 68, 0.4)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.35rem',
          }}>
            <AlertTriangle size={12} />
            Revision Required
          </span>
        );
      case 'DRAFT':
      default:
        return (
          <span style={{
            padding: '0.25rem 0.65rem',
            borderRadius: '9999px',
            fontSize: '0.75rem',
            fontWeight: 700,
            background: 'rgba(148, 163, 184, 0.2)',
            color: '#94A3B8',
            border: '1px solid rgba(148, 163, 184, 0.4)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.35rem',
          }}>
            <Unlock size={12} />
            Draft (In Progress)
          </span>
        );
    }
  };

  // Metrics summary
  const pendingCount = submissions.filter((s) => s.status === 'SUBMITTED').length;
  const approvedCount = submissions.filter((s) => s.status === 'APPROVED').length;
  const publishedCount = submissions.filter((s) => s.status === 'PUBLISHED').length;
  const rejectedCount = submissions.filter((s) => s.status === 'REJECTED').length;

  const selectedYearObj = years.find((y: YearOption) => y.id === selectedYearId);
  const availableTerms: TermOption[] = selectedYearObj?.terms || [];

  return (
    <div
      id="gradebook-workflow-page"
      style={{ maxWidth: '1440px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '2rem' }}
    >
      {/* Top Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <button
            onClick={() => router.push('/dashboard')}
            className="btn-secondary"
            style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.6rem 1rem' }}
          >
            <ArrowLeft size={16} />
            <span>Dashboard</span>
          </button>
          <div>
            <h1 style={{ fontSize: '1.75rem', fontWeight: 800, margin: 0, letterSpacing: '-0.025em' }}>
              Gradebook Workflow Governance
            </h1>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', margin: '0.25rem 0 0' }}>
              Multi-Stage Administrative Review, Audit Tracking, and Official Results Publication
            </p>
          </div>
        </div>

        {availableSchools.length > 1 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <School size={18} style={{ color: 'var(--teal-primary)' }} />
            <select
              id="workflow-school-select"
              value={selectedSchoolId}
              onChange={(e) => setSelectedSchoolId(e.target.value)}
              className="select-field"
              style={{
                background: 'rgba(10, 25, 46, 0.9)',
                color: 'white',
                border: '1px solid rgba(210, 173, 54, 0.3)',
                padding: '0.5rem 1rem',
                borderRadius: '8px',
              }}
            >
              {availableSchools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Messages */}
      {successMessage && (
        <div style={{
          background: 'rgba(3, 151, 113, 0.15)',
          border: '1px solid #039771',
          color: '#5EEAD4',
          padding: '0.85rem 1.25rem',
          borderRadius: '10px',
          display: 'flex',
          alignItems: 'center',
          gap: '0.75rem',
        }}>
          <CheckCircle2 size={18} />
          <span>{successMessage}</span>
          <button onClick={() => setSuccessMessage(null)} style={{ marginLeft: 'auto', background: 'none', border: 'none', color: '#5EEAD4', cursor: 'pointer' }}>
            <X size={16} />
          </button>
        </div>
      )}

      {errorMessage && (
        <div style={{
          background: 'rgba(239, 68, 68, 0.15)',
          border: '1px solid #EF4444',
          color: '#FCA5A5',
          padding: '0.85rem 1.25rem',
          borderRadius: '10px',
          display: 'flex',
          alignItems: 'center',
          gap: '0.75rem',
        }}>
          <AlertCircle size={18} />
          <span>{errorMessage}</span>
          <button onClick={() => setErrorMessage(null)} style={{ marginLeft: 'auto', background: 'none', border: 'none', color: '#FCA5A5', cursor: 'pointer' }}>
            <X size={16} />
          </button>
        </div>
      )}

      {/* Overview Metric Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
        <div className="glass-panel" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          <div style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', fontWeight: 600 }}>Total Submissions</div>
          <div style={{ fontSize: '1.8rem', fontWeight: 800 }}>{submissions.length}</div>
        </div>

        <div className="glass-panel" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.5rem', borderLeft: '4px solid #FBBF24' }}>
          <div style={{ color: '#FBBF24', fontSize: '0.8rem', fontWeight: 600 }}>Awaiting Review</div>
          <div style={{ fontSize: '1.8rem', fontWeight: 800, color: '#FBBF24' }}>{pendingCount}</div>
        </div>

        <div className="glass-panel" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.5rem', borderLeft: '4px solid #34D399' }}>
          <div style={{ color: '#34D399', fontSize: '0.8rem', fontWeight: 600 }}>Approved</div>
          <div style={{ fontSize: '1.8rem', fontWeight: 800, color: '#34D399' }}>{approvedCount}</div>
        </div>

        <div className="glass-panel" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.5rem', borderLeft: '4px solid #818CF8' }}>
          <div style={{ color: '#818CF8', fontSize: '0.8rem', fontWeight: 600 }}>Published & Sealed</div>
          <div style={{ fontSize: '1.8rem', fontWeight: 800, color: '#818CF8' }}>{publishedCount}</div>
        </div>

        <div className="glass-panel" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.5rem', borderLeft: '4px solid #F87171' }}>
          <div style={{ color: '#F87171', fontSize: '0.8rem', fontWeight: 600 }}>Returned for Revision</div>
          <div style={{ fontSize: '1.8rem', fontWeight: 800, color: '#F87171' }}>{rejectedCount}</div>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="glass-panel" style={{ padding: '1.25rem', display: 'flex', flexWrap: 'wrap', gap: '1rem', alignItems: 'center' }}>
        <div>
          <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>Academic Year</label>
          <select
            id="workflow-year-select"
            value={selectedYearId}
            onChange={(e) => {
              const yId = e.target.value;
              setSelectedYearId(yId);
              const yr = years.find((y) => y.id === yId);
              if (yr && yr.terms.length > 0) setSelectedTermId(yr.terms[0].id);
              else setSelectedTermId('');
            }}
            style={{ background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.15)', padding: '0.5rem', borderRadius: '6px' }}
          >
            {years.map((y: YearOption) => (
              <option key={y.id} value={y.id}>
                {y.name} {y.isCurrent ? '(Current)' : ''}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>Term</label>
          <select
            id="workflow-term-select"
            value={selectedTermId}
            onChange={(e) => setSelectedTermId(e.target.value)}
            style={{ background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.15)', padding: '0.5rem', borderRadius: '6px' }}
          >
            {availableTerms.map((t: TermOption) => (
              <option key={t.id} value={t.id}>
                {t.name} {t.isCurrent ? '(Current)' : ''}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>Class</label>
          <select
            id="workflow-class-select"
            value={selectedClassId}
            onChange={(e) => setSelectedClassId(e.target.value)}
            style={{ background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.15)', padding: '0.5rem', borderRadius: '6px' }}
          >
            <option value="">All Classes</option>
            {classes.map((c: ClassOption) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>Status</label>
          <select
            id="workflow-status-filter"
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            style={{ background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.15)', padding: '0.5rem', borderRadius: '6px' }}
          >
            <option value="">All Statuses</option>
            <option value="SUBMITTED">Pending Review (SUBMITTED)</option>
            <option value="APPROVED">Approved (APPROVED)</option>
            <option value="PUBLISHED">Published (PUBLISHED)</option>
            <option value="REJECTED">Revision Required (REJECTED)</option>
            <option value="DRAFT">Draft (DRAFT)</option>
          </select>
        </div>

        <button
          onClick={loadSubmissions}
          className="btn-secondary"
          style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.55rem 1rem', marginTop: '1rem', marginLeft: 'auto' }}
        >
          <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Submissions Table */}
      <div className="glass-panel" style={{ padding: '1.25rem', overflowX: 'auto' }}>
        <table
          id="workflow-submissions-table"
          style={{ width: '100%', fontSize: '0.9rem', textAlign: 'left', borderCollapse: 'collapse' }}
        >
          <thead>
            <tr style={{ color: 'var(--text-secondary)', borderBottom: '1px solid rgba(255, 255, 255, 0.1)' }}>
              <th style={{ padding: '0.75rem' }}>Subject</th>
              <th style={{ padding: '0.75rem' }}>Class & Arm</th>
              <th style={{ padding: '0.75rem' }}>Status</th>
              <th style={{ padding: '0.75rem' }}>Student Completeness</th>
              <th style={{ padding: '0.75rem' }}>Last Updated</th>
              <th style={{ padding: '0.75rem', textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={6} style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
                  Loading gradebook submissions...
                </td>
              </tr>
            ) : submissions.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
                  No gradebook submissions found for the selected academic filters.
                </td>
              </tr>
            ) : (
              submissions.map((sub) => {
                const total = sub.totalStudents || 0;
                const completed = sub.completedResults || 0;
                const isAllComplete = total > 0 && completed === total;

                return (
                  <tr key={sub.id} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.05)' }}>
                    <td style={{ padding: '0.75rem', fontWeight: 600 }}>
                      <div>{sub.subject?.name}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{sub.subject?.code}</div>
                    </td>
                    <td style={{ padding: '0.75rem' }}>
                      <div>{sub.class?.name}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--teal-primary)' }}>
                        {sub.arm?.name ? `Arm: ${sub.arm.name}` : 'Entire Class Cohort'}
                      </div>
                    </td>
                    <td style={{ padding: '0.75rem' }}>{renderStatusBadge(sub.status)}</td>
                    <td style={{ padding: '0.75rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <span style={{ fontWeight: 600, color: isAllComplete ? '#5EEAD4' : '#FCA5A5' }}>
                          {completed} / {total}
                        </span>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                          ({total > 0 ? Math.round((completed / total) * 100) : 0}%)
                        </span>
                      </div>
                    </td>
                    <td style={{ padding: '0.75rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                      {new Date(sub.updatedAt).toLocaleDateString()} {new Date(sub.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </td>
                    <td style={{ padding: '0.75rem', textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                        <button
                          id={`btn-inspect-${sub.id}`}
                          onClick={() => openInspectModal(sub.id)}
                          className="btn-secondary"
                          style={{ padding: '0.45rem 0.8rem', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}
                          title="Inspect Score Matrix & History"
                        >
                          <Eye size={14} />
                          <span>Inspect</span>
                        </button>

                        {sub.status === 'SUBMITTED' && (
                          <>
                            <ReadOnlyGuard>
                              <button
                                id={`btn-approve-${sub.id}`}
                                onClick={() => handleApprove(sub.id)}
                                disabled={actionLoading}
                                className="btn-primary"
                                style={{ padding: '0.45rem 0.8rem', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}
                              >
                                <Check size={14} />
                                <span>Approve</span>
                              </button>
                            </ReadOnlyGuard>
                            <button
                              id={`btn-reject-${sub.id}`}
                              onClick={() => openReasonModal(sub.id, 'REJECT')}
                              disabled={actionLoading}
                              style={{
                                padding: '0.45rem 0.8rem',
                                fontSize: '0.8rem',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.35rem',
                                background: 'rgba(239, 68, 68, 0.2)',
                                color: '#F87171',
                                border: '1px solid rgba(239, 68, 68, 0.4)',
                                borderRadius: '6px',
                                cursor: 'pointer',
                              }}
                            >
                              <AlertTriangle size={14} />
                              <span>Reject</span>
                            </button>
                          </>
                        )}

                        {sub.status === 'APPROVED' && (
                          <button
                            id={`btn-publish-${sub.id}`}
                            onClick={() => handlePublish(sub.id)}
                            disabled={actionLoading}
                            style={{
                              padding: '0.45rem 0.8rem',
                              fontSize: '0.8rem',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.35rem',
                              background: 'rgba(99, 102, 241, 0.2)',
                              color: '#818CF8',
                              border: '1px solid rgba(99, 102, 241, 0.4)',
                              borderRadius: '6px',
                              cursor: 'pointer',
                              fontWeight: 600,
                            }}
                          >
                            <Send size={14} />
                            <span>Publish Results</span>
                          </button>
                        )}

                        {sub.status === 'PUBLISHED' && (
                          <button
                            id={`btn-reopen-${sub.id}`}
                            onClick={() => openReasonModal(sub.id, 'REOPEN')}
                            disabled={actionLoading}
                            style={{
                              padding: '0.45rem 0.8rem',
                              fontSize: '0.8rem',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.35rem',
                              background: 'rgba(245, 158, 11, 0.2)',
                              color: '#FBBF24',
                              border: '1px solid rgba(245, 158, 11, 0.4)',
                              borderRadius: '6px',
                              cursor: 'pointer',
                            }}
                          >
                            <Unlock size={14} />
                            <span>Reopen</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Inspect Modal */}
      {inspectModalOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(5px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: '1rem' }}>
          <div
            id="inspect-modal"
            className="glass-panel"
            style={{ width: '100%', maxWidth: '1200px', maxHeight: '90vh', overflowY: 'auto', padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}
          >
            {inspectLoading || !selectedDetail ? (
              <div style={{ padding: '4rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
                Loading submission inspection details...
              </div>
            ) : (
              <>
                {/* Header */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.35rem' }}>
                      <h2 style={{ fontSize: '1.4rem', fontWeight: 800, margin: 0 }}>
                        {selectedDetail.submission.subject?.name} ({selectedDetail.submission.subject?.code})
                      </h2>
                      {renderStatusBadge(selectedDetail.submission.status)}
                    </div>
                    <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                      Class: <strong>{selectedDetail.submission.class?.name}</strong> {selectedDetail.submission.arm?.name ? `(${selectedDetail.submission.arm.name})` : ''} |
                      Term: <strong>{selectedDetail.submission.term?.name}</strong> |
                      Year: <strong>{selectedDetail.submission.academicYear?.name}</strong>
                    </div>
                  </div>

                  <button
                    id="btn-close-inspect-modal"
                    onClick={() => setInspectModalOpen(false)}
                    style={{ background: 'none', border: 'none', color: 'white', cursor: 'pointer' }}
                  >
                    <X size={24} />
                  </button>
                </div>

                {/* Score Matrix Table */}
                {(() => {
                  const rawList = selectedDetail.studentRows ?? selectedDetail.students;
                  const isMalformed = rawList !== undefined && !Array.isArray(rawList);
                  const isMissing = rawList === undefined;
                  const studentRows = Array.isArray(rawList) ? rawList : [];

                  if (isMalformed || isMissing) {
                    return (
                      <div style={{
                        padding: '1.25rem',
                        borderRadius: '8px',
                        backgroundColor: 'rgba(239, 68, 68, 0.1)',
                        border: '1px solid rgba(239, 68, 68, 0.3)',
                        color: '#F87171',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.75rem',
                        marginBottom: '1rem',
                      }}>
                        <AlertCircle size={18} />
                        <div>
                          <strong>Malformed Submission Data</strong>
                          <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                            The server did not return valid student cohort records for this submission.
                          </p>
                        </div>
                      </div>
                    );
                  }

                  const components = selectedDetail.components || [];

                  return (
                    <div>
                      <h3 style={{ fontSize: '1.05rem', fontWeight: 700, marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <BookOpen size={16} style={{ color: 'var(--teal-primary)' }} />
                        <span>Cohort Score Matrix ({studentRows.length} Students)</span>
                      </h3>

                      <div style={{ overflowX: 'auto', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '8px' }}>
                        <table style={{ width: '100%', fontSize: '0.85rem', textAlign: 'left', borderCollapse: 'collapse' }}>
                          <thead>
                            <tr style={{ background: 'rgba(255,255,255,0.03)', color: 'var(--text-secondary)', borderBottom: '1px solid rgba(255, 255, 255, 0.1)' }}>
                              <th style={{ padding: '0.65rem' }}>Student No</th>
                              <th style={{ padding: '0.65rem' }}>Student Name</th>
                              {components.map((c) => (
                                <th key={c.id} style={{ padding: '0.65rem', textAlign: 'center' }}>
                                  <div>{c.title}</div>
                                  <div style={{ fontSize: '0.7rem', color: '#D2AD36' }}>
                                    (Max {c.maxScore} | {c.weight}%)
                                  </div>
                                </th>
                              ))}
                              <th style={{ padding: '0.65rem', textAlign: 'center', background: 'rgba(210, 173, 54, 0.08)' }}>
                                Total (100%)
                              </th>
                              <th style={{ padding: '0.65rem', textAlign: 'center' }}>Grade</th>
                              <th style={{ padding: '0.65rem', textAlign: 'center' }}>Remark</th>
                              <th style={{ padding: '0.65rem', textAlign: 'center' }}>Class Rank</th>
                              <th style={{ padding: '0.65rem', textAlign: 'center' }}>Status</th>
                            </tr>
                          </thead>
                          <tbody>
                            {studentRows.length === 0 ? (
                              <tr>
                                <td colSpan={components.length + 6} style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
                                  No enrolled student records found in this cohort submission.
                                </td>
                              </tr>
                            ) : (
                              studentRows.map((st) => (
                                <tr key={st.studentId} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.05)' }}>
                                  <td style={{ padding: '0.65rem', fontFamily: 'monospace' }}>{st.studentNumber}</td>
                                  <td style={{ padding: '0.65rem', fontWeight: 600 }}>{st.lastName}, {st.firstName}</td>
                                  {components.map((c) => {
                                    const scoreObj = (st.scores || []).find((s) => s.assessmentComponentId === c.id);
                                    return (
                                      <td key={c.id} style={{ padding: '0.65rem', textAlign: 'center' }}>
                                        {scoreObj?.isAbsent ? (
                                          <span style={{ color: '#F87171', fontWeight: 700, fontSize: '0.75rem' }}>ABS</span>
                                        ) : scoreObj?.isExempt ? (
                                          <span style={{ color: '#FBBF24', fontWeight: 700, fontSize: '0.75rem' }}>EXM</span>
                                        ) : scoreObj?.score !== null && scoreObj?.score !== undefined ? (
                                          Number(scoreObj.score).toFixed(1)
                                        ) : (
                                          <span style={{ color: 'var(--text-secondary)' }}>—</span>
                                        )}
                                      </td>
                                    );
                                  })}
                                  <td style={{ padding: '0.65rem', textAlign: 'center', fontWeight: 700, background: 'rgba(210, 173, 54, 0.08)', color: '#FBBF24' }}>
                                    {st.totalScore !== null && st.totalScore !== undefined ? st.totalScore.toFixed(2) : '—'}
                                  </td>
                                  <td style={{ padding: '0.65rem', textAlign: 'center', fontWeight: 700 }}>
                                    {st.letterGrade || '—'}
                                  </td>
                                  <td style={{ padding: '0.65rem', textAlign: 'center', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                                    {st.remark || '—'}
                                  </td>
                                  <td style={{ padding: '0.65rem', textAlign: 'center', fontWeight: 600 }}>
                                    {st.classRank ? `#${st.classRank}` : '—'}
                                  </td>
                                  <td style={{ padding: '0.65rem', textAlign: 'center' }}>
                                    <span style={{
                                      padding: '0.15rem 0.5rem',
                                      borderRadius: '9999px',
                                      fontSize: '0.7rem',
                                      fontWeight: 600,
                                      background: st.isIncomplete ? 'rgba(239, 68, 68, 0.2)' : 'rgba(3, 151, 113, 0.2)',
                                      color: st.isIncomplete ? '#FCA5A5' : '#5EEAD4',
                                    }}>
                                      {st.isIncomplete ? 'Incomplete' : 'Complete'}
                                    </span>
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })()}

                {/* Audit Logs */}
                <div>
                  <h3 style={{ fontSize: '1.05rem', fontWeight: 700, marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <MessageSquare size={16} style={{ color: '#D2AD36' }} />
                    <span>Governance Audit Logs</span>
                  </h3>

                  {(!selectedDetail.submission.auditLogs || selectedDetail.submission.auditLogs.length === 0) ? (
                    <div style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                      No governance action logs recorded yet.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                      {selectedDetail.submission.auditLogs.map((log) => (
                        <div
                          key={log.id}
                          style={{
                            background: 'rgba(255, 255, 255, 0.03)',
                            border: '1px solid rgba(255, 255, 255, 0.08)',
                            padding: '0.75rem 1rem',
                            borderRadius: '6px',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '0.25rem',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span style={{ fontWeight: 700, fontSize: '0.85rem', color: '#5EEAD4' }}>
                              {log.action}
                            </span>
                            <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                              {new Date(log.createdAt).toLocaleString()}
                            </span>
                          </div>
                          {log.reason && (
                            <div style={{ fontSize: '0.85rem', color: '#F3F4F6' }}>
                              Reason: {log.reason}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Modal Action Bar */}
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '1rem', borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: '1.25rem' }}>
                  <button onClick={() => setInspectModalOpen(false)} className="btn-secondary">
                    Close
                  </button>

                  {selectedDetail.submission.status === 'SUBMITTED' && (
                    <>
                      <button
                        onClick={() => openReasonModal(selectedDetail.submission.id, 'REJECT')}
                        disabled={actionLoading}
                        style={{
                          padding: '0.6rem 1.25rem',
                          background: 'rgba(239, 68, 68, 0.2)',
                          color: '#F87171',
                          border: '1px solid rgba(239, 68, 68, 0.4)',
                          borderRadius: '8px',
                          cursor: 'pointer',
                          fontWeight: 600,
                        }}
                      >
                        Return for Revision
                      </button>
                      <button
                        onClick={() => handleApprove(selectedDetail.submission.id)}
                        disabled={actionLoading}
                        className="btn-primary"
                        style={{ padding: '0.6rem 1.5rem' }}
                      >
                        Approve Gradebook
                      </button>
                    </>
                  )}

                  {selectedDetail.submission.status === 'APPROVED' && (
                    <button
                      onClick={() => handlePublish(selectedDetail.submission.id)}
                      disabled={actionLoading}
                      className="btn-primary"
                      style={{ padding: '0.6rem 1.5rem', background: '#4F46E5' }}
                    >
                      Publish Results & Seal
                    </button>
                  )}

                  {selectedDetail.submission.status === 'PUBLISHED' && (
                    <button
                      onClick={() => openReasonModal(selectedDetail.submission.id, 'REOPEN')}
                      disabled={actionLoading}
                      style={{
                        padding: '0.6rem 1.25rem',
                        background: 'rgba(245, 158, 11, 0.2)',
                        color: '#FBBF24',
                        border: '1px solid rgba(245, 158, 11, 0.4)',
                        borderRadius: '8px',
                        cursor: 'pointer',
                        fontWeight: 600,
                      }}
                    >
                      Reopen to Draft
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Reason Modal (Rejection / Reopen) */}
      {reasonModalOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(5px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 110, padding: '1rem' }}>
          <div
            id="reason-modal"
            className="glass-panel"
            style={{ width: '100%', maxWidth: '520px', padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ fontSize: '1.25rem', fontWeight: 700, margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <AlertTriangle size={20} style={{ color: reasonMode === 'REJECT' ? '#F87171' : '#FBBF24' }} />
                <span>
                  {reasonMode === 'REJECT' ? 'Return Gradebook for Correction' : 'Reopen Published Gradebook'}
                </span>
              </h3>
              <button onClick={() => setReasonModalOpen(false)} style={{ background: 'none', border: 'none', color: 'white', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', margin: 0 }}>
              {reasonMode === 'REJECT'
                ? 'Explain to the teacher why this submission was rejected and what specific corrections are required.'
                : 'Reopening a published gradebook unseals scores and reverts status to Draft. Provide an authoritative administrative audit reason.'}
            </p>

            <form onSubmit={submitReasonAction} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                  Audit Justification / Correction Notes *
                </label>
                <textarea
                  id="reason-input"
                  required
                  rows={4}
                  value={reasonText}
                  onChange={(e) => setReasonText(e.target.value)}
                  placeholder="Enter detailed reason here..."
                  style={{
                    width: '100%',
                    background: '#0A192E',
                    color: 'white',
                    border: '1px solid rgba(255,255,255,0.2)',
                    padding: '0.75rem',
                    borderRadius: '6px',
                    fontSize: '0.9rem',
                    resize: 'vertical',
                  }}
                />
              </div>

              {reasonError && (
                <div style={{ color: '#F87171', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                  <AlertCircle size={14} />
                  <span>{reasonError}</span>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
                <button
                  id="btn-cancel-reason"
                  type="button"
                  onClick={() => setReasonModalOpen(false)}
                  className="btn-secondary"
                >
                  Cancel
                </button>
                <button
                  id="btn-confirm-reason"
                  type="submit"
                  disabled={actionLoading}
                  style={{
                    padding: '0.65rem 1.25rem',
                    borderRadius: '8px',
                    border: 'none',
                    fontWeight: 600,
                    cursor: actionLoading ? 'not-allowed' : 'pointer',
                    background: reasonMode === 'REJECT' ? '#EF4444' : '#F59E0B',
                    color: 'white',
                  }}
                >
                  {actionLoading ? 'Processing...' : reasonMode === 'REJECT' ? 'Confirm Rejection' : 'Confirm Reopen'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function GradebookWorkflowPage() {
  return (
    <Suspense fallback={<div style={{ padding: '2rem', textAlign: 'center' }}>Loading Gradebook Workflow Governance...</div>}>
      <GradebookWorkflowContent />
    </Suspense>
  );
}
