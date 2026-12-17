'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Globe,
  FileText,
  Menu as MenuIcon,
  Image as ImageIcon,
  Inbox,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  School,
} from 'lucide-react';
import { WebsiteSite } from '@/lib/website/website-types';

interface WebsiteStudioNavProps {
  site?: WebsiteSite | null;
  schoolId?: string;
  schoolName?: string;
  schools?: Array<{ id: string; name: string; code: string }>;
  onSelectSchool?: (schoolId: string) => void;
  onPublishToggle?: () => void;
  isPublishing?: boolean;
}

export function WebsiteStudioNav({
  site,
  schoolId,
  schoolName,
  schools = [],
  onSelectSchool,
  onPublishToggle,
  isPublishing,
}: WebsiteStudioNavProps) {
  const pathname = usePathname();

  const navLinks = [
    { label: 'Overview', href: '/dashboard/website', icon: Globe },
    { label: 'Pages', href: '/dashboard/website/pages', icon: FileText },
    { label: 'Navigation', href: '/dashboard/website/navigation', icon: MenuIcon },
    { label: 'Media Library', href: '/dashboard/website/media', icon: ImageIcon },
    { label: 'Enquiries', href: '/dashboard/website/enquiries', icon: Inbox },
  ];

  const publicPreviewUrl = site?.subdomain
    ? `/schools/${site.subdomain}`
    : '/schools/preview';

  return (
    <div className="bg-slate-900 border-b border-slate-800 text-white">
      {/* Top utility bar: school selector & publish status */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-indigo-500 to-purple-600 flex items-center justify-center shadow-lg shadow-indigo-500/20">
            <Sparkles className="w-5 h-5 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold tracking-tight text-white">Website Studio</h1>
              {site && (
                <span
                  className={`text-xs px-2.5 py-0.5 rounded-full font-semibold uppercase tracking-wider ${
                    site.status === 'PUBLISHED'
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                      : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                  }`}
                >
                  {site.status}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400">
              Multi-school CMS, custom domains, responsive themes & admissions
            </p>
          </div>
        </div>

        {/* Right actions: School selector, Preview, Publish */}
        <div className="flex items-center gap-3">
          {schools.length > 1 && onSelectSchool && (
            <div className="flex items-center gap-2 bg-slate-800/80 border border-slate-700 rounded-lg px-3 py-1.5 text-xs">
              <School className="w-3.5 h-3.5 text-slate-400" />
              <select
                aria-label="Active School"
                value={schoolId || ''}
                onChange={(e) => onSelectSchool(e.target.value)}
                className="bg-transparent text-white focus:outline-none cursor-pointer"
              >
                {schools.map((s) => (
                  <option key={s.id} value={s.id} className="bg-slate-900 text-white">
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </div>
          )}

          {site?.subdomain && (
            <Link
              href={publicPreviewUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Preview Public Site</span>
            </Link>
          )}

          {onPublishToggle && site && (
            <button
              onClick={onPublishToggle}
              disabled={isPublishing}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold shadow-sm transition ${
                site.status === 'PUBLISHED'
                  ? 'bg-amber-600 hover:bg-amber-500 text-white'
                  : 'bg-emerald-600 hover:bg-emerald-500 text-white'
              } disabled:opacity-50`}
            >
              {site.status === 'PUBLISHED' ? (
                <>
                  <AlertCircle className="w-3.5 h-3.5" />
                  <span>{isPublishing ? 'Unpublishing...' : 'Unpublish Site'}</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{isPublishing ? 'Publishing...' : 'Publish Live'}</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Studio Tab Navigation */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <nav className="flex space-x-1 border-t border-slate-800/80 pt-2 pb-1 overflow-x-auto">
          {navLinks.map((item) => {
            const isActive =
              item.href === '/dashboard/website'
                ? pathname === '/dashboard/website'
                : pathname?.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-t-lg text-sm font-medium transition ${
                  isActive
                    ? 'bg-slate-800 text-indigo-400 border-b-2 border-indigo-500'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
