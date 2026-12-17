'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { usePortal, WardSummary } from '@/context/portal-context';
import { apiFetch } from '@/lib/api-client';
import { NoLinkedWardsBanner } from '@/components/portal/portal-policy-banner';
import {
  Users,
  CalendarCheck2,
  FileSpreadsheet,
  CreditCard,
  Wallet,
  TrendingUp,
  AlertCircle,
  CheckCircle2,
  Clock,
  ArrowRight,
  ShieldAlert,
  GraduationCap,
  Sparkles,
  RefreshCw,
  Eye,
  FileText,
} from 'lucide-react';

interface GuardianDashboardData {
  guardian: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
  };
  school: {
    id: string;
    name: string;
    code: string;
  };
  activeTerm: {
    id: string;
    name: string;
    code: string;
    academicYear: {
      id: string;
      name: string;
      code: string;
    };
  } | null;
  familyFinancialSummary: {
    totalInvoiced: number;
    totalPaid: number;
    totalOutstanding: number;
    walletBalance: number;
    totalInvoicesCount: number;
    unpaidInvoicesCount: number;
  };
  wards: Array<WardSummary & {
    metrics?: {
      totalSessions: number;
      presentCount: number;
      absentCount: number;
      lateCount: number;
      attendancePercentage: number | null;
      publishedResultsCount: number;
      totalInvoiced: number;
      totalPaid: number;
      outstandingBalance: number;
    };
  }>;
}

export default function GuardianDashboardPage() {
  const {
    user,
    activeContext,
    selectedWardId,
    selectedWard,
    setSelectedWardId,
  } = usePortal();

  const [dashboardData, setDashboardData] = useState<GuardianDashboardData | null>(null);
  const [isLoadingData, setIsLoadingData] = useState<boolean>(true);
  const [dataError, setDataError] = useState<string | null>(null);

  const fetchDashboard = useCallback(async () => {
    setIsLoadingData(true);
    setDataError(null);
    try {
      const res = await apiFetch<GuardianDashboardData>('api/v1/portal/guardian/dashboard');
      if (res.success && res.data) {
        setDashboardData(res.data);
      } else {
        setDataError(res.message || 'Failed to retrieve guardian dashboard data');
      }
    } catch (err: any) {
      setDataError(err.message || 'Connection error loading guardian dashboard');
    } finally {
      setIsLoadingData(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  const wards = dashboardData?.wards || activeContext?.guardianData?.wards || [];

  // Derive metrics for currently selected ward
  const activeWardOverview = useMemo(() => {
    if (!selectedWardId) return wards[0] || null;
    return wards.find((w) => w.wardId === selectedWardId) || wards[0] || null;
  }, [wards, selectedWardId]);

  if (wards.length === 0 && !isLoadingData) {
    return <NoLinkedWardsBanner schoolName={activeContext?.activeSchool?.name} />;
  }

  const attendanceMetrics = activeWardOverview?.attendanceOverview || (activeWardOverview as any)?.metrics;
  const financialMetrics = activeWardOverview?.financialOverview || (activeWardOverview as any)?.metrics;
  const publishedResultsCount = activeWardOverview?.publishedResultsCount ?? 0;

  return (
    <div className="guardian-dashboard-view">
      {/* Page Header */}
      <div className="portal-page-header">
        <div className="portal-page-title-group">
          <h1>
            Welcome back, <span className="gold-gradient-text">{activeContext?.guardianData?.firstName || user?.firstName || 'Guardian'}</span>
          </h1>
          <p>
            Guardian Overview for {activeContext?.activeSchool?.name || 'SchoolOS'} •{' '}
            {activeContext?.activeTerm ? `${activeContext.activeTerm.academicYear.name} (${activeContext.activeTerm.name})` : 'Active Session'}
          </p>
        </div>

        <div className="portal-header-actions">
          <button
            onClick={fetchDashboard}
            disabled={isLoadingData}
            className="btn-secondary"
            style={{ width: 'auto', padding: '0.5rem 1rem' }}
            title="Refresh dashboard metrics"
          >
            <RefreshCw size={15} className={isLoadingData ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Linked Children Selection Pills */}
      {wards.length > 1 && (
        <section aria-label="Ward Selector" className="ward-selector-section">
          <div className="section-label-row">
            <span className="section-subtitle">Linked Children ({wards.length})</span>
            <span className="text-secondary" style={{ fontSize: '0.8rem' }}>
              Select child to filter performance and financial metrics
            </span>
          </div>

          <div className="ward-pills-bar" id="guardian-ward-pills">
            {wards.map((ward) => {
              const isSelected = ward.wardId === (activeWardOverview?.wardId || selectedWardId);
              return (
                <button
                  key={ward.wardId}
                  id={`ward-pill-${ward.wardId}`}
                  onClick={() => setSelectedWardId(ward.wardId)}
                  className={`ward-pill-card ${isSelected ? 'selected' : ''}`}
                >
                  <div className="pill-avatar">{ward.firstName[0]}</div>
                  <div className="ward-pill-details">
                    <span className="ward-pill-name">
                      {ward.firstName} {ward.lastName}
                    </span>
                    <span className="ward-pill-meta">
                      {ward.enrollment?.class?.name || 'Class Assigned'}
                      {ward.enrollment?.classArm ? ` • ${ward.enrollment.classArm.name}` : ''}
                    </span>
                  </div>
                  {isSelected && <CheckCircle2 size={16} className="text-emerald" />}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Operational Metrics Grid */}
      <section className="metrics-grid" aria-label="Key Operational Metrics">
        {/* Metric 1: Finalized Attendance Rate */}
        <div className="metric-card teal glass-panel">
          <div className="metric-card-header">
            <span className="metric-label">Finalized Attendance</span>
            <div className="metric-icon-box">
              <CalendarCheck2 size={18} className="text-teal" />
            </div>
          </div>
          <div className="metric-card-body">
            <div className="metric-value">
              {attendanceMetrics && attendanceMetrics.totalSessions > 0 && attendanceMetrics.attendancePercentage !== null && attendanceMetrics.attendancePercentage !== undefined
                ? `${attendanceMetrics.attendancePercentage}%`
                : 'N/A'}
            </div>
            <div className="metric-subtext">
              {attendanceMetrics && attendanceMetrics.totalSessions > 0 ? (
                <>
                  <span>
                    {attendanceMetrics.presentCount ?? 0} Present • {attendanceMetrics.absentCount ?? 0} Absent
                  </span>
                  {attendanceMetrics.lateCount ? (
                    <span> • {attendanceMetrics.lateCount} Late</span>
                  ) : null}
                </>
              ) : (
                <span>No finalized sessions</span>
              )}
            </div>
          </div>
        </div>

        {/* Metric 2: Published Academic Results */}
        <div className="metric-card gold glass-panel">
          <div className="metric-card-header">
            <span className="metric-label">Published Results</span>
            <div className="metric-icon-box">
              <FileSpreadsheet size={18} className="text-gold" />
            </div>
          </div>
          <div className="metric-card-body">
            <div className="metric-value">{publishedResultsCount}</div>
            <div className="metric-subtext">
              <span>Official released subject reports</span>
            </div>
          </div>
        </div>

        {/* Metric 3: Ward Outstanding Balance */}
        <div className="metric-card danger glass-panel">
          <div className="metric-card-header">
            <span className="metric-label">Ward Balance Due</span>
            <div className="metric-icon-box">
              <CreditCard size={18} className="text-danger" />
            </div>
          </div>
          <div className="metric-card-body">
            <div className="metric-value" style={{ color: (financialMetrics?.outstandingBalance ?? 0) > 0 ? 'var(--danger-text)' : 'var(--success)' }}>
              ₦{(financialMetrics?.outstandingBalance ?? 0).toLocaleString()}
            </div>
            <div className="metric-subtext">
              {(financialMetrics?.outstandingBalance ?? 0) > 0 ? (
                <span className="text-danger" style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <AlertCircle size={12} /> Pending School Invoice
                </span>
              ) : (
                <span className="text-emerald" style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <CheckCircle2 size={12} /> Fees Fully Settled
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Metric 4: Family Wallet Balance */}
        <div className="metric-card emerald glass-panel">
          <div className="metric-card-header">
            <span className="metric-label">Family Wallet</span>
            <div className="metric-icon-box">
              <Wallet size={18} className="text-emerald" />
            </div>
          </div>
          <div className="metric-card-body">
            <div className="metric-value">
              ₦{(dashboardData?.familyFinancialSummary?.walletBalance ?? 0).toLocaleString()}
            </div>
            <div className="metric-subtext">
              <span>Available pre-funded credit</span>
            </div>
          </div>
        </div>
      </section>

      {/* Selected Child Detail Card & Quick Links */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.5rem', marginBottom: '2rem' }}>
        {/* Child Profile Snapshot */}
        <div className="glass-panel" style={{ padding: '1.5rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700 }}>
              Child Profile: {activeWardOverview?.firstName} {activeWardOverview?.lastName}
            </h3>
            <Link
              href={`/portal/guardian/profile`}
              className="text-gold"
              style={{ fontSize: '0.8rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px', textDecoration: 'none' }}
            >
              <span>Full Profile</span>
              <ArrowRight size={14} />
            </Link>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '1.25rem' }}>
            <div className="ward-avatar-small" style={{ width: '52px', height: '52px', fontSize: '1.25rem' }}>
              {activeWardOverview?.firstName ? activeWardOverview.firstName[0] : 'W'}
            </div>
            <div>
              <h4 style={{ fontSize: '1.1rem', fontWeight: 700 }}>
                {activeWardOverview?.firstName} {activeWardOverview?.middleName ? `${activeWardOverview.middleName} ` : ''}{activeWardOverview?.lastName}
              </h4>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.825rem' }}>
                Student ID: {activeWardOverview?.studentNumber || 'Assigned by Registrar'}
              </p>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', fontSize: '0.85rem' }}>
            <div style={{ padding: '0.75rem', background: 'rgba(255, 255, 255, 0.03)', borderRadius: '8px' }}>
              <span style={{ color: 'var(--text-secondary)', fontSize: '0.75rem' }}>Current Class:</span>
              <p style={{ fontWeight: 600, marginTop: '2px' }}>
                {activeWardOverview?.enrollment?.class?.name || 'Class Unassigned'}
                {activeWardOverview?.enrollment?.classArm ? ` • ${activeWardOverview.enrollment.classArm.name}` : ''}
              </p>
            </div>

            <div style={{ padding: '0.75rem', background: 'rgba(255, 255, 255, 0.03)', borderRadius: '8px' }}>
              <span style={{ color: 'var(--text-secondary)', fontSize: '0.75rem' }}>Relationship:</span>
              <p style={{ fontWeight: 600, marginTop: '2px' }}>
                {activeWardOverview?.relationship || 'Guardian'} {activeWardOverview?.isPrimary ? '(Primary)' : ''}
              </p>
            </div>

            <div style={{ padding: '0.75rem', background: 'rgba(255, 255, 255, 0.03)', borderRadius: '8px' }}>
              <span style={{ color: 'var(--text-secondary)', fontSize: '0.75rem' }}>Campus:</span>
              <p style={{ fontWeight: 600, marginTop: '2px' }}>
                {activeWardOverview?.campus?.name || 'Main Campus'}
              </p>
            </div>

            <div style={{ padding: '0.75rem', background: 'rgba(255, 255, 255, 0.03)', borderRadius: '8px' }}>
              <span style={{ color: 'var(--text-secondary)', fontSize: '0.75rem' }}>Status:</span>
              <p style={{ fontWeight: 600, marginTop: '2px', color: 'var(--success)' }}>
                {activeWardOverview?.status || 'Active Enrollment'}
              </p>
            </div>
          </div>
        </div>

        {/* Quick Academic & Financial Links */}
        <div className="glass-panel" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: '0.5rem' }}>
              Direct Operations
            </h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginBottom: '1.25rem' }}>
              Access authorized registers, official remarks, and invoice receipts for {activeWardOverview?.firstName}.
            </p>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <Link
              href="/portal/guardian/attendance"
              id="dash-link-attendance"
              className="btn-secondary"
              style={{ justifyContent: 'space-between', textDecoration: 'none' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <CalendarCheck2 size={16} className="text-teal" />
                <span>View Finalized Attendance Register</span>
              </div>
              <ArrowRight size={14} />
            </Link>

            <Link
              href="/portal/guardian/results"
              id="dash-link-results"
              className="btn-secondary"
              style={{ justifyContent: 'space-between', textDecoration: 'none' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <FileSpreadsheet size={16} className="text-gold" />
                <span>View Academic Report Cards & Remarks</span>
              </div>
              <ArrowRight size={14} />
            </Link>

            <Link
              href="/portal/guardian/timetable"
              id="dash-link-timetable"
              className="btn-secondary"
              style={{ justifyContent: 'space-between', textDecoration: 'none' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Clock size={16} className="text-gold" />
                <span>View Class Timetable & Schedule</span>
              </div>
              <ArrowRight size={14} />
            </Link>

            <Link
              href="/portal/guardian/finance"
              id="dash-link-finance"
              className="btn-secondary"
              style={{ justifyContent: 'space-between', textDecoration: 'none' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <CreditCard size={16} className="text-emerald" />
                <span>View School Invoices & Paystack Fee Details</span>
              </div>
              <ArrowRight size={14} />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
