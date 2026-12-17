'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  X,
  Upload,
  Image as ImageIcon,
  Check,
  Search,
  Loader2,
  AlertCircle,
  FileText,
} from 'lucide-react';
import { WebsiteMediaAsset, AuthoritativeMediaRef } from '@/lib/website/website-types';
import {
  listWebsiteMedia,
  presignMediaUpload,
  confirmMediaUpload,
} from '@/lib/website/website-client';
import {
  resolveWebsiteUploadUrl,
  validateWebsiteMediaFile,
  getRecommendedImageDimensionsHint,
} from '@/components/website/media-upload-helpers';

interface AssetPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (media: AuthoritativeMediaRef) => void;
  schoolId: string;
  siteId: string;
  title?: string;
  filterPurpose?: string;
}

export function AssetPickerModal({
  isOpen,
  onClose,
  onSelect,
  schoolId,
  siteId,
  title = 'Select Media Asset',
  filterPurpose,
}: AssetPickerModalProps) {
  const [activeTab, setActiveTab] = useState<'LIBRARY' | 'UPLOAD'>('LIBRARY');
  const [assets, setAssets] = useState<WebsiteMediaAsset[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedAsset, setSelectedAsset] = useState<WebsiteMediaAsset | null>(null);

  // Upload state
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [altText, setAltText] = useState('');
  const [caption, setCaption] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchAssets = useCallback(async () => {
    if (!schoolId || !siteId) return;
    setLoading(true);
    try {
      const res = await listWebsiteMedia(schoolId, siteId, {
        purpose: filterPurpose,
        limit: 50,
      });
      setAssets(res.items);
    } catch (err: any) {
      console.error('Failed to load media assets:', err);
    } finally {
      setLoading(false);
    }
  }, [schoolId, siteId, filterPurpose]);

  useEffect(() => {
    if (isOpen) {
      fetchAssets();
      setSelectedAsset(null);
      setUploadFile(null);
      setUploadError(null);
    }
  }, [isOpen, fetchAssets]);

  if (!isOpen) return null;

  const filteredAssets = assets.filter((a) =>
    a.originalName.toLowerCase().includes(search.toLowerCase()) ||
    (a.altText && a.altText.toLowerCase().includes(search.toLowerCase()))
  );

  const handleSelectCurrent = () => {
    if (!selectedAsset) return;
    onSelect({
      assetId: selectedAsset.id,
      url: selectedAsset.publicUrl,
      altText: selectedAsset.altText || selectedAsset.originalName,
      caption: selectedAsset.caption || undefined,
    });
    onClose();
  };

  const imageOnly =
    filterPurpose === 'IMAGE' || /hero|logo|favicon|image|photo|gallery/i.test(title);

  const handleFileUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFile) {
      setUploadError('Please choose a file to upload.');
      return;
    }

    const validation = validateWebsiteMediaFile(uploadFile, { imageOnly });
    if (!validation.valid) {
      setUploadError(validation.error || 'Unsupported file.');
      return;
    }

    setUploading(true);
    setUploadError(null);

    try {
      // 1. Presign
      const presign = await presignMediaUpload(schoolId, siteId, {
        originalFileName: uploadFile.name,
        mimeType: uploadFile.type,
        fileSizeBytes: uploadFile.size,
      } as any);

      // 2. Direct upload to storage provider (resolve relative API URLs against API base)
      const targetUploadUrl = resolveWebsiteUploadUrl(presign.uploadUrl);
      const putRes = await fetch(targetUploadUrl, {
        method: 'PUT',
        headers: {
          'Content-Type': uploadFile.type,
        },
        body: uploadFile,
      });

      if (!putRes.ok) {
        throw new Error(`Upload failed with status ${putRes.status}`);
      }

      // 3. Confirm with backend
      const confirmed = await confirmMediaUpload(schoolId, siteId, {
        storageKey: presign.storageKey,
        originalFileName: uploadFile.name,
        mimeType: uploadFile.type,
        fileSizeBytes: uploadFile.size,
        altText: altText.trim() || undefined,
        caption: caption.trim() || undefined,
      } as any);

      onSelect({
        assetId: confirmed.id,
        url: confirmed.publicUrl,
        altText: confirmed.altText || confirmed.originalName,
        caption: confirmed.caption || undefined,
      });
      onClose();
    } catch (err: any) {
      console.error('Media upload failed:', err);
      setUploadError(err.message || 'Media upload failed. Please verify file type and size.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-3xl max-h-[85vh] flex flex-col shadow-2xl overflow-hidden text-white">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <ImageIcon className="w-5 h-5 text-indigo-400" />
            <h2 className="text-base font-bold text-white">{title}</h2>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab switch */}
        <div className="flex border-b border-slate-800 px-6 pt-2">
          <button
            onClick={() => setActiveTab('LIBRARY')}
            className={`px-4 py-2 text-sm font-semibold border-b-2 transition ${
              activeTab === 'LIBRARY'
                ? 'border-indigo-500 text-indigo-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            Media Library ({assets.length})
          </button>
          <button
            onClick={() => setActiveTab('UPLOAD')}
            className={`px-4 py-2 text-sm font-semibold border-b-2 transition ${
              activeTab === 'UPLOAD'
                ? 'border-indigo-500 text-indigo-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            Direct Upload
          </button>
        </div>

        {/* Tab body */}
        <div className="flex-1 overflow-y-auto p-6">
          {activeTab === 'LIBRARY' ? (
            <div className="space-y-4">
              <div className="relative">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search media by name or alt text..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-9 pr-4 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>

              {loading ? (
                <div className="py-16 flex flex-col items-center justify-center text-slate-400">
                  <Loader2 className="w-8 h-8 animate-spin text-indigo-500 mb-2" />
                  <p className="text-sm">Loading media assets...</p>
                </div>
              ) : filteredAssets.length === 0 ? (
                <div className="py-16 text-center border-2 border-dashed border-slate-800 rounded-xl">
                  <ImageIcon className="w-12 h-12 text-slate-600 mx-auto mb-3" />
                  <p className="text-sm text-slate-300 font-medium">No media assets found</p>
                  <p className="text-xs text-slate-500 mt-1">
                    Upload an image or document to add it to your school library.
                  </p>
                  <button
                    onClick={() => setActiveTab('UPLOAD')}
                    className="mt-4 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white transition"
                  >
                    Upload Now
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                  {filteredAssets.map((asset) => {
                    const isSelected = selectedAsset?.id === asset.id;
                    const isImage = asset.mimeType.startsWith('image/');
                    return (
                      <div
                        key={asset.id}
                        onClick={() => setSelectedAsset(asset)}
                        className={`group relative rounded-xl border p-2 cursor-pointer transition flex flex-col items-center text-center ${
                          isSelected
                            ? 'border-indigo-500 bg-indigo-950/40 shadow-lg shadow-indigo-500/20'
                            : 'border-slate-800 bg-slate-950 hover:border-slate-700'
                        }`}
                      >
                        <div className="w-full h-28 rounded-lg bg-slate-900 overflow-hidden flex items-center justify-center mb-2">
                          {isImage ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={asset.publicUrl}
                              alt={asset.altText || asset.originalName}
                              className="w-full h-full object-cover group-hover:scale-105 transition"
                            />
                          ) : (
                            <FileText className="w-10 h-10 text-slate-500" />
                          )}
                        </div>
                        <p className="text-xs font-medium text-slate-200 truncate w-full">
                          {asset.originalName}
                        </p>
                        <span className="text-[10px] text-slate-500 mt-0.5">
                          {(asset.byteSize / 1024).toFixed(0)} KB
                        </span>

                        {isSelected && (
                          <div className="absolute top-2 right-2 bg-indigo-600 text-white p-1 rounded-full shadow">
                            <Check className="w-3.5 h-3.5" />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={handleFileUpload} className="space-y-4 max-w-md mx-auto">
              {uploadError && (
                <div className="p-3 rounded-lg bg-red-950/50 border border-red-800 text-red-200 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
                  <span>{uploadError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  {imageOnly
                    ? 'Choose Image (JPEG, PNG, WebP ≤ 5MB)'
                    : 'Choose File (JPEG, PNG, WebP ≤ 5MB, PDF ≤ 15MB)'}
                </label>
                <p className="text-[11px] text-indigo-300 mb-2">
                  {getRecommendedImageDimensionsHint(title, filterPurpose)}
                </p>
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="border-2 border-dashed border-slate-700 hover:border-indigo-500 rounded-xl p-6 text-center cursor-pointer transition bg-slate-950/50"
                >
                  <Upload className="w-8 h-8 text-indigo-400 mx-auto mb-2" />
                  <p className="text-xs text-slate-300 font-medium">
                    {uploadFile
                      ? uploadFile.name
                      : imageOnly
                        ? 'Click to select PNG, JPG/JPEG, or WEBP image'
                        : 'Click to select image or document'}
                  </p>
                  <p className="text-[10px] text-slate-500 mt-1">
                    Direct presigned upload with server verification
                  </p>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={
                      imageOnly
                        ? 'image/jpeg,image/png,image/webp'
                        : 'image/jpeg,image/png,image/webp,application/pdf'
                    }
                    className="hidden"
                    onChange={(e) => {
                      const selected = e.target.files?.[0];
                      if (!selected) return;
                      const check = validateWebsiteMediaFile(selected, { imageOnly });
                      if (!check.valid) {
                        setUploadError(check.error || 'Unsupported file.');
                        setUploadFile(null);
                        e.target.value = '';
                        return;
                      }
                      setUploadError(null);
                      setUploadFile(selected);
                    }}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Alt Text (for accessibility & SEO)
                </label>
                <input
                  type="text"
                  value={altText}
                  onChange={(e) => setAltText(e.target.value)}
                  placeholder="e.g. Campus main building entrance"
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Caption (optional)
                </label>
                <input
                  type="text"
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="e.g. Award-winning campus architecture"
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <button
                type="submit"
                disabled={!uploadFile || uploading}
                className="w-full py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {uploading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Uploading & Verifying...</span>
                  </>
                ) : (
                  <>
                    <Upload className="w-4 h-4" />
                    <span>Upload & Select</span>
                  </>
                )}
              </button>
            </form>
          )}
        </div>

        {/* Footer actions */}
        {activeTab === 'LIBRARY' && (
          <div className="flex items-center justify-between px-6 py-3 border-t border-slate-800 bg-slate-950">
            <span className="text-xs text-slate-400">
              {selectedAsset ? `Selected: ${selectedAsset.originalName}` : 'No asset selected'}
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={onClose}
                className="px-3.5 py-1.5 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-800 transition"
              >
                Cancel
              </button>
              <button
                onClick={handleSelectCurrent}
                disabled={!selectedAsset}
                className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition disabled:opacity-50"
              >
                Choose Asset
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
