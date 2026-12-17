'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useAuth, TenantWorkspace } from '@/context/auth-context';
import {
  Image as ImageIcon,
  Upload,
  Search,
  Trash2,
  Edit2,
  Copy,
  Check,
  CheckCircle2,
  AlertCircle,
  Loader2,
  FileText,
  ExternalLink,
  X,
  Filter,
} from 'lucide-react';
import { WebsiteStudioNav } from '@/components/website/WebsiteStudioNav';
import { WebsiteSite, WebsiteMediaAsset } from '@/lib/website/website-types';
import {
  getWebsiteSite,
  listWebsiteMedia,
  presignMediaUpload,
  confirmMediaUpload,
  updateWebsiteMedia,
  deleteWebsiteMedia,
} from '@/lib/website/website-client';
import { resolveWebsiteUploadUrl } from '@/components/website/media-upload-helpers';

export default function WebsiteMediaLibraryPage() {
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
  const [assets, setAssets] = useState<WebsiteMediaAsset[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Upload modal / state
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadAltText, setUploadAltText] = useState('');
  const [uploadCaption, setUploadCaption] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Edit metadata modal
  const [editingAsset, setEditingAsset] = useState<WebsiteMediaAsset | null>(null);
  const [editAltText, setEditAltText] = useState('');
  const [editCaption, setEditCaption] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const fetchMedia = useCallback(async () => {
    if (!selectedSchoolId) return;
    setLoading(true);
    try {
      const siteData = await getWebsiteSite(selectedSchoolId);
      setSite(siteData);
      const res = await listWebsiteMedia(selectedSchoolId, siteData.id, { limit: 100 });
      setAssets(res.items);
    } catch (err: any) {
      console.error('Failed to load media assets:', err);
      setNotice({ type: 'error', message: err.message || 'Failed to load media assets.' });
    } finally {
      setLoading(false);
    }
  }, [selectedSchoolId]);

  useEffect(() => {
    fetchMedia();
  }, [fetchMedia]);

  // Handle direct presigned upload
  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSchoolId || !site || !uploadFile) return;

    setUploading(true);
    setUploadError(null);

    try {
      // 1. Presign
      const presign = await presignMediaUpload(selectedSchoolId, site.id, {
        originalFileName: uploadFile.name,
        mimeType: uploadFile.type,
        fileSizeBytes: uploadFile.size,
      } as any);

      // 2. Direct binary upload to R2 / Storage Provider
      const targetUploadUrl = resolveWebsiteUploadUrl(presign.uploadUrl);
      const putRes = await fetch(targetUploadUrl, {
        method: 'PUT',
        headers: {
          'Content-Type': uploadFile.type,
        },
        body: uploadFile,
      });

      if (!putRes.ok) {
        throw new Error(`Upload storage error (status ${putRes.status})`);
      }

      // 3. Confirm upload
      const confirmed = await confirmMediaUpload(selectedSchoolId, site.id, {
        storageKey: presign.storageKey,
        originalFileName: uploadFile.name,
        mimeType: uploadFile.type,
        fileSizeBytes: uploadFile.size,
        altText: uploadAltText.trim() || undefined,
        caption: uploadCaption.trim() || undefined,
      } as any);

      setAssets((prev) => [confirmed, ...prev]);
      setUploadModalOpen(false);
      setUploadFile(null);
      setUploadAltText('');
      setUploadCaption('');
      setNotice({ type: 'success', message: `Uploaded and verified '${confirmed.originalName}'!` });
    } catch (err: any) {
      console.error('Upload failed:', err);
      setUploadError(err.message || 'Upload failed. Verify image format and size.');
    } finally {
      setUploading(false);
    }
  };

  // Open Edit Metadata Modal
  const openEditModal = (asset: WebsiteMediaAsset) => {
    setEditingAsset(asset);
    setEditAltText(asset.altText || '');
    setEditCaption(asset.caption || '');
  };

  // Save Edit Metadata
  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSchoolId || !site || !editingAsset) return;

    setSavingEdit(true);
    try {
      const updated = await updateWebsiteMedia(selectedSchoolId, site.id, editingAsset.id, {
        altText: editAltText.trim() || undefined,
        caption: editCaption.trim() || undefined,
      });

      setAssets((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      setEditingAsset(null);
      setNotice({ type: 'success', message: 'Asset metadata updated.' });
    } catch (err: any) {
      console.error('Failed to update asset metadata:', err);
      setNotice({ type: 'error', message: err.message || 'Failed to update metadata.' });
    } finally {
      setSavingEdit(false);
    }
  };

  // Delete Asset
  const handleDeleteAsset = async (asset: WebsiteMediaAsset) => {
    if (!selectedSchoolId || !site) return;
    const confirmed = window.confirm(
      `Are you sure you want to delete '${asset.originalName}'? If it is referenced in section blocks, deletion may be rejected.`
    );
    if (!confirmed) return;

    try {
      await deleteWebsiteMedia(selectedSchoolId, site.id, asset.id);
      setAssets((prev) => prev.filter((a) => a.id !== asset.id));
      setNotice({ type: 'success', message: `Deleted '${asset.originalName}'.` });
    } catch (err: any) {
      console.error('Failed to delete asset:', err);
      setNotice({ type: 'error', message: err.message || 'Failed to delete asset.' });
    }
  };

  // Copy URL
  const handleCopyUrl = (asset: WebsiteMediaAsset) => {
    navigator.clipboard.writeText(asset.publicUrl);
    setCopiedId(asset.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const filteredAssets = assets.filter(
    (a) =>
      a.originalName.toLowerCase().includes(search.toLowerCase()) ||
      (a.altText && a.altText.toLowerCase().includes(search.toLowerCase()))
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
              <ImageIcon className="w-5 h-5 text-purple-400" />
              <span>Media Library</span>
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Store and optimize high-resolution campus photos, brochures, and documents with presigned verification.
            </p>
          </div>

          <button
            onClick={() => {
              setUploadFile(null);
              setUploadAltText('');
              setUploadCaption('');
              setUploadError(null);
              setUploadModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold shadow-lg shadow-purple-600/30 transition"
          >
            <Upload className="w-4 h-4" />
            <span>Upload Media</span>
          </button>
        </div>

        {/* Search */}
        <div className="relative w-full max-w-xs">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search media by filename or alt text..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-slate-900 border border-slate-800 rounded-lg pl-9 pr-4 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-purple-500"
          />
        </div>

        {/* Media Grid */}
        {loading ? (
          <div className="py-24 flex flex-col items-center justify-center text-slate-400">
            <Loader2 className="w-8 h-8 animate-spin text-purple-500 mb-2" />
            <p className="text-sm">Loading media library...</p>
          </div>
        ) : filteredAssets.length === 0 ? (
          <div className="py-20 text-center border-2 border-dashed border-slate-800 rounded-2xl bg-slate-900/30">
            <ImageIcon className="w-12 h-12 text-slate-600 mx-auto mb-3" />
            <h3 className="text-sm font-bold text-white">No media assets in library</h3>
            <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
              Upload school photos, crests, campus facilities, and admissions PDFs to use across your website.
            </p>
            <button
              onClick={() => setUploadModalOpen(true)}
              className="mt-4 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-bold text-white transition"
            >
              Upload First Asset
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {filteredAssets.map((asset) => {
              const isImage = asset.mimeType.startsWith('image/');
              const isCopied = copiedId === asset.id;

              return (
                <div
                  key={asset.id}
                  className="bg-slate-900 border border-slate-800 hover:border-slate-700 rounded-2xl overflow-hidden flex flex-col transition group shadow-md"
                >
                  {/* Thumbnail */}
                  <div className="relative w-full h-40 bg-slate-950 overflow-hidden flex items-center justify-center">
                    {isImage ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={asset.publicUrl}
                        alt={asset.altText || asset.originalName}
                        className="w-full h-full object-cover group-hover:scale-105 transition"
                      />
                    ) : (
                      <FileText className="w-12 h-12 text-slate-600" />
                    )}

                    <span className="absolute top-2 right-2 text-[10px] font-mono px-2 py-0.5 rounded bg-black/60 backdrop-blur-sm text-slate-300">
                      {(asset.byteSize / 1024).toFixed(0)} KB
                    </span>
                  </div>

                  {/* Metadata */}
                  <div className="p-4 flex-1 flex flex-col justify-between">
                    <div>
                      <h4
                        className="text-xs font-bold text-white truncate"
                        title={asset.originalName}
                      >
                        {asset.originalName}
                      </h4>
                      <p className="text-[11px] text-slate-400 mt-1 line-clamp-2">
                        {asset.altText || asset.caption || 'No alt text set'}
                      </p>
                    </div>

                    {/* Actions */}
                    <div className="mt-4 pt-3 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400">
                      <button
                        onClick={() => handleCopyUrl(asset)}
                        className="flex items-center gap-1 hover:text-white transition"
                        title="Copy public URL"
                      >
                        {isCopied ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                            <span className="text-emerald-400 text-[11px]">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span className="text-[11px]">Copy URL</span>
                          </>
                        )}
                      </button>

                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => openEditModal(asset)}
                          className="p-1.5 rounded hover:bg-slate-800 hover:text-white transition"
                          title="Edit Alt Text & Caption"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleDeleteAsset(asset)}
                          className="p-1.5 rounded hover:bg-red-900/40 hover:text-red-300 transition"
                          title="Delete asset"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Direct Upload Modal */}
        {uploadModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden text-white">
              <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
                <h3 className="text-base font-bold text-white">Upload Media Asset</h3>
                <button
                  onClick={() => setUploadModalOpen(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleUploadSubmit} className="p-6 space-y-4">
                {uploadError && (
                  <div className="p-3 rounded-lg bg-red-950/50 border border-red-800 text-red-200 text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
                    <span>{uploadError}</span>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Select File (JPEG, PNG, WebP &le; 5MB, PDF &le; 15MB)
                  </label>
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    className="border-2 border-dashed border-slate-700 hover:border-purple-500 rounded-xl p-6 text-center cursor-pointer transition bg-slate-950/50"
                  >
                    <Upload className="w-8 h-8 text-purple-400 mx-auto mb-2" />
                    <p className="text-xs text-slate-300 font-medium">
                      {uploadFile ? uploadFile.name : 'Click to select media file'}
                    </p>
                    <p className="text-[10px] text-slate-500 mt-1">
                      Direct cloud upload with server verification
                    </p>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      className="hidden"
                      onChange={(e) => {
                        if (e.target.files && e.target.files[0]) {
                          setUploadFile(e.target.files[0]);
                        }
                      }}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Alt Text (Accessibility & SEO)
                  </label>
                  <input
                    type="text"
                    value={uploadAltText}
                    onChange={(e) => setUploadAltText(e.target.value)}
                    placeholder="e.g. Science Laboratory students in lab coats"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-purple-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Caption (Optional)
                  </label>
                  <input
                    type="text"
                    value={uploadCaption}
                    onChange={(e) => setUploadCaption(e.target.value)}
                    placeholder="e.g. Senior Secondary robotics experiment"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-purple-500"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => setUploadModalOpen(false)}
                    className="px-4 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-800 transition"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!uploadFile || uploading}
                    className="px-5 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold transition disabled:opacity-50 flex items-center gap-2"
                  >
                    {uploading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{uploading ? 'Uploading...' : 'Upload Asset'}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Edit Metadata Modal */}
        {editingAsset && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden text-white">
              <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
                <h3 className="text-base font-bold text-white">Edit Media Metadata</h3>
                <button
                  onClick={() => setEditingAsset(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSaveEdit} className="p-6 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Filename
                  </label>
                  <input
                    type="text"
                    disabled
                    value={editingAsset.originalName}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-400 opacity-60"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Alt Text
                  </label>
                  <input
                    type="text"
                    value={editAltText}
                    onChange={(e) => setEditAltText(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-purple-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Caption
                  </label>
                  <input
                    type="text"
                    value={editCaption}
                    onChange={(e) => setEditCaption(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-purple-500"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => setEditingAsset(null)}
                    className="px-4 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-800 transition"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingEdit}
                    className="px-5 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold transition disabled:opacity-50 flex items-center gap-2"
                  >
                    {savingEdit && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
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
