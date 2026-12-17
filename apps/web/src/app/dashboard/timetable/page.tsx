'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth, TenantWorkspace } from '@/context/auth-context';
import { ReadOnlyGuard } from '@/components/read-only-guard';
import { apiFetch } from '@/lib/api-client';
import {
  Calendar,
  LayoutGrid,
  Clock,
  Building2,
  AlertTriangle,
  Eye,
  ArrowLeft,
  School,
  Sparkles,
  Layers,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import {
  TimetableScheduleItem,
  BellScheduleItem,
  ClassroomVenueItem,
  CampusItem,
} from '@/components/timetable/timetable-types';
import { timetableApi } from '@/components/timetable/timetable-api';
import { TimetableGridEditor } from '@/components/timetable/TimetableGridEditor';
import { ScheduleLifecycleManager } from '@/components/timetable/ScheduleLifecycleManager';
import { ConflictInspector } from '@/components/timetable/ConflictInspector';
import { BellScheduleManager } from '@/components/timetable/BellScheduleManager';
import { VenueManager } from '@/components/timetable/VenueManager';
import { PublishedTimetableView } from '@/components/timetable/PublishedTimetableView';

type TabKey = 'GRID' | 'SCHEDULES' | 'CONFLICTS' | 'BELLS' | 'VENUES' | 'VIEWS';

export default function TimetableDashboardPage() {
  const router = useRouter();
  const { user, activeWorkspace, workspaces, isAuthenticated, isLoading } = useAuth();

  // Active Tab
  const [activeTab, setActiveTab] = useState<TabKey>('GRID');

  // Multi-school workspace resolution
  const availableSchools = useMemo(() => {
    const list: Array<{ id: string; name: string; code: string }> = [];
    for (const w of workspaces) {
      if (w.type === 'TENANT') {
        const tw = w as TenantWorkspace;
        for (const s of tw.schools || []) {
          list.push({ id: s.schoolId, name: s.schoolName, code: s.schoolCode });
        }
      }
    }
    return list;
  }, [workspaces]);

  const [selectedSchoolId, setSelectedSchoolId] = useState<string>(() => {
    return activeWorkspace?.schoolId || user?.schoolId || '';
  });

  useEffect(() => {
    if (activeWorkspace?.schoolId) {
      setSelectedSchoolId(activeWorkspace.schoolId);
    } else if (user?.schoolId && !selectedSchoolId) {
      setSelectedSchoolId(user.schoolId);
    } else if (availableSchools.length > 0 && !selectedSchoolId) {
      setSelectedSchoolId(availableSchools[0].id);
    }
  }, [activeWorkspace, user, availableSchools, selectedSchoolId]);

  // Academic Metadata
  const [academicYears, setAcademicYears] = useState<Array<{ id: string; name: string; code: string; isCurrent: boolean }>>([]);
  const [selectedYearId, setSelectedYearId] = useState<string>('');

  const [academicTerms, setAcademicTerms] = useState<Array<{ id: string; name: string; code: string; isCurrent: boolean }>>([]);
  const [selectedTermId, setSelectedTermId] = useState<string>('');

  const [campuses, setCampuses] = useState<CampusItem[]>([]);
  const [classes, setClasses] = useState<Array<{ id: string; name: string; code?: string; arms?: Array<{ id: string; name: string }> }>>([]);
  const [subjects, setSubjects] = useState<Array<{ id: string; name: string; code: string }>>([]);
  const [staffMembers, setStaffMembers] = useState<Array<{ id: string; firstName: string; lastName: string; staffNumber?: string }>>([]);

  // Timetable State
  const [bellSchedules, setBellSchedules] = useState<BellScheduleItem[]>([]);
  const [venues, setVenues] = useState<ClassroomVenueItem[]>([]);
  const [schedules, setSchedules] = useState<TimetableScheduleItem[]>([]);
  const [selectedSchedule, setSelectedSchedule] = useState<TimetableScheduleItem | null>(null);

  const [loadingMetadata, setLoadingMetadata] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const roles = user?.roles || [];
  const isAdmin =
    user?.platformRole === 'SUPER_ADMIN' ||
    roles.includes('TENANT_ADMIN') ||
    roles.includes('SCHOOL_ADMIN');

  // Load School Metadata
  useEffect(() => {
    if (!selectedSchoolId) return;

    let isMounted = true;
    async function loadSchoolData() {
      setLoadingMetadata(true);
      setError(null);

      try {
        const [yearsRes, classesRes, subjectsRes, staffRes, campusesRes] = await Promise.all([
          apiFetch(`/api/v1/academics/years?schoolId=${selectedSchoolId}`),
          apiFetch(`/api/v1/academics/classes?schoolId=${selectedSchoolId}&status=ACTIVE`),
          apiFetch(`/api/v1/subjects?schoolId=${selectedSchoolId}&status=ACTIVE&limit=100`),
          apiFetch(`/api/v1/staff?schoolId=${selectedSchoolId}&status=ACTIVE&limit=100`),
          apiFetch(`/api/v1/academics/campuses?schoolId=${selectedSchoolId}`),
        ]);

        if (!isMounted) return;

        // Years
        const yearsList = Array.isArray(yearsRes) ? yearsRes : yearsRes.data || [];
        setAcademicYears(yearsList);
        const curYear = yearsList.find((y: any) => y.isCurrent) || yearsList[0];
        if (curYear) {
          setSelectedYearId(curYear.id);
        }

        // Campuses
        const campList = Array.isArray(campusesRes) ? campusesRes : campusesRes.data || [];
        setCampuses(campList);

        // Classes
        const clsList = Array.isArray(classesRes) ? classesRes : classesRes.data || [];
        setClasses(clsList);

        // Subjects
        const subList = Array.isArray(subjectsRes) ? subjectsRes : subjectsRes.data?.items || subjectsRes.data || [];
        setSubjects(subList);

        // Staff
        const stfList = Array.isArray(staffRes) ? staffRes : staffRes.data?.items || staffRes.data || [];
        setStaffMembers(stfList);
      } catch (err: any) {
        console.error('Failed to load timetable metadata:', err);
        if (isMounted) setError(err.message || 'Error loading academic metadata.');
      } finally {
        if (isMounted) setLoadingMetadata(false);
      }
    }

    loadSchoolData();
    return () => {
      isMounted = false;
    };
  }, [selectedSchoolId]);

  // Load Terms when Academic Year Changes
  useEffect(() => {
    if (!selectedSchoolId || !selectedYearId) return;

    let isMounted = true;
    async function loadTerms() {
      try {
        const termsRes = await apiFetch(
          `/api/v1/academics/terms?schoolId=${selectedSchoolId}&academicYearId=${selectedYearId}`
        );
        const termList = Array.isArray(termsRes) ? termsRes : termsRes.data || [];
        if (!isMounted) return;
        setAcademicTerms(termList);
        const curTerm = termList.find((t: any) => t.isCurrent) || termList[0];
        if (curTerm) {
          setSelectedTermId(curTerm.id);
        }
      } catch (err: any) {
        console.error('Failed to load terms:', err);
      }
    }

    loadTerms();
    return () => {
      isMounted = false;
    };
  }, [selectedSchoolId, selectedYearId]);

  // Load Timetable entities (Bell Schedules, Venues, Schedules)
  const loadTimetableEntities = useCallback(async () => {
    if (!selectedSchoolId) return;

    try {
      const [bellsData, venuesData, schedsData] = await Promise.all([
        timetableApi.getBellSchedules(selectedSchoolId, {
          academicYearId: selectedYearId || undefined,
        }),
        timetableApi.getVenues(selectedSchoolId),
        timetableApi.getSchedules(selectedSchoolId, {
          academicYearId: selectedYearId || undefined,
          academicTermId: selectedTermId || undefined,
        }),
      ]);

      setBellSchedules(bellsData);
      setVenues(venuesData);
      setSchedules(schedsData);

      // Auto-select preferred schedule: prefer PUBLISHED, else first DRAFT
      if (schedsData.length > 0) {
        setSelectedSchedule((prev) => {
          if (prev && schedsData.some((s) => s.id === prev.id)) {
            return schedsData.find((s) => s.id === prev.id) || schedsData[0];
          }
          const pub = schedsData.find((s) => s.status === 'PUBLISHED');
          return pub || schedsData[0];
        });
      } else {
        setSelectedSchedule(null);
      }
    } catch (err: any) {
      console.error('Failed to load timetable entities:', err);
    }
  }, [selectedSchoolId, selectedYearId, selectedTermId]);

  useEffect(() => {
    loadTimetableEntities();
  }, [loadTimetableEntities]);

  return (
    <div style={{ maxWidth: '1440px', margin: '0 auto', padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Top Navigation & Workspace Header */}
      <header
        className="glass-panel"
        style={{
          padding: '1.25rem 1.75rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
          borderRadius: '16px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <button
            onClick={() => router.push('/dashboard')}
            className="btn-secondary"
            style={{ padding: '0.5rem', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '10px' }}
            title="Return to Dashboard"
          >
            <ArrowLeft size={18} />
          </button>

          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <Calendar size={22} color="var(--gold-glow)" />
              <h1 style={{ fontSize: '1.45rem', fontWeight: 800 }}>
                Timetable & <span className="gold-gradient-text">Master Scheduling</span>
              </h1>
              <span
                style={{
                  fontSize: '0.7rem',
                  padding: '2px 8px',
                  borderRadius: '6px',
                  background: 'rgba(217, 119, 6, 0.2)',
                  color: '#FDE68A',
                  border: '1px solid rgba(245, 158, 11, 0.4)',
                  fontWeight: 800,
                }}
              >
                Section 48
              </span>
            </div>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.82rem', marginTop: '2px' }}>
              Constraint-based 40-period curriculum allocation, collision detection & publication lifecycle.
            </p>
          </div>
        </div>

        {/* School & Term Dropdowns */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          {/* School Selector */}
          {availableSchools.length > 1 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', background: 'var(--bg-input)', padding: '0.4rem 0.75rem', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
              <School size={15} color="var(--gold-glow)" />
              <select
                value={selectedSchoolId}
                onChange={(e) => setSelectedSchoolId(e.target.value)}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-primary)', fontSize: '0.85rem', fontWeight: 600, outline: 'none' }}
              >
                {availableSchools.map((s) => (
                  <option key={s.id} value={s.id} style={{ background: '#0A192E', color: '#F8FAFC' }}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Academic Session Selector */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', background: 'var(--bg-input)', padding: '0.4rem 0.75rem', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
            <Calendar size={15} color="var(--teal-accent)" />
            <select
              value={selectedYearId}
              onChange={(e) => setSelectedYearId(e.target.value)}
              style={{ background: 'transparent', border: 'none', color: 'var(--text-primary)', fontSize: '0.85rem', fontWeight: 600, outline: 'none' }}
            >
              {academicYears.map((y) => (
                <option key={y.id} value={y.id} style={{ background: '#0A192E', color: '#F8FAFC' }}>
                  {y.name} {y.isCurrent ? '(Active Session)' : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Academic Term Selector */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', background: 'var(--bg-input)', padding: '0.4rem 0.75rem', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
            <Clock size={15} color="var(--gold-glow)" />
            <select
              value={selectedTermId}
              onChange={(e) => setSelectedTermId(e.target.value)}
              style={{ background: 'transparent', border: 'none', color: 'var(--text-primary)', fontSize: '0.85rem', fontWeight: 600, outline: 'none' }}
            >
              {academicTerms.map((t) => (
                <option key={t.id} value={t.id} style={{ background: '#0A192E', color: '#F8FAFC' }}>
                  {t.name} {t.isCurrent ? '(Current Term)' : ''}
                </option>
              ))}
            </select>
          </div>
        </div>
      </header>

      {/* Tab Navigation Pill Bar */}
      <div
        className="glass-panel"
        style={{
          padding: '0.5rem',
          display: 'flex',
          gap: '0.4rem',
          overflowX: 'auto',
          borderRadius: '12px',
        }}
      >
        <button
          data-testid="tab-grid"
          onClick={() => setActiveTab('GRID')}
          style={{
            padding: '0.55rem 1.15rem',
            borderRadius: '8px',
            border: 'none',
            background: activeTab === 'GRID' ? 'linear-gradient(135deg, var(--gold-primary) 0%, var(--gold-glow) 100%)' : 'transparent',
            color: activeTab === 'GRID' ? '#000' : 'var(--text-secondary)',
            fontWeight: 800,
            fontSize: '0.85rem',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
            whiteSpace: 'nowrap',
          }}
        >
          <LayoutGrid size={16} />
          <span>Timetable Grid</span>
        </button>

        <button
          data-testid="tab-schedules"
          onClick={() => setActiveTab('SCHEDULES')}
          style={{
            padding: '0.55rem 1.15rem',
            borderRadius: '8px',
            border: 'none',
            background: activeTab === 'SCHEDULES' ? 'linear-gradient(135deg, var(--gold-primary) 0%, var(--gold-glow) 100%)' : 'transparent',
            color: activeTab === 'SCHEDULES' ? '#000' : 'var(--text-secondary)',
            fontWeight: 800,
            fontSize: '0.85rem',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
            whiteSpace: 'nowrap',
          }}
        >
          <Calendar size={16} />
          <span>Schedules & Generation</span>
        </button>

        <button
          data-testid="tab-conflicts"
          onClick={() => setActiveTab('CONFLICTS')}
          style={{
            padding: '0.55rem 1.15rem',
            borderRadius: '8px',
            border: 'none',
            background: activeTab === 'CONFLICTS' ? 'linear-gradient(135deg, #EF4444 0%, #DC2626 100%)' : 'transparent',
            color: activeTab === 'CONFLICTS' ? '#FFF' : 'var(--text-secondary)',
            fontWeight: 800,
            fontSize: '0.85rem',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
            whiteSpace: 'nowrap',
          }}
        >
          <AlertTriangle size={16} />
          <span>Conflict Inspector</span>
        </button>

        <button
          data-testid="tab-bells"
          onClick={() => setActiveTab('BELLS')}
          style={{
            padding: '0.55rem 1.15rem',
            borderRadius: '8px',
            border: 'none',
            background: activeTab === 'BELLS' ? 'linear-gradient(135deg, var(--gold-primary) 0%, var(--gold-glow) 100%)' : 'transparent',
            color: activeTab === 'BELLS' ? '#000' : 'var(--text-secondary)',
            fontWeight: 800,
            fontSize: '0.85rem',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
            whiteSpace: 'nowrap',
          }}
        >
          <Clock size={16} />
          <span>Bell Schedules</span>
        </button>

        <button
          data-testid="tab-venues"
          onClick={() => setActiveTab('VENUES')}
          style={{
            padding: '0.55rem 1.15rem',
            borderRadius: '8px',
            border: 'none',
            background: activeTab === 'VENUES' ? 'linear-gradient(135deg, var(--gold-primary) 0%, var(--gold-glow) 100%)' : 'transparent',
            color: activeTab === 'VENUES' ? '#000' : 'var(--text-secondary)',
            fontWeight: 800,
            fontSize: '0.85rem',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
            whiteSpace: 'nowrap',
          }}
        >
          <Building2 size={16} />
          <span>Venues & Rooms</span>
        </button>

        <button
          data-testid="tab-views"
          onClick={() => setActiveTab('VIEWS')}
          style={{
            padding: '0.55rem 1.15rem',
            borderRadius: '8px',
            border: 'none',
            background: activeTab === 'VIEWS' ? 'linear-gradient(135deg, var(--gold-primary) 0%, var(--gold-glow) 100%)' : 'transparent',
            color: activeTab === 'VIEWS' ? '#000' : 'var(--text-secondary)',
            fontWeight: 800,
            fontSize: '0.85rem',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
            whiteSpace: 'nowrap',
          }}
        >
          <Eye size={16} />
          <span>Published Views</span>
        </button>
      </div>

      {/* Main Tab Content */}
      <main>
        {activeTab === 'GRID' && (
          <TimetableGridEditor
            schoolId={selectedSchoolId}
            selectedSchedule={selectedSchedule}
            schedules={schedules}
            bellSchedules={bellSchedules}
            classes={classes}
            subjects={subjects}
            staffMembers={staffMembers}
            venues={venues}
            onScheduleSelect={setSelectedSchedule}
            onRefreshSchedule={loadTimetableEntities}
          />
        )}

        {activeTab === 'SCHEDULES' && (
          <ScheduleLifecycleManager
            schoolId={selectedSchoolId}
            schedules={schedules}
            selectedSchedule={selectedSchedule}
            bellSchedules={bellSchedules}
            venues={venues}
            academicYearId={selectedYearId}
            academicTermId={selectedTermId}
            campusId={campuses[0]?.id}
            isAdmin={isAdmin}
            onSelectSchedule={(s) => {
              setSelectedSchedule(s);
              setActiveTab('GRID');
            }}
            onRefresh={loadTimetableEntities}
          />
        )}

        {activeTab === 'CONFLICTS' && (
          <ConflictInspector
            schoolId={selectedSchoolId}
            selectedSchedule={selectedSchedule}
            onNavigateToGrid={(classId) => {
              setActiveTab('GRID');
            }}
          />
        )}

        {activeTab === 'BELLS' && (
          <BellScheduleManager
            schoolId={selectedSchoolId}
            bellSchedules={bellSchedules}
            academicYearId={selectedYearId}
            campusId={campuses[0]?.id}
            isAdmin={isAdmin}
            onRefresh={loadTimetableEntities}
          />
        )}

        {activeTab === 'VENUES' && (
          <VenueManager
            schoolId={selectedSchoolId}
            venues={venues}
            campuses={campuses}
            isAdmin={isAdmin}
            onRefresh={loadTimetableEntities}
          />
        )}

        {activeTab === 'VIEWS' && (
          <PublishedTimetableView
            schoolId={selectedSchoolId}
            academicTermId={selectedTermId}
            classes={classes}
            staffMembers={staffMembers}
            venues={venues}
          />
        )}
      </main>
    </div>
  );
}
