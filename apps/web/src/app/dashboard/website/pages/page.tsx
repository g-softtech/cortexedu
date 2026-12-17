'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useAuth, TenantWorkspace } from '@/context/auth-context';
import {
  FileText,
  Plus,
  ArrowUp,
  ArrowDown,
  Edit,
  Archive,
  Star,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ExternalLink,
  Layers,
  Settings,
  Eye,
  X,
  Search,
} from 'lucide-react';
import { WebsiteStudioNav } from '@/components/website/WebsiteStudioNav';
import { WebsiteSite, WebsitePage } from '@/lib/website/website-types';
import {
  getWebsiteSite,
  listWebsitePages,
  createWebsitePage,
  updateWebsitePage,
  archiveWebsitePage,
  reorderWebsitePages,
} from '@/lib/website/website-client';

export default function WebsitePagesManagerPage() {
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
  const [pages, setPages] = useState<WebsitePage[]>([]);
  const [loading, setLoading] = useState(true);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Modals state
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [editModalPage, setEditModalPage] = useState<WebsitePage | null>(null);
  const [saving, setSaving] = useState(false);

  // Form Fields for Create / Edit
  const [formTitle, setFormTitle] = useState('');
  const [formSlug, setFormSlug] = useState('');
  const [formIsHome, setFormIsHome] = useState(false);
  const [formStatus, setFormStatus] = useState<'DRAFT' | 'PUBLISHED'>('DRAFT');
  const [formMetaTitle, setFormMetaTitle] = useState('');
  const [formMetaDescription, setFormMetaDescription] = useState('');

  // Auto-slug generation helper
  const slugify = (text: string) => {
    return text
      .toLowerCase()
      .trim()
      .replace(/[^\w\s-]/g, '')
      .replace(/[\s_-]+/g, '-')
      .replace(/^-+|-+$/g, '');
  };

  const handleTitleChange = (val: string, isCreate: boolean) => {
    setFormTitle(val);
    if (isCreate) {
      setFormSlug(slugify(val));
    }
  };

  const fetchPagesData = useCallback(async () => {
    if (!selectedSchoolId) return;
    setLoading(true);
    try {
      const siteData = await getWebsiteSite(selectedSchoolId);
      setSite(siteData);
      const pagesList = await listWebsitePages(selectedSchoolId, siteData.id, includeArchived);
      setPages(pagesList);
    } catch (err: any) {
      console.error('Failed to load website pages:', err);
      setNotice({ type: 'error', message: err.message || 'Failed to load website pages.' });
    } finally {
      setLoading(false);
    }
  }, [selectedSchoolId, includeArchived]);

  useEffect(() => {
    fetchPagesData();
  }, [fetchPagesData]);

  // Handle Create Page
  const handleCreatePage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSchoolId || !site) return;

    setSaving(true);
    setNotice(null);

    try {
      const newPage = await createWebsitePage(selectedSchoolId, site.id, {
        title: formTitle.trim(),
        slug: formIsHome ? 'home' : formSlug.trim(),
        isHome: formIsHome,
        metaTitle: formMetaTitle.trim() || undefined,
        metaDescription: formMetaDescription.trim() || undefined,
        displayOrder: pages.length,
      });

      setPages((prev) => [...prev, newPage]);
      setCreateModalOpen(false);
      setFormTitle('');
      setFormSlug('');
      setFormIsHome(false);
      setFormMetaTitle('');
      setFormMetaDescription('');
      setNotice({ type: 'success', message: `Page '${newPage.title}' created successfully!` });
    } catch (err: any) {
      console.error('Failed to create page:', err);
      setNotice({ type: 'error', message: err.message || 'Failed to create page.' });
    } finally {
      setSaving(false);
    }
  };

  // Open Edit Modal
  const openEditModal = (page: WebsitePage) => {
    setEditModalPage(page);
    setFormTitle(page.title);
    setFormSlug(page.slug);
    setFormIsHome(page.isHome);
    setFormStatus(page.status === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT');
    setFormMetaTitle(page.metaTitle || '');
    setFormMetaDescription(page.metaDescription || '');
  };

  // Handle Update Page
  const handleUpdatePage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSchoolId || !site || !editModalPage) return;

    setSaving(true);
    setNotice(null);

    try {
      const updated = await updateWebsitePage(selectedSchoolId, editModalPage.id, site.id, {
        title: formTitle.trim(),
        slug: formIsHome ? 'home' : formSlug.trim(),
        isHome: formIsHome,
        status: formStatus,
        metaTitle: formMetaTitle.trim() || undefined,
        metaDescription: formMetaDescription.trim() || undefined,
      });

      setPages((prev) =>
        prev.map((p) => {
          if (p.id === updated.id) return updated;
          if (updated.isHome && p.id !== updated.id) {
            return { ...p, isHome: false };
          }
          return p;
        })
      );

      setEditModalPage(null);
      setNotice({ type: 'success', message: `Page '${updated.title}' updated successfully!` });
    } catch (err: any) {
      console.error('Failed to update page:', err);
      setNotice({ type: 'error', message: err.message || 'Failed to update page.' });
    } finally {
      setSaving(false);
    }
  };

  // Handle Archive Page
  const handleArchivePage = async (page: WebsitePage) => {
    if (!selectedSchoolId || !site) return;
    if (page.isHome) {
      setNotice({
        type: 'error',
        message: 'The designated Home page cannot be archived. Designate another page first.',
      });
      return;
    }

    const confirmed = window.confirm(
      `Are you sure you want to archive page '${page.title}'? It will be removed from navigation and public view.`
    );
    if (!confirmed) return;

    try {
      const archived = await archiveWebsitePage(selectedSchoolId, page.id, site.id);
      if (includeArchived) {
        setPages((prev) => prev.map((p) => (p.id === archived.id ? archived : p)));
      } else {
        setPages((prev) => prev.filter((p) => p.id !== archived.id));
      }
      setNotice({ type: 'success', message: `Page '${page.title}' archived successfully.` });
    } catch (err: any) {
      console.error('Failed to archive page:', err);
      setNotice({ type: 'error', message: err.message || 'Failed to archive page.' });
    }
  };

  // Move Page Up / Down
  const handleMovePage = async (index: number, direction: 'UP' | 'DOWN') => {
    if (!selectedSchoolId || !site) return;
    const targetIndex = direction === 'UP' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= pages.length) return;

    const newPages = [...pages];
    const temp = newPages[index];
    newPages[index] = newPages[targetIndex];
    newPages[targetIndex] = temp;

    setPages(newPages);

    try {
      await reorderWebsitePages(
        selectedSchoolId,
        site.id,
        newPages.map((p) => p.id)
      );
    } catch (err: any) {
      console.error('Failed to reorder pages:', err);
      fetchPagesData();
    }
  };

  const filteredPages = pages.filter((p) =>
    p.title.toLowerCase().includes(search.toLowerCase()) ||
    p.slug.toLowerCase().includes(search.toLowerCase())
  );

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
              <FileText className="w-5 h-5 text-indigo-400" />
              <span>Page Manager</span>
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Organize your website hierarchy, designate home page, edit SEO tags, and arrange section blocks.
            </p>
          </div>

          <button
            onClick={() => {
              setFormTitle('');
              setFormSlug('');
              setFormIsHome(pages.length === 0);
              setFormMetaTitle('');
              setFormMetaDescription('');
              setCreateModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-lg shadow-indigo-600/30 transition"
          >
            <Plus className="w-4 h-4" />
            <span>Create Page</span>
          </button>
        </div>

        {/* Filters & Search */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="relative w-full max-w-xs">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Filter pages by title or slug..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-slate-900 border border-slate-800 rounded-lg pl-9 pr-4 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-400 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(e) => setIncludeArchived(e.target.checked)}
              className="rounded bg-slate-900 border-slate-800 text-indigo-600 focus:ring-0"
            />
            <span>Include archived pages</span>
          </label>
        </div>

        {/* Pages Table */}
        {loading ? (
          <div className="py-24 flex flex-col items-center justify-center text-slate-400">
            <Loader2 className="w-8 h-8 animate-spin text-indigo-500 mb-2" />
            <p className="text-sm">Loading pages...</p>
          </div>
        ) : filteredPages.length === 0 ? (
          <div className="py-20 text-center border-2 border-dashed border-slate-800 rounded-2xl bg-slate-900/30">
            <FileText className="w-12 h-12 text-slate-600 mx-auto mb-3" />
            <h3 className="text-sm font-bold text-white">No pages found</h3>
            <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
              Get started by creating your primary school pages (e.g. Home, About Us, Admissions, Academics).
            </p>
            <button
              onClick={() => {
                setFormTitle('Home');
                setFormSlug('home');
                setFormIsHome(true);
                setCreateModalOpen(true);
              }}
              className="mt-4 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white transition"
            >
              Create Home Page
            </button>
          </div>
        ) : (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
            <div className="divide-y divide-slate-800">
              {filteredPages.map((page, idx) => {
                const isPublished = page.status === 'PUBLISHED';
                const isArchived = page.status === 'ARCHIVED';

                return (
                  <div
                    key={page.id}
                    className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-850/50 transition group"
                  >
                    {/* Left details */}
                    <div className="flex items-start gap-4">
                      {/* Reorder controls */}
                      <div className="flex flex-col items-center gap-1 text-slate-500 pt-0.5">
                        <button
                          disabled={idx === 0}
                          onClick={() => handleMovePage(idx, 'UP')}
                          className="p-1 rounded hover:bg-slate-800 hover:text-white disabled:opacity-30 disabled:hover:bg-transparent"
                          title="Move up"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          disabled={idx === filteredPages.length - 1}
                          onClick={() => handleMovePage(idx, 'DOWN')}
                          className="p-1 rounded hover:bg-slate-800 hover:text-white disabled:opacity-30 disabled:hover:bg-transparent"
                          title="Move down"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-sm font-bold text-white group-hover:text-indigo-400 transition">
                            {page.title}
                          </h3>

                          {page.isHome && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
                              <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                              HOME
                            </span>
                          )}

                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wider ${
                              isPublished
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                : isArchived
                                ? 'bg-red-500/20 text-red-300 border border-red-500/30'
                                : 'bg-slate-700/50 text-slate-300 border border-slate-600'
                            }`}
                          >
                            {page.status}
                          </span>
                        </div>

                        <div className="flex items-center gap-4 text-xs text-slate-400 mt-1">
                          <span className="font-mono text-slate-500">
                            /{site?.subdomain ? `schools/${site.subdomain}/` : ''}
                            {page.isHome ? '' : page.slug}
                          </span>
                          <span>•</span>
                          <span className="text-slate-400">
                            {(page.sections || []).length} sections
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Right actions */}
                    <div className="flex items-center gap-2 self-end sm:self-center">
                      <Link
                        href={`/dashboard/website/pages/${page.id}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-sm transition"
                      >
                        <Layers className="w-3.5 h-3.5" />
                        <span>Edit Blocks</span>
                      </Link>

                      <button
                        onClick={() => openEditModal(page)}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition"
                        title="Edit Page Settings & SEO"
                      >
                        <Settings className="w-4 h-4" />
                      </button>

                      {!isArchived && !page.isHome && (
                        <button
                          onClick={() => handleArchivePage(page)}
                          className="p-1.5 rounded-lg bg-slate-800 hover:bg-red-900/40 text-slate-400 hover:text-red-300 transition"
                          title="Archive Page"
                        >
                          <Archive className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Create Page Modal */}
        {createModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden text-white">
              <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
                <h3 className="text-base font-bold text-white">Create New Page</h3>
                <button
                  onClick={() => setCreateModalOpen(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleCreatePage} className="p-6 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Page Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={formTitle}
                    onChange={(e) => handleTitleChange(e.target.value, true)}
                    placeholder="e.g. Admissions, About Us, Academics"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    URL Slug *
                  </label>
                  <input
                    type="text"
                    required
                    disabled={formIsHome}
                    value={formIsHome ? 'home' : formSlug}
                    onChange={(e) => setFormSlug(slugify(e.target.value))}
                    placeholder="admissions"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 font-mono disabled:opacity-50"
                  />
                </div>

                <div className="pt-1">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={formIsHome}
                      onChange={(e) => setFormIsHome(e.target.checked)}
                      className="rounded bg-slate-950 border-slate-800 text-indigo-600 focus:ring-0"
                    />
                    <span className="text-xs font-medium text-slate-200">
                      Designate as Primary School Home Page
                    </span>
                  </label>
                </div>

                <div className="pt-2 border-t border-slate-800 space-y-3">
                  <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                    SEO & Social Graph
                  </h4>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Meta Title (Title tag)
                    </label>
                    <input
                      type="text"
                      value={formMetaTitle}
                      onChange={(e) => setFormMetaTitle(e.target.value)}
                      placeholder="Admissions & Enrollment | St. Jude Academy"
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Meta Description
                    </label>
                    <textarea
                      rows={2}
                      value={formMetaDescription}
                      onChange={(e) => setFormMetaDescription(e.target.value)}
                      placeholder="Discover enrollment requirements, tuition fees, and admission criteria..."
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => setCreateModalOpen(false)}
                    className="px-4 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-800 transition"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition disabled:opacity-50 flex items-center gap-2"
                  >
                    {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Create Page</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Edit Page Settings Modal */}
        {editModalPage && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden text-white">
              <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
                <h3 className="text-base font-bold text-white">Edit Page Settings</h3>
                <button
                  onClick={() => setEditModalPage(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleUpdatePage} className="p-6 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Page Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    URL Slug *
                  </label>
                  <input
                    type="text"
                    required
                    disabled={formIsHome}
                    value={formIsHome ? 'home' : formSlug}
                    onChange={(e) => setFormSlug(slugify(e.target.value))}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 font-mono disabled:opacity-50"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Publication Status
                    </label>
                    <select
                      value={formStatus}
                      onChange={(e) => setFormStatus(e.target.value as any)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                    >
                      <option value="DRAFT">Draft</option>
                      <option value="PUBLISHED">Published</option>
                    </select>
                  </div>

                  <div className="flex items-center pt-5">
                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={formIsHome}
                        onChange={(e) => setFormIsHome(e.target.checked)}
                        className="rounded bg-slate-950 border-slate-800 text-indigo-600 focus:ring-0"
                      />
                      <span className="text-xs font-medium text-slate-200">Home Page</span>
                    </label>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-800 space-y-3">
                  <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                    SEO & Social Graph
                  </h4>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Meta Title
                    </label>
                    <input
                      type="text"
                      value={formMetaTitle}
                      onChange={(e) => setFormMetaTitle(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Meta Description
                    </label>
                    <textarea
                      rows={2}
                      value={formMetaDescription}
                      onChange={(e) => setFormMetaDescription(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => setEditModalPage(null)}
                    className="px-4 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-800 transition"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition disabled:opacity-50 flex items-center gap-2"
                  >
                    {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Save Changes</span>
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
