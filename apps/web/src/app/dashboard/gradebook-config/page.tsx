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
  RefreshCw,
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

interface StarterTemplate {
  key: string;
  label: string;
  name: string;
  code: string;
  description: string;
  boundaries: GradeBoundaryItem[];
}

export const STARTER_TEMPLATES: Record<string, StarterTemplate> = {
  academic5: {
    key: 'academic5',
    label: '5-Tier Academic (A–F)',
    name: '5-Tier Academic Scale',
    code: 'ACAD_5TIER',
    description: 'Standard 5-tier A-F grading scale',
    boundaries: [
      { minScore: 80, maxScore: 100, letterGrade: 'A', gradePoint: 4.0, remark: 'Excellent' },
      { minScore: 70, maxScore: 80, letterGrade: 'B', gradePoint: 3.0, remark: 'Very Good' },
      { minScore: 60, maxScore: 70, letterGrade: 'C', gradePoint: 2.0, remark: 'Credit' },
      { minScore: 50, maxScore: 60, letterGrade: 'D', gradePoint: 1.0, remark: 'Pass' },
      { minScore: 0, maxScore: 50, letterGrade: 'F', gradePoint: 0.0, remark: 'Fail' },
    ],
  },
  primary4: {
    key: 'primary4',
    label: '4-Tier Primary Scale',
    name: '4-Tier Primary Scale',
    code: 'PRIM_4TIER',
    description: 'Descriptive 4-tier grading for primary cohorts',
    boundaries: [
      { minScore: 85, maxScore: 100, letterGrade: 'Distinction', gradePoint: 4.0, remark: 'Distinction' },
      { minScore: 70, maxScore: 85, letterGrade: 'Merit', gradePoint: 3.0, remark: 'Merit' },
      { minScore: 50, maxScore: 70, letterGrade: 'Pass', gradePoint: 2.0, remark: 'Pass' },
      { minScore: 0, maxScore: 50, letterGrade: 'Developing', gradePoint: 1.0, remark: 'Developing' },
    ],
  },
  waec9: {
    key: 'waec9',
    label: 'WAEC 9-Tier (A1–F9)',
    name: 'WAEC Standard 9-Tier',
    code: 'WAEC_9TIER',
    description: 'West African Senior School Certificate 9-tier scale',
    boundaries: [
      { minScore: 75, maxScore: 100, letterGrade: 'A1', gradePoint: 4.0, remark: 'Excellent' },
      { minScore: 70, maxScore: 75, letterGrade: 'B2', gradePoint: 3.5, remark: 'Very Good' },
      { minScore: 65, maxScore: 70, letterGrade: 'B3', gradePoint: 3.0, remark: 'Good' },
      { minScore: 60, maxScore: 65, letterGrade: 'C4', gradePoint: 2.5, remark: 'Credit' },
      { minScore: 55, maxScore: 60, letterGrade: 'C5', gradePoint: 2.0, remark: 'Credit' },
      { minScore: 50, maxScore: 55, letterGrade: 'C6', gradePoint: 1.5, remark: 'Credit' },
      { minScore: 45, maxScore: 50, letterGrade: 'D7', gradePoint: 1.0, remark: 'Pass' },
      { minScore: 40, maxScore: 45, letterGrade: 'E8', gradePoint: 0.5, remark: 'Pass' },
      { minScore: 0, maxScore: 40, letterGrade: 'F9', gradePoint: 0.0, remark: 'Fail' },
    ],
  },
  custom2: {
    key: 'custom2',
    label: '2-Tier Pass/Fail',
    name: 'Pass / Fail 2-Tier Scale',
    code: 'PASS_FAIL',
    description: 'Binary pass or fail evaluation scale',
    boundaries: [
      { minScore: 50, maxScore: 100, letterGrade: 'Pass', gradePoint: 1.0, remark: 'Pass' },
      { minScore: 0, maxScore: 50, letterGrade: 'Fail', gradePoint: 0.0, remark: 'Fail' },
    ],
  },
};

export interface BoundaryValidationResult {
  valid: boolean;
  error: string | null;
  sorted: GradeBoundaryItem[];
  affectedIndex?: number;
}

export function validateBoundaryPartition(boundaries: GradeBoundaryItem[]): BoundaryValidationResult {
  if (!boundaries || boundaries.length === 0) {
    return { valid: false, error: 'At least one grade boundary tier is required.', sorted: [] };
  }

  // 1. Validate fields on each tier
  const seenLetters = new Set<string>();
  for (let i = 0; i < boundaries.length; i++) {
    const b = boundaries[i];
    const letter = (b.letterGrade || '').trim().toUpperCase();

    if (!letter) {
      return { valid: false, error: `Tier #${i + 1}: Grade label is required.`, sorted: [], affectedIndex: i };
    }

    if (seenLetters.has(letter)) {
      return { valid: false, error: `Duplicate grade label '${letter}' detected. Each grade label must be unique.`, sorted: [], affectedIndex: i };
    }
    seenLetters.add(letter);

    const min = Number(b.minScore);
    const max = Number(b.maxScore);

    if (b.minScore === undefined || b.minScore === null || isNaN(min) || b.maxScore === undefined || b.maxScore === null || isNaN(max)) {
      return { valid: false, error: `Tier '${letter}': Score boundaries must be valid numbers.`, sorted: [], affectedIndex: i };
    }

    if (min < 0 || max > 100) {
      return { valid: false, error: `Tier '${letter}': Bounds [${min}, ${max}] must be within [0, 100].`, sorted: [], affectedIndex: i };
    }

    if (min >= max) {
      return { valid: false, error: `Tier '${letter}': Minimum score (${min}) must be strictly less than maximum score (${max}).`, sorted: [], affectedIndex: i };
    }

    const gp = Number(b.gradePoint);
    if (isNaN(gp) || gp < 0) {
      return { valid: false, error: `Tier '${letter}': Grade point must be a non-negative number.`, sorted: [], affectedIndex: i };
    }

    if (!b.remark || !b.remark.trim()) {
      return { valid: false, error: `Tier '${letter}': Remark is required.`, sorted: [], affectedIndex: i };
    }
  }

  // 2. Sort descending by minScore
  const sorted = [...boundaries].sort((a, b) => Number(b.minScore) - Number(a.minScore));

  // 3. Highest boundary must end at exactly 100.00
  const top = sorted[0];
  if (Math.abs(Number(top.maxScore) - 100) > 0.001) {
    return { valid: false, error: `Highest tier '${top.letterGrade}' must have max score equal to 100.00 (currently ${top.maxScore}).`, sorted };
  }

  // 4. Lowest boundary must start at exactly 0.00
  const bottom = sorted[sorted.length - 1];
  if (Math.abs(Number(bottom.minScore) - 0) > 0.001) {
    return { valid: false, error: `Lowest tier '${bottom.letterGrade}' must have min score equal to 0.00 (currently ${bottom.minScore}).`, sorted };
  }

  // 5. Contiguity check [min, max) with inclusive top [min, 100.00]
  for (let i = 0; i < sorted.length - 1; i++) {
    const cur = sorted[i];
    const next = sorted[i + 1];

    const curMin = Number(cur.minScore);
    const nextMax = Number(next.maxScore);
    const diff = Number((curMin - nextMax).toFixed(4));

    if (diff > 0.001) {
      return {
        valid: false,
        error: `Gap of ${diff.toFixed(2)}% detected between '${next.letterGrade}' (max: ${nextMax}) and '${cur.letterGrade}' (min: ${curMin}). Range [${nextMax}, ${curMin}] is unassigned.`,
        sorted,
      };
    }

    if (diff < -0.001) {
      return {
        valid: false,
        error: `Overlap of ${Math.abs(diff).toFixed(2)}% detected between '${next.letterGrade}' (max: ${nextMax}) and '${cur.letterGrade}' (min: ${curMin}).`,
        sorted,
      };
    }
  }

  return { valid: true, error: null, sorted };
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
  const [activeTab, setActiveTab] = useState<'scales' | 'types' | 'components' | 'policy' | 'branding'>('scales');

  // Tab 4: Term Policy Binding
  const [gradingConfigs, setGradingConfigs] = useState<any[]>([]);
  const [policyYearId, setPolicyYearId] = useState<string>('');
  const [policyTermId, setPolicyTermId] = useState<string>('');
  const [policyScaleId, setPolicyScaleId] = useState<string>('');
  const [savingPolicy, setSavingPolicy] = useState<boolean>(false);

  // Tab 5: School Branding & Report Card Settings
  const [brandingLogoUrl, setBrandingLogoUrl] = useState<string>('');
  const [brandingPrimaryColor, setBrandingPrimaryColor] = useState<string>('#0A192E');
  const [brandingSecondaryColor, setBrandingSecondaryColor] = useState<string>('#D2AD36');
  const [brandingAccentColor, setBrandingAccentColor] = useState<string>('#039771');
  const [brandingMotto, setBrandingMotto] = useState<string>('');
  const [brandingAddress, setBrandingAddress] = useState<string>('');
  const [brandingCity, setBrandingCity] = useState<string>('');
  const [brandingState, setBrandingState] = useState<string>('');
  const [brandingPhone, setBrandingPhone] = useState<string>('');
  const [brandingEmail, setBrandingEmail] = useState<string>('');
  const [brandingWebsite, setBrandingWebsite] = useState<string>('');
  const [brandingHeaderLayout, setBrandingHeaderLayout] = useState<string>('STANDARD');
  const [brandingWatermark, setBrandingWatermark] = useState<boolean>(true);
  const [brandingShowRank, setBrandingShowRank] = useState<boolean>(true);
  const [brandingShowAttendance, setBrandingShowAttendance] = useState<boolean>(true);
  const [brandingShowGradeScale, setBrandingShowGradeScale] = useState<boolean>(true);
  const [savingBranding, setSavingBranding] = useState<boolean>(false);

  // Feedback states
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [loadingData, setLoadingData] = useState<boolean>(false);

  // Tab 1: Scales & Boundaries (Editable Dynamic Tier State)
  const [gradingScales, setGradingScales] = useState<GradingScaleItem[]>([]);
  const [isScaleModalOpen, setIsScaleModalOpen] = useState(false);
  const [newScaleName, setNewScaleName] = useState('');
  const [newScaleCode, setNewScaleCode] = useState('');
  const [newScaleDesc, setNewScaleDesc] = useState('');
  const [newScaleIsDefault, setNewScaleIsDefault] = useState(false);
  const [newBoundaries, setNewBoundaries] = useState<GradeBoundaryItem[]>(() =>
    STARTER_TEMPLATES.academic5.boundaries.map((b) => ({ ...b }))
  );
  const [modalServerErrorMessage, setModalServerErrorMessage] = useState<string | null>(null);

  // Tab 2: Assessment Types
  const [assessmentTypes, setAssessmentTypes] = useState<AssessmentTypeItem[]>([]);
  const [isTypeModalOpen, setIsTypeModalOpen] = useState(false);
  const [newTypeName, setNewTypeName] = useState('');
  const [newTypeCode, setNewTypeCode] = useState('');
  const [newTypeCat, setNewTypeCat] = useState('CONTINUOUS_ASSESSMENT');
  const [newTypeCustomCat, setNewTypeCustomCat] = useState('');
  const [newTypeDesc, setNewTypeDesc] = useState('');

  // Edit Type Modal
  const [editingType, setEditingType] = useState<AssessmentTypeItem | null>(null);
  const [editTypeName, setEditTypeName] = useState('');
  const [editTypeCat, setEditTypeCat] = useState('CONTINUOUS_ASSESSMENT');
  const [editTypeCustomCat, setEditTypeCustomCat] = useState('');
  const [editTypeDesc, setEditTypeDesc] = useState('');
  const [editTypeIsActive, setEditTypeIsActive] = useState(true);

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
  const [isEditingMatrix, setIsEditingMatrix] = useState<boolean>(true);
  const [isSavingComponents, setIsSavingComponents] = useState<boolean>(false);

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
          apiFetch(`/api/v1/academics/classes?schoolId=${selectedSchoolId}&status=ACTIVE`),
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
      } else if (activeTab === 'branding') {
        const res = await apiFetch(`/api/v1/academics/school-branding?schoolId=${selectedSchoolId}`);
        if (res.success && res.data) {
          const b = res.data;
          setBrandingLogoUrl(b.logoUrl || '');
          setBrandingPrimaryColor(b.primaryColor || '#0A192E');
          setBrandingSecondaryColor(b.secondaryColor || '#D2AD36');
          setBrandingAccentColor(b.accentColor || '#039771');
          setBrandingMotto(b.motto || '');
          setBrandingAddress(b.address || '');
          setBrandingCity(b.city || '');
          setBrandingState(b.state || '');
          setBrandingPhone(b.phone || '');
          setBrandingEmail(b.email || '');
          setBrandingWebsite(b.website || '');
          setBrandingHeaderLayout(b.reportHeaderLayout || 'STANDARD');
          setBrandingWatermark(b.watermarkEnabled !== false);
          setBrandingShowRank(b.showRank !== false);
          setBrandingShowAttendance(b.showAttendance !== false);
          setBrandingShowGradeScale(b.showGradeScale !== false);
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
          const loaded = (res.data.components || []).map((c: ResolvedComponent) => ({
            id: c.id,
            assessmentTypeId: c.assessmentTypeId,
            title: c.title,
            maxScore: Number(c.maxScore),
            weight: Number(c.weight),
            sequenceOrder: Number(c.sequenceOrder),
          }));
          setEditingComponents(loaded);
          setIsEditingMatrix(loaded.length === 0);
        }
      } catch (err: any) {
        // Quietly handle or notify
      }
    }
    if (activeTab === 'components') {
      fetchCohortComponents();
    }
  }, [selectedSchoolId, selectedYearId, selectedTermId, selectedClassId, selectedArmId, selectedSubjectId, activeTab]);

  // Helper: validate boundary partition live using canonical rules
  const boundaryCheck = validateBoundaryPartition(newBoundaries);

  const applyTemplate = (key: string) => {
    const tmpl = STARTER_TEMPLATES[key];
    if (!tmpl) return;
    setNewBoundaries(tmpl.boundaries.map((b) => ({ ...b })));
    if (!newScaleName) setNewScaleName(tmpl.name);
    if (!newScaleCode) setNewScaleCode(tmpl.code);
    if (!newScaleDesc) setNewScaleDesc(tmpl.description);
    setModalServerErrorMessage(null);
  };

  const handleAddTier = () => {
    // Add an incomplete row that visibly requires user input and marks configuration invalid until completed
    setNewBoundaries([
      ...newBoundaries,
      {
        minScore: 0,
        maxScore: 0,
        letterGrade: '',
        gradePoint: 0,
        remark: '',
      },
    ]);
  };

  const handleRemoveTier = (index: number) => {
    if (newBoundaries.length <= 1) return;
    setNewBoundaries(newBoundaries.filter((_, i) => i !== index));
  };

  const handleTierChange = (index: number, field: keyof GradeBoundaryItem, val: any) => {
    const updated = [...newBoundaries];
    updated[index] = { ...updated[index], [field]: val };
    setNewBoundaries(updated);
  };

  // Handle Save Grading Scale
  const handleCreateScale = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalServerErrorMessage(null);
    if (!boundaryCheck.valid) {
      setErrorMessage(boundaryCheck.error);
      return;
    }
    try {
      setErrorMessage(null);
      // Sort boundaries descending to ensure canonical sequence
      const payloadBoundaries = boundaryCheck.sorted.map((b, idx) => ({
        minScore: Number(b.minScore),
        maxScore: Number(b.maxScore),
        letterGrade: b.letterGrade.trim(),
        gradePoint: Number(b.gradePoint),
        remark: b.remark.trim(),
        sequenceOrder: idx + 1,
      }));

      const res = await apiFetch(`/api/v1/academics/grading-scales?schoolId=${selectedSchoolId}`, {
        method: 'POST',
        body: JSON.stringify({
          name: newScaleName,
          code: newScaleCode,
          description: newScaleDesc,
          isDefault: newScaleIsDefault,
          boundaries: payloadBoundaries,
        }),
      });
      if (res.success) {
        setSuccessMessage('Grading scale and boundaries created successfully.');
        setIsScaleModalOpen(false);
        setNewScaleName('');
        setNewScaleCode('');
        setNewScaleDesc('');
        setNewScaleIsDefault(false);
        setNewBoundaries(STARTER_TEMPLATES.academic5.boundaries.map((b) => ({ ...b })));
        setModalServerErrorMessage(null);
        loadData();
      }
    } catch (err: any) {
      // Retain the administrator's draft and show server error clearly in the modal
      setModalServerErrorMessage(err.message || 'Failed to create grading scale.');
    }
  };

  // Handle Save Assessment Type
  const handleCreateType = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setErrorMessage(null);
      const categoryToSave = newTypeCat === 'CUSTOM' ? newTypeCustomCat.trim() : newTypeCat;
      const res = await apiFetch(`/api/v1/academics/assessment-types?schoolId=${selectedSchoolId}`, {
        method: 'POST',
        body: JSON.stringify({
          name: newTypeName,
          code: newTypeCode,
          category: categoryToSave || null,
          description: newTypeDesc || null,
        }),
      });
      if (res.success) {
        setSuccessMessage('Assessment type created successfully.');
        setIsTypeModalOpen(false);
        setNewTypeName('');
        setNewTypeCode('');
        setNewTypeCat('CONTINUOUS_ASSESSMENT');
        setNewTypeCustomCat('');
        setNewTypeDesc('');
        loadData();
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to create assessment type.');
    }
  };

  const openEditType = (type: AssessmentTypeItem) => {
    setEditingType(type);
    setEditTypeName(type.name);
    setEditTypeDesc(type.description || '');
    setEditTypeIsActive(type.isActive);
    if (!type.category) {
      setEditTypeCat('CONTINUOUS_ASSESSMENT');
      setEditTypeCustomCat('');
    } else if (type.category === 'CONTINUOUS_ASSESSMENT' || type.category === 'PAPER_EXAMINATION' || type.category === 'PRACTICAL') {
      setEditTypeCat(type.category);
      setEditTypeCustomCat('');
    } else {
      setEditTypeCat('CUSTOM');
      setEditTypeCustomCat(type.category);
    }
  };

  const handleUpdateType = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingType) return;
    try {
      setErrorMessage(null);
      const categoryToSave = editTypeCat === 'CUSTOM' ? editTypeCustomCat.trim() : editTypeCat;
      const res = await apiFetch(`/api/v1/academics/assessment-types/${editingType.id}?schoolId=${selectedSchoolId}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: editTypeName,
          category: categoryToSave || null,
          description: editTypeDesc || null,
          isActive: editTypeIsActive,
        }),
      });
      if (res.success) {
        setSuccessMessage('Assessment type updated successfully.');
        setEditingType(null);
        loadData();
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to update assessment type.');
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
    setIsSavingComponents(true);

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
          const saved = (refetch.data.components || []).map((c: ResolvedComponent) => ({
            id: c.id,
            assessmentTypeId: c.assessmentTypeId,
            title: c.title,
            maxScore: Number(c.maxScore),
            weight: Number(c.weight),
            sequenceOrder: Number(c.sequenceOrder),
          }));
          setEditingComponents(saved);
          setIsEditingMatrix(false);
        }
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to save assessment components.');
    } finally {
      setIsSavingComponents(false);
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

  const handleSaveBranding = async () => {
    if (!selectedSchoolId) return;
    setSavingBranding(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const res = await apiFetch(`/api/v1/academics/school-branding?schoolId=${selectedSchoolId}`, {
        method: 'PUT',
        body: JSON.stringify({
          logoUrl: brandingLogoUrl.trim() || null,
          primaryColor: brandingPrimaryColor,
          secondaryColor: brandingSecondaryColor,
          accentColor: brandingAccentColor,
          motto: brandingMotto.trim() || null,
          address: brandingAddress.trim() || null,
          city: brandingCity.trim() || null,
          state: brandingState.trim() || null,
          phone: brandingPhone.trim() || null,
          email: brandingEmail.trim() || null,
          website: brandingWebsite.trim() || null,
          reportHeaderLayout: brandingHeaderLayout,
          watermarkEnabled: brandingWatermark,
          showRank: brandingShowRank,
          showAttendance: brandingShowAttendance,
          showGradeScale: brandingShowGradeScale,
        }),
      });
      if (res.success) {
        setSuccessMessage('School branding and report card settings saved successfully.');
      } else {
        setErrorMessage(res.message || 'Failed to save school branding.');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'An error occurred while saving school branding.');
    } finally {
      setSavingBranding(false);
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
                  setIsScaleModalOpen(false);
                  setModalServerErrorMessage(null);
                  setNewBoundaries(STARTER_TEMPLATES.academic5.boundaries.map((b) => ({ ...b })));
                  setNewScaleName('');
                  setNewScaleCode('');
                  setNewScaleDesc('');
                  setNewScaleIsDefault(false);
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

        <button
          id="tab-branding-btn"
          onClick={() => setActiveTab('branding')}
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
            background: activeTab === 'branding' ? 'rgba(217, 119, 6, 0.2)' : 'transparent',
            color: activeTab === 'branding' ? '#F59E0B' : 'var(--text-secondary)',
            borderBottom: activeTab === 'branding' ? '2px solid #F59E0B' : '2px solid transparent',
          }}
        >
          <Award size={18} />
          <span>School Branding & Report Cards</span>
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
                  <th style={{ padding: '0.75rem' }}>Assessment Category</th>
                  <th style={{ padding: '0.75rem' }}>Status</th>
                  <th style={{ padding: '0.75rem' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {assessmentTypes.map((t) => (
                  <tr key={t.id} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.05)' }}>
                    <td style={{ padding: '0.75rem', fontWeight: 700, color: 'var(--teal-primary)' }}>{t.code}</td>
                    <td style={{ padding: '0.75rem', fontWeight: 600 }}>{t.name}</td>
                    <td style={{ padding: '0.75rem' }}>
                      {t.category === 'CONTINUOUS_ASSESSMENT' ? (
                        <span style={{ fontSize: '0.75rem', padding: '2px 8px', borderRadius: '4px', background: 'rgba(16, 185, 129, 0.2)', color: '#34D399', border: '1px solid rgba(52, 211, 153, 0.35)' }}>
                          Continuous Assessment
                        </span>
                      ) : t.category === 'PAPER_EXAMINATION' ? (
                        <span style={{ fontSize: '0.75rem', padding: '2px 8px', borderRadius: '4px', background: 'rgba(239, 68, 68, 0.2)', color: '#F87171', border: '1px solid rgba(248, 113, 113, 0.35)' }}>
                          Paper Examination
                        </span>
                      ) : t.category ? (
                        <span style={{ fontSize: '0.75rem', padding: '2px 8px', borderRadius: '4px', background: 'rgba(168, 85, 247, 0.2)', color: '#C084FC', border: '1px solid rgba(192, 132, 252, 0.35)' }}>
                          {t.category}
                        </span>
                      ) : (
                        <span style={{ fontSize: '0.75rem', padding: '2px 8px', borderRadius: '4px', background: 'rgba(148, 163, 184, 0.15)', color: '#94A3B8', border: '1px solid rgba(148, 163, 184, 0.35)' }}>
                          Unclassified
                        </span>
                      )}
                    </td>
                    <td style={{ padding: '0.75rem' }}>
                      <span style={{ fontSize: '0.75rem', padding: '2px 8px', borderRadius: '4px', background: t.isActive ? 'rgba(3, 151, 113, 0.2)' : 'rgba(148, 163, 184, 0.2)', color: t.isActive ? '#5EEAD4' : '#94A3B8' }}>
                        {t.isActive ? 'ACTIVE' : 'INACTIVE'}
                      </span>
                    </td>
                    <td style={{ padding: '0.75rem' }}>
                      <button
                        id={`btn-edit-type-${t.id}`}
                        onClick={() => openEditType(t)}
                        style={{
                          background: 'rgba(255, 255, 255, 0.08)',
                          border: '1px solid rgba(255, 255, 255, 0.15)',
                          color: '#F8FAFC',
                          borderRadius: '4px',
                          padding: '3px 10px',
                          fontSize: '0.75rem',
                          cursor: 'pointer',
                        }}
                      >
                        Edit
                      </button>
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
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <span style={{ fontSize: '0.9rem', fontWeight: 600 }}>Aggregate Component Weight:</span>
                {!isEditingMatrix && componentsData.components.length > 0 && componentsData.isValidWeightSum ? (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      padding: '0.2rem 0.65rem',
                      borderRadius: '999px',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      background: 'rgba(3, 151, 113, 0.16)',
                      color: '#34D399',
                      border: '1px solid rgba(52, 211, 153, 0.35)',
                    }}
                  >
                    <CheckCircle2 size={13} />
                    <span>Saved &amp; Validated</span>
                  </span>
                ) : (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      padding: '0.2rem 0.65rem',
                      borderRadius: '999px',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      background: 'rgba(245, 158, 11, 0.14)',
                      color: '#FBBF24',
                      border: '1px solid rgba(251, 191, 36, 0.3)',
                    }}
                  >
                    <Edit2 size={12} />
                    <span>{componentsData.components.length > 0 ? 'Editing Saved Matrix' : 'Draft'}</span>
                  </span>
                )}
              </div>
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
          <div className="glass-panel" style={{ padding: '1.25rem', overflowX: 'auto' }}>
            {!isEditingMatrix && componentsData.components.length > 0 ? (
              <>
                <table style={{ width: '100%', fontSize: '0.9rem', textAlign: 'left', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ color: 'var(--text-secondary)', borderBottom: '1px solid rgba(255, 255, 255, 0.1)' }}>
                      <th style={{ padding: '0.75rem' }}>Order</th>
                      <th style={{ padding: '0.75rem' }}>Assessment Type</th>
                      <th style={{ padding: '0.75rem' }}>Component Title</th>
                      <th style={{ padding: '0.75rem' }}>Max Score</th>
                      <th style={{ padding: '0.75rem' }}>Weight (%)</th>
                      <th style={{ padding: '0.75rem' }}>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {componentsData.components.map((comp) => (
                      <tr key={comp.id} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.05)' }}>
                        <td style={{ padding: '0.85rem 0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
                          #{comp.sequenceOrder}
                        </td>
                        <td style={{ padding: '0.85rem 0.75rem' }}>
                          <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{comp.assessmentTypeName}</span>{' '}
                          <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                            ({comp.assessmentTypeCode})
                          </span>
                        </td>
                        <td style={{ padding: '0.85rem 0.75rem', color: 'var(--text-primary)' }}>{comp.title}</td>
                        <td style={{ padding: '0.85rem 0.75rem', fontFamily: 'monospace', fontWeight: 600 }}>
                          {Number(comp.maxScore)}
                        </td>
                        <td style={{ padding: '0.85rem 0.75rem', fontFamily: 'monospace', fontWeight: 700, color: '#34D399' }}>
                          {Number(comp.weight).toFixed(0)}%
                        </td>
                        <td style={{ padding: '0.85rem 0.75rem' }}>
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.3rem',
                              fontSize: '0.75rem',
                              fontWeight: 600,
                              color: '#34D399',
                            }}
                          >
                            <CheckCircle2 size={14} />
                            <span>Active</span>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '1.15rem', flexWrap: 'wrap', gap: '1rem' }}>
                  <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                    This cohort weighting matrix is saved and active for grade entry.
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsEditingMatrix(true)}
                    className="btn-secondary"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', padding: '0.55rem 1.15rem' }}
                  >
                    <Edit2 size={15} />
                    <span>Edit Weighting</span>
                  </button>
                </div>
              </>
            ) : (
              <>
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
                                {t.name} ({t.code}) - {t.category === 'CONTINUOUS_ASSESSMENT' ? 'CA' : t.category === 'PAPER_EXAMINATION' ? 'Paper Exam' : t.category || 'Unclassified'}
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
                            value={comp.maxScore ? Number(comp.maxScore) : ''}
                            onChange={(e) => {
                              const updated = [...editingComponents];
                              updated[idx].maxScore = Number(e.target.value) || 0;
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
                            value={comp.weight ? Number(comp.weight) : ''}
                            onChange={(e) => {
                              const updated = [...editingComponents];
                              updated[idx].weight = Number(e.target.value) || 0;
                              setEditingComponents(updated);
                            }}
                            style={{ background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.1)', padding: '0.4rem', borderRadius: '4px', width: '90px' }}
                          />
                        </td>
                        <td style={{ padding: '0.75rem' }}>
                          <input
                            type="number"
                            min="1"
                            value={comp.sequenceOrder ? Number(comp.sequenceOrder) : ''}
                            onChange={(e) => {
                              const updated = [...editingComponents];
                              updated[idx].sequenceOrder = Number(e.target.value) || 1;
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
                  <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                    <button
                      onClick={handleAddEditingRow}
                      className="btn-secondary"
                      style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.5rem 1rem' }}
                    >
                      <Plus size={16} />
                      <span>Add Component</span>
                    </button>
                    {componentsData.components.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingComponents(
                            componentsData.components.map((c) => ({
                              id: c.id,
                              assessmentTypeId: c.assessmentTypeId,
                              title: c.title,
                              maxScore: Number(c.maxScore),
                              weight: Number(c.weight),
                              sequenceOrder: Number(c.sequenceOrder),
                            }))
                          );
                          setIsEditingMatrix(false);
                        }}
                        className="btn-secondary"
                        style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.5rem 1rem' }}
                      >
                        <X size={15} />
                        <span>Cancel</span>
                      </button>
                    )}
                  </div>

                  <button
                    id="save-components-batch-btn"
                    onClick={handleSaveBatchComponents}
                    disabled={!isWeightValid(currentEditingTotal) || isSavingComponents}
                    className="btn-primary"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.5rem',
                      padding: '0.65rem 1.5rem',
                      opacity: !isWeightValid(currentEditingTotal) || isSavingComponents ? 0.5 : 1,
                      cursor: !isWeightValid(currentEditingTotal) || isSavingComponents ? 'not-allowed' : 'pointer',
                    }}
                  >
                    <Check size={16} />
                    <span>{isSavingComponents ? 'Saving...' : 'Save & Validate Weighting'}</span>
                  </button>
                </div>
              </>
            )}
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

      {/* ========================================================================= */}
      {/* TAB 5: SCHOOL BRANDING & REPORT CARD SETTINGS */}
      {/* ========================================================================= */}
      {activeTab === 'branding' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
            <div>
              <h2 style={{ fontSize: '1.25rem', fontWeight: 700 }}>School Branding & Report Card Settings</h2>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                Configure school logo, institutional colors, contact information, layout style, and report card presentation toggles.
              </p>
            </div>
            <div style={{ display: 'flex', gap: '0.75rem' }}>
              <Link
                href={`/dashboard/report-cards?schoolId=${selectedSchoolId}`}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  padding: '0.6rem 1.25rem',
                  borderRadius: '6px',
                  backgroundColor: 'rgba(217, 119, 6, 0.2)',
                  color: '#F59E0B',
                  border: '1px solid rgba(217, 119, 6, 0.4)',
                  fontSize: '0.875rem',
                  fontWeight: 600,
                  textDecoration: 'none',
                }}
              >
                <BookOpen size={16} />
                <span>Open Report Cards Portal</span>
              </Link>
              <button
                id="btn-save-branding"
                onClick={handleSaveBranding}
                disabled={savingBranding}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  padding: '0.6rem 1.25rem',
                  borderRadius: '6px',
                  backgroundColor: '#D2AD36',
                  color: '#0A192E',
                  fontWeight: 700,
                  fontSize: '0.875rem',
                  border: 'none',
                  cursor: savingBranding ? 'not-allowed' : 'pointer',
                }}
              >
                {savingBranding ? (
                  <>
                    <RefreshCw size={16} className="animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <Check size={16} />
                    <span>Save Branding</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.5rem' }}>
            {/* Left: Form Fields */}
            <div className="glass-panel" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <h3 style={{ fontSize: '1rem', fontWeight: 600, borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: '0.5rem', margin: 0 }}>
                Visual Identity & Institutional Colors
              </h3>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                  School Logo URL (Image URL or Data URI)
                </label>
                <input
                  id="input-branding-logo"
                  type="text"
                  placeholder="https://example.com/logo.png"
                  value={brandingLogoUrl}
                  onChange={(e) => setBrandingLogoUrl(e.target.value)}
                  style={{ width: '100%', background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.2)', padding: '0.55rem', borderRadius: '6px', fontSize: '0.85rem' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                    Primary Color (Navy / Main)
                  </label>
                  <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                    <input
                      type="color"
                      value={brandingPrimaryColor}
                      onChange={(e) => setBrandingPrimaryColor(e.target.value)}
                      style={{ width: '38px', height: '38px', borderRadius: '6px', border: 'none', cursor: 'pointer', background: 'transparent' }}
                    />
                    <input
                      id="input-primary-color"
                      type="text"
                      value={brandingPrimaryColor}
                      onChange={(e) => setBrandingPrimaryColor(e.target.value)}
                      style={{ flex: 1, background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.2)', padding: '0.55rem', borderRadius: '6px', fontSize: '0.85rem' }}
                    />
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                    Secondary Color (Gold / Accent)
                  </label>
                  <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                    <input
                      type="color"
                      value={brandingSecondaryColor}
                      onChange={(e) => setBrandingSecondaryColor(e.target.value)}
                      style={{ width: '38px', height: '38px', borderRadius: '6px', border: 'none', cursor: 'pointer', background: 'transparent' }}
                    />
                    <input
                      id="input-secondary-color"
                      type="text"
                      value={brandingSecondaryColor}
                      onChange={(e) => setBrandingSecondaryColor(e.target.value)}
                      style={{ flex: 1, background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.2)', padding: '0.55rem', borderRadius: '6px', fontSize: '0.85rem' }}
                    />
                  </div>
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                  School Motto
                </label>
                <input
                  id="input-branding-motto"
                  type="text"
                  placeholder="e.g. Excellence, Discipline & Integrity"
                  value={brandingMotto}
                  onChange={(e) => setBrandingMotto(e.target.value)}
                  style={{ width: '100%', background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.2)', padding: '0.55rem', borderRadius: '6px', fontSize: '0.85rem' }}
                />
              </div>

              <h3 style={{ fontSize: '1rem', fontWeight: 600, borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: '0.5rem', margin: '0.5rem 0 0 0' }}>
                Institutional Contact Details
              </h3>

              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '1rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                    Address
                  </label>
                  <input
                    id="input-branding-address"
                    type="text"
                    placeholder="123 Education Boulevard"
                    value={brandingAddress}
                    onChange={(e) => setBrandingAddress(e.target.value)}
                    style={{ width: '100%', background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.2)', padding: '0.55rem', borderRadius: '6px', fontSize: '0.85rem' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                    City
                  </label>
                  <input
                    id="input-branding-city"
                    type="text"
                    placeholder="Lagos"
                    value={brandingCity}
                    onChange={(e) => setBrandingCity(e.target.value)}
                    style={{ width: '100%', background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.2)', padding: '0.55rem', borderRadius: '6px', fontSize: '0.85rem' }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                    Telephone
                  </label>
                  <input
                    id="input-branding-phone"
                    type="text"
                    placeholder="+234 800 000 0000"
                    value={brandingPhone}
                    onChange={(e) => setBrandingPhone(e.target.value)}
                    style={{ width: '100%', background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.2)', padding: '0.55rem', borderRadius: '6px', fontSize: '0.85rem' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                    Official Email
                  </label>
                  <input
                    id="input-branding-email"
                    type="text"
                    placeholder="info@school.edu.ng"
                    value={brandingEmail}
                    onChange={(e) => setBrandingEmail(e.target.value)}
                    style={{ width: '100%', background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.2)', padding: '0.55rem', borderRadius: '6px', fontSize: '0.85rem' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                    Website
                  </label>
                  <input
                    id="input-branding-website"
                    type="text"
                    placeholder="www.school.edu.ng"
                    value={brandingWebsite}
                    onChange={(e) => setBrandingWebsite(e.target.value)}
                    style={{ width: '100%', background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.2)', padding: '0.55rem', borderRadius: '6px', fontSize: '0.85rem' }}
                  />
                </div>
              </div>

              <h3 style={{ fontSize: '1rem', fontWeight: 600, borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: '0.5rem', margin: '0.5rem 0 0 0' }}>
                Report Card Presentation Toggles
              </h3>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={brandingShowRank}
                    onChange={(e) => setBrandingShowRank(e.target.checked)}
                  />
                  <span>Display Class & Arm Positions</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={brandingShowAttendance}
                    onChange={(e) => setBrandingShowAttendance(e.target.checked)}
                  />
                  <span>Display Attendance Summary</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={brandingShowGradeScale}
                    onChange={(e) => setBrandingShowGradeScale(e.target.checked)}
                  />
                  <span>Display Grading Scale Legend</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={brandingWatermark}
                    onChange={(e) => setBrandingWatermark(e.target.checked)}
                  />
                  <span>Display Preview Watermark on Drafts</span>
                </label>
              </div>
            </div>

            {/* Right: Live Interactive Preview */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div
                style={{
                  backgroundColor: '#FFFFFF',
                  color: '#0A192E',
                  padding: '1.5rem',
                  borderRadius: '0.75rem',
                  border: '1px solid #E2E8F0',
                  boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)',
                }}
              >
                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', marginBottom: '1rem', letterSpacing: '0.05em' }}>
                  Live Report Card Header Preview
                </div>

                <div
                  style={{
                    borderBottom: `3px solid ${brandingPrimaryColor}`,
                    paddingBottom: '1rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '1rem',
                  }}
                >
                  <div
                    style={{
                      width: '64px',
                      height: '64px',
                      borderRadius: '0.375rem',
                      backgroundColor: brandingPrimaryColor,
                      color: '#FFFFFF',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 700,
                      fontSize: '1.25rem',
                      overflow: 'hidden',
                      flexShrink: 0,
                    }}
                  >
                    {brandingLogoUrl ? (
                      <img src={brandingLogoUrl} alt="Logo" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                    ) : (
                      'SCH'
                    )}
                  </div>

                  <div style={{ flex: 1, textAlign: 'center' }}>
                    <h3 style={{ fontSize: '1.2rem', fontWeight: 800, color: brandingPrimaryColor, margin: '0 0 0.2rem 0', textTransform: 'uppercase' }}>
                      {availableSchools.find((s) => s.id === selectedSchoolId)?.name || 'DEMO HIGH SCHOOL'}
                    </h3>
                    <p style={{ fontSize: '0.75rem', fontStyle: 'italic', fontWeight: 600, color: brandingSecondaryColor, margin: '0 0 0.25rem 0' }}>
                      &ldquo;{brandingMotto || 'Excellence in Learning & Character'}&rdquo;
                    </p>
                    <p style={{ fontSize: '0.65rem', color: '#64748B', margin: 0 }}>
                      {[brandingAddress, brandingCity, brandingPhone].filter(Boolean).join(' • ') || '123 Education Boulevard • Tel: +234 800 000 0000'}
                    </p>
                  </div>

                  <div
                    style={{
                      width: '60px',
                      height: '60px',
                      border: `1px solid ${brandingSecondaryColor}`,
                      borderRadius: '0.25rem',
                      backgroundColor: '#F8FAFC',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '0.65rem',
                      color: '#94A3B8',
                      textAlign: 'center',
                      flexShrink: 0,
                    }}
                  >
                    PHOTO
                  </div>
                </div>

                <div
                  style={{
                    marginTop: '0.75rem',
                    backgroundColor: brandingPrimaryColor,
                    color: '#FFFFFF',
                    padding: '0.35rem 0.75rem',
                    borderRadius: '0.25rem',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    display: 'flex',
                    justifyContent: 'space-between',
                  }}
                >
                  <span>OFFICIAL STUDENT REPORT CARD</span>
                  <span style={{ color: brandingSecondaryColor }}>SESSION 2026/2027</span>
                </div>
              </div>

              <div className="glass-panel" style={{ padding: '1.25rem' }}>
                <h4 style={{ fontSize: '0.85rem', fontWeight: 600, color: '#D2AD36', margin: '0 0 0.5rem 0' }}>
                  Branding Integrity & Tenant Isolation
                </h4>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.5 }}>
                  Every school manages its own independent visual identity. Brand colors, logos, and contact information are strictly isolated per school and will never bleed across institutions.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: New Grading Scale (School-Configurable Dynamic Tier Editor) */}
      {isScaleModalOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: '1rem' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '850px', maxHeight: '92vh', overflowY: 'auto', padding: '1.75rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <h2 style={{ fontSize: '1.25rem', fontWeight: 700 }}>Create New Grading Scale</h2>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.82rem', marginTop: '0.2rem' }}>
                  Define a school-specific grading scale with custom tiers, score cutoffs, and grade points covering [0, 100]%.
                </p>
              </div>
              <button
                onClick={() => {
                  setIsScaleModalOpen(false);
                  setModalServerErrorMessage(null);
                }}
                style={{ background: 'none', border: 'none', color: 'white', cursor: 'pointer', padding: '0.25rem' }}
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleCreateScale} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              {/* Basic Scale Metadata */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: '0.35rem' }}>Scale Name</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Standard Primary Scale"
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
                    placeholder="e.g. PRIM_4TIER"
                    value={newScaleCode}
                    onChange={(e) => setNewScaleCode(e.target.value)}
                    style={{ width: '100%', background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.2)', padding: '0.5rem', borderRadius: '6px' }}
                  />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: '0.35rem' }}>Description</label>
                <textarea
                  rows={2}
                  placeholder="Official grading benchmark description for this scale"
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
                <label htmlFor="default-scale-checkbox" style={{ fontSize: '0.85rem', cursor: 'pointer' }}>
                  Set as School Default Scale (used as fallback when no term policy is bound)
                </label>
              </div>

              {/* Optional Starter Templates */}
              <div style={{ background: 'rgba(255, 255, 255, 0.03)', padding: '0.75rem', borderRadius: '6px', border: '1px solid rgba(255, 255, 255, 0.07)' }}>
                <label style={{ display: 'block', fontSize: '0.82rem', marginBottom: '0.4rem', color: 'var(--text-secondary)' }}>
                  Optional Starter Templates (Click to pre-fill, then customize all tiers freely):
                </label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                  {Object.entries(STARTER_TEMPLATES).map(([key, tmpl]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => applyTemplate(key)}
                      className="btn-secondary"
                      style={{ fontSize: '0.78rem', padding: '0.35rem 0.75rem', borderRadius: '4px' }}
                    >
                      {tmpl.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Visual Partition Preview Bar */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                  <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>Visual Score Partition Preview (0–100%)</span>
                  <span style={{ fontSize: '0.78rem', color: boundaryCheck.valid ? '#5EEAD4' : '#FCA5A5' }}>
                    {boundaryCheck.valid ? `${boundaryCheck.sorted.length} Tiers Partitioned` : 'Partition Incomplete / Invalid'}
                  </span>
                </div>
                <div style={{
                  display: 'flex',
                  height: '20px',
                  borderRadius: '4px',
                  overflow: 'hidden',
                  background: '#1E293B',
                  border: `1px solid ${boundaryCheck.valid ? 'rgba(3, 151, 113, 0.4)' : 'rgba(239, 68, 68, 0.4)'}`,
                }}>
                  {boundaryCheck.valid ? (
                    boundaryCheck.sorted.map((b, idx) => {
                      const width = Number(b.maxScore) - Number(b.minScore);
                      const hue = (idx * 55 + 160) % 360;
                      return (
                        <div
                          key={idx}
                          title={`${b.letterGrade}: ${b.minScore}–${b.maxScore}% (${b.remark}, ${b.gradePoint} pts)`}
                          style={{
                            width: `${width}%`,
                            backgroundColor: `hsl(${hue}, 65%, 45%)`,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            color: '#FFFFFF',
                            fontSize: '0.72rem',
                            fontWeight: 700,
                            textShadow: '0 1px 2px rgba(0,0,0,0.8)',
                            overflow: 'hidden',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {width >= 7 ? b.letterGrade : ''}
                        </div>
                      );
                    })
                  ) : (
                    <div style={{ width: '100%', height: '100%', background: 'rgba(239, 68, 68, 0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.75rem', color: '#FCA5A5' }}>
                      Partition invalid or incomplete
                    </div>
                  )}
                </div>
              </div>

              {/* Boundary Live Validation Alert */}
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
                <span>
                  {boundaryCheck.valid
                    ? 'Valid partition: Interval [0, 100] is completely covered under half-open convention [min, max) with inclusive top boundary.'
                    : boundaryCheck.error}
                </span>
              </div>

              {/* Server-Side Error Alert (Preserves draft) */}
              {modalServerErrorMessage && (
                <div style={{
                  background: 'rgba(239, 68, 68, 0.2)',
                  border: '1px solid #EF4444',
                  padding: '0.75rem',
                  borderRadius: '6px',
                  fontSize: '0.85rem',
                  color: '#FCA5A5',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                }}>
                  <AlertCircle size={16} />
                  <span>{modalServerErrorMessage}</span>
                </div>
              )}

              {/* Dynamic Tiers Table */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                  <label style={{ fontSize: '0.9rem', fontWeight: 600 }}>Grade Tiers & Cutoffs ({newBoundaries.length})</label>
                  <button
                    id="add-tier-row-btn"
                    type="button"
                    onClick={handleAddTier}
                    className="btn-secondary"
                    style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.8rem', padding: '0.35rem 0.75rem' }}
                  >
                    <Plus size={14} />
                    <span>Add Tier</span>
                  </button>
                </div>

                <div style={{ overflowX: 'auto', border: '1px solid rgba(255, 255, 255, 0.1)', borderRadius: '6px' }}>
                  <table style={{ width: '100%', minWidth: '550px', fontSize: '0.85rem', textAlign: 'left', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ background: 'rgba(255, 255, 255, 0.04)', color: 'var(--text-secondary)', borderBottom: '1px solid rgba(255, 255, 255, 0.1)' }}>
                        <th style={{ padding: '0.5rem' }}>Grade Label</th>
                        <th style={{ padding: '0.5rem' }}>Min % (Incl.)</th>
                        <th style={{ padding: '0.5rem' }}>Max %</th>
                        <th style={{ padding: '0.5rem' }}>Grade Point</th>
                        <th style={{ padding: '0.5rem' }}>Remark</th>
                        <th style={{ padding: '0.5rem', textAlign: 'center' }}>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {newBoundaries.map((b, idx) => (
                        <tr key={idx} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.05)' }}>
                          <td style={{ padding: '0.4rem' }}>
                            <input
                              id={`tier-label-${idx}`}
                              type="text"
                              required
                              placeholder="e.g. A or Distinction"
                              value={b.letterGrade}
                              onChange={(e) => handleTierChange(idx, 'letterGrade', e.target.value)}
                              style={{ width: '100px', background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.2)', padding: '0.35rem 0.5rem', borderRadius: '4px' }}
                            />
                          </td>
                          <td style={{ padding: '0.4rem' }}>
                            <input
                              id={`tier-min-${idx}`}
                              type="number"
                              required
                              step="0.5"
                              min="0"
                              max="100"
                              value={b.minScore}
                              onChange={(e) => handleTierChange(idx, 'minScore', e.target.value === '' ? '' : Number(e.target.value))}
                              style={{ width: '75px', background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.2)', padding: '0.35rem 0.5rem', borderRadius: '4px' }}
                            />
                          </td>
                          <td style={{ padding: '0.4rem' }}>
                            <input
                              id={`tier-max-${idx}`}
                              type="number"
                              required
                              step="0.5"
                              min="0"
                              max="100"
                              value={b.maxScore}
                              onChange={(e) => handleTierChange(idx, 'maxScore', e.target.value === '' ? '' : Number(e.target.value))}
                              style={{ width: '75px', background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.2)', padding: '0.35rem 0.5rem', borderRadius: '4px' }}
                            />
                          </td>
                          <td style={{ padding: '0.4rem' }}>
                            <input
                              id={`tier-gp-${idx}`}
                              type="number"
                              required
                              step="0.1"
                              min="0"
                              value={b.gradePoint}
                              onChange={(e) => handleTierChange(idx, 'gradePoint', e.target.value === '' ? '' : Number(e.target.value))}
                              style={{ width: '65px', background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.2)', padding: '0.35rem 0.5rem', borderRadius: '4px' }}
                            />
                          </td>
                          <td style={{ padding: '0.4rem' }}>
                            <input
                              id={`tier-remark-${idx}`}
                              type="text"
                              required
                              placeholder="e.g. Excellent"
                              value={b.remark}
                              onChange={(e) => handleTierChange(idx, 'remark', e.target.value)}
                              style={{ width: '130px', background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.2)', padding: '0.35rem 0.5rem', borderRadius: '4px' }}
                            />
                          </td>
                          <td style={{ padding: '0.4rem', textAlign: 'center' }}>
                            <button
                              id={`tier-remove-${idx}`}
                              type="button"
                              disabled={newBoundaries.length <= 1}
                              onClick={() => handleRemoveTier(idx)}
                              style={{
                                background: 'none',
                                border: 'none',
                                color: newBoundaries.length <= 1 ? '#64748B' : '#EF4444',
                                cursor: newBoundaries.length <= 1 ? 'not-allowed' : 'pointer',
                                padding: '0.25rem',
                              }}
                              title={newBoundaries.length <= 1 ? 'At least one tier required' : 'Remove Tier'}
                            >
                              <Trash2 size={16} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Modal Actions */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '1rem', marginTop: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => {
                    setIsScaleModalOpen(false);
                    setModalServerErrorMessage(null);
                  }}
                  className="btn-secondary"
                >
                  Cancel
                </button>
                <button
                  id="save-scale-submit-btn"
                  type="submit"
                  disabled={!boundaryCheck.valid}
                  className="btn-primary"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    opacity: boundaryCheck.valid ? 1 : 0.5,
                    cursor: boundaryCheck.valid ? 'pointer' : 'not-allowed',
                  }}
                >
                  <Check size={16} />
                  <span>Save Grading Scale ({newBoundaries.length} Tiers)</span>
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
                <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: '0.35rem' }}>Assessment Category</label>
                <select
                  value={newTypeCat}
                  onChange={(e) => setNewTypeCat(e.target.value)}
                  style={{ width: '100%', background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.2)', padding: '0.5rem', borderRadius: '6px' }}
                >
                  <option value="CONTINUOUS_ASSESSMENT">Continuous Assessment (CA)</option>
                  <option value="PAPER_EXAMINATION">Paper Examination</option>
                  <option value="PRACTICAL">Practical / Laboratory</option>
                  <option value="CUSTOM">Custom Category...</option>
                </select>
              </div>

              {newTypeCat === 'CUSTOM' && (
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: '0.35rem' }}>Custom Category Name</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Project Work"
                    value={newTypeCustomCat}
                    onChange={(e) => setNewTypeCustomCat(e.target.value)}
                    style={{ width: '100%', background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.2)', padding: '0.5rem', borderRadius: '6px' }}
                  />
                </div>
              )}

              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: '0.35rem' }}>Description (Optional)</label>
                <input
                  type="text"
                  placeholder="Optional description"
                  value={newTypeDesc}
                  onChange={(e) => setNewTypeDesc(e.target.value)}
                  style={{ width: '100%', background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.2)', padding: '0.5rem', borderRadius: '6px' }}
                />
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

      {/* Modal: Edit Assessment Type */}
      {editingType && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: '1rem' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '500px', padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h2 style={{ fontSize: '1.25rem', fontWeight: 700 }}>Edit Assessment Type</h2>
                <span style={{ fontSize: '0.8rem', color: 'var(--teal-primary)', fontWeight: 600 }}>Code: {editingType.code}</span>
              </div>
              <button onClick={() => setEditingType(null)} style={{ background: 'none', border: 'none', color: 'white', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleUpdateType} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: '0.35rem' }}>Type Name</label>
                <input
                  type="text"
                  required
                  value={editTypeName}
                  onChange={(e) => setEditTypeName(e.target.value)}
                  style={{ width: '100%', background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.2)', padding: '0.5rem', borderRadius: '6px' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: '0.35rem' }}>Assessment Category</label>
                <select
                  value={editTypeCat}
                  onChange={(e) => setEditTypeCat(e.target.value)}
                  style={{ width: '100%', background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.2)', padding: '0.5rem', borderRadius: '6px' }}
                >
                  <option value="CONTINUOUS_ASSESSMENT">Continuous Assessment (CA)</option>
                  <option value="PAPER_EXAMINATION">Paper Examination</option>
                  <option value="PRACTICAL">Practical / Laboratory</option>
                  <option value="CUSTOM">Custom Category...</option>
                </select>
              </div>

              {editTypeCat === 'CUSTOM' && (
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: '0.35rem' }}>Custom Category Name</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Project Work"
                    value={editTypeCustomCat}
                    onChange={(e) => setEditTypeCustomCat(e.target.value)}
                    style={{ width: '100%', background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.2)', padding: '0.5rem', borderRadius: '6px' }}
                  />
                </div>
              )}

              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: '0.35rem' }}>Description (Optional)</label>
                <input
                  type="text"
                  placeholder="Optional description"
                  value={editTypeDesc}
                  onChange={(e) => setEditTypeDesc(e.target.value)}
                  style={{ width: '100%', background: '#0A192E', color: 'white', border: '1px solid rgba(255,255,255,0.2)', padding: '0.5rem', borderRadius: '6px' }}
                />
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <input
                  type="checkbox"
                  id="edit-is-active-checkbox"
                  checked={editTypeIsActive}
                  onChange={(e) => setEditTypeIsActive(e.target.checked)}
                />
                <label htmlFor="edit-is-active-checkbox" style={{ fontSize: '0.85rem' }}>Active</label>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '1rem', marginTop: '1rem' }}>
                <button type="button" onClick={() => setEditingType(null)} className="btn-secondary">
                  Cancel
                </button>
                <button type="submit" className="btn-primary">
                  Save Changes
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
