'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/auth-context';
import { apiFetch } from '@/lib/api-client';
import {
  CreditCard,
  Plus,
  Copy,
  CheckCircle2,
  AlertCircle,
  Building2,
  Calendar,
  Layers,
  ArrowRight,
  Filter,
  DollarSign,
  Tag,
  Trash2,
  Eye,
  RefreshCw,
  Archive,
  Send,
  X,
  FileSpreadsheet,
  FileText,
  Edit3,
  Save,
} from 'lucide-react';

interface FeeItem {
  name: string;
  category: string;
  amount: number;
  isMandatory: boolean;
  targetAccountId?: string;
  orderIndex: number;
}

interface FeeStructure {
  id: string;
  name: string;
  description?: string;
  totalAmount: number;
  mandatoryAmount: number;
  optionalAmount: number;
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  academicYear: { id: string; name: string };
  term: { id: string; name: string };
  class: { id: string; name: string };
  classArm?: { id: string; name: string } | null;
  campus?: { id: string; name: string } | null;
  items: Array<{
    id: string;
    name: string;
    category: string;
    amount: number;
    isMandatory: boolean;
    targetAccount?: { id: string; code: string; name: string } | null;
  }>;
}

const CATEGORIES = [
  { value: 'TUITION', label: 'Academic Tuition' },
  { value: 'FACILITY_LEVY', label: 'Facility Levy' },
  { value: 'DEVELOPMENT_LEVY', label: 'Development Levy' },
  { value: 'EXAMINATION', label: 'Examination Fee' },
  { value: 'ELECTIVE_ACTIVITY', label: 'Elective Activity / Transport' },
  { value: 'MATERIAL', label: 'Books & Uniform Materials' },
  { value: 'BOARDING', label: 'Boarding & Hostel' },
  { value: 'OTHER', label: 'Other Sundry' },
];

export default function FeeStructuresPage() {
  const router = useRouter();
  const { user, activeWorkspace, workspaces, isLoading: authLoading, isAuthenticated } = useAuth();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Filter selections
  const [academicYears, setAcademicYears] = useState<any[]>([]);
  const [terms, setTerms] = useState<any[]>([]);
  const [classes, setClasses] = useState<any[]>([]);
  const [campuses, setCampuses] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [feeStructures, setFeeStructures] = useState<FeeStructure[]>([]);

  const [selectedYearId, setSelectedYearId] = useState<string>('');
  const [selectedTermId, setSelectedTermId] = useState<string>('');
  const [selectedClassId, setSelectedClassId] = useState<string>('ALL');
  const [selectedCampusId, setSelectedCampusId] = useState<string>('ALL');
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');

  // Create Modal State
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createForm, setCreateForm] = useState({
    name: '',
    description: '',
    classId: '',
    campusId: '',
    classArmId: '',
    status: 'DRAFT' as 'DRAFT' | 'PUBLISHED',
  });
  const [createItems, setCreateItems] = useState<FeeItem[]>([
    { name: 'Tuition Fee', category: 'TUITION', amount: 100000, isMandatory: true, orderIndex: 0 },
  ]);
  const [submitting, setSubmitting] = useState(false);

  // Clone Modal State
  const [showCloneModal, setShowCloneModal] = useState(false);
  const [cloneSourceTermId, setCloneSourceTermId] = useState('');
  const [cloneTargetTermId, setCloneTargetTermId] = useState('');
  const [cloning, setCloning] = useState(false);

  // View / Edit Modal State
  const [viewingStructure, setViewingStructure] = useState<FeeStructure | null>(null);
  const [editingStructure, setEditingStructure] = useState<FeeStructure | null>(null);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editItems, setEditItems] = useState<
    Array<{
      name: string;
      category: string;
      amount: number;
      isMandatory: boolean;
      targetAccountId: string;
    }>
  >([]);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Active School ID (falls back cleanly across workspaces)
  const schoolId =
    activeWorkspace?.schoolId ||
    user?.schoolId ||
    (workspaces?.find((w: any) => w.type === 'TENANT') as any)?.schools?.[0]?.schoolId ||
    (workspaces?.[0] as any)?.schoolId ||
    '';

  // Role verification
  const isAuthorized = useMemo(() => {
    if (!user) return false;
    if (user.platformRole === 'SUPER_ADMIN') return true;
    const roles = (user.roles || []).map((r: any) => (typeof r === 'string' ? r : r.code));
    return (
      roles.includes('TENANT_ADMIN') ||
      roles.includes('SCHOOL_ADMIN') ||
      roles.includes('BURSAR') ||
      roles.includes('ACCOUNTANT')
    );
  }, [user]);

  // Load initial academic hierarchy & accounts
  useEffect(() => {
    if (!schoolId || !isAuthorized) return;

    async function loadMetadata() {
      setLoading(true);
      setError(null);
      try {
        // Fetch academic years & terms from canonical endpoint
        const yearsRes = await apiFetch<any[]>(`api/v1/academics/years?schoolId=${schoolId}`);
        const yearsList = yearsRes.data || [];
        setAcademicYears(yearsList);

        const currentYear = yearsList.find((y: any) => y.isCurrent) || yearsList[0];
        if (currentYear) {
          setSelectedYearId(currentYear.id);
          const termsList = currentYear.terms || [];
          setTerms(termsList);
          const currentTerm = termsList.find((t: any) => t.isCurrent) || termsList[0];
          if (currentTerm) {
            setSelectedTermId(currentTerm.id);
            setCloneSourceTermId(currentTerm.id);
          }
        }

        // Fetch classes
        const classesRes = await apiFetch<any[]>(`api/v1/academics/classes?schoolId=${schoolId}&status=ACTIVE`);
        setClasses(classesRes.data || []);

        // Fetch campuses
        const campusesRes = await apiFetch<any[]>(`api/v1/academics/campuses?schoolId=${schoolId}`);
        setCampuses(campusesRes.data || []);

        // Fetch Chart of Accounts
        const accRes = await apiFetch<any[]>(`api/v1/finance/accounts?schoolId=${schoolId}`);
        setAccounts(accRes.data || []);
      } catch (err: any) {
        setError(err.message || 'Failed to load finance catalog metadata.');
      } finally {
        setLoading(false);
      }
    }

    loadMetadata();
  }, [schoolId, isAuthorized]);

  // Fetch Fee Structures when filters change
  const fetchFeeStructures = async () => {
    if (!schoolId || !selectedYearId) return;
    try {
      let query = `api/v1/finance/fee-structures?schoolId=${schoolId}&academicYearId=${selectedYearId}`;
      if (selectedTermId) query += `&termId=${selectedTermId}`;
      if (selectedClassId && selectedClassId !== 'ALL') query += `&classId=${selectedClassId}`;
      if (selectedCampusId && selectedCampusId !== 'ALL') {
        if (selectedCampusId === 'SCHOOL_WIDE') query += `&campusId=null`;
        else query += `&campusId=${selectedCampusId}`;
      }
      if (selectedStatus && selectedStatus !== 'ALL') query += `&status=${selectedStatus}`;

      const res = await apiFetch<FeeStructure[]>(query);
      setFeeStructures(res.data || []);
    } catch (err: any) {
      setError(err.message || 'Failed to query fee structures.');
    }
  };

  useEffect(() => {
    fetchFeeStructures();
  }, [schoolId, selectedYearId, selectedTermId, selectedClassId, selectedCampusId, selectedStatus]);

  // Live item calculations for Create Modal
  const createMandatorySum = useMemo(() => {
    return createItems.filter((i) => i.isMandatory).reduce((sum, i) => sum + (Number(i.amount) || 0), 0);
  }, [createItems]);

  const createOptionalSum = useMemo(() => {
    return createItems.filter((i) => !i.isMandatory).reduce((sum, i) => sum + (Number(i.amount) || 0), 0);
  }, [createItems]);

  const createGrandTotal = createMandatorySum + createOptionalSum;

  const editMandatorySum = useMemo(() => {
    return editItems.filter((i) => i.isMandatory).reduce((sum, i) => sum + (Number(i.amount) || 0), 0);
  }, [editItems]);

  const editOptionalSum = useMemo(() => {
    return editItems.filter((i) => !i.isMandatory).reduce((sum, i) => sum + (Number(i.amount) || 0), 0);
  }, [editItems]);

  const editGrandTotal = editMandatorySum + editOptionalSum;

  const handleOpenEditModal = (fs: FeeStructure) => {
    setError(null);
    setViewingStructure(null);
    setEditingStructure(fs);
    setEditName(fs.name);
    setEditDescription(fs.description || '');
    setEditItems(
      fs.items.map((it) => ({
        name: it.name,
        category: it.category || 'OTHER',
        amount: Number(it.amount),
        isMandatory: it.isMandatory,
        targetAccountId: it.targetAccount?.id || '',
      }))
    );
  };

  const handleAddEditItem = () => {
    setEditItems([
      ...editItems,
      { name: '', category: 'LEVY', amount: 0, isMandatory: false, targetAccountId: '' },
    ]);
  };

  const handleRemoveEditItem = (idx: number) => {
    if (editItems.length <= 1) return;
    setEditItems(editItems.filter((_, i) => i !== idx));
  };

  const handleUpdateEditItem = (idx: number, field: string, value: any) => {
    const updated = [...editItems];
    (updated[idx] as any)[field] = value;
    setEditItems(updated);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolId || !editingStructure) return;
    setIsSavingEdit(true);
    setError(null);
    try {
      const res = await apiFetch<FeeStructure>(
        `api/v1/finance/fee-structures/${editingStructure.id}?schoolId=${schoolId}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            name: editName.trim(),
            description: editDescription.trim() || undefined,
            items: editItems.map((it, idx) => ({
              name: it.name.trim(),
              category: it.category,
              amount: Number(it.amount),
              isMandatory: it.isMandatory,
              targetAccountId: it.targetAccountId || undefined,
              orderIndex: idx,
            })),
          }),
        }
      );
      if (res.success) {
        setSuccessMessage('Draft fee structure updated successfully.');
        setEditingStructure(null);
        await fetchFeeStructures();
      } else {
        setError(res.message || 'Failed to update draft fee structure.');
      }
    } catch (err: any) {
      setError(err?.message || 'Error updating draft fee structure.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  // Add Item to Create Form
  const handleAddItem = () => {
    setCreateItems([
      ...createItems,
      {
        name: '',
        category: 'OTHER',
        amount: 0,
        isMandatory: true,
        orderIndex: createItems.length,
      },
    ]);
  };

  const handleRemoveItem = (index: number) => {
    if (createItems.length <= 1) return;
    setCreateItems(createItems.filter((_, idx) => idx !== index));
  };

  const handleUpdateItem = (index: number, field: keyof FeeItem, value: any) => {
    const updated = [...createItems];
    updated[index] = { ...updated[index], [field]: value };
    setCreateItems(updated);
  };

  // Submit Create Fee Structure
  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createForm.name || !createForm.classId || !selectedTermId) {
      setError('Please fill all required scope fields (Structure Name and Class).');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await apiFetch('api/v1/finance/fee-structures', {
        method: 'POST',
        body: JSON.stringify({
          schoolId,
          academicYearId: selectedYearId,
          termId: selectedTermId,
          classId: createForm.classId,
          campusId: createForm.campusId || undefined,
          classArmId: createForm.classArmId || undefined,
          name: createForm.name,
          description: createForm.description || undefined,
          status: createForm.status,
          items: createItems.map((item, idx) => ({
            ...item,
            amount: Number(item.amount),
            orderIndex: idx,
          })),
        }),
      });

      setSuccessMessage(`Fee structure '${createForm.name}' created successfully!`);
      setTimeout(() => setSuccessMessage(null), 4000);
      setShowCreateModal(false);
      setCreateForm({ name: '', description: '', classId: '', campusId: '', classArmId: '', status: 'DRAFT' });
      setCreateItems([{ name: 'Tuition Fee', category: 'TUITION', amount: 100000, isMandatory: true, orderIndex: 0 }]);
      await fetchFeeStructures();
    } catch (err: any) {
      setError(err.message || 'Failed to create fee structure.');
    } finally {
      setSubmitting(false);
    }
  };

  // Status Change (Publish / Archive)
  const handleUpdateStatus = async (structureId: string, newStatus: 'PUBLISHED' | 'ARCHIVED') => {
    try {
      await apiFetch(`api/v1/finance/fee-structures/${structureId}?schoolId=${schoolId}`, {
        method: 'PUT',
        body: JSON.stringify({ status: newStatus }),
      });
      setSuccessMessage(`Fee structure updated to ${newStatus}.`);
      setTimeout(() => setSuccessMessage(null), 3000);
      await fetchFeeStructures();
    } catch (err: any) {
      setError(err.message || 'Failed to update fee structure status.');
    }
  };

  // Clone Submit
  const handleCloneSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cloneSourceTermId || !cloneTargetTermId) {
      setError('Please select both source and target terms.');
      return;
    }

    setCloning(true);
    setError(null);
    try {
      const res = await apiFetch<any>('api/v1/finance/fee-structures/clone', {
        method: 'POST',
        body: JSON.stringify({
          schoolId,
          academicYearId: selectedYearId,
          sourceTermId: cloneSourceTermId,
          targetTermId: cloneTargetTermId,
        }),
      });

      setSuccessMessage(res.data?.message || 'Fee structures cloned successfully!');
      setTimeout(() => setSuccessMessage(null), 5000);
      setShowCloneModal(false);
      setSelectedTermId(cloneTargetTermId);
      await fetchFeeStructures();
    } catch (err: any) {
      setError(err.message || 'Failed to clone fee structures.');
    } finally {
      setCloning(false);
    }
  };

  // Auth gate
  if (authLoading) {
    return (
      <main style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <p style={{ color: 'var(--text-secondary)' }}>Loading Bursar workspace...</p>
      </main>
    );
  }

  if (!isAuthenticated || !isAuthorized) {
    return (
      <main style={{ minHeight: '100vh', padding: '2rem', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
        <AlertCircle size={48} color="#EF4444" />
        <h2 style={{ marginTop: '1rem', fontSize: '1.4rem', fontWeight: 700 }}>Access Restricted</h2>
        <p style={{ color: 'var(--text-secondary)', marginTop: '0.5rem', textAlign: 'center', maxWidth: '400px' }}>
          Fee catalog management requires Administrator, Bursar, or Accountant permissions.
        </p>
        <button onClick={() => router.push('/dashboard')} className="btn-primary" style={{ marginTop: '1.5rem' }}>
          Back to Dashboard
        </button>
      </main>
    );
  }

  // Summary Metrics
  const totalStructures = feeStructures.length;
  const publishedStructures = feeStructures.filter((f) => f.status === 'PUBLISHED').length;
  const totalMandatoryLoad = feeStructures.reduce((sum, f) => sum + Number(f.mandatoryAmount || 0), 0);
  const totalOptionalLoad = feeStructures.reduce((sum, f) => sum + Number(f.optionalAmount || 0), 0);

  return (
    <main style={{ minHeight: '100vh', padding: '2rem 1.5rem', maxWidth: '1200px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1.75rem' }}>
      {/* Header */}
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '1.25rem' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div style={{
              width: '44px',
              height: '44px',
              borderRadius: '10px',
              background: 'linear-gradient(135deg, rgba(217, 119, 6, 0.2) 0%, rgba(3, 151, 113, 0.2) 100%)',
              border: '1px solid rgba(217, 119, 6, 0.4)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#D2AD36',
            }}>
              <CreditCard size={24} />
            </div>
            <div>
              <h1 style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                Fee Structure Catalog & Scoping
              </h1>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                Manage institutional billing rates, mandatory tuition, optional levies, and campus-specific overrides.
              </p>
            </div>
          </div>
        </div>

        {/* Header Action Buttons */}
        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
          <button
            id="btn-goto-invoicing-workspace"
            onClick={() => router.push('/dashboard/finance/invoices')}
            className="btn-secondary"
            style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.65rem 1.15rem', border: '1px solid rgba(56, 189, 248, 0.4)', color: '#38BDF8' }}
          >
            <FileText size={16} />
            <span>Invoicing & Billing</span>
          </button>
          <button
            id="btn-clone-fee-structures"
            onClick={() => setShowCloneModal(true)}
            className="btn-secondary"
            style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.65rem 1.15rem', border: '1px solid rgba(217, 119, 6, 0.4)', color: '#D2AD36' }}
          >
            <Copy size={16} />
            <span>Clone Term Fees</span>
          </button>
          <button
            id="btn-create-fee-structure"
            onClick={() => setShowCreateModal(true)}
            className="btn-primary"
            style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.65rem 1.25rem', background: 'linear-gradient(135deg, #D97706 0%, #B45309 100%)' }}
          >
            <Plus size={16} />
            <span>Create Fee Structure</span>
          </button>
        </div>
      </header>

      {/* Notifications */}
      {successMessage && (
        <div style={{ padding: '0.85rem 1.25rem', borderRadius: '8px', background: 'rgba(3, 151, 113, 0.15)', border: '1px solid #039771', color: '#34D399', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <CheckCircle2 size={18} />
          <span>{successMessage}</span>
        </div>
      )}
      {error && (
        <div style={{ padding: '0.85rem 1.25rem', borderRadius: '8px', background: 'rgba(239, 68, 68, 0.15)', border: '1px solid #EF4444', color: '#FCA5A5', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {/* Summary KPI Metrics */}
      <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
        <div className="glass-panel" style={{ padding: '1.25rem', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.08)' }}>
          <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Total Fee Structures</span>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem', marginTop: '0.35rem' }}>
            <span style={{ fontSize: '1.75rem', fontWeight: 800, color: 'var(--text-primary)' }}>{totalStructures}</span>
            <span style={{ fontSize: '0.75rem', color: '#10B981' }}>({publishedStructures} Published)</span>
          </div>
        </div>

        <div className="glass-panel" style={{ padding: '1.25rem', borderRadius: '12px', border: '1px solid rgba(217, 119, 6, 0.3)' }}>
          <span style={{ fontSize: '0.8rem', color: '#D2AD36', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Mandatory Tuition Load</span>
          <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#FDE68A', marginTop: '0.35rem' }}>
            ₦{totalMandatoryLoad.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
          </div>
        </div>

        <div className="glass-panel" style={{ padding: '1.25rem', borderRadius: '12px', border: '1px solid rgba(3, 151, 113, 0.3)' }}>
          <span style={{ fontSize: '0.8rem', color: '#039771', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Optional Levies Pool</span>
          <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#5EEAD4', marginTop: '0.35rem' }}>
            ₦{totalOptionalLoad.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
          </div>
        </div>

        <div className="glass-panel" style={{ padding: '1.25rem', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.08)' }}>
          <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Campuses Enrolled</span>
          <div style={{ fontSize: '1.75rem', fontWeight: 800, color: 'var(--text-primary)', marginTop: '0.35rem' }}>
            {campuses.length > 0 ? campuses.length : '1 (Unified)'}
          </div>
        </div>
      </section>

      {/* Scoping Filters */}
      <section className="glass-panel" style={{ padding: '1.25rem', borderRadius: '12px', display: 'flex', flexDirection: 'column', gap: '1rem', border: '1px solid var(--border-subtle)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text-secondary)', fontSize: '0.85rem', fontWeight: 600 }}>
          <Filter size={16} />
          <span>SCOPE & CATALOG FILTERS</span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.85rem' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '0.3rem' }}>Academic Session</label>
            <select
              value={selectedYearId}
              onChange={(e) => {
                const yearId = e.target.value;
                setSelectedYearId(yearId);
                const yr = academicYears.find((y) => y.id === yearId);
                const termsList = yr?.terms || [];
                setTerms(termsList);
                const currentTerm = termsList.find((t: any) => t.isCurrent) || termsList[0];
                setSelectedTermId(currentTerm?.id || '');
                setCloneSourceTermId(currentTerm?.id || '');
              }}
              style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: '8px', background: 'rgba(15, 23, 42, 0.8)', border: '1px solid var(--border-subtle)', color: 'var(--text-primary)', fontSize: '0.85rem' }}
            >
              {academicYears.length === 0 ? (
                <option value="">{loading ? 'Loading sessions...' : 'No sessions available'}</option>
              ) : (
                academicYears.map((y) => (
                  <option key={y.id} value={y.id}>
                    {y.name} {y.isCurrent ? '(Current)' : ''}
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '0.3rem' }}>Academic Term</label>
            <select
              value={selectedTermId}
              onChange={(e) => setSelectedTermId(e.target.value)}
              style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: '8px', background: 'rgba(15, 23, 42, 0.8)', border: '1px solid var(--border-subtle)', color: 'var(--text-primary)', fontSize: '0.85rem' }}
            >
              {terms.length === 0 ? (
                <option value="">{loading ? 'Loading terms...' : 'No terms available'}</option>
              ) : (
                terms.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} {t.isCurrent ? '(Current)' : ''}
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '0.3rem' }}>Class Level</label>
            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: '8px', background: 'rgba(15, 23, 42, 0.8)', border: '1px solid var(--border-subtle)', color: 'var(--text-primary)', fontSize: '0.85rem' }}
            >
              <option value="ALL">All Classes</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '0.3rem' }}>Campus Scope</label>
            <select
              value={selectedCampusId}
              onChange={(e) => setSelectedCampusId(e.target.value)}
              style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: '8px', background: 'rgba(15, 23, 42, 0.8)', border: '1px solid var(--border-subtle)', color: 'var(--text-primary)', fontSize: '0.85rem' }}
            >
              <option value="ALL">All Scopes</option>
              <option value="SCHOOL_WIDE">School-Wide Only</option>
              {campuses.map((cp) => (
                <option key={cp.id} value={cp.id}>{cp.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '0.3rem' }}>Publication Status</label>
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: '8px', background: 'rgba(15, 23, 42, 0.8)', border: '1px solid var(--border-subtle)', color: 'var(--text-primary)', fontSize: '0.85rem' }}
            >
              <option value="ALL">All Statuses</option>
              <option value="DRAFT">Draft Only</option>
              <option value="PUBLISHED">Published Only</option>
              <option value="ARCHIVED">Archived Only</option>
            </select>
          </div>
        </div>
      </section>

      {/* Catalog Listing */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        {feeStructures.length === 0 ? (
          <div className="glass-panel" style={{ padding: '3rem', textAlign: 'center', borderRadius: '12px', border: '1px dashed var(--border-subtle)' }}>
            <FileSpreadsheet size={42} color="var(--text-muted)" style={{ margin: '0 auto 1rem auto' }} />
            <h3 style={{ fontSize: '1.2rem', fontWeight: 700 }}>No Fee Structures Found</h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', maxWidth: '460px', margin: '0.5rem auto 1.5rem auto' }}>
              No fee structures match the selected academic session, term, and campus filters. You can create a new structure or clone from a prior term.
            </p>
            <button
              onClick={() => setShowCreateModal(true)}
              className="btn-primary"
              style={{ padding: '0.65rem 1.25rem', display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}
            >
              <Plus size={16} />
              <span>Create First Fee Structure</span>
            </button>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '1.25rem' }}>
            {feeStructures.map((fs) => {
              const isSchoolWide = !fs.campus;
              const isPublished = fs.status === 'PUBLISHED';
              const isDraft = fs.status === 'DRAFT';

              return (
                <div
                  key={fs.id}
                  className="glass-panel"
                  style={{
                    padding: '1.5rem',
                    borderRadius: '12px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: '1.25rem',
                    border: isPublished ? '1px solid rgba(3, 151, 113, 0.4)' : '1px solid var(--border-subtle)',
                    background: isPublished ? 'linear-gradient(135deg, rgba(15, 23, 42, 0.8) 0%, rgba(3, 151, 113, 0.08) 100%)' : 'rgba(15, 23, 42, 0.7)',
                  }}
                >
                  {/* Card Header */}
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                      <span style={{
                        fontSize: '0.7rem',
                        padding: '3px 8px',
                        borderRadius: '6px',
                        fontWeight: 700,
                        background: isSchoolWide ? 'rgba(56, 189, 248, 0.15)' : 'rgba(217, 119, 6, 0.15)',
                        color: isSchoolWide ? '#38BDF8' : '#D2AD36',
                        border: isSchoolWide ? '1px solid rgba(56, 189, 248, 0.3)' : '1px solid rgba(217, 119, 6, 0.3)',
                      }}>
                        {isSchoolWide ? '🌐 School-Wide' : `📍 ${fs.campus?.name}`}
                      </span>

                      <span style={{
                        fontSize: '0.7rem',
                        padding: '3px 8px',
                        borderRadius: '6px',
                        fontWeight: 700,
                        background: isPublished ? 'rgba(16, 185, 129, 0.2)' : isDraft ? 'rgba(245, 158, 11, 0.2)' : 'rgba(148, 163, 184, 0.2)',
                        color: isPublished ? '#34D399' : isDraft ? '#FDE68A' : '#94A3B8',
                        border: isPublished ? '1px solid rgba(16, 185, 129, 0.4)' : isDraft ? '1px solid rgba(245, 158, 11, 0.4)' : '1px solid rgba(148, 163, 184, 0.3)',
                      }}>
                        {fs.status}
                      </span>
                    </div>

                    <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginTop: '0.75rem', color: 'var(--text-primary)' }}>
                      {fs.name}
                    </h3>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                      Class: <strong>{fs.class.name}</strong> {fs.classArm ? `(${fs.classArm.name})` : ''} · {fs.term.name}
                    </div>
                  </div>

                  {/* Line Items Breakdown */}
                  <div style={{ background: 'rgba(0,0,0,0.2)', borderRadius: '8px', padding: '0.85rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                      Itemized Breakdown ({fs.items.length} items)
                    </div>
                    {fs.items.map((it) => (
                      <div key={it.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.8rem' }}>
                        <span style={{ color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                          <span>{it.name}</span>
                          {!it.isMandatory && (
                            <span style={{ fontSize: '0.65rem', padding: '1px 5px', borderRadius: '4px', background: 'rgba(255,255,255,0.1)', color: 'var(--text-muted)' }}>
                              Optional
                            </span>
                          )}
                        </span>
                        <span style={{ fontWeight: 600, color: it.isMandatory ? '#FDE68A' : '#5EEAD4' }}>
                          ₦{Number(it.amount).toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* Totals & Quick Actions */}
                  <div style={{ borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: '0.85rem', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
                    <div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                        Mandatory: ₦{Number(fs.mandatoryAmount).toLocaleString('en-NG')}
                      </div>
                      <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#D2AD36', marginTop: '0.15rem' }}>
                        ₦{Number(fs.totalAmount).toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                      <button
                        onClick={() => setViewingStructure(fs)}
                        className="btn-secondary"
                        style={{ fontSize: '0.75rem', padding: '0.4rem 0.7rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}
                      >
                        <Eye size={13} />
                        <span>Open</span>
                      </button>
                      {isDraft && (
                        <>
                          <button
                            onClick={() => handleOpenEditModal(fs)}
                            className="btn-secondary"
                            style={{ fontSize: '0.75rem', padding: '0.4rem 0.7rem', color: '#FDE68A', borderColor: 'rgba(245, 158, 11, 0.4)', display: 'flex', alignItems: 'center', gap: '0.3rem' }}
                          >
                            <Edit3 size={13} />
                            <span>Edit</span>
                          </button>
                          <button
                            onClick={() => handleUpdateStatus(fs.id, 'PUBLISHED')}
                            className="btn-primary"
                            style={{ fontSize: '0.75rem', padding: '0.4rem 0.75rem', background: '#059669', display: 'flex', alignItems: 'center', gap: '0.3rem' }}
                          >
                            <Send size={13} />
                            <span>Publish</span>
                          </button>
                        </>
                      )}
                      {isPublished && (
                        <button
                          onClick={() => handleUpdateStatus(fs.id, 'ARCHIVED')}
                          className="btn-secondary"
                          style={{ fontSize: '0.75rem', padding: '0.4rem 0.75rem', color: '#94A3B8', display: 'flex', alignItems: 'center', gap: '0.3rem' }}
                        >
                          <Archive size={13} />
                          <span>Archive</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* CREATE FEE STRUCTURE MODAL */}
      {showCreateModal && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(0, 0, 0, 0.75)',
          backdropFilter: 'blur(4px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          padding: '1rem',
        }}>
          <div style={{
            background: '#0A192E',
            border: '1px solid rgba(217, 119, 6, 0.4)',
            borderRadius: '16px',
            width: '100%',
            maxWidth: '680px',
            maxHeight: '90vh',
            overflowY: 'auto',
            padding: '1.75rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1.25rem',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: '0.75rem' }}>
              <h3 style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--text-primary)' }}>Create Fee Structure</h3>
              <button onClick={() => setShowCreateModal(false)} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
              {/* Structure Scope */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>Class Level *</label>
                  <select
                    required
                    value={createForm.classId}
                    onChange={(e) => setCreateForm({ ...createForm, classId: e.target.value })}
                    style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '8px', background: 'rgba(15, 23, 42, 0.9)', border: '1px solid var(--border-subtle)', color: 'var(--text-primary)', fontSize: '0.85rem' }}
                  >
                    <option value="">Select target class...</option>
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>Campus Scope (Optional)</label>
                  <select
                    value={createForm.campusId}
                    onChange={(e) => setCreateForm({ ...createForm, campusId: e.target.value })}
                    style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '8px', background: 'rgba(15, 23, 42, 0.9)', border: '1px solid var(--border-subtle)', color: 'var(--text-primary)', fontSize: '0.85rem' }}
                  >
                    <option value="">All Campuses (School-Wide)</option>
                    {campuses.map((cp) => (
                      <option key={cp.id} value={cp.id}>{cp.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>Fee Structure Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Senior Secondary 1 — General Tuition & Levies"
                  value={createForm.name}
                  onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                  style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '8px', background: 'rgba(15, 23, 42, 0.9)', border: '1px solid var(--border-subtle)', color: 'var(--text-primary)', fontSize: '0.85rem' }}
                />
              </div>

              {/* Dynamic Items Builder */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                  <label style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-primary)' }}>Fee Line Items</label>
                  <button
                    type="button"
                    onClick={handleAddItem}
                    className="btn-secondary"
                    style={{ fontSize: '0.75rem', padding: '0.3rem 0.65rem', display: 'flex', alignItems: 'center', gap: '0.3rem', border: '1px solid #D2AD36', color: '#D2AD36' }}
                  >
                    <Plus size={13} />
                    <span>Add Item</span>
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem', maxHeight: '240px', overflowY: 'auto' }}>
                  {createItems.map((item, idx) => (
                    <div key={idx} style={{ display: 'grid', gridTemplateColumns: '2fr 1.5fr 1.2fr auto auto', gap: '0.5rem', alignItems: 'center', background: 'rgba(15, 23, 42, 0.6)', padding: '0.5rem', borderRadius: '8px' }}>
                      <input
                        type="text"
                        required
                        placeholder="Item name (e.g. Tuition)"
                        value={item.name}
                        onChange={(e) => handleUpdateItem(idx, 'name', e.target.value)}
                        style={{ padding: '0.45rem 0.6rem', borderRadius: '6px', background: '#0A192E', border: '1px solid var(--border-subtle)', color: 'var(--text-primary)', fontSize: '0.8rem' }}
                      />

                      <select
                        value={item.category}
                        onChange={(e) => handleUpdateItem(idx, 'category', e.target.value)}
                        style={{ padding: '0.45rem 0.6rem', borderRadius: '6px', background: '#0A192E', border: '1px solid var(--border-subtle)', color: 'var(--text-primary)', fontSize: '0.8rem' }}
                      >
                        {CATEGORIES.map((c) => (
                          <option key={c.value} value={c.value}>{c.label}</option>
                        ))}
                      </select>

                      <input
                        type="number"
                        min="1"
                        required
                        placeholder="Amount (₦)"
                        value={item.amount}
                        onChange={(e) => handleUpdateItem(idx, 'amount', Number(e.target.value))}
                        style={{ padding: '0.45rem 0.6rem', borderRadius: '6px', background: '#0A192E', border: '1px solid var(--border-subtle)', color: '#FDE68A', fontSize: '0.8rem', fontWeight: 600 }}
                      />

                      <label style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', fontSize: '0.7rem', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={item.isMandatory}
                          onChange={(e) => handleUpdateItem(idx, 'isMandatory', e.target.checked)}
                        />
                        <span>Req</span>
                      </label>

                      <button
                        type="button"
                        onClick={() => handleRemoveItem(idx)}
                        disabled={createItems.length <= 1}
                        style={{ background: 'transparent', border: 'none', color: '#EF4444', cursor: createItems.length > 1 ? 'pointer' : 'not-allowed', opacity: createItems.length > 1 ? 1 : 0.4 }}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Calculated Totals Summary */}
              <div style={{ background: 'rgba(217, 119, 6, 0.1)', border: '1px solid rgba(217, 119, 6, 0.3)', borderRadius: '8px', padding: '0.85rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontSize: '0.75rem', color: '#D2AD36' }}>
                    Mandatory: ₦{createMandatorySum.toLocaleString('en-NG')} · Optional: ₦{createOptionalSum.toLocaleString('en-NG')}
                  </div>
                  <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#FDE68A', marginTop: '0.15rem' }}>
                    Total: ₦{createGrandTotal.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(false)}
                    className="btn-secondary"
                    style={{ padding: '0.5rem 1rem', fontSize: '0.85rem' }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="btn-primary"
                    style={{ padding: '0.5rem 1.25rem', fontSize: '0.85rem', background: '#D97706' }}
                  >
                    {submitting ? 'Saving...' : 'Save Fee Structure'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CLONE TERM MODAL */}
      {showCloneModal && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(0, 0, 0, 0.75)',
          backdropFilter: 'blur(4px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          padding: '1rem',
        }}>
          <div style={{
            background: '#0A192E',
            border: '1px solid rgba(217, 119, 6, 0.4)',
            borderRadius: '16px',
            width: '100%',
            maxWidth: '480px',
            padding: '1.75rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1.25rem',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: '0.75rem' }}>
              <h3 style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--text-primary)' }}>Clone Fee Structures Across Terms</h3>
              <button onClick={() => setShowCloneModal(false)} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
              Duplicates all active fee structures and itemized catalogs from the source term into the target term as <strong>DRAFT</strong>. Scopes that already exist in the target term will be safely skipped.
            </p>

            <form onSubmit={handleCloneSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>Source Term (Clone From)</label>
                <select
                  required
                  value={cloneSourceTermId}
                  onChange={(e) => setCloneSourceTermId(e.target.value)}
                  style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '8px', background: 'rgba(15, 23, 42, 0.9)', border: '1px solid var(--border-subtle)', color: 'var(--text-primary)', fontSize: '0.85rem' }}
                >
                  <option value="">Select source term...</option>
                  {terms.map((t) => (
                    <option key={t.id} value={t.id}>{t.name} {t.isCurrent ? '(Current)' : ''}</option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>Target Term (Clone To)</label>
                <select
                  required
                  value={cloneTargetTermId}
                  onChange={(e) => setCloneTargetTermId(e.target.value)}
                  style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '8px', background: 'rgba(15, 23, 42, 0.9)', border: '1px solid var(--border-subtle)', color: 'var(--text-primary)', fontSize: '0.85rem' }}
                >
                  <option value="">Select target term...</option>
                  {terms.filter((t) => t.id !== cloneSourceTermId).map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => setShowCloneModal(false)}
                  className="btn-secondary"
                  style={{ padding: '0.5rem 1rem', fontSize: '0.85rem' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={cloning}
                  className="btn-primary"
                  style={{ padding: '0.5rem 1.25rem', fontSize: '0.85rem', background: '#D97706' }}
                >
                  {cloning ? 'Cloning...' : 'Start Term Cloning'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* VIEW / INSPECT FEE STRUCTURE MODAL */}
      {viewingStructure && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1000,
            background: 'rgba(0,0,0,0.72)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
          }}
        >
          <div
            className="glass-panel"
            style={{
              maxWidth: '680px',
              width: '100%',
              maxHeight: '88vh',
              overflowY: 'auto',
              padding: '1.5rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '1rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem' }}>
              <div>
                <h2 style={{ fontSize: '1.2rem', fontWeight: 700, margin: 0 }}>{viewingStructure.name}</h2>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
                  {viewingStructure.class.name}
                  {viewingStructure.classArm ? ` (${viewingStructure.classArm.name})` : ''} &bull;{' '}
                  {viewingStructure.term.name} &bull;{' '}
                  {viewingStructure.campus ? viewingStructure.campus.name : 'School-Wide'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setViewingStructure(null)}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}
              >
                <X size={20} />
              </button>
            </div>

            {viewingStructure.description && (
              <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', margin: 0 }}>
                {viewingStructure.description}
              </p>
            )}

            <div className="portal-table-container">
              <table className="portal-table">
                <thead>
                  <tr>
                    <th>Fee Item</th>
                    <th>Category</th>
                    <th>Type</th>
                    <th style={{ textAlign: 'right' }}>Amount (₦)</th>
                  </tr>
                </thead>
                <tbody>
                  {viewingStructure.items.map((it) => (
                    <tr key={it.id}>
                      <td style={{ fontWeight: 600 }}>{it.name}</td>
                      <td>{it.category}</td>
                      <td>
                        <span className={`status-pill ${it.isMandatory ? 'warning' : 'success'}`}>
                          {it.isMandatory ? 'Mandatory' : 'Optional'}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 700 }}>
                        ₦{Number(it.amount).toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div
              style={{
                background: 'rgba(217, 119, 6, 0.1)',
                border: '1px solid rgba(217, 119, 6, 0.3)',
                borderRadius: '8px',
                padding: '0.85rem 1rem',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '0.5rem',
              }}
            >
              <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                Mandatory: <strong>₦{Number(viewingStructure.mandatoryAmount).toLocaleString('en-NG', { minimumFractionDigits: 2 })}</strong>{' '}
                &bull; Optional: <strong>₦{Number(viewingStructure.optionalAmount).toLocaleString('en-NG', { minimumFractionDigits: 2 })}</strong>
              </div>
              <div style={{ fontSize: '1.1rem', fontWeight: 800, color: '#D2AD36' }}>
                Total: ₦{Number(viewingStructure.totalAmount).toLocaleString('en-NG', { minimumFractionDigits: 2 })}
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
              {viewingStructure.status === 'DRAFT' && (
                <button
                  type="button"
                  onClick={() => handleOpenEditModal(viewingStructure)}
                  className="btn-primary"
                  style={{ padding: '0.5rem 1rem', fontSize: '0.85rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                >
                  <Edit3 size={14} />
                  <span>Edit Draft</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setViewingStructure(null)}
                className="btn-secondary"
                style={{ padding: '0.5rem 1rem', fontSize: '0.85rem' }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* EDIT DRAFT FEE STRUCTURE MODAL */}
      {editingStructure && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1000,
            background: 'rgba(0,0,0,0.75)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
          }}
        >
          <div
            className="glass-panel"
            style={{
              maxWidth: '720px',
              width: '100%',
              maxHeight: '90vh',
              overflowY: 'auto',
              padding: '1.5rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h2 style={{ fontSize: '1.2rem', fontWeight: 700, margin: 0 }}>
                Edit Draft Fee Structure
              </h2>
              <button
                type="button"
                onClick={() => setEditingStructure(null)}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>
                  Structure Name *
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '6px', background: '#0A192E', border: '1px solid var(--border-subtle)', color: 'white', fontSize: '0.85rem' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>
                  Description (Optional)
                </label>
                <input
                  type="text"
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '6px', background: '#0A192E', border: '1px solid var(--border-subtle)', color: 'white', fontSize: '0.85rem' }}
                />
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                  <label style={{ fontSize: '0.8rem', fontWeight: 700 }}>Fee Items</label>
                  <button
                    type="button"
                    onClick={handleAddEditItem}
                    className="btn-secondary"
                    style={{ fontSize: '0.75rem', padding: '0.35rem 0.7rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                  >
                    <Plus size={13} />
                    <span>Add Fee Item</span>
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                  {editItems.map((item, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '1.5fr 1fr 1fr auto auto',
                        gap: '0.5rem',
                        alignItems: 'center',
                      }}
                    >
                      <input
                        type="text"
                        required
                        placeholder="Item name (e.g. Excursion Levy)"
                        value={item.name}
                        onChange={(e) => handleUpdateEditItem(idx, 'name', e.target.value)}
                        style={{ padding: '0.45rem 0.6rem', borderRadius: '6px', background: '#0A192E', border: '1px solid var(--border-subtle)', color: 'white', fontSize: '0.8rem' }}
                      />
                      <select
                        value={item.category}
                        onChange={(e) => handleUpdateEditItem(idx, 'category', e.target.value)}
                        style={{ padding: '0.45rem 0.6rem', borderRadius: '6px', background: '#0A192E', border: '1px solid var(--border-subtle)', color: 'white', fontSize: '0.8rem' }}
                      >
                        {CATEGORIES.map((c) => (
                          <option key={c.value} value={c.value}>{c.label}</option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min="1"
                        required
                        placeholder="Amount (₦)"
                        value={item.amount}
                        onChange={(e) => handleUpdateEditItem(idx, 'amount', Number(e.target.value))}
                        style={{ padding: '0.45rem 0.6rem', borderRadius: '6px', background: '#0A192E', border: '1px solid var(--border-subtle)', color: '#FDE68A', fontSize: '0.8rem', fontWeight: 600 }}
                      />
                      <label style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', fontSize: '0.72rem', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={item.isMandatory}
                          onChange={(e) => handleUpdateEditItem(idx, 'isMandatory', e.target.checked)}
                        />
                        <span>Req</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => handleRemoveEditItem(idx)}
                        disabled={editItems.length <= 1}
                        style={{ background: 'transparent', border: 'none', color: '#EF4444', cursor: editItems.length > 1 ? 'pointer' : 'not-allowed', opacity: editItems.length > 1 ? 1 : 0.4 }}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div
                style={{
                  background: 'rgba(217, 119, 6, 0.1)',
                  border: '1px solid rgba(217, 119, 6, 0.3)',
                  borderRadius: '8px',
                  padding: '0.85rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <div style={{ fontSize: '0.78rem', color: '#D2AD36' }}>
                  Mandatory: ₦{editMandatorySum.toLocaleString('en-NG')} &middot; Optional: ₦{editOptionalSum.toLocaleString('en-NG')}
                </div>
                <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#FDE68A' }}>
                  Total: ₦{editGrandTotal.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => setEditingStructure(null)}
                  className="btn-secondary"
                  style={{ padding: '0.5rem 1rem', fontSize: '0.85rem' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingEdit}
                  className="btn-primary"
                  style={{ padding: '0.5rem 1.25rem', fontSize: '0.85rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                >
                  <Save size={14} />
                  <span>{isSavingEdit ? 'Saving...' : 'Save Draft Changes'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}

