'use client';

import React, { useState, useEffect, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth, TenantWorkspace } from '@/context/auth-context';
import { apiFetch } from '@/lib/api-client';
import {
  ArrowLeft,
  Plus,
  Scale,
  Sliders,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  RotateCcw,
  Trash2,
  Edit2,
  Check,
  X,
  Layers,
  ChevronRight,
  BookOpen,
  School,
  Lock,
  Unlock,
  Info,
  Percent,
  Award,
} from 'lucide-react';

interface GradeBoundaryItem {
  id?: string;
  minScore: number;
  maxScore: number;
  letterGrade: string;
  gradePoint: number;
  remark: string;
  sequenceOrder?: number;
}

interface GradingScaleItem {
  id: string;
  name: string;
  code: string;
  description?: string | null;
  isDefault: boolean;
  boundaries: GradeBoundaryItem[];
  createdAt: string;
}

interface AssessmentTypeItem {
  id: string;
  name: string;
  code: string;
  category?: string | null;
  description?: string | null;
  isExam: boolean;
  isActive: boolean;
  sequenceOrder: number;
}

interface ResolvedComponent {
  id: string;
  assessmentTypeId: string;
  assessmentTypeCode: string;
  assessmentTypeName: string;
  title: string;
  maxScore: number;
  weight: number;
  sequenceOrder: number;
  classArmId: string | null;
  isArmOverride: boolean;
}

interface AcademicYearOption {
  id: string;
  name: string;
  isCurrent: boolean;
  terms: { id: string; name: string; isCurrent: boolean }[];
}

interface ClassOption {
  id: string;
  name: string;
  arms: { id: string; name: string }[];
}

interface SubjectOption {
  id: string;
  name: string;
  code: string;
}

function GradebookConfigContent() {
  const { user, workspaces, activeWorkspace, isLoading, isAuthenticated } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const querySchoolId = searchParams.get('schoolId');

  // School Selection
  const availableSchools = React.useMemo(() => {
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

  // Active Tab
  const [activeTab, setActiveTab] = useState<'scales' | 'types' | 'components' | 'policy'>('scales');

  // Tab 4: Term Policy Binding
  const [gradingConfigs, setGradingConfigs] = useState<any[]>([]);
  const [policyYearId, setPolicyYearId] = useState<string>('');
  const [policyTermId, setPolicyTermId] = useState<string>('');
  const [policyScaleId, setPolicyScaleId] = useState<string>('');
  const [savingPolicy, setSavingPolicy] = useState<boolean>(false);

  // Feedback states
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [loadingData, setLoadingData] = useState<boolean>(false);

  // Tab 1: Scales & Boundaries
  const [gradingScales, setGradingScales] = useState<GradingScaleItem[]>([]);
  const [isScaleModalOpen, setIsScaleModalOpen] = useState(false);
  const [newScaleName, setNewScaleName] = useState('');
  const [newScaleCode, setNewScaleCode] = useState('');
  const [newScaleDesc, setNewScaleDesc] = useState('');
  const [newScaleIsDefault, setNewScaleIsDefault] = useState(false);
  const [newBoundaries, setNewBoundaries] = useState<GradeBoundaryItem[]>([
    { minScore: 75, maxScore: 100, letterGrade: 'A1', gradePoint: 4.0, remark: 'Excellent' },
    { minScore: 70, maxScore: 75, letterGrade: 'B2', gradePoint: 3.5, remark: 'Very Good' },
    { minScore: 65, maxScore: 70, letterGrade: 'B3', gradePoint: 3.0, remark: 'Good' },
    { minScore: 60, maxScore: 65, letterGrade: 'C4', gradePoint: 2.5, remark: 'Credit' },
    { minScore: 55, maxScore: 60, letterGrade: 'C5', gradePoint: 2.0, remark: 'Credit' },
    { minScore: 50, maxScore: 55, letterGrade: 'C6', gradePoint: 1.5, remark: 'Credit' },
    { minScore: 45, maxScore: 50, letterGrade: 'D7', gradePoint: 1.0, remark: 'Pass' },
    { minScore: 40, maxScore: 45, letterGrade: 'E8', gradePoint: 0.5, remark: 'Pass' },
    { minScore: 0, maxScore: 40, letterGrade: 'F9', gradePoint: 0.0, remark: 'Fail' },
  ]);

  // Tab 2: Assessment Types
  const [assessmentTypes, setAssessmentTypes] = useState<AssessmentTypeItem[]>([]);
  const [isTypeModalOpen, setIsTypeModalOpen] = useState(false);
  const [newTypeName, setNewTypeName] = useState('');
  const [newTypeCode, setNewTypeCode] = useState('');
  const [newTypeCat, setNewTypeCat] = useState('FORMATIVE');
  const [newTypeDesc, setNewTypeDesc] = useState('');
  const [newTypeIsExam, setNewTypeIsExam] = useState(false);

  // Tab 3: Assessment Components & Weighting Matrix
  const [years, setYears] = useState<AcademicYearOption[]>([]);
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [subjects, setSubjects] = useState<SubjectOption[]>([]);

  const [selectedYearId, setSelectedYearId] = useState<string>('');
  const [selectedTermId, setSelectedTermId] = useState<string>('');
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [selectedArmId, setSelectedArmId] = useState<string>('');
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('');

  const [componentsData, setComponentsData] = useState<{
    components: ResolvedComponent[];
    totalWeight: number;
    isValidWeightSum: boolean;
  }>({ components: [], totalWeight: 0, isValidWeightSum: false });

  const [editingComponents, setEditingComponents] = useState<
    Array<{
      id?: string;
      assessmentTypeId: string;
      title: string;
      maxScore: number;
      weight: number;
      sequenceOrder: number;
    }>
  >([]);

  // Initialize selected school
  useEffect(() => {
    if (querySchoolId) {
      setSelectedSchoolId(querySchoolId);
    } else if (availableSchools.length > 0 && !selectedSchoolId) {
      setSelectedSchoolId(availableSchools[0].id);
    }
  }, [querySchoolId, availableSchools, selectedSchoolId]);

  // Load Data on school change or tab change
  const loadData = useCallback(async () => {
    if (!selectedSchoolId) return;
    setLoadingData(true);
    setErrorMessage(null);

    try {
      if (activeTab === 'scales') {
        const res = await apiFetch(`/api/v1/academics/grading-scales?schoolId=${selectedSchoolId}`);
        if (res.success && res.data) {
          setGradingScales(res.data);
        }
      } else if (activeTab === 'types') {
        const res = await apiFetch(`/api/v1/academics/assessment-types?schoolId=${selectedSchoolId}`);
        if (res.success && res.data) {
          setAssessmentTypes(res.data);
        }
      } else if (activeTab === 'components') {
        // Load filter metadata
        const [yearsRes, classesRes, subjectsRes, typesRes] = await Promise.all([
          apiFetch(`/api/v1/academics/years?schoolId=${selectedSchoolId}`),
          apiFetch(`/api/v1/academics/classes?schoolId=${selectedSchoolId}`),
          apiFetch(`/api/v1/subjects?schoolId=${selectedSchoolId}&status=ACTIVE&limit=100`),
          apiFetch(`/api/v1/academics/assessment-types?schoolId=${selectedSchoolId}`),
        ]);

        if (yearsRes.success && Array.isArray(yearsRes.data)) {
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

        if (classesRes.success && Array.isArray(classesRes.data)) {
          setClasses(classesRes.data);
          if (!selectedClassId && classesRes.data.length > 0) {
            setSelectedClassId(classesRes.data[0].id);
          }
        }

        if (subjectsRes.success && subjectsRes.data) {
          const subjectItems: SubjectOption[] = Array.isArray(subjectsRes.data)
            ? subjectsRes.data
            : (subjectsRes.data?.items || []);
          setSubjects(subjectItems);
          if (!selectedSubjectId && subjectItems.length > 0) {
            setSelectedSubjectId(subjectItems[0].id);
          }
        }

        if (typesRes.success && Array.isArray(typesRes.data)) {
          setAssessmentTypes(typesRes.data);
        }
      } else if (activeTab === 'policy') {
        const [yearsRes, scalesRes, configsRes] = await Promise.all([
          apiFetch(`/api/v1/academics/years?schoolId=${selectedSchoolId}`),
          apiFetch(`/api/v1/academics/grading-scales?schoolId=${selectedSchoolId}`),
          apiFetch(`/api/v1/academics/grading-configs?schoolId=${selectedSchoolId}`),
        ]);

        if (yearsRes.success && yearsRes.data) {
          setYears(yearsRes.data);
          if (!policyYearId && yearsRes.data.length > 0) {
            const curYear = yearsRes.data.find((y: any) => y.isCurrent) || yearsRes.data[0];
            setPolicyYearId(curYear.id);
            if (curYear.terms?.length > 0) {
              const curTerm = curYear.terms.find((t: any) => t.isCurrent) || curYear.terms[0];
              setPolicyTermId(curTerm.id);
            }
          }
        }

        if (scalesRes.success && scalesRes.data) {
          setGradingScales(scalesRes.data);
          if (!policyScaleId && scalesRes.data.length > 0) {
            const defScale = scalesRes.data.find((s: any) => s.isDefault) || scalesRes.data[0];
            setPolicyScaleId(defScale.id);
          }
        }

        if (configsRes.success && configsRes.data) {
          setGradingConfigs(configsRes.data);
        }
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to load gradebook configuration data.');
    } finally {
      setLoadingData(false);
    }
  }, [selectedSchoolId, activeTab]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Load components when cohort filter changes
  useEffect(() => {
    async function fetchCohortComponents() {
      if (!selectedSchoolId || !selectedYearId || !selectedTermId || !selectedClassId || !selectedSubjectId) {
        return;
      }
      try {
        let url = `/api/v1/academics/assessment-components?schoolId=${selectedSchoolId}&academicYearId=${selectedYearId}&termId=${selectedTermId}&classId=${selectedClassId}&subjectId=${selectedSubjectId}`;
        if (selectedArmId) {
          url += `&classArmId=${selectedArmId}`;
        }
        const res = await apiFetch(url);
        if (res.success && res.data) {
          setComponentsData(res.data);
          setEditingComponents(
            (res.data.components || []).map((c: ResolvedComponent) => ({
              id: c.id,
              assessmentTypeId: c.assessmentTypeId,
              title: c.title,
              maxScore: c.maxScore,
              weight: c.weight,
              sequenceOrder: c.sequenceOrder,
            }))
          );
        }
      } catch (err: any) {
        // Quietly handle or notify
      }
    }
    if (activeTab === 'components') {
      fetchCohortComponents();
    }
  }, [selectedSchoolId, selectedYearId, selectedTermId, selectedClassId, selectedArmId, selectedSubjectId, activeTab]);

  // Helper: validate boundary partition live
  const calculateBoundaryValidation = (boundaries: GradeBoundaryItem[]) => {
    if (!boundaries || boundaries.length === 0) return { valid: false, error: 'At least one boundary required.' };
    const sorted = [...boundaries].sort((a, b) => b.minScore - a.minScore);
    if (Math.abs(sorted[0].maxScore - 100) > 0.001) {
      return { valid: false, error: `Highest boundary must end at 100.00 (currently ${sorted[0].maxScore})` };
    }
    if (Math.abs(sorted[sorted.length - 1].minScore - 0) > 0.001) {
      return { valid: false, error: `Lowest boundary must start at 0.00 (currently ${sorted[sorted.length - 1].minScore})` };
    }
    for (let i = 0; i < sorted.length - 1; i++) {
      const cur = sorted[i];
      const next = sorted[i + 1];
      if (cur.minScore > next.maxScore) {
        return { valid: false, error: `Gap detected between ${cur.minScore} and ${next.maxScore}` };
      }
      if (cur.minScore < next.maxScore) {
        return { valid: false, error: `Overlap detected between ${cur.minScore} and ${next.maxScore}` };
      }
    }
    return { valid: true, error: null };
  };

  const boundaryCheck = calculateBoundaryValidation(newBoundaries);

  // Handle Save Grading Scale
  const handleCreateScale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!boundaryCheck.valid) {
      setErrorMessage(boundaryCheck.error);
      return;
    }
    try {
      setErrorMessage(null);
      const res = await apiFetch(`/api/v1/academics/grading-scales?schoolId=${selectedSchoolId}`, {
        method: 'POST',
        body: JSON.stringify({
          name: newScaleName,
          code: newScaleCode,
          description: newScaleDesc,
          isDefault: newScaleIsDefault,
          boundaries: newBoundaries,
        }),
      });
      if (res.success) {
        setSuccessMessage('Grading scale and boundaries created successfully.');
        setIsScaleModalOpen(false);
        setNewScaleName('');
        setNewScaleCode('');
        setNewScaleDesc('');
        loadData();
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to create grading scale.');
    }
  };

  // Handle Save Assessment Type
  const handleCreateType = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setErrorMessage(null);
      const res = await apiFetch(`/api/v1/academics/assessment-types?schoolId=${selectedSchoolId}`, {
        method: 'POST',
        body: JSON.stringify({
          name: newTypeName,
          code: newTypeCode,
          category: newTypeCat,
          description: newTypeDesc,
          isExam: newTypeIsExam,
        }),
      });
      if (res.success) {
        setSuccessMessage('Assessment type created successfully.');
        setIsTypeModalOpen(false);
        setNewTypeName('');
        setNewTypeCode('');
        setNewTypeDesc('');
        loadData();
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to create assessment type.');
    }
  };

  // Handle Save Batch Components
  const currentEditingTotal = Number(
    editingComponents.reduce((sum, c) => sum + (Number(c.weight) || 0), 0).toFixed(2)
  );
  // Canonical tolerance check: exactly 100.00 ± 0.01 using integer cents to prevent binary float inaccuracies
  const isWeightValid = (total: number) => Math.abs(Math.round(total * 100) - 10000) <= 1;

  const handleSaveBatchComponents = async () => {
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const res = await apiFetch(`/api/v1/academics/assessment-components/batch?schoolId=${selectedSchoolId}`, {
        method: 'POST',
        body: JSON.stringify({
          academicYearId: selectedYearId,
          termId: selectedTermId,
          classId: selectedClassId,
          classArmId: selectedArmId || null,
          subjectId: selectedSubjectId,
          components: editingComponents,
        }),
      });

      if (res.success) {
        setSuccessMessage('Assessment components and weighting matrix saved successfully.');
        // Re-fetch
        let url = `/api/v1/academics/assessment-components?schoolId=${selectedSchoolId}&academicYearId=${selectedYearId}&termId=${selectedTermId}&classId=${selectedClassId}&subjectId=${selectedSubjectId}`;
        if (selectedArmId) url += `&classArmId=${selectedArmId}`;
        const refetch = await apiFetch(url);
        if (refetch.success && refetch.data) {
          setComponentsData(refetch.data);
        }
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to save assessment components.');
    }
  };

  const handleAddEditingRow = () => {
    if (assessmentTypes.length === 0) {
      setErrorMessage('No assessment types exist yet. Please create assessment types in the Assessment Types Catalog tab first.');
      return;
    }
    setEditingComponents([
      ...editingComponents,
      {
        assessmentTypeId: assessmentTypes[0].id,
        title: assessmentTypes[0].name,
        maxScore: 20,
        weight: 15,
        sequenceOrder: editingComponents.length + 1,
      },
    ]);
  };

  const handleRemoveEditingRow = (index: number) => {
    setEditingComponents(editingComponents.filter((_, i) => i !== index));
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSchoolId || !policyYearId || !policyTermId || !policyScaleId) {
      setErrorMessage('Please select an academic year, term, and grading scale.');
      return;
    }
    setSavingPolicy(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const res = await apiFetch(`/api/v1/academics/grading-configs?schoolId=${selectedSchoolId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          schoolId: selectedSchoolId,
          academicYearId: policyYearId,
          termId: policyTermId,
          gradingScaleId: policyScaleId,
        }),
      });
      if (res.success) {
        setSuccessMessage('Term grading policy saved successfully.');
        const configsRes = await apiFetch(`/api/v1/academics/grading-configs?schoolId=${selectedSchoolId}`);
        if (configsRes.success && configsRes.data) {
          setGradingConfigs(configsRes.data);
        }
      } else {
        setErrorMessage(res.message || 'Failed to save term grading policy.');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'An error occurred while saving term grading policy.');
    } finally {
      setSavingPolicy(false);
    }
  };

  const selectedPolicyYearObj = years.find((y) => y.id === policyYearId);
  const availablePolicyTerms = selectedPolicyYearObj?.terms || [];
  const selectedPolicyScale = gradingScales.find((s) => s.id === policyScaleId);

  // Tab 3 Scope Selectors: safe option derivation preventing undefined .map crashes
  const selectedYearObj = years.find((y) => y.id === selectedYearId);
  const availableTerms = selectedYearObj?.terms || [];
  const selectedClassObj = classes.find((c) => c.id === selectedClassId);
  const availableArms = selectedClassObj?.arms || [];
  const availableSubjects: SubjectOption[] = Array.isArray(subjects) ? subjects : ((subjects as any)?.items || []);


  return (
    <div style={{ maxWidth: '1400px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '2rem' }}>
      {/* Navigation Header */}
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
            <h1 style={{ fontSize: '1.75rem', fontWeight: 800, color: 'var(--text-primary)', letterSpacing: '-0.02em', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              Gradebook Configuration & Validation
              <span style={{ fontSize: '0.75rem', padding: '3px 8px', borderRadius: '6px', background: 'rgba(210, 173, 54, 0.2)', color: '#D2AD36', border: '1px solid rgba(210, 173, 54, 0.4)' }}>
                Step 5E Stage 3
              </span>
            </h1>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginTop: '0.25rem' }}>
              Manage grading scales, boundary intervals, assessment types, and cohort component weighting matrices with real-time 100% validation.
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
          {/* School Picker */}
          {availableSchools.length > 1 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <School size={18} style={{ color: 'var(--teal-primary)' }} />
              <select
                value={selectedSchoolId}
                onChange={(e) => {
                  setSelectedSchoolId(e.target.value);
                  setSelectedYearId('');
                  setSelectedTermId('');
                  setSelectedClassId('');
                  setSelectedArmId('');
                  setSelectedSubjectId('');
                }}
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

          <button
            id="nav-to-workflow-btn"
            onClick={() => router.push(`/dashboard/gradebook-workflow${selectedSchoolId ? `?schoolId=${selectedSchoolId}` : ''}`)}
            className="btn-primary"
            style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.6rem 1.1rem' }}
          >
            <Award size={16} />
            <span>Workflow & Approvals</span>
          </button>
        </div>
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

      {/* Primary Tab Navigation */}
      <div style={{ display: 'flex', gap: '0.5rem', borderBottom: '1px solid rgba(255, 255, 255, 0.1)', paddingBottom: '0.5rem' }}>
        <button
          onClick={() => setActiveTab('scales')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            padding: '0.75rem 1.25rem',
            borderRadius: '8px',
            border: 'none',
            cursor: 'pointer',
            fontWeight: 600,
            fontSize: '0.95rem',
            background: activeTab === 'scales' ? 'rgba(210, 173, 54, 0.2)' : 'transparent',
            color: activeTab === 'scales' ? '#D2AD36' : 'var(--text-secondary)',
            borderBottom: activeTab === 'scales' ? '2px solid #D2AD36' : '2px solid transparent',
          }}
        >
          <Scale size={18} />
          <span>Grading Scales & Boundaries</span>
        </button>

        <button
          onClick={() => setActiveTab('types')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            padding: '0.75rem 1.25rem',
            borderRadius: '8px',
            border: 'none',
            cursor: 'pointer',
            fontWeight: 600,
            fontSize: '0.95rem',
            background: activeTab === 'types' ? 'rgba(3, 151, 113, 0.2)' : 'transparent',
            color: activeTab === 'types' ? '#039771' : 'var(--text-secondary)',
            borderBottom: activeTab === 'types' ? '2px solid #039771' : '2px solid transparent',
          }}
        >
          <Sliders size={18} />
          <span>Assessment Types Catalog</span>
        </button>

        <button
          onClick={() => setActiveTab('components')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            padding: '0.75rem 1.25rem',
            borderRadius: '8px',
            border: 'none',
            cursor: 'pointer',
            fontWeight: 600,
            fontSize: '0.95rem',
            background: activeTab === 'components' ? 'rgba(20, 184, 166, 0.2)' : 'transparent',
            color: activeTab === 'components' ? '#2DD4BF' : 'var(--text-secondary)',
            borderBottom: activeTab === 'components' ? '2px solid #2DD4BF' : '2px solid transparent',
          }}
        >
          <Percent size={18} />
          <span>Component Weighting Matrix</span>
        </button>

        <button
          id="tab-policy-btn"
          onClick={() => setActiveTab('policy')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            padding: '0.75rem 1.25rem',
            borderRadius: '8px',
            border: 'none',
            cursor: 'pointer',
            fontWeight: 600,
            fontSize: '0.95rem',
            background: activeTab === 'policy' ? 'rgba(99, 102, 241, 0.2)' : 'transparent',
            color: activeTab === 'policy' ? '#818CF8' : 'var(--text-secondary)',
            borderBottom: activeTab === 'policy' ? '2px solid #818CF8' : '2px solid transparent',
          }}
        >
          <BookOpen size={18} />
          <span>Term Grading Policy</span>
        </button>
      </div>

      {/* ========================================================================= */}
      {/* TAB 1: GRADING SCALES & BOUNDARIES */}
      {/* ========================================================================= */}
      {activeTab === 'scales' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <h2 style={{ fontSize: '1.25rem', fontWeight: 700 }}>Grading Scales</h2>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                Scales must partition the full interval [0, 100] using half-open intervals with no gaps or overlaps.
              </p>
            </div>
            <button
              id="create-grading-scale-btn"
              onClick={() => setIsScaleModalOpen(true)}
              className="btn-primary"
              style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.65rem 1.25rem' }}
            >
              <Plus size={16} />
              <span>New Grading Scale</span>
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(400px, 1fr))', gap: '1.5rem' }}>
            {gradingScales.map((scale) => (
              <div
                key={scale.id}
                className="glass-panel"
                style={{
                  padding: '1.5rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1rem',
                  border: scale.isDefault ? '1px solid rgba(210, 173, 54, 0.5)' : '1px solid rgba(255, 255, 255, 0.1)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div>
                    <h3 style={{ fontSize: '1.15rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      {scale.name}
                      {scale.isDefault && (
                        <span style={{ fontSize: '0.7rem', padding: '2px 6px', borderRadius: '4px', background: 'rgba(210, 173, 54, 0.2)', color: '#D2AD36' }}>
                          DEFAULT
                        </span>
                      )}
                    </h3>
                    <span style={{ fontSize: '0.8rem', color: 'var(--teal-primary)', fontWeight: 600 }}>
                      Code: {scale.code}
                    </span>
                    {scale.description && (
                      <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '0.25rem' }}>
                        {scale.description}
                      </p>
                    )}
                  </div>
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    {scale.boundaries.length} Tiers
                  </span>
                </div>

                {/* Visual Scale Partition Bar */}
                <div style={{ display: 'flex', height: '14px', borderRadius: '4px', overflow: 'hidden', background: '#1E293B' }}>
                  {scale.boundaries.map((b, idx) => {
                    const widthPercent = b.maxScore - b.minScore;
                    const hue = (idx * 40) % 360;
                    return (
                      <div
                        key={idx}
                        title={`${b.letterGrade}: ${b.minScore} - ${b.maxScore} (${b.remark})`}
                        style={{
                          width: `${widthPercent}%`,
                          backgroundColor: `hsl(${hue}, 70%, 50%)`,
                        }}
                      />
                    );
                  })}
                </div>

                {/* Boundaries Table */}
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', fontSize: '0.85rem', textAlign: 'left', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ color: 'var(--text-secondary)', borderBottom: '1px solid rgba(255, 255, 255, 0.1)' }}>
                        <th style={{ padding: '0.4rem' }}>Grade</th>
                        <th style={{ padding: '0.4rem' }}>Score Range</th>
                        <th style={{ padding: '0.4rem' }}>Point</th>
                        <th style={{ padding: '0.4rem' }}>Remark</th>
                      </tr>
                    </thead>
                    <tbody>
                      {scale.boundaries.map((b, idx) => (
                        <tr key={idx} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.05)' }}>
                          <td style={{ padding: '0.4rem', fontWeight: 700, color: '#D2AD36' }}>{b.letterGrade}</td>
                          <td style={{ padding: '0.4rem' }}>
                            {idx === 0 ? `[${b.minScore}, ${b.maxScore}]` : `[${b.minScore}, ${b.maxScore})`}
                          </td>
                          <td style={{ padding: '0.4rem' }}>{Number(b.gradePoint).toFixed(1)}</td>
                          <td style={{ padding: '0.4rem', color: 'var(--text-secondary)' }}>{b.remark}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: ASSESSMENT TYPES CATALOG */}
      {/* ========================================================================= */}
      {activeTab === 'types' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <h2 style={{ fontSize: '1.25rem', fontWeight: 700 }}>Assessment Types Catalog</h2>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                Standard evaluation categories (e.g. CA1, CA2, Terminal Exam, Practical) available for curriculum weighting.
              </p>
            </div>
            <button
              id="create-assessment-type-btn"
              onClick={() => setIsTypeModalOpen(true)}
              className="btn-primary"
              style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.65rem 1.25rem' }}
            >
              <Plus size={16} />
              <span>New Assessment Type</span>
            </button>
          </div>

          <div className="glass-panel" style={{ padding: '1rem', overflowX: 'auto' }}>
            <table style={{ width: '100%', fontSize: '0.9rem', textAlign: 'left', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ color: 'var(--text-secondary)', borderBottom: '1px solid rgba(255, 255, 255, 0.1)' }}>
                  <th style={{ padding: '0.75rem' }}>Code</th>
                  <th style={{ padding: '0.75rem' }}>Name</th>
                  <th style={{ padding: '0.75rem' }}>Category</th>
                  <th style={{ padding: '0.75rem' }}>Classification</th>
                  <th style={{ padding: '0.75rem' }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {assessmentTypes.map((t) => (
                  <tr key={t.id} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.05)' }}>
                    <td style={{ padding: '0.75rem', fontWeight: 700, color: 'var(--teal-primary)' }}>{t.code}</td>
                    <td style={{ padding: '0.75rem', fontWeight: 600 }}>{t.name}</td>
                    <td style={{ padding: '0.75rem', color: 'var(--text-secondary)' }}>{t.category || 'General'}</td>
                    <td style={{ padding: '0.75rem' }}>
                      {t.isExam ? (
                        <span style={{ fontSize: '0.75rem', padding: '2px 8px', borderRadius: '4px', background: 'rgba(239, 68, 68, 0.2)', color: '#FCA5A5' }}>
                          Terminal Exam
                        </span>
                      ) : (
                        <span style={{ fontSize: '0.75rem', padding: '2px 8px', borderRadius: '4px', background: 'rgba(3, 151, 113, 0.2)', color: '#5EEAD4' }}>
                          Continuous Assessment
                        </span>
                      )}
                    </td>
                    <td style={{ padding: '0.75rem' }}>
                      <span style={{ fontSize: '0.75rem', padding: '2px 8px', borderRadius: '4px', background: t.isActive ? 'rgba(3, 151, 113, 0.2)' : 'rgba(148, 163, 184, 0.2)', color: t.isActive ? '#5EEAD4' : '#94A3B8' }}>
                        {t.isActive ? 'ACTIVE' : 'INACTIVE'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: ASSESSMENT COMPONENTS & WEIGHTING MATRIX */}
      {/* ========================================================================= */}
      {activeTab === 'components' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          <div>
            <h2 style={{ fontSize: '1.25rem', fontWeight: 700 }}>Cohort Assessment Weighting Matrix</h2>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              Applicable components must total exactly 100% (within ±0.01 tolerance). Arm-specific components override class-wide components of the same type without double-counting.
            </p>
          </div>

          {/* Scope Selectors */}
          <div className="glass-panel" style={{ padding: '1.25rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                Academic Year
              </label>
              <select
                value={selectedYearId}
                onChange={(e) => {
                  setSelectedYearId(e.target.value);
                  const y = years.find((item) => item.id === e.target.value);
                  if (y && y.terms?.length > 0) setSelectedTermId(y.terms[0].id);
                }}
                className="select-field"
                style={{ width: '100%', background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.1)', padding: '0.5rem', borderRadius: '6px' }}
              >
                {years.map((y) => (
                  <option key={y.id} value={y.id}>
                    {y.name} {y.isCurrent ? '(Current)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                Academic Term
              </label>
              <select
                value={selectedTermId}
                onChange={(e) => setSelectedTermId(e.target.value)}
                className="select-field"
                style={{ width: '100%', background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.1)', padding: '0.5rem', borderRadius: '6px' }}
              >
                {availableTerms.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                Class Grade Level
              </label>
              <select
                value={selectedClassId}
                onChange={(e) => {
                  setSelectedClassId(e.target.value);
                  setSelectedArmId('');
                }}
                className="select-field"
                style={{ width: '100%', background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.1)', padding: '0.5rem', borderRadius: '6px' }}
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                Class Arm (Optional Override)
              </label>
              <select
                value={selectedArmId}
                onChange={(e) => setSelectedArmId(e.target.value)}
                className="select-field"
                style={{ width: '100%', background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.1)', padding: '0.5rem', borderRadius: '6px' }}
              >
                <option value="">Class-Wide Default (No Arm Override)</option>
                {availableArms.map((a) => (
                  <option key={a.id} value={a.id}>
                    Arm: {a.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                Subject
              </label>
              <select
                value={selectedSubjectId}
                onChange={(e) => setSelectedSubjectId(e.target.value)}
                className="select-field"
                style={{ width: '100%', background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.1)', padding: '0.5rem', borderRadius: '6px' }}
              >
                {availableSubjects.map((s: SubjectOption) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Aggregate Weight Progress Indicator */}
          <div className="glass-panel" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.9rem', fontWeight: 600 }}>Aggregate Component Weight:</span>
              <span
                style={{
                  fontSize: '1.1rem',
                  fontWeight: 800,
                  color: isWeightValid(currentEditingTotal) ? '#039771' : '#EF4444',
                }}
              >
                {currentEditingTotal.toFixed(2)}% / 100.00%
              </span>
            </div>

            <div style={{ height: '10px', borderRadius: '5px', background: '#1E293B', overflow: 'hidden' }}>
              <div
                style={{
                  height: '100%',
                  width: `${Math.min(currentEditingTotal, 100)}%`,
                  background: isWeightValid(currentEditingTotal) ? '#039771' : currentEditingTotal > 100 ? '#EF4444' : '#D2AD36',
                  transition: 'all 0.3s ease',
                }}
              />
            </div>

            {!isWeightValid(currentEditingTotal) && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#FCA5A5', fontSize: '0.85rem' }}>
                <AlertTriangle size={16} />
                <span>
                  {currentEditingTotal < 100
                    ? `Under-allocated: Add ${(100 - currentEditingTotal).toFixed(2)}% to reach 100% total weight.`
                    : `Over-allocated: Remove ${(currentEditingTotal - 100).toFixed(2)}% to satisfy 100% mandate.`}
                </span>
              </div>
            )}
          </div>

          {/* Component Rows Table */}
          <div className="glass-panel" style={{ padding: '1rem', overflowX: 'auto' }}>
            <table style={{ width: '100%', fontSize: '0.9rem', textAlign: 'left', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ color: 'var(--text-secondary)', borderBottom: '1px solid rgba(255, 255, 255, 0.1)' }}>
                  <th style={{ padding: '0.75rem' }}>Assessment Type</th>
                  <th style={{ padding: '0.75rem' }}>Component Title</th>
                  <th style={{ padding: '0.75rem' }}>Max Score</th>
                  <th style={{ padding: '0.75rem' }}>Weight (%)</th>
                  <th style={{ padding: '0.75rem' }}>Order</th>
                  <th style={{ padding: '0.75rem' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {editingComponents.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
                      No assessment components configured for this cohort yet. Click &quot;Add Component&quot; below to configure weighting.
                    </td>
                  </tr>
                ) : (
                  editingComponents.map((comp, idx) => (
                  <tr key={idx} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.05)' }}>
                    <td style={{ padding: '0.75rem' }}>
                      <select
                        value={comp.assessmentTypeId}
                        onChange={(e) => {
                          const updated = [...editingComponents];
                          updated[idx].assessmentTypeId = e.target.value;
                          const t = assessmentTypes.find((item) => item.id === e.target.value);
                          if (t) updated[idx].title = t.name;
                          setEditingComponents(updated);
                        }}
                        style={{ background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.1)', padding: '0.4rem', borderRadius: '4px' }}
                      >
                        {assessmentTypes.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name} ({t.code})
                          </option>
                        ))}
                      </select>
                    </td>
                    <td style={{ padding: '0.75rem' }}>
                      <input
                        type="text"
                        value={comp.title}
                        onChange={(e) => {
                          const updated = [...editingComponents];
                          updated[idx].title = e.target.value;
                          setEditingComponents(updated);
                        }}
                        style={{ background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.1)', padding: '0.4rem', borderRadius: '4px', width: '180px' }}
                      />
                    </td>
                    <td style={{ padding: '0.75rem' }}>
                      <input
                        type="number"
                        min="1"
                        max="1000"
                        value={comp.maxScore}
                        onChange={(e) => {
                          const updated = [...editingComponents];
                          updated[idx].maxScore = Number(e.target.value);
                          setEditingComponents(updated);
                        }}
                        style={{ background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.1)', padding: '0.4rem', borderRadius: '4px', width: '80px' }}
                      />
                    </td>
                    <td style={{ padding: '0.75rem' }}>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        max="100"
                        value={comp.weight}
                        onChange={(e) => {
                          const updated = [...editingComponents];
                          updated[idx].weight = Number(e.target.value);
                          setEditingComponents(updated);
                        }}
                        style={{ background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.1)', padding: '0.4rem', borderRadius: '4px', width: '90px' }}
                      />
                    </td>
                    <td style={{ padding: '0.75rem' }}>
                      <input
                        type="number"
                        min="1"
                        value={comp.sequenceOrder}
                        onChange={(e) => {
                          const updated = [...editingComponents];
                          updated[idx].sequenceOrder = Number(e.target.value);
                          setEditingComponents(updated);
                        }}
                        style={{ background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.1)', padding: '0.4rem', borderRadius: '4px', width: '60px' }}
                      />
                    </td>
                    <td style={{ padding: '0.75rem' }}>
                      <button
                        onClick={() => handleRemoveEditingRow(idx)}
                        style={{ background: 'none', border: 'none', color: '#FCA5A5', cursor: 'pointer' }}
                        title="Remove Component"
                      >
                        <Trash2 size={16} />
                      </button>
                    </td>
                  </tr>
                )))}
              </tbody>
            </table>

            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '1rem', flexWrap: 'wrap', gap: '1rem' }}>
              <button
                onClick={handleAddEditingRow}
                className="btn-secondary"
                style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.5rem 1rem' }}
              >
                <Plus size={16} />
                <span>Add Component</span>
              </button>

              <button
                id="save-components-batch-btn"
                onClick={handleSaveBatchComponents}
                disabled={!isWeightValid(currentEditingTotal)}
                className="btn-primary"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  padding: '0.65rem 1.5rem',
                  opacity: !isWeightValid(currentEditingTotal) ? 0.5 : 1,
                  cursor: !isWeightValid(currentEditingTotal) ? 'not-allowed' : 'pointer',
                }}
              >
                <Check size={16} />
                <span>Save & Validate Weighting</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 4: TERM GRADING POLICY */}
      {/* ========================================================================= */}
      {activeTab === 'policy' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          <div>
            <h2 style={{ fontSize: '1.25rem', fontWeight: 700 }}>Term Grading Policy</h2>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              Assign an authoritative grading scale to each academic year and term. The results calculation engine uses this policy to compute letter grades, remarks, and GPA points for all student gradebook records.
            </p>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '1.5rem' }}>
            {/* Configure Form Card */}
            <div className="glass-panel" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <h3 style={{ fontSize: '1.1rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <BookOpen size={18} style={{ color: '#818CF8' }} />
                <span>Bind Term Grading Scale</span>
              </h3>

              <form onSubmit={handleSavePolicy} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                    Academic Year
                  </label>
                  <select
                    id="policy-year-select"
                    value={policyYearId}
                    onChange={(e) => {
                      const newYearId = e.target.value;
                      setPolicyYearId(newYearId);
                      const yr = years.find((y) => y.id === newYearId);
                      if (yr && yr.terms.length > 0) {
                        setPolicyTermId(yr.terms[0].id);
                      } else {
                        setPolicyTermId('');
                      }
                    }}
                    style={{ width: '100%', background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.2)', padding: '0.6rem', borderRadius: '6px' }}
                  >
                    {years.map((y) => (
                      <option key={y.id} value={y.id}>
                        {y.name} {y.isCurrent ? '(Current Year)' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                    Academic Term
                  </label>
                  <select
                    id="policy-term-select"
                    value={policyTermId}
                    onChange={(e) => setPolicyTermId(e.target.value)}
                    style={{ width: '100%', background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.2)', padding: '0.6rem', borderRadius: '6px' }}
                  >
                    {availablePolicyTerms.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} {t.isCurrent ? '(Current Term)' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                    Authoritative Grading Scale
                  </label>
                  <select
                    id="policy-scale-select"
                    value={policyScaleId}
                    onChange={(e) => setPolicyScaleId(e.target.value)}
                    style={{ width: '100%', background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.2)', padding: '0.6rem', borderRadius: '6px' }}
                  >
                    {gradingScales.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.code}) {s.isDefault ? '— [Default Scale]' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                {selectedPolicyScale && (
                  <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '8px', padding: '0.85rem' }}>
                    <div style={{ fontSize: '0.8rem', fontWeight: 600, color: '#D2AD36', marginBottom: '0.5rem' }}>
                      Scale Preview: {selectedPolicyScale.name} ({selectedPolicyScale.boundaries?.length || 0} boundaries)
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                      {selectedPolicyScale.boundaries?.map((b, idx) => (
                        <span
                          key={idx}
                          style={{
                            fontSize: '0.75rem',
                            padding: '0.2rem 0.5rem',
                            borderRadius: '4px',
                            background: 'rgba(210, 173, 54, 0.1)',
                            border: '1px solid rgba(210, 173, 54, 0.25)',
                            color: '#F9FAFB',
                          }}
                        >
                          <strong>{b.letterGrade}</strong>: {b.minScore}–{b.maxScore}% ({b.gradePoint} pts)
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <button
                  id="save-term-policy-btn"
                  type="submit"
                  disabled={savingPolicy}
                  className="btn-primary"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.5rem',
                    padding: '0.75rem 1.25rem',
                    marginTop: '0.5rem',
                  }}
                >
                  <Check size={16} />
                  <span>{savingPolicy ? 'Saving Policy...' : 'Save Term Grading Policy'}</span>
                </button>
              </form>
            </div>

            {/* Active Bindings List Card */}
            <div className="glass-panel" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <h3 style={{ fontSize: '1.1rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Award size={18} style={{ color: '#D2AD36' }} />
                <span>Active Term Policy Bindings</span>
              </h3>

              {gradingConfigs.length === 0 ? (
                <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
                  No term grading policies bound yet. When a term has no explicit binding, the school default grading scale is automatically utilized.
                </div>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', fontSize: '0.85rem', textAlign: 'left', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ color: 'var(--text-secondary)', borderBottom: '1px solid rgba(255, 255, 255, 0.1)' }}>
                        <th style={{ padding: '0.65rem' }}>Academic Year</th>
                        <th style={{ padding: '0.65rem' }}>Term</th>
                        <th style={{ padding: '0.65rem' }}>Grading Scale</th>
                        <th style={{ padding: '0.65rem' }}>Boundaries</th>
                        <th style={{ padding: '0.65rem' }}>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {gradingConfigs.map((cfg) => (
                        <tr key={cfg.id} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.05)' }}>
                          <td style={{ padding: '0.65rem', fontWeight: 600 }}>{cfg.academicYear?.name}</td>
                          <td style={{ padding: '0.65rem' }}>{cfg.term?.name}</td>
                          <td style={{ padding: '0.65rem', color: '#D2AD36' }}>
                            {cfg.gradingScale?.name} ({cfg.gradingScale?.code})
                          </td>
                          <td style={{ padding: '0.65rem' }}>
                            {cfg.gradingScale?.boundaries?.length || 0} tiers
                          </td>
                          <td style={{ padding: '0.65rem' }}>
                            <span style={{
                              padding: '0.2rem 0.6rem',
                              borderRadius: '9999px',
                              fontSize: '0.75rem',
                              fontWeight: 600,
                              background: 'rgba(3, 151, 113, 0.2)',
                              color: '#5EEAD4',
                              border: '1px solid rgba(3, 151, 113, 0.4)',
                            }}>
                              Active
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal: New Grading Scale */}
      {isScaleModalOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: '1rem' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '650px', maxHeight: '90vh', overflowY: 'auto', padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ fontSize: '1.25rem', fontWeight: 700 }}>Create New Grading Scale</h2>
              <button onClick={() => setIsScaleModalOpen(false)} style={{ background: 'none', border: 'none', color: 'white', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleCreateScale} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: '0.35rem' }}>Scale Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Standard WAEC 9-Tier"
                  value={newScaleName}
                  onChange={(e) => setNewScaleName(e.target.value)}
                  style={{ width: '100%', background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.2)', padding: '0.5rem', borderRadius: '6px' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: '0.35rem' }}>Unique Code</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. WAEC_SENIOR"
                  value={newScaleCode}
                  onChange={(e) => setNewScaleCode(e.target.value)}
                  style={{ width: '100%', background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.2)', padding: '0.5rem', borderRadius: '6px' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: '0.35rem' }}>Description</label>
                <textarea
                  rows={2}
                  placeholder="Official grading benchmark description"
                  value={newScaleDesc}
                  onChange={(e) => setNewScaleDesc(e.target.value)}
                  style={{ width: '100%', background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.2)', padding: '0.5rem', borderRadius: '6px' }}
                />
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <input
                  type="checkbox"
                  id="default-scale-checkbox"
                  checked={newScaleIsDefault}
                  onChange={(e) => setNewScaleIsDefault(e.target.checked)}
                />
                <label htmlFor="default-scale-checkbox" style={{ fontSize: '0.85rem' }}>Set as School Default Scale</label>
              </div>

              {/* Boundary live validation alert */}
              <div style={{
                background: boundaryCheck.valid ? 'rgba(3, 151, 113, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                border: `1px solid ${boundaryCheck.valid ? '#039771' : '#EF4444'}`,
                padding: '0.75rem',
                borderRadius: '6px',
                fontSize: '0.85rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                color: boundaryCheck.valid ? '#5EEAD4' : '#FCA5A5',
              }}>
                {boundaryCheck.valid ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
                <span>{boundaryCheck.valid ? 'Valid partition: [0, 100] completely covered without gaps.' : boundaryCheck.error}</span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '1rem', marginTop: '1rem' }}>
                <button type="button" onClick={() => setIsScaleModalOpen(false)} className="btn-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={!boundaryCheck.valid} className="btn-primary">
                  Save Grading Scale
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: New Assessment Type */}
      {isTypeModalOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: '1rem' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '500px', padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ fontSize: '1.25rem', fontWeight: 700 }}>New Assessment Type</h2>
              <button onClick={() => setIsTypeModalOpen(false)} style={{ background: 'none', border: 'none', color: 'white', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleCreateType} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: '0.35rem' }}>Type Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Midterm Test"
                  value={newTypeName}
                  onChange={(e) => setNewTypeName(e.target.value)}
                  style={{ width: '100%', background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.2)', padding: '0.5rem', borderRadius: '6px' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: '0.35rem' }}>Code (Short Acronym)</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. MIDTERM"
                  value={newTypeCode}
                  onChange={(e) => setNewTypeCode(e.target.value)}
                  style={{ width: '100%', background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.2)', padding: '0.5rem', borderRadius: '6px' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: '0.35rem' }}>Category</label>
                <select
                  value={newTypeCat}
                  onChange={(e) => setNewTypeCat(e.target.value)}
                  style={{ width: '100%', background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.2)', padding: '0.5rem', borderRadius: '6px' }}
                >
                  <option value="FORMATIVE">Formative Evaluation</option>
                  <option value="SUMMATIVE">Summative Evaluation</option>
                  <option value="PRACTICAL">Practical / Laboratory</option>
                </select>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <input
                  type="checkbox"
                  id="is-exam-checkbox"
                  checked={newTypeIsExam}
                  onChange={(e) => setNewTypeIsExam(e.target.checked)}
                />
                <label htmlFor="is-exam-checkbox" style={{ fontSize: '0.85rem' }}>Mark as Terminal Examination</label>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '1rem', marginTop: '1rem' }}>
                <button type="button" onClick={() => setIsTypeModalOpen(false)} className="btn-secondary">
                  Cancel
                </button>
                <button type="submit" className="btn-primary">
                  Create Type
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function GradebookConfigPage() {
  return (
    <Suspense fallback={<div style={{ padding: '2rem', textAlign: 'center' }}>Loading Gradebook Configuration...</div>}>
      <GradebookConfigContent />
    </Suspense>
  );
}
