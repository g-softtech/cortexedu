'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth, TenantWorkspace } from '@/context/auth-context';
import {
  Menu as MenuIcon,
  Plus,
  ArrowUp,
  ArrowDown,
  Trash2,
  Edit2,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ExternalLink,
  Link as LinkIcon,
  FolderTree,
  X,
  ChevronRight,
  Eye,
  EyeOff,
} from 'lucide-react';
import { WebsiteStudioNav } from '@/components/website/WebsiteStudioNav';
import {
  WebsiteSite,
  WebsitePage,
  WebsiteNavigationItem,
  WebsiteNavigationLocation,
} from '@/lib/website/website-types';
import {
  getWebsiteSite,
  listWebsitePages,
  getWebsiteNavigation,
  createWebsiteNavigationItem,
  updateWebsiteNavigationItem,
  deleteWebsiteNavigationItem,
  reorderWebsiteNavigation,
} from '@/lib/website/website-client';

export default function WebsiteNavigationBuilderPage() {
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
  const [activeLocation, setActiveLocation] = useState<WebsiteNavigationLocation>('HEADER');
  const [navItems, setNavItems] = useState<WebsiteNavigationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<WebsiteNavigationItem | null>(null);
  const [saving, setSaving] = useState(false);

  // Form Fields
  const [formLabel, setFormLabel] = useState('');
  const [formUrl, setFormUrl] = useState('');
  const [formPageId, setFormPageId] = useState<string>('');
  const [formParentId, setFormParentId] = useState<string>('');
  const [formTarget, setFormTarget] = useState<'_self' | '_blank'>('_self');

  const fetchNavData = useCallback(async () => {
    if (!selectedSchoolId) return;
    setLoading(true);
    try {
      const siteData = await getWebsiteSite(selectedSchoolId);
      setSite(siteData);

      const [pagesList, menuItems] = await Promise.all([
        listWebsitePages(selectedSchoolId, siteData.id),
        getWebsiteNavigation(selectedSchoolId, siteData.id, activeLocation),
      ]);

      setPages(pagesList);
      setNavItems(menuItems);
    } catch (err: any) {
      console.error('Failed to load navigation:', err);
      setNotice({ type: 'error', message: err.message || 'Failed to load navigation items.' });
    } finally {
      setLoading(false);
    }
  }, [selectedSchoolId, activeLocation]);

  useEffect(() => {
    fetchNavData();
  }, [fetchNavData]);

  // Open Create Modal
  const openCreateModal = () => {
    setEditingItem(null);
    setFormLabel('');
    setFormUrl('');
    setFormPageId('');
    setFormParentId('');
    setFormTarget('_self');
    setModalOpen(true);
  };

  // Open Edit Modal
  const openEditModal = (item: WebsiteNavigationItem) => {
    setEditingItem(item);
    setFormLabel(item.label);
    setFormUrl(item.url);
    setFormPageId(item.pageId || '');
    setFormParentId(item.parentId || '');
    setFormTarget(item.target || '_self');
    setModalOpen(true);
  };

  // Auto-fill URL when selecting an internal page
  const handlePageSelect = (pageId: string) => {
    setFormPageId(pageId);
    if (!pageId) return;
    const targetPage = pages.find((p) => p.id === pageId);
    if (targetPage) {
      if (!formLabel) {
        setFormLabel(targetPage.title);
      }
      setFormUrl(targetPage.isHome ? '/' : `/${targetPage.slug}`);
    }
  };

  // Save Item (Create or Update)
  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSchoolId || !site) return;

    setSaving(true);
    setNotice(null);

    try {
      if (editingItem) {
        const updated = await updateWebsiteNavigationItem(selectedSchoolId, site.id, editingItem.id, {
          label: formLabel.trim(),
          url: formUrl.trim(),
          pageId: formPageId || null,
          parentId: formParentId || null,
          target: formTarget,
          location: activeLocation,
        });

        setNavItems((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
        setNotice({ type: 'success', message: `Navigation item '${updated.label}' updated.` });
      } else {
        const created = await createWebsiteNavigationItem(selectedSchoolId, site.id, {
          label: formLabel.trim(),
          url: formUrl.trim(),
          pageId: formPageId || null,
          parentId: formParentId || null,
          target: formTarget,
          location: activeLocation,
          displayOrder: navItems.length,
        });

        setNavItems((prev) => [...prev, created]);
        setNotice({ type: 'success', message: `Navigation item '${created.label}' created.` });
      }
      setModalOpen(false);
    } catch (err: any) {
      console.error('Failed to save navigation item:', err);
      setNotice({ type: 'error', message: err.message || 'Failed to save navigation item.' });
    } finally {
      setSaving(false);
    }
  };

  // Delete Item
  const handleDeleteItem = async (item: WebsiteNavigationItem) => {
    if (!selectedSchoolId || !site) return;
    const confirmed = window.confirm(
      `Are you sure you want to delete navigation item '${item.label}'?`
    );
    if (!confirmed) return;

    try {
      await deleteWebsiteNavigationItem(selectedSchoolId, site.id, item.id);
      setNavItems((prev) => prev.filter((i) => i.id !== item.id));
      setNotice({ type: 'success', message: `Deleted '${item.label}'.` });
    } catch (err: any) {
      console.error('Failed to delete navigation item:', err);
      setNotice({ type: 'error', message: err.message || 'Failed to delete navigation item.' });
    }
  };

  // Move Item Up / Down
  const handleMoveItem = async (index: number, direction: 'UP' | 'DOWN') => {
    if (!selectedSchoolId || !site) return;
    const targetIndex = direction === 'UP' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= navItems.length) return;

    const newItems = [...navItems];
    const temp = newItems[index];
    newItems[index] = newItems[targetIndex];
    newItems[targetIndex] = temp;

    setNavItems(newItems);

    try {
      await reorderWebsiteNavigation(
        selectedSchoolId,
        site.id,
        newItems.map((item, i) => ({
          id: item.id,
          parentId: item.parentId || null,
          displayOrder: i,
        }))
      );
    } catch (err: any) {
      console.error('Failed to reorder navigation:', err);
      fetchNavData();
    }
  };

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
              <MenuIcon className="w-5 h-5 text-teal-400" />
              <span>Navigation Menu Builder</span>
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Structure header navbar links, dropdowns, and footer columns with internal or external destinations.
            </p>
          </div>

          <button
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold shadow-lg shadow-teal-600/30 transition"
          >
            <Plus className="w-4 h-4" />
            <span>Add Menu Item</span>
          </button>
        </div>

        {/* Location Tabs */}
        <div className="flex border-b border-slate-800 space-x-2">
          {(['HEADER', 'FOOTER'] as WebsiteNavigationLocation[]).map((loc) => (
            <button
              key={loc}
              onClick={() => setActiveLocation(loc)}
              className={`px-4 py-2 text-xs font-bold border-b-2 transition ${
                activeLocation === loc
                  ? 'border-teal-500 text-teal-400'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              {loc === 'HEADER' ? 'Header Navigation' : 'Footer Columns'}
            </button>
          ))}
        </div>

        {/* Menu Items List */}
        {loading ? (
          <div className="py-24 flex flex-col items-center justify-center text-slate-400">
            <Loader2 className="w-8 h-8 animate-spin text-teal-500 mb-2" />
            <p className="text-sm">Loading navigation items...</p>
          </div>
        ) : navItems.length === 0 ? (
          <div className="py-20 text-center border-2 border-dashed border-slate-800 rounded-2xl bg-slate-900/30">
            <MenuIcon className="w-12 h-12 text-slate-600 mx-auto mb-3" />
            <h3 className="text-sm font-bold text-white">No items in {activeLocation.toLowerCase()} menu</h3>
            <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
              Add links to your pages (e.g. Home, About, Academics, Admissions, Contact).
            </p>
            <button
              onClick={openCreateModal}
              className="mt-4 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-xs font-bold text-white transition"
            >
              Add First Link
            </button>
          </div>
        ) : (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl divide-y divide-slate-800">
            {navItems.map((item, idx) => {
              const isChild = !!item.parentId;
              return (
                <div
                  key={item.id}
                  className={`p-4 flex items-center justify-between gap-4 hover:bg-slate-850/50 transition ${
                    isChild ? 'pl-10 bg-slate-950/30' : ''
                  }`}
                >
                  <div className="flex items-center gap-3">
                    {/* Reorder Buttons */}
                    <div className="flex items-center gap-1 text-slate-500">
                      <button
                        disabled={idx === 0}
                        onClick={() => handleMoveItem(idx, 'UP')}
                        className="p-1 rounded hover:bg-slate-800 hover:text-white disabled:opacity-30 disabled:hover:bg-transparent"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        disabled={idx === navItems.length - 1}
                        onClick={() => handleMoveItem(idx, 'DOWN')}
                        className="p-1 rounded hover:bg-slate-800 hover:text-white disabled:opacity-30 disabled:hover:bg-transparent"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {isChild && <ChevronRight className="w-4 h-4 text-slate-600" />}

                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-white">{item.label}</span>
                        {item.target === '_blank' && (
                          <ExternalLink className="w-3 h-3 text-slate-500" />
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-xs text-slate-400 mt-0.5 font-mono">
                        <span>{item.url}</span>
                        {item.pageId && (
                          <span className="text-[10px] bg-slate-800 px-1.5 py-0.2 rounded text-slate-400 font-sans">
                            Internal Page
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => openEditModal(item)}
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleDeleteItem(item)}
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-red-900/40 text-slate-400 hover:text-red-300 transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Create / Edit Modal */}
        {modalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden text-white">
              <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
                <h3 className="text-base font-bold text-white">
                  {editingItem ? 'Edit Navigation Item' : 'Add Navigation Item'}
                </h3>
                <button
                  onClick={() => setModalOpen(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSaveItem} className="p-6 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Display Label *
                  </label>
                  <input
                    type="text"
                    required
                    value={formLabel}
                    onChange={(e) => setFormLabel(e.target.value)}
                    placeholder="e.g. About Us, Admissions, Contact"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-teal-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Link to Internal Page (Optional)
                  </label>
                  <select
                    value={formPageId}
                    onChange={(e) => handlePageSelect(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-teal-500"
                  >
                    <option value="">-- Choose School Page --</option>
                    {pages.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title} ({p.isHome ? 'Home' : `/${p.slug}`})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Target URL *
                  </label>
                  <input
                    type="text"
                    required
                    value={formUrl}
                    onChange={(e) => setFormUrl(e.target.value)}
                    placeholder="/admissions or https://external.link"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-teal-500 font-mono"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Parent Item (Nesting)
                    </label>
                    <select
                      value={formParentId}
                      onChange={(e) => setFormParentId(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-teal-500"
                    >
                      <option value="">Top-Level Item</option>
                      {navItems
                        .filter((i) => !i.parentId && (!editingItem || i.id !== editingItem.id))
                        .map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.label}
                          </option>
                        ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Open in
                    </label>
                    <select
                      value={formTarget}
                      onChange={(e) => setFormTarget(e.target.value as any)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-teal-500"
                    >
                      <option value="_self">Same Tab (_self)</option>
                      <option value="_blank">New Tab (_blank)</option>
                    </select>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="px-4 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-800 transition"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-5 py-2 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold transition disabled:opacity-50 flex items-center gap-2"
                  >
                    {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{editingItem ? 'Save Changes' : 'Add Item'}</span>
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
