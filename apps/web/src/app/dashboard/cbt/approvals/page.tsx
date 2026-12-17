'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/auth-context';
import { ReadOnlyGuard } from '@/components/read-only-guard';
import { apiFetch } from '@/lib/api-client';
import {
  Inbox,
  CheckCircle2,
  AlertTriangle,
  AlertOctagon,
  Clock,
  BookOpen,
  ArrowLeft,
  Search,
  Filter,
  Check,
  X,
  Eye,
  Loader2,
  Shield,
  Send,
  MessageSquare,
  Sparkles,
  HelpCircle,
  FileText,
  Lock,
  ChevronRight,
  RefreshCw,
  Award,
} from 'lucide-react';

export type CBTExamStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'RETURNED_FOR_CORRECTION'
  | 'PUBLISHED'
  | 'CLOSED'
  | 'ARCHIVED';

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

export interface DetailedExamQuestion {
  id: string;
  questionType: string;
  questionText: string;
  explanation?: string;
  points: number;
  orderIndex: number;
  options: Array<{
    id: string;
    content: string;
    isCorrect: boolean;
    orderIndex: number;
  }>;
}

export interface DetailedExam {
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
  submittedBy?: string | null;
  submittedAt?: string | null;
  approvedBy?: string | null;
  approvedAt?: string | null;
  returnReason?: string | null;
  author: {
    id: string;
    userId: string;
    firstName: string;
    lastName: string;
    staffNumber: string | null;
  };
  assessmentComponent?: {
    id: string;
    title: string;
    maxScore: number;
  } | null;
  questions: DetailedExamQuestion[];
}

export default function CBTApprovalQueuePage() {
  const router = useRouter();
  const { user, activeWorkspace, isAuthenticated, isLoading: authLoading } = useAuth();

  // Tab: PENDING (primary queue) vs APPROVED (ready to publish)
  const [activeTab, setActiveTab] = useState<'PENDING' | 'APPROVED'>('PENDING');

  // Queue state
  const [queueItems, setQueueItems] = useState<CBTApprovalQueueItem[]>([]);
  const [loadingQueue, setLoadingQueue] = useState(false);
  const [queueError, setQueueError] = useState<string | null>(null);

  // Approved exams list (for publication tab)
  const [approvedExams, setApprovedExams] = useState<CBTApprovalQueueItem[]>([]);
  const [loadingApproved, setLoadingApproved] = useState(false);

  // Search & Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [selectedClassId, setSelectedClassId] = useState('');

  // Inspection Drawer
  const [inspectingExamId, setInspectingExamId] = useState<string | null>(null);
  const [detailedExam, setDetailedExam] = useState<DetailedExam | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  // Review Modals
  const [approveTarget, setApproveTarget] = useState<CBTApprovalQueueItem | null>(null);
  const [approveComments, setApproveComments] = useState('');
  const [isApproving, setIsApproving] = useState(false);

  const [returnTarget, setReturnTarget] = useState<CBTApprovalQueueItem | null>(null);
  const [returnReason, setReturnReason] = useState('');
  const [isReturning, setIsReturning] = useState(false);
  const [returnError, setReturnError] = useState<string | null>(null);

  const [publishTarget, setPublishTarget] = useState<CBTApprovalQueueItem | null>(null);
  const [isPublishing, setIsPublishing] = useState(false);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // School context
  const currentSchoolId = useMemo(() => {
    return activeWorkspace?.schoolId || user?.schoolId || null;
  }, [activeWorkspace, user]);

  const schoolName = useMemo(() => {
    return activeWorkspace?.schoolName || 'Current School';
  }, [activeWorkspace]);

  // Authorization: check admin roles (authoritative: SUPER_ADMIN, TENANT_ADMIN, SCHOOL_ADMIN)
  const isAdmin = useMemo(() => {
    const roles = (user?.roles || []).map((r: any) => (typeof r === 'string' ? r : r.code || r.role?.code));
    return (
      user?.platformRole === 'SUPER_ADMIN' ||
      roles.includes('SUPER_ADMIN') ||
      roles.includes('TENANT_ADMIN') ||
      roles.includes('SCHOOL_ADMIN')
    );
  }, [user]);

  // Load Primary Pending Approval Queue
  const loadApprovalQueue = useCallback(async () => {
    if (!currentSchoolId || !isAdmin) return;
    setLoadingQueue(true);
    setQueueError(null);
    try {
      let url = `api/v1/cbt/exams/approval-queue?schoolId=${currentSchoolId}`;
      if (selectedSubjectId) url += `&subjectId=${selectedSubjectId}`;
      if (selectedClassId) url += `&classId=${selectedClassId}`;

      const res = await apiFetch<CBTApprovalQueueItem[]>(url);
      if (res.data) {
        setQueueItems(res.data);
      }
    } catch (err: any) {
      setQueueError(err?.message || 'Failed to load approval queue.');
    } finally {
      setLoadingQueue(false);
    }
  }, [currentSchoolId, isAdmin, selectedSubjectId, selectedClassId]);

  // Load Approved Exams (for separate publication action tab)
  const loadApprovedExams = useCallback(async () => {
    if (!currentSchoolId || !isAdmin) return;
    setLoadingApproved(true);
    try {
      const res = await apiFetch<any[]>(`api/v1/cbt/exams?schoolId=${currentSchoolId}&status=APPROVED`);
      if (res.data) {
        // Map to queue item format
        const mapped: CBTApprovalQueueItem[] = res.data.map((ex) => ({
          ...ex,
          canApprove: false,
          selfReviewBlocked: false,
          selfReviewReason: null,
          questions: ex.questions || [],
        }));
        setApprovedExams(mapped);
      }
    } catch {
      // Non-blocking fallback
    } finally {
      setLoadingApproved(false);
    }
  }, [currentSchoolId, isAdmin]);

  useEffect(() => {
    if (!authLoading && isAuthenticated && currentSchoolId && isAdmin) {
      loadApprovalQueue();
      loadApprovedExams();
    }
  }, [authLoading, isAuthenticated, currentSchoolId, isAdmin, loadApprovalQueue, loadApprovedExams]);

  // Open Inspection Drawer
  const handleInspectExam = async (examId: string) => {
    if (!currentSchoolId) return;
    setInspectingExamId(examId);
    setLoadingDetail(true);
    setDetailError(null);
    try {
      const res = await apiFetch<DetailedExam>(`api/v1/cbt/exams/${examId}?schoolId=${currentSchoolId}`);
      if (res.data) {
        setDetailedExam(res.data);
      }
    } catch (err: any) {
      setDetailError(err?.message || 'Failed to inspect examination details.');
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleCloseDrawer = () => {
    setInspectingExamId(null);
    setDetailedExam(null);
    setDetailError(null);
  };

  // Perform Approval Mutation
  const handleConfirmApproval = async () => {
    if (!approveTarget || !currentSchoolId) return;
    setIsApproving(true);
    setQueueError(null);
    try {
      await apiFetch(`api/v1/cbt/exams/${approveTarget.id}/approve?schoolId=${currentSchoolId}`, {
        method: 'POST',
        body: JSON.stringify({
          comments: approveComments || undefined,
          expectedVersion: approveTarget.version,
        }),
      });
      setActionSuccess(`Examination "${approveTarget.title}" approved successfully. Note: It is now locked and awaits publication.`);
      setApproveTarget(null);
      setApproveComments('');
      if (inspectingExamId === approveTarget.id) handleCloseDrawer();
      await loadApprovalQueue();
      await loadApprovedExams();
    } catch (err: any) {
      if (err?.statusCode === 409 || err?.response?.code === 'CONCURRENT_MUTATION_DETECTED') {
        setQueueError('This examination was modified by another user. Reloading latest queue...');
        await loadApprovalQueue();
      } else {
        setQueueError(err?.message || 'Failed to approve examination.');
      }
    } finally {
      setIsApproving(false);
    }
  };

  // Perform Return Mutation
  const handleConfirmReturn = async () => {
    if (!returnTarget || !currentSchoolId) return;
    if (!returnReason.trim() || returnReason.trim().length < 5) {
      setReturnError('A return reason of at least 5 characters is mandatory.');
      return;
    }
    setIsReturning(true);
    setReturnError(null);
    try {
      await apiFetch(`api/v1/cbt/exams/${returnTarget.id}/return?schoolId=${currentSchoolId}`, {
        method: 'POST',
        body: JSON.stringify({
          reason: returnReason.trim(),
          expectedVersion: returnTarget.version,
        }),
      });
      setActionSuccess(`Examination "${returnTarget.title}" returned for correction with your feedback.`);
      setReturnTarget(null);
      setReturnReason('');
      if (inspectingExamId === returnTarget.id) handleCloseDrawer();
      await loadApprovalQueue();
    } catch (err: any) {
      if (err?.statusCode === 409 || err?.response?.code === 'CONCURRENT_MUTATION_DETECTED') {
        setQueueError('This examination was modified by another user. Reloading latest queue...');
        await loadApprovalQueue();
      } else {
        setReturnError(err?.message || 'Failed to return examination.');
      }
    } finally {
      setIsReturning(false);
    }
  };

  // Perform Publication Mutation (Separate Action from Approval)
  const handleConfirmPublish = async () => {
    if (!publishTarget || !currentSchoolId) return;
    setIsPublishing(true);
    setQueueError(null);
    try {
      await apiFetch(`api/v1/cbt/exams/${publishTarget.id}/publish?schoolId=${currentSchoolId}`, {
        method: 'POST',
        body: JSON.stringify({
          expectedVersion: publishTarget.version,
        }),
      });
      setActionSuccess(`Examination "${publishTarget.title}" is now published and active for candidates.`);
      setPublishTarget(null);
      if (inspectingExamId === publishTarget.id) handleCloseDrawer();
      await loadApprovedExams();
      await loadApprovalQueue();
    } catch (err: any) {
      if (err?.statusCode === 409 || err?.response?.code === 'CONCURRENT_MUTATION_DETECTED') {
        setQueueError('This examination was modified by another user. Reloading latest list...');
        await loadApprovedExams();
      } else {
        setQueueError(err?.message || 'Failed to publish examination.');
      }
    } finally {
      setIsPublishing(false);
    }
  };

  // Metrics
  const metrics = useMemo(() => {
    const totalPending = queueItems.length;
    const actionable = queueItems.filter((i) => i.canApprove).length;
    const blockedSelf = queueItems.filter((i) => i.selfReviewBlocked).length;
    const totalApproved = approvedExams.length;
    return { totalPending, actionable, blockedSelf, totalApproved };
  }, [queueItems, approvedExams]);

  // Filtered displayed list
  const filteredQueueItems = useMemo(() => {
    return queueItems.filter((item) => {
      const q = searchQuery.toLowerCase();
      const matchesSearch =
        !searchQuery ||
        item.title.toLowerCase().includes(q) ||
        item.subject?.name?.toLowerCase().includes(q) ||
        `${item.author?.firstName} ${item.author?.lastName}`.toLowerCase().includes(q);
      const matchesSubject = !selectedSubjectId || item.subject?.id === selectedSubjectId;
      const matchesClass = !selectedClassId || item.class?.id === selectedClassId;
      return matchesSearch && matchesSubject && matchesClass;
    });
  }, [queueItems, searchQuery, selectedSubjectId, selectedClassId]);

  const filteredApprovedItems = useMemo(() => {
    return approvedExams.filter((item) => {
      const q = searchQuery.toLowerCase();
      return (
        !searchQuery ||
        item.title.toLowerCase().includes(q) ||
        item.subject?.name?.toLowerCase().includes(q) ||
        `${item.author?.firstName} ${item.author?.lastName}`.toLowerCase().includes(q)
      );
    });
  }, [approvedExams, searchQuery]);

  // Unique subjects and classes for filter dropdowns
  const availableSubjects = useMemo(() => {
    const map = new Map<string, string>();
    queueItems.forEach((i) => {
      if (i.subject) map.set(i.subject.id, `${i.subject.name} (${i.subject.code})`);
    });
    return Array.from(map.entries()).map(([id, label]) => ({ id, label }));
  }, [queueItems]);

  const availableClasses = useMemo(() => {
    const map = new Map<string, string>();
    queueItems.forEach((i) => {
      if (i.class) map.set(i.class.id, i.class.name);
    });
    return Array.from(map.entries()).map(([id, label]) => ({ id, label }));
  }, [queueItems]);

  // Loading state
  if (authLoading) {
    return (
      <div style={{ padding: '4rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
        <Loader2 className="animate-spin" size={32} style={{ margin: '0 auto 1rem' }} />
        <p>Loading session and workspace...</p>
      </div>
    );
  }

  // Unauthorized state (Role Gating)
  if (!isAdmin) {
    return (
      <main style={{ minHeight: '100vh', padding: '2rem', maxWidth: '800px', margin: '4rem auto', textAlign: 'center' }}>
        <div className="glass-panel" style={{ padding: '3rem 2rem', borderRadius: '16px' }}>
          <Shield size={48} color="var(--danger, #EF4444)" style={{ margin: '0 auto 1rem' }} />
          <h2 style={{ fontSize: '1.5rem', fontWeight: 800, marginBottom: '0.75rem' }}>
            Administrative Authority Required
          </h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem', maxWidth: '500px', margin: '0 auto 1.5rem', lineHeight: 1.6 }}>
            The CBT Approval Queue is strictly restricted to platform Super Administrators, Tenant Administrators, and School Administrators.
          </p>
          <button
            onClick={() => router.push('/dashboard/cbt/exams')}
            className="btn-primary"
            style={{ padding: '0.75rem 1.5rem', display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}
          >
            <BookOpen size={16} />
            <span>Return to CBT Studio</span>
          </button>
        </div>
      </main>
    );
  }

  return (
    <main
      data-testid="cbt-approval-queue-page"
      style={{
        minHeight: '100vh',
        padding: '1.5rem',
        maxWidth: '1400px',
        margin: '0 auto',
        display: 'flex',
        flexDirection: 'column',
        gap: '1.5rem',
      }}
    >
      {/* Header Bar */}
      <header
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
          borderBottom: '1px solid var(--border-subtle)',
          paddingBottom: '1.25rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <button
            onClick={() => router.push('/dashboard/cbt/exams')}
            className="btn-secondary"
            style={{ padding: '0.5rem 0.75rem', display: 'flex', alignItems: 'center', gap: '0.4rem', borderRadius: '8px' }}
            title="Back to Exam Studio"
          >
            <ArrowLeft size={16} />
            <span>CBT Studio</span>
          </button>
          <div>
            <h1 style={{ fontSize: '1.5rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <Inbox size={24} color="#D2AD36" />
              CBT Administrative <span className="gold-gradient-text">Approval Queue</span>
            </h1>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              Independent administrative governance for candidate computer-based examinations &bull; {schoolName}
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <button
            onClick={() => router.push('/dashboard/cbt/settings')}
            className="btn-secondary"
            style={{ padding: '0.6rem 1rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}
          >
            <Shield size={16} color="var(--teal-accent)" />
            <span>Publishing Policy</span>
          </button>
          <button
            onClick={() => {
              loadApprovalQueue();
              loadApprovedExams();
            }}
            disabled={loadingQueue || loadingApproved}
            className="btn-secondary"
            style={{ padding: '0.6rem 1rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}
            title="Refresh queue"
          >
            <RefreshCw size={16} className={loadingQueue || loadingApproved ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>
        </div>
      </header>

      {/* Success & Error Banners */}
      {actionSuccess && (
        <div
          data-testid="cbt-action-success-banner"
          style={{
            padding: '0.85rem 1.25rem',
            borderRadius: '10px',
            background: 'rgba(16, 185, 129, 0.15)',
            border: '1px solid var(--success)',
            color: '#A7F3D0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: '0.9rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <CheckCircle2 size={18} color="var(--success)" />
            <span>{actionSuccess}</span>
          </div>
          <button onClick={() => setActionSuccess(null)} style={{ background: 'transparent', border: 'none', color: '#A7F3D0', cursor: 'pointer' }}>
            <X size={16} />
          </button>
        </div>
      )}

      {queueError && (
        <div
          data-testid="cbt-queue-error-banner"
          style={{
            padding: '0.85rem 1.25rem',
            borderRadius: '10px',
            background: 'var(--danger-bg)',
            border: '1px solid var(--danger)',
            color: 'var(--danger-text)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: '0.9rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <AlertOctagon size={18} />
            <span>{queueError}</span>
          </div>
          <button onClick={() => setQueueError(null)} style={{ background: 'transparent', border: 'none', color: 'var(--danger-text)', cursor: 'pointer' }}>
            <X size={16} />
          </button>
        </div>
      )}

      {/* Metric Stat Cards */}
      <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
        <div className="glass-panel" style={{ padding: '1.25rem', borderRadius: '12px' }}>
          <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Total Pending Review</span>
          <div style={{ fontSize: '1.85rem', fontWeight: 800, marginTop: '0.35rem', color: 'var(--gold-glow)' }}>
            {metrics.totalPending}
          </div>
        </div>
        <div className="glass-panel" style={{ padding: '1.25rem', borderRadius: '12px' }}>
          <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Actionable For You</span>
          <div style={{ fontSize: '1.85rem', fontWeight: 800, marginTop: '0.35rem', color: '#34D399' }}>
            {metrics.actionable}
          </div>
        </div>
        <div className="glass-panel" style={{ padding: '1.25rem', borderRadius: '12px' }}>
          <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Self-Authored (Blocked)</span>
          <div style={{ fontSize: '1.85rem', fontWeight: 800, marginTop: '0.35rem', color: metrics.blockedSelf > 0 ? '#FBBF24' : 'var(--text-muted)' }}>
            {metrics.blockedSelf}
          </div>
        </div>
        <div className="glass-panel" style={{ padding: '1.25rem', borderRadius: '12px' }}>
          <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Approved (Awaiting Publish)</span>
          <div style={{ fontSize: '1.85rem', fontWeight: 800, marginTop: '0.35rem', color: '#2DD4BF' }}>
            {metrics.totalApproved}
          </div>
        </div>
      </section>

      {/* Tabs & Filter Bar */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
          {/* Tab Controls */}
          <div style={{ display: 'flex', gap: '0.4rem', background: 'rgba(15, 23, 42, 0.6)', padding: '4px', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
            <button
              data-testid="tab-pending-btn"
              onClick={() => setActiveTab('PENDING')}
              style={{
                padding: '8px 16px',
                borderRadius: '6px',
                border: 'none',
                fontSize: '0.85rem',
                fontWeight: 700,
                cursor: 'pointer',
                background: activeTab === 'PENDING' ? 'var(--gold-primary)' : 'transparent',
                color: activeTab === 'PENDING' ? '#070B14' : 'var(--text-secondary)',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
              }}
            >
              <Inbox size={15} />
              <span>Pending Review ({queueItems.length})</span>
            </button>
            <button
              data-testid="tab-approved-btn"
              onClick={() => setActiveTab('APPROVED')}
              style={{
                padding: '8px 16px',
                borderRadius: '6px',
                border: 'none',
                fontSize: '0.85rem',
                fontWeight: 700,
                cursor: 'pointer',
                background: activeTab === 'APPROVED' ? 'var(--gold-primary)' : 'transparent',
                color: activeTab === 'APPROVED' ? '#070B14' : 'var(--text-secondary)',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
              }}
            >
              <CheckCircle2 size={15} />
              <span>Approved &amp; Ready to Publish ({approvedExams.length})</span>
            </button>
          </div>

          {/* Search Input */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flex: '1', maxWidth: '350px' }}>
            <div style={{ position: 'relative', width: '100%' }}>
              <Search size={16} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search title, author, subject..."
                className="form-control"
                style={{ paddingLeft: '32px', fontSize: '0.85rem', width: '100%' }}
              />
            </div>
          </div>
        </div>

        {/* Secondary Filter Dropdowns (for Pending Tab) */}
        {activeTab === 'PENDING' && (availableSubjects.length > 0 || availableClasses.length > 0) && (
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            {availableSubjects.length > 0 && (
              <select
                value={selectedSubjectId}
                onChange={(e) => setSelectedSubjectId(e.target.value)}
                className="form-control"
                style={{ fontSize: '0.8rem', padding: '0.4rem 0.8rem', width: 'auto' }}
              >
                <option value="">All Subjects</option>
                {availableSubjects.map((s) => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
              </select>
            )}
            {availableClasses.length > 0 && (
              <select
                value={selectedClassId}
                onChange={(e) => setSelectedClassId(e.target.value)}
                className="form-control"
                style={{ fontSize: '0.8rem', padding: '0.4rem 0.8rem', width: 'auto' }}
              >
                <option value="">All Cohorts</option>
                {availableClasses.map((c) => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </select>
            )}
          </div>
        )}
      </section>

      {/* Main Queue List */}
      <section>
        {activeTab === 'PENDING' ? (
          loadingQueue ? (
            <div style={{ padding: '4rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
              <Loader2 className="animate-spin" size={32} style={{ margin: '0 auto 1rem' }} />
              <p>Loading pending examinations from approval queue...</p>
            </div>
          ) : filteredQueueItems.length === 0 ? (
            <div className="glass-panel" style={{ padding: '3.5rem 1.5rem', textAlign: 'center', borderRadius: '14px' }}>
              <CheckCircle2 size={44} color="#34D399" style={{ margin: '0 auto 0.75rem', opacity: 0.8 }} />
              <h3 style={{ fontSize: '1.2rem', fontWeight: 700 }}>Queue All Clear</h3>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '0.35rem', maxWidth: '420px', margin: '0.35rem auto 1rem' }}>
                There are no candidate examinations currently awaiting administrative review in this school.
              </p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {filteredQueueItems.map((item) => (
                <div
                  key={item.id}
                  data-testid={`queue-item-${item.id}`}
                  className="glass-panel"
                  style={{
                    padding: '1.5rem',
                    borderRadius: '12px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '1rem',
                  }}
                >
                  {/* Item Header */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.75rem' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                        <h3 style={{ fontSize: '1.15rem', fontWeight: 700 }}>{item.title}</h3>
                        <span
                          style={{
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: '4px',
                            background: 'rgba(96, 165, 250, 0.15)',
                            color: '#60A5FA',
                            border: '1px solid rgba(96, 165, 250, 0.3)',
                          }}
                        >
                          PENDING APPROVAL
                        </span>
                        {item.selfReviewBlocked && (
                          <span
                            data-testid="self-review-blocked-badge"
                            style={{
                              fontSize: '0.7rem',
                              fontWeight: 700,
                              padding: '2px 8px',
                              borderRadius: '4px',
                              background: 'rgba(245, 158, 11, 0.15)',
                              color: '#FBBF24',
                              border: '1px solid rgba(245, 158, 11, 0.4)',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.3rem',
                            }}
                          >
                            <Shield size={12} />
                            <span>Self-Review Blocked</span>
                          </span>
                        )}
                      </div>
                      <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '0.25rem' }}>
                        Subject: <strong>{item.subject?.name}</strong> &bull; Class: <strong>{item.class?.name || 'All Classes'}</strong> {item.classArm ? `(${item.classArm.name})` : ''} &bull; Author: <strong>{item.author?.firstName} {item.author?.lastName}</strong> {item.author?.staffNumber ? `[${item.author.staffNumber}]` : ''}
                      </p>
                    </div>

                    {/* Metadata Badges */}
                    <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                      <span>Questions: <strong>{item.questions?.length || 0}</strong></span>
                      <span>Total Marks: <strong>{item.totalMarks}</strong></span>
                      <span>Duration: <strong>{item.durationMinutes}m</strong></span>
                    </div>
                  </div>

                  {/* Anti-Self-Approval Explicit Warning */}
                  {item.selfReviewBlocked && (
                    <div
                      data-testid="self-review-warning-advisory"
                      style={{
                        padding: '0.65rem 0.9rem',
                        borderRadius: '8px',
                        background: 'rgba(245, 158, 11, 0.1)',
                        border: '1px solid rgba(245, 158, 11, 0.3)',
                        color: '#FDE68A',
                        fontSize: '0.8rem',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.5rem',
                      }}
                    >
                      <AlertTriangle size={15} color="#FBBF24" />
                      <span>
                        <strong>Strict Separation of Duties:</strong> {item.selfReviewReason || 'You authored or submitted this examination. Another administrator must review and approve this submission.'}
                      </span>
                    </div>
                  )}

                  {/* Submission Timestamp & Component Information */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', fontSize: '0.8rem', color: 'var(--text-muted)', borderTop: '1px solid var(--border-subtle)', paddingTop: '0.75rem' }}>
                    <div>
                      <span>Submitted: {item.submittedAt ? new Date(item.submittedAt).toLocaleString() : 'Recently'}</span>
                      {item.assessmentComponent && (
                        <span style={{ marginLeft: '1rem' }}>
                          Linked Component: <strong>{item.assessmentComponent.title}</strong> (Max: {item.assessmentComponent.maxScore})
                        </span>
                      )}
                    </div>

                    {/* Action Buttons */}
                    <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                      <button
                        onClick={() => handleInspectExam(item.id)}
                        className="btn-secondary"
                        style={{ fontSize: '0.8rem', padding: '0.4rem 0.8rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}
                      >
                        <Eye size={14} /> <span>Inspect Exam</span>
                      </button>

                      <button
                        onClick={() => {
                          setReturnTarget(item);
                          setReturnReason('');
                          setReturnError(null);
                        }}
                        className="btn-secondary"
                        style={{ fontSize: '0.8rem', padding: '0.4rem 0.8rem', display: 'flex', alignItems: 'center', gap: '0.35rem', color: 'var(--danger-text)' }}
                      >
                        <MessageSquare size={14} /> <span>Return for Correction</span>
                      </button>

                      <ReadOnlyGuard>
                      <button
                        data-testid={`approve-btn-${item.id}`}
                        onClick={() => {
                          setApproveTarget(item);
                          setApproveComments('');
                        }}
                        disabled={!item.canApprove}
                        className="btn-primary"
                        style={{
                          fontSize: '0.8rem',
                          padding: '0.4rem 0.9rem',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          opacity: item.canApprove ? 1 : 0.45,
                          cursor: item.canApprove ? 'pointer' : 'not-allowed',
                        }}
                        title={item.selfReviewBlocked ? 'Cannot self-approve your own examination submission' : 'Approve examination'}
                      >
                        <Check size={14} /> <span>Approve</span>
                      </button>
                      </ReadOnlyGuard>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : (
          /* APPROVED TAB (Ready to Publish) */
          loadingApproved ? (
            <div style={{ padding: '4rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
              <Loader2 className="animate-spin" size={32} style={{ margin: '0 auto 1rem' }} />
              <p>Loading approved examinations...</p>
            </div>
          ) : filteredApprovedItems.length === 0 ? (
            <div className="glass-panel" style={{ padding: '3.5rem 1.5rem', textAlign: 'center', borderRadius: '14px' }}>
              <Award size={44} color="#2DD4BF" style={{ margin: '0 auto 0.75rem', opacity: 0.8 }} />
              <h3 style={{ fontSize: '1.2rem', fontWeight: 700 }}>No Approved Exams Awaiting Publication</h3>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '0.35rem', maxWidth: '420px', margin: '0.35rem auto 1rem' }}>
                When you approve examinations from the Pending Review queue, they appear here until you separately publish them to candidates.
              </p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {filteredApprovedItems.map((item) => (
                <div
                  key={item.id}
                  data-testid={`approved-item-${item.id}`}
                  className="glass-panel"
                  style={{
                    padding: '1.5rem',
                    borderRadius: '12px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '1rem',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.75rem' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                        <h3 style={{ fontSize: '1.15rem', fontWeight: 700 }}>{item.title}</h3>
                        <span
                          style={{
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: '4px',
                            background: 'rgba(45, 212, 191, 0.15)',
                            color: '#2DD4BF',
                            border: '1px solid rgba(45, 212, 191, 0.3)',
                          }}
                        >
                          APPROVED (AWAITING PUBLISH)
                        </span>
                      </div>
                      <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '0.25rem' }}>
                        Subject: <strong>{item.subject?.name}</strong> &bull; Class: <strong>{item.class?.name || 'All Classes'}</strong> &bull; Author: <strong>{item.author?.firstName} {item.author?.lastName}</strong>
                      </p>
                    </div>

                    <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                      <button
                        onClick={() => handleInspectExam(item.id)}
                        className="btn-secondary"
                        style={{ fontSize: '0.8rem', padding: '0.4rem 0.8rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}
                      >
                        <Eye size={14} /> <span>Inspect Exam</span>
                      </button>

                      <button
                        data-testid={`publish-btn-${item.id}`}
                        onClick={() => setPublishTarget(item)}
                        className="btn-primary"
                        style={{
                          fontSize: '0.8rem',
                          padding: '0.4rem 0.9rem',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          background: 'linear-gradient(135deg, #0D9488 0%, #14B8A6 100%)',
                        }}
                      >
                        <Send size={14} /> <span>Publish Exam to Students</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )
        )}
      </section>

      {/* Inspection Drawer / Modal */}
      {inspectingExamId && (
        <div
          data-testid="cbt-inspection-drawer"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.75)',
            backdropFilter: 'blur(4px)',
            zIndex: 1000,
            display: 'flex',
            justifyContent: 'flex-end',
          }}
        >
          <div
            className="glass-panel"
            style={{
              width: '100%',
              maxWidth: '750px',
              height: '100%',
              overflowY: 'auto',
              padding: '2rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '1.5rem',
              borderRadius: 0,
              borderLeft: '1px solid var(--border-card)',
            }}
          >
            {/* Drawer Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '1rem' }}>
              <div>
                <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#D2AD36', textTransform: 'uppercase' }}>
                  Administrative Examination Inspection
                </span>
                <h2 style={{ fontSize: '1.35rem', fontWeight: 800, marginTop: '0.2rem' }}>
                  {detailedExam?.title || 'Loading Examination...'}
                </h2>
              </div>
              <button
                onClick={handleCloseDrawer}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}
              >
                <X size={22} />
              </button>
            </div>

            {loadingDetail ? (
              <div style={{ padding: '4rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
                <Loader2 className="animate-spin" size={32} style={{ margin: '0 auto 1rem' }} />
                <p>Retrieving full examination specifications and question bank...</p>
              </div>
            ) : detailError ? (
              <div style={{ padding: '1rem', background: 'var(--danger-bg)', border: '1px solid var(--danger)', borderRadius: '8px', color: 'var(--danger-text)' }}>
                {detailError}
              </div>
            ) : detailedExam ? (
              <>
                {/* Exam Parameters Card */}
                <div style={{ background: 'rgba(15, 23, 42, 0.6)', border: '1px solid var(--border-subtle)', borderRadius: '10px', padding: '1rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem', fontSize: '0.85rem' }}>
                  <div>
                    <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>Total Marks</span>
                    <strong>{detailedExam.totalMarks} marks</strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>Pass Marks</span>
                    <strong>{detailedExam.passMarks ?? 'Not set (50% default)'}</strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>Duration</span>
                    <strong>{detailedExam.durationMinutes} minutes</strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>Linked Component</span>
                    <strong>{detailedExam.assessmentComponent?.title || 'None linked'}</strong>
                  </div>
                </div>

                {/* Candidate Instructions */}
                {detailedExam.instructions && (
                  <div>
                    <h4 style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.35rem' }}>
                      CANDIDATE INSTRUCTIONS
                    </h4>
                    <div style={{ background: 'rgba(15, 23, 42, 0.5)', padding: '0.85rem', borderRadius: '8px', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                      {detailedExam.instructions}
                    </div>
                  </div>
                )}

                {/* Question Bank List */}
                <div>
                  <h4 style={{ fontSize: '0.9rem', fontWeight: 700, display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                    <span>Questions ({detailedExam.questions?.length || 0})</span>
                    <span style={{ fontSize: '0.8rem', color: 'var(--teal-accent)' }}>
                      Points Sum: {detailedExam.questions?.reduce((sum, q) => sum + Number(q.points), 0)} / {detailedExam.totalMarks}
                    </span>
                  </h4>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                    {detailedExam.questions?.map((q, idx) => (
                      <div
                        key={q.id || idx}
                        style={{
                          background: 'rgba(15, 23, 42, 0.6)',
                          border: '1px solid var(--border-subtle)',
                          borderRadius: '8px',
                          padding: '1rem',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                          <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#D2AD36' }}>Question #{idx + 1} &bull; {q.questionType}</span>
                          <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)' }}>{q.points} pt{Number(q.points) !== 1 ? 's' : ''}</span>
                        </div>
                        <p style={{ fontSize: '0.9rem', fontWeight: 500, marginBottom: '0.75rem' }}>{q.questionText}</p>

                        {/* Options */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                          {q.options?.map((opt, oIdx) => (
                            <div
                              key={opt.id || oIdx}
                              style={{
                                padding: '0.45rem 0.75rem',
                                borderRadius: '6px',
                                fontSize: '0.8rem',
                                background: opt.isCorrect ? 'rgba(16, 185, 129, 0.15)' : 'rgba(255, 255, 255, 0.03)',
                                border: opt.isCorrect ? '1px solid var(--success)' : '1px solid transparent',
                                color: opt.isCorrect ? '#A7F3D0' : 'var(--text-secondary)',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                              }}
                            >
                              <span>{opt.content}</span>
                              {opt.isCorrect && <Check size={14} color="var(--success)" />}
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            ) : null}
          </div>
        </div>
      )}

      {/* Approve Modal */}
      {approveTarget && (
        <div
          data-testid="cbt-approve-modal"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.7)',
            backdropFilter: 'blur(4px)',
            zIndex: 1100,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
          }}
        >
          <div className="glass-panel" style={{ width: '100%', maxWidth: '500px', padding: '1.75rem', borderRadius: '14px', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ fontSize: '1.2rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <CheckCircle2 size={20} color="var(--success)" />
                <span>Approve Examination</span>
              </h3>
              <button onClick={() => setApproveTarget(null)} style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                <X size={18} />
              </button>
            </div>

            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              Are you sure you want to approve <strong>&quot;{approveTarget.title}&quot;</strong>?
            </p>

            <div style={{ padding: '0.75rem', background: 'rgba(45, 212, 191, 0.1)', border: '1px solid rgba(45, 212, 191, 0.3)', borderRadius: '8px', fontSize: '0.8rem', color: '#5EEAD4' }}>
              <strong>Notice:</strong> Approving this examination transitions it to <strong>APPROVED</strong>. In accordance with school policy, candidates cannot access it until you separately trigger publication.
            </div>

            <div>
              <label className="form-label" style={{ fontSize: '0.8rem' }}>Reviewer Comments (Optional)</label>
              <textarea
                value={approveComments}
                onChange={(e) => setApproveComments(e.target.value)}
                placeholder="Add optional notes for the audit trail..."
                className="form-control"
                rows={3}
                style={{ width: '100%', fontSize: '0.85rem' }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button onClick={() => setApproveTarget(null)} className="btn-secondary" style={{ padding: '0.5rem 1rem' }}>
                Cancel
              </button>
              <button
                data-testid="confirm-approve-btn"
                onClick={handleConfirmApproval}
                disabled={isApproving}
                className="btn-primary"
                style={{ padding: '0.5rem 1.25rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}
              >
                {isApproving && <Loader2 size={14} className="animate-spin" />}
                <span>Confirm Approval</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Return for Correction Modal */}
      {returnTarget && (
        <div
          data-testid="cbt-return-modal"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.7)',
            backdropFilter: 'blur(4px)',
            zIndex: 1100,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
          }}
        >
          <div className="glass-panel" style={{ width: '100%', maxWidth: '520px', padding: '1.75rem', borderRadius: '14px', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ fontSize: '1.2rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <MessageSquare size={20} color="var(--danger)" />
                <span>Return for Correction</span>
              </h3>
              <button onClick={() => setReturnTarget(null)} style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                <X size={18} />
              </button>
            </div>

            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              Return <strong>&quot;{returnTarget.title}&quot;</strong> to author ({returnTarget.author?.firstName} {returnTarget.author?.lastName}) for instructional revision.
            </p>

            <div>
              <label className="form-label" style={{ fontSize: '0.8rem' }}>
                Mandatory Feedback Reason * (Minimum 5 characters)
              </label>
              <textarea
                data-testid="return-reason-textarea"
                value={returnReason}
                onChange={(e) => setReturnReason(e.target.value)}
                placeholder="Explain the required revisions (e.g. Please balance question 4 points, fix typo in question 2)..."
                className="form-control"
                rows={4}
                style={{ width: '100%', fontSize: '0.85rem' }}
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '0.25rem', fontSize: '0.75rem' }}>
                <span style={{ color: returnReason.trim().length >= 5 ? 'var(--text-muted)' : 'var(--danger-text)' }}>
                  {returnReason.trim().length} / 5 minimum characters
                </span>
                {returnError && <span style={{ color: 'var(--danger-text)' }}>{returnError}</span>}
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button onClick={() => setReturnTarget(null)} className="btn-secondary" style={{ padding: '0.5rem 1rem' }}>
                Cancel
              </button>
              <button
                data-testid="confirm-return-btn"
                onClick={handleConfirmReturn}
                disabled={isReturning || returnReason.trim().length < 5}
                className="btn-primary"
                style={{
                  padding: '0.5rem 1.25rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  background: 'var(--danger, #EF4444)',
                  opacity: returnReason.trim().length >= 5 ? 1 : 0.5,
                  cursor: returnReason.trim().length >= 5 ? 'pointer' : 'not-allowed',
                }}
              >
                {isReturning && <Loader2 size={14} className="animate-spin" />}
                <span>Return Examination</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Publish Approved Exam Modal */}
      {publishTarget && (
        <div
          data-testid="cbt-publish-modal"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.7)',
            backdropFilter: 'blur(4px)',
            zIndex: 1100,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
          }}
        >
          <div className="glass-panel" style={{ width: '100%', maxWidth: '500px', padding: '1.75rem', borderRadius: '14px', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ fontSize: '1.2rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Send size={20} color="var(--teal-accent)" />
                <span>Publish Approved Examination</span>
              </h3>
              <button onClick={() => setPublishTarget(null)} style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                <X size={18} />
              </button>
            </div>

            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              Are you sure you want to publish <strong>&quot;{publishTarget.title}&quot;</strong>?
            </p>

            <div style={{ padding: '0.75rem', background: 'rgba(13, 148, 136, 0.1)', border: '1px solid rgba(13, 148, 136, 0.3)', borderRadius: '8px', fontSize: '0.8rem', color: '#5EEAD4' }}>
              <strong>Immediate Candidate Access:</strong> Publishing atomically compiles immutable candidate presentation snapshots and enables sitting within the configured start and end time window.
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button onClick={() => setPublishTarget(null)} className="btn-secondary" style={{ padding: '0.5rem 1rem' }}>
                Cancel
              </button>
              <button
                data-testid="confirm-publish-btn"
                onClick={handleConfirmPublish}
                disabled={isPublishing}
                className="btn-primary"
                style={{ padding: '0.5rem 1.25rem', display: 'flex', alignItems: 'center', gap: '0.4rem', background: 'linear-gradient(135deg, #0D9488 0%, #14B8A6 100%)' }}
              >
                {isPublishing && <Loader2 size={14} className="animate-spin" />}
                <span>Confirm &amp; Publish</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

