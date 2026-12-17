'use client';

import React, { useState } from 'react';
import { X, Save, AlertCircle } from 'lucide-react';
import { MarketCategory } from './marketplace-types';
import { apiFetch } from '@/lib/api-client';

interface AdminCategoryModalProps {
  schoolId: string;
  category?: MarketCategory | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export function AdminCategoryModal({
  schoolId,
  category,
  isOpen,
  onClose,
  onSuccess,
}: AdminCategoryModalProps) {
  const isEditing = !!category;
  const [name, setName] = useState(category?.name || '');
  const [code, setCode] = useState(category?.code || '');
  const [description, setDescription] = useState(category?.description || '');
  const [displayOrder, setDisplayOrder] = useState(category?.displayOrder?.toString() || '0');
  const [isActive, setIsActive] = useState(category ? category.isActive : true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Category name is required.');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      if (isEditing && category) {
        const res = await apiFetch(`api/v1/marketplace/admin/categories/${category.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            schoolId,
            name: name.trim(),
            code: code.trim() || undefined,
            description: description.trim() || undefined,
            displayOrder: parseInt(displayOrder, 10) || 0,
            isActive,
          }),
        });
        if (!res.success) {
          throw new Error(res.message || 'Failed to update category');
        }
      } else {
        const res = await apiFetch('api/v1/marketplace/admin/categories', {
          method: 'POST',
          body: JSON.stringify({
            schoolId,
            name: name.trim(),
            code: code.trim() || undefined,
            description: description.trim() || undefined,
            displayOrder: parseInt(displayOrder, 10) || 0,
          }),
        });
        if (!res.success) {
          throw new Error(res.message || 'Failed to create category');
        }
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Operation failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="relative w-full max-w-md rounded-2xl bg-slate-900 border border-slate-800 p-6 shadow-2xl text-slate-100">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition"
        >
          <X size={20} />
        </button>

        <h3 className="text-xl font-bold mb-4">
          {isEditing ? 'Edit Category' : 'Create New Category'}
        </h3>

        {error && (
          <div className="mb-4 flex items-center gap-2 p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-400 text-sm">
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
              Category Name *
            </label>
            <input
              type="text"
              required
              id="category-name-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Uniforms & Apparel"
              className="w-full px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:border-amber-500 transition text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
              Code (Optional)
            </label>
            <input
              type="text"
              id="category-code-input"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="e.g. UNIFORM"
              className="w-full px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:border-amber-500 transition text-sm font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
              Description
            </label>
            <textarea
              id="category-desc-input"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief summary of items in this category"
              rows={2}
              className="w-full px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:border-amber-500 transition text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
                Display Order
              </label>
              <input
                type="number"
                min="0"
                id="category-order-input"
                value={displayOrder}
                onChange={(e) => setDisplayOrder(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-white focus:outline-none focus:border-amber-500 transition text-sm"
              />
            </div>

            {isEditing && (
              <div className="flex items-center pt-5">
                <label className="flex items-center gap-2 cursor-pointer text-sm">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="rounded bg-slate-800 border-slate-700 text-amber-500 focus:ring-amber-500"
                  />
                  <span>Is Active</span>
                </label>
              </div>
            )}
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-sm font-medium transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              id="save-category-btn"
              disabled={isSubmitting}
              className="flex items-center gap-2 px-5 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-sm transition disabled:opacity-50"
            >
              <Save size={16} />
              <span>{isSubmitting ? 'Saving...' : isEditing ? 'Update Category' : 'Create Category'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
