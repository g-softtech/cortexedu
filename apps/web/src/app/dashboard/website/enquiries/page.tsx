'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth, TenantWorkspace } from '@/context/auth-context';
import {
  Inbox,
  Search,
  Filter,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Phone,
  Mail,
  User,
  GraduationCap,
  Calendar,
  Clock,
  ArrowRight,
  UserCheck,
  Archive,
  Eye,
  X,
  MessageSquare,
  FileCheck,
} from 'lucide-react';
import { WebsiteStudioNav } from '@/components/website/WebsiteStudioNav';
import {
  WebsiteSite,
  WebsiteEnquiry,
  WebsiteEnquiryStatus,
} from '@/lib/website/website-types';
import {
  getWebsiteSite,
  listWebsiteEnquiries,
  getWebsiteEnquiry,
  triageWebsiteEnquiry,
  convertWebsiteEnquiryLinkExisting,
} from '@/lib/website/website-client';

const STATUS_CONFIG: Record<
  WebsiteEnquiryStatus,
  { label: string; bg: string; text: string; border: string }
> = {
  NEW: {
    label: 'New Lead',
    bg: 'bg-amber-500/10',
    text: 'text-amber-300',
    border: 'border-amber-500/20',
  },
  CONTACTED: {
    label: 'Contacted',
    bg: 'bg-blue-500/10',
    text: 'text-blue-300',
    border: 'border-blue-500/20',
  },
  SCHEDULED_TOUR: {
    label: 'Tour Scheduled',
    bg: 'bg-purple-500/10',
    text: 'text-purple-300',
    border: 'border-purple-500/20',
  },
  CONVERTED: {
    label: 'Enrolled / Converted',
    bg: 'bg-emerald-500/10',
    text: 'text-emerald-300',
    border: 'border-emerald-500/20',
  },
  ARCHIVED: {
    label: 'Archived',
    bg: 'bg-slate-700/30',
    text: 'text-slate-400',
    border: 'border-slate-700/50',
  },
};

export default function WebsiteEnquiriesInboxPage() {
  const { user, activeWorkspace, workspaces } = useAuth();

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
    if (!selectedSchoolId && availableSchools.length > 0) {
      setSelectedSchoolId(availableSchools[0].id);
    }
  }, [availableSchools, selectedSchoolId]);

  const [site, setSite] = useState<WebsiteSite | null>(null);
  const [enquiries, setEnquiries] = useState<WebsiteEnquiry[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<WebsiteEnquiryStatus | 'ALL'>('ALL');
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Detail Modal / Triage State
  const [selectedEnquiry, setSelectedEnquiry] = useState<WebsiteEnquiry | null>(null);
  const [triageStatus, setTriageStatus] = useState<WebsiteEnquiryStatus>('NEW');
  const [triageNotes, setTriageNotes] = useState('');
  const [triaging, setTriaging] = useState(false);

  // Conversion Modal State (Workflow A)
  const [convertModalOpen, setConvertModalOpen] = useState(false);
  const [convertStudentId, setConvertStudentId] = useState('');
  const [convertNotes, setConvertNotes] = useState('');
  const [converting, setConverting] = useState(false);

  const fetchEnquiries = useCallback(async () => {
    if (!selectedSchoolId) return;
    setLoading(true);
    try {
      const siteData = await getWebsiteSite(selectedSchoolId);
      setSite(siteData);

      const res = await listWebsiteEnquiries(selectedSchoolId, siteData.id, {
        status: statusFilter === 'ALL' ? undefined : statusFilter,
        limit: 50,
      });

      setEnquiries(res.items || []);
    } catch (err: any) {
      console.error('Failed to load enquiries:', err);
      setNotice({ type: 'error', message: err.message || 'Failed to load enquiries.' });
    } finally {
      setLoading(false);
    }
  }, [selectedSchoolId, statusFilter]);

  useEffect(() => {
    fetchEnquiries();
  }, [fetchEnquiries]);

  // Open Enquiry Detail
  const openEnquiryDetail = (enq: WebsiteEnquiry) => {
    setSelectedEnquiry(enq);
    setTriageStatus(enq.status);
    setTriageNotes(enq.triageNotes || '');
  };

  // Submit Triage Status Update
  const handleTriageSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSchoolId || !selectedEnquiry) return;

    setTriaging(true);
    setNotice(null);

    try {
      const updated = await triageWebsiteEnquiry(selectedSchoolId, selectedEnquiry.id, {
        status: triageStatus,
        triageNotes: triageNotes.trim() || undefined,
      });

      setEnquiries((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setSelectedEnquiry(updated);
      setNotice({ type: 'success', message: `Status updated to ${triageStatus}.` });
    } catch (err: any) {
      console.error('Triage failed:', err);
      setNotice({ type: 'error', message: err.message || 'Failed to update enquiry status.' });
    } finally {
      setTriaging(false);
    }
  };

  // Submit Conversion (Workflow A - Link to Student)
  const handleConversionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSchoolId || !selectedEnquiry || !convertStudentId) return;

    setConverting(true);
    setNotice(null);

    try {
      const converted = await convertWebsiteEnquiryLinkExisting(
        selectedSchoolId,
        selectedEnquiry.id,
        {
          studentId: convertStudentId.trim(),
          notes: convertNotes.trim() || undefined,
        }
      );

      setEnquiries((prev) => prev.map((item) => (item.id === converted.id ? converted : item)));
      setSelectedEnquiry(converted);
      setConvertModalOpen(false);
      setConvertStudentId('');
      setConvertNotes('');
      setNotice({
        type: 'success',
        message: 'Enquiry converted and linked to student record successfully!',
      });
    } catch (err: any) {
      console.error('Conversion failed:', err);
      setNotice({ type: 'error', message: err.message || 'Failed to convert enquiry.' });
    } finally {
      setConverting(false);
    }
  };

  const filteredEnquiries = enquiries.filter((e) => {
    const pName = e.parentName || e.senderName || '';
    const pEmail = e.email || e.senderEmail || '';
    const pStudent = e.studentName || e.childName || '';
    const pGrade = e.prospectiveGrade || e.targetGrade || '';

    return (
      pName.toLowerCase().includes(search.toLowerCase()) ||
      pEmail.toLowerCase().includes(search.toLowerCase()) ||
      pStudent.toLowerCase().includes(search.toLowerCase()) ||
      pGrade.toLowerCase().includes(search.toLowerCase())
    );
  });

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col">
      <WebsiteStudioNav
        site={site}
        schoolId={selectedSchoolId}
        schools={availableSchools}
        onSelectSchool={setSelectedSchoolId}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {/* Notice alert */}
        {notice && (
          <div
            className={`p-4 rounded-xl border flex items-center justify-between gap-3 text-sm transition ${
              notice.type === 'success'
                ? 'bg-emerald-950/60 border-emerald-800 text-emerald-200'
                : 'bg-red-950/60 border-red-800 text-red-200'
            }`}
          >
            <div className="flex items-center gap-2">
              {notice.type === 'success' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="w-5 h-5 text-red-400 shrink-0" />
              )}
              <span>{notice.message}</span>
            </div>
            <button
              onClick={() => setNotice(null)}
              className="text-xs opacity-70 hover:opacity-100 font-semibold"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-5">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
              <Inbox className="w-5 h-5 text-amber-400" />
              <span>Admissions Enquiries Inbox</span>
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Review incoming public website parent leads, manage consultation pipelines, and convert prospective students.
            </p>
          </div>
        </div>

        {/* Status Filter Tabs & Search */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex space-x-1 border border-slate-800 rounded-xl p-1 bg-slate-900 overflow-x-auto">
            {(['ALL', 'NEW', 'CONTACTED', 'SCHEDULED_TOUR', 'CONVERTED', 'ARCHIVED'] as const).map(
              (st) => (
                <button
                  key={st}
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                    statusFilter === st
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  {st === 'ALL'
                    ? 'All Leads'
                    : st === 'NEW'
                    ? 'New'
                    : st === 'CONTACTED'
                    ? 'Contacted'
                    : st === 'SCHEDULED_TOUR'
                    ? 'Tour Scheduled'
                    : st === 'CONVERTED'
                    ? 'Converted'
                    : 'Archived'}
                </button>
              )
            )}
          </div>

          <div className="relative w-full max-w-xs">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Filter by parent, student, or grade..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-slate-900 border border-slate-800 rounded-lg pl-9 pr-4 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
            />
          </div>
        </div>

        {/* Enquiries Table */}
        {loading ? (
          <div className="py-24 flex flex-col items-center justify-center text-slate-400">
            <Loader2 className="w-8 h-8 animate-spin text-amber-500 mb-2" />
            <p className="text-sm">Loading enquiries...</p>
          </div>
        ) : filteredEnquiries.length === 0 ? (
          <div className="py-20 text-center border-2 border-dashed border-slate-800 rounded-2xl bg-slate-900/30">
            <Inbox className="w-12 h-12 text-slate-600 mx-auto mb-3" />
            <h3 className="text-sm font-bold text-white">No enquiries match this filter</h3>
            <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
              Parent admissions submissions from your published public school website appear here instantly.
            </p>
          </div>
        ) : (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl divide-y divide-slate-800">
            {filteredEnquiries.map((enq) => {
              const cfg = STATUS_CONFIG[enq.status] || STATUS_CONFIG.NEW;
              const pName = enq.parentName || enq.senderName || 'Parent';
              const pEmail = enq.email || enq.senderEmail || '';
              const pPhone = enq.phone || enq.senderPhone || '';
              const pStudent = enq.studentName || enq.childName;
              const pGrade = enq.prospectiveGrade || enq.targetGrade;
              const subDate = enq.submittedAt || enq.createdAt;

              return (
                <div
                  key={enq.id}
                  onClick={() => openEnquiryDetail(enq)}
                  className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-850/50 cursor-pointer transition"
                >
                  <div className="flex items-start gap-4">
                    <div className="w-10 h-10 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 flex items-center justify-center shrink-0 font-bold text-sm">
                      {pName.slice(0, 1).toUpperCase()}
                    </div>

                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="text-sm font-bold text-white">{pName}</h4>
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border uppercase tracking-wider ${cfg.bg} ${cfg.text} ${cfg.border}`}
                        >
                          {cfg.label}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400 mt-1">
                        <span className="flex items-center gap-1">
                          <Mail className="w-3 h-3 text-slate-500" />
                          <span>{pEmail}</span>
                        </span>
                        {pPhone && (
                          <span className="flex items-center gap-1">
                            <Phone className="w-3 h-3 text-slate-500" />
                            <span>{pPhone}</span>
                          </span>
                        )}
                        {pStudent && (
                          <span className="flex items-center gap-1 text-indigo-300">
                            <GraduationCap className="w-3 h-3" />
                            <span>
                              {pStudent} {pGrade ? `(${pGrade})` : ''}
                            </span>
                          </span>
                        )}
                      </div>

                      {enq.message && (
                        <p className="text-xs text-slate-400 mt-2 line-clamp-1 italic">
                          &ldquo;{enq.message}&rdquo;
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 self-end sm:self-center text-xs text-slate-500">
                    <div className="flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      <span>{new Date(subDate).toLocaleDateString()}</span>
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-600" />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Enquiry Detail Drawer / Modal */}
        {selectedEnquiry && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden text-white">
              {/* Header */}
              <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
                <div className="flex items-center gap-2">
                  <Inbox className="w-5 h-5 text-amber-400" />
                  <h3 className="text-base font-bold text-white">Admissions Enquiry Details</h3>
                </div>
                <button
                  onClick={() => setSelectedEnquiry(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Body */}
              <div className="flex-1 overflow-y-auto p-6 space-y-6">
                {/* Parent & Student Summary */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-950 border border-slate-800 rounded-xl p-4">
                  <div>
                    <h5 className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                      Parent / Guardian
                    </h5>
                    <p className="text-sm font-bold text-white mt-0.5">
                      {selectedEnquiry.parentName || selectedEnquiry.senderName}
                    </p>
                    <p className="text-xs text-slate-400 mt-0.5">{selectedEnquiry.email || selectedEnquiry.senderEmail}</p>
                    <p className="text-xs text-slate-400">{selectedEnquiry.phone || selectedEnquiry.senderPhone}</p>
                  </div>

                  <div>
                    <h5 className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                      Prospective Student
                    </h5>
                    <p className="text-sm font-bold text-indigo-300 mt-0.5">
                      {selectedEnquiry.studentName || selectedEnquiry.childName || 'Not specified'}
                    </p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Grade Level:{' '}
                      <span className="text-white font-medium">
                        {selectedEnquiry.prospectiveGrade || selectedEnquiry.targetGrade || 'General'}
                      </span>
                    </p>
                    <p className="text-[11px] text-slate-500 mt-1">
                      Submitted:{' '}
                      {new Date(selectedEnquiry.submittedAt || selectedEnquiry.createdAt).toLocaleString(undefined, {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </p>
                  </div>
                </div>

                {/* Parent Inquiry Message */}
                <div>
                  <h5 className="text-xs font-bold text-slate-300 mb-2 flex items-center gap-1.5">
                    <MessageSquare className="w-4 h-4 text-indigo-400" />
                    <span>Parent Message / Specific Questions</span>
                  </h5>
                  <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 text-xs text-slate-200 leading-relaxed">
                    {selectedEnquiry.message || 'No additional message supplied.'}
                  </div>
                </div>

                {/* Conversion Banner (if converted) */}
                {selectedEnquiry.convertedStudentId && (
                  <div className="bg-emerald-950/40 border border-emerald-800 rounded-xl p-4 flex items-center gap-3 text-xs text-emerald-200">
                    <FileCheck className="w-5 h-5 text-emerald-400 shrink-0" />
                    <div>
                      <div className="font-bold">Converted to Student Enrollment</div>
                      <div className="text-[11px] text-emerald-400 font-mono mt-0.5">
                        Student ID: {selectedEnquiry.convertedStudentId}
                      </div>
                    </div>
                  </div>
                )}

                {/* Triage Status Form */}
                <form
                  onSubmit={handleTriageSubmit}
                  className="bg-slate-950/50 border border-slate-800 rounded-xl p-4 space-y-4"
                >
                  <h5 className="text-xs font-bold text-white uppercase tracking-wider">
                    Pipeline Triage & Notes
                  </h5>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Update Status
                    </label>
                    <select
                      value={triageStatus}
                      onChange={(e) => setTriageStatus(e.target.value as any)}
                      className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                    >
                      <option value="NEW">New Lead</option>
                      <option value="CONTACTED">Contacted by Admissions Office</option>
                      <option value="SCHEDULED_TOUR">Campus Tour Scheduled</option>
                      <option value="CONVERTED">Converted / Enrolled</option>
                      <option value="ARCHIVED">Archived / Closed</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Triage Staff Notes
                    </label>
                    <textarea
                      rows={3}
                      value={triageNotes}
                      onChange={(e) => setTriageNotes(e.target.value)}
                      placeholder="e.g. Phone consultation held on Nov 24. Mother requested scholarship prospectus."
                      className="w-full bg-slate-900 border border-slate-800 rounded-lg p-3 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div className="flex items-center justify-between pt-2">
                    {!selectedEnquiry.convertedStudentId && (
                      <button
                        type="button"
                        onClick={() => setConvertModalOpen(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 text-xs font-semibold transition"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>Link to Student (Workflow A)</span>
                      </button>
                    )}

                    <button
                      type="submit"
                      disabled={triaging}
                      className="ml-auto px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition disabled:opacity-50 flex items-center gap-2"
                    >
                      {triaging && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>Save Triage</span>
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>
        )}

        {/* Workflow A Conversion Modal */}
        {convertModalOpen && selectedEnquiry && (
          <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden text-white">
              <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
                <h3 className="text-base font-bold text-white">Convert to Student Enrollment</h3>
                <button
                  onClick={() => setConvertModalOpen(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleConversionSubmit} className="p-6 space-y-4">
                <p className="text-xs text-slate-400">
                  Link prospective applicant &apos;{selectedEnquiry.studentName || selectedEnquiry.parentName}&apos; to an existing student profile.
                </p>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Student ID (UUID) *
                  </label>
                  <input
                    type="text"
                    required
                    value={convertStudentId}
                    onChange={(e) => setConvertStudentId(e.target.value)}
                    placeholder="e.g. 550e8400-e29b-41d4-a716-446655440000"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-emerald-500 font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Conversion Notes (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={convertNotes}
                    onChange={(e) => setConvertNotes(e.target.value)}
                    placeholder="Admitted for Grade 7 following entrance assessment."
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg p-3 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => setConvertModalOpen(false)}
                    className="px-4 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-800 transition"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!convertStudentId || converting}
                    className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition disabled:opacity-50 flex items-center gap-2"
                  >
                    {converting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Confirm Conversion</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
