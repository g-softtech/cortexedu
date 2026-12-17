'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useAuth, TenantWorkspace } from '@/context/auth-context';
import { ReadOnlyGuard } from '@/components/read-only-guard';
import {
  Globe,
  FileText,
  Menu as MenuIcon,
  Image as ImageIcon,
  Inbox,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Save,
  Check,
  RefreshCw,
  Sparkles,
  ExternalLink,
  Sliders,
  Palette,
  Code,
  Share2,
} from 'lucide-react';
import { WebsiteStudioNav } from '@/components/website/WebsiteStudioNav';
import { AssetPickerModal } from '@/components/website/AssetPickerModal';
import {
  WebsiteSite,
  WebsiteTemplateTheme,
  WebsiteThemeMode,
  AuthoritativeMediaRef,
} from '@/lib/website/website-types';
import {
  getWebsiteSite,
  updateWebsiteSite,
  publishWebsiteSite,
  unpublishWebsiteSite,
  checkSubdomainAvailability,
  listWebsitePages,
  listWebsiteMedia,
  listWebsiteEnquiries,
} from '@/lib/website/website-client';

export default function WebsiteStudioOverviewPage() {
  const { user, activeWorkspace, workspaces } = useAuth();

  // Multi-school workspace resolution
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

  // Studio Site State
  const [site, setSite] = useState<WebsiteSite | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Form Fields
  const [title, setTitle] = useState('');
  const [tagline, setTagline] = useState('');
  const [description, setDescription] = useState('');
  const [subdomain, setSubdomain] = useState('');
  const [subdomainStatus, setSubdomainStatus] = useState<{
    checking: boolean;
    available?: boolean;
    message?: string;
  }>({ checking: false });
  const [customDomain, setCustomDomain] = useState('');
  const [templateTheme, setTemplateTheme] = useState<WebsiteTemplateTheme>('ACADEMY_CLASSIC');

  // Branding Fields
  const [primaryColor, setPrimaryColor] = useState('#1e3a8a');
  const [secondaryColor, setSecondaryColor] = useState('#0d9488');
  const [accentColor, setAccentColor] = useState('#f59e0b');
  const [websiteThemeMode, setWebsiteThemeMode] = useState<WebsiteThemeMode>('DARK');
  const [logoRef, setLogoRef] = useState<AuthoritativeMediaRef | null>(null);
  const [faviconRef, setFaviconRef] = useState<AuthoritativeMediaRef | null>(null);

  // Scripts & Analytics
  const [analyticsId, setAnalyticsId] = useState('');
  const [headerScripts, setHeaderScripts] = useState('');
  const [footerScripts, setFooterScripts] = useState('');

  // Social Links
  const [facebook, setFacebook] = useState('');
  const [twitter, setTwitter] = useState('');
  const [instagram, setInstagram] = useState('');
  const [linkedin, setLinkedin] = useState('');
  const [youtube, setYoutube] = useState('');

  // Metrics
  const [stats, setStats] = useState({
    totalPages: 0,
    publishedPages: 0,
    mediaCount: 0,
    newEnquiries: 0,
  });

  // Asset picker modal state
  const [pickerConfig, setPickerConfig] = useState<{
    open: boolean;
    target: 'logo' | 'favicon';
  }>({ open: false, target: 'logo' });

  // Fetch site data
  const loadSiteData = useCallback(async () => {
    if (!selectedSchoolId) return;
    setLoading(true);
    setNotice(null);
    try {
      const siteData = await getWebsiteSite(selectedSchoolId);
      setSite(siteData);

      // Hydrate form fields
      setTitle(siteData.title || '');
      setTagline(siteData.tagline || '');
      setDescription(siteData.description || '');
      setSubdomain(siteData.subdomain || '');
      setCustomDomain(siteData.customDomain || '');
      setTemplateTheme(siteData.templateTheme || 'ACADEMY_CLASSIC');
      setWebsiteThemeMode(siteData.themeConfig?.websiteThemeMode || 'DARK');

      if (siteData.branding) {
        setPrimaryColor(siteData.branding.primaryColor || '#1e3a8a');
        setSecondaryColor(siteData.branding.secondaryColor || '#0d9488');
        setAccentColor(siteData.branding.accentColor || '#f59e0b');
        if (siteData.branding.logoAssetId) {
          setLogoRef({
            assetId: siteData.branding.logoAssetId,
            url: siteData.branding.logoUrl,
          });
        }
        if (siteData.branding.faviconAssetId) {
          setFaviconRef({
            assetId: siteData.branding.faviconAssetId,
            url: siteData.branding.faviconUrl,
          });
        }
      }

      setAnalyticsId(siteData.analyticsId || '');
      if (siteData.scripts) {
        setHeaderScripts(siteData.scripts.headerScripts || '');
        setFooterScripts(siteData.scripts.footerScripts || '');
      }
      if (siteData.socialLinks) {
        setFacebook(siteData.socialLinks.facebook || '');
        setTwitter(siteData.socialLinks.twitter || '');
        setInstagram(siteData.socialLinks.instagram || '');
        setLinkedin(siteData.socialLinks.linkedin || '');
        setYoutube(siteData.socialLinks.youtube || '');
      }

      // Load metrics in parallel (settled independently so one failure doesn't zero out all cards)
      const [pagesRes, mediaRes, enquiriesRes] = await Promise.allSettled([
        listWebsitePages(selectedSchoolId, siteData.id, true),
        listWebsiteMedia(selectedSchoolId, siteData.id, { limit: 1 }),
        listWebsiteEnquiries(selectedSchoolId, siteData.id, { status: 'NEW' }),
      ]);

      const pagesList = pagesRes.status === 'fulfilled' && Array.isArray(pagesRes.value) ? pagesRes.value : [];
      const mediaTotal =
        mediaRes.status === 'fulfilled' ? (mediaRes.value?.total ?? mediaRes.value?.items?.length ?? 0) : 0;
      const enquiriesTotal =
        enquiriesRes.status === 'fulfilled' ? (enquiriesRes.value?.total ?? enquiriesRes.value?.items?.length ?? 0) : 0;

      setStats({
        totalPages: pagesList.length,
        publishedPages: pagesList.filter((p) => p.status === 'PUBLISHED').length,
        mediaCount: mediaTotal,
        newEnquiries: enquiriesTotal,
      });
    } catch (err: any) {
      console.error('Failed to load website site:', err);
      setNotice({ type: 'error', message: err.message || 'Failed to load website site settings.' });
    } finally {
      setLoading(false);
    }
  }, [selectedSchoolId]);

  useEffect(() => {
    loadSiteData();
  }, [loadSiteData]);

  // Subdomain check debounce
  useEffect(() => {
    if (!subdomain || !site) return;
    if (subdomain === site.subdomain) {
      setSubdomainStatus({ checking: false, available: true, message: 'Current subdomain' });
      return;
    }

    setSubdomainStatus({ checking: true });
    const timer = setTimeout(async () => {
      try {
        const res = await checkSubdomainAvailability(subdomain, site.id);
        setSubdomainStatus({
          checking: false,
          available: res.available,
          message: res.available ? 'Subdomain is available' : res.reason || 'Subdomain is already taken',
        });
      } catch (err: any) {
        setSubdomainStatus({
          checking: false,
          available: false,
          message: err.message || 'Invalid subdomain format',
        });
      }
    }, 500);

    return () => clearTimeout(timer);
  }, [subdomain, site]);

  // Save Settings
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSchoolId || !site) return;

    setSaving(true);
    setNotice(null);

    try {
      const updated = await updateWebsiteSite(selectedSchoolId, {
        title: title.trim(),
        tagline: tagline.trim() || undefined,
        description: description.trim() || undefined,
        subdomain: subdomain.trim(),
        customDomain: customDomain.trim() || undefined,
        templateTheme,
        themeConfig: {
          websiteThemeMode,
        },
        branding: {
          primaryColor,
          secondaryColor,
          accentColor,
          logoAssetId: logoRef?.assetId,
          faviconAssetId: faviconRef?.assetId,
        },
        analyticsId: analyticsId.trim() || undefined,
        scripts: {
          headerScripts: headerScripts.trim() || undefined,
          footerScripts: footerScripts.trim() || undefined,
        },
        socialLinks: {
          facebook: facebook.trim() || undefined,
          twitter: twitter.trim() || undefined,
          instagram: instagram.trim() || undefined,
          linkedin: linkedin.trim() || undefined,
          youtube: youtube.trim() || undefined,
        },
      });

      setSite(updated);
      setNotice({ type: 'success', message: 'Website settings saved successfully!' });
    } catch (err: any) {
      console.error('Failed to update website site:', err);
      setNotice({ type: 'error', message: err.message || 'Failed to save website settings.' });
    } finally {
      setSaving(false);
    }
  };

  // Publish / Unpublish Toggle
  const handlePublishToggle = async () => {
    if (!selectedSchoolId || !site) return;

    setPublishing(true);
    setNotice(null);

    try {
      if (site.status === 'PUBLISHED') {
        const res = await unpublishWebsiteSite(selectedSchoolId, site.id);
        setSite(res);
        setNotice({ type: 'success', message: 'Website unpublished. It is now in DRAFT mode.' });
      } else {
        const res = await publishWebsiteSite(selectedSchoolId, site.id);
        setSite(res);
        setNotice({
          type: 'success',
          message: 'Website published successfully! It is now live to the public.',
        });
      }
    } catch (err: any) {
      console.error('Publish toggle failed:', err);
      setNotice({
        type: 'error',
        message: err.message || 'Action failed. Ensure a published Home page exists before publishing.',
      });
    } finally {
      setPublishing(false);
    }
  };

  const activeSchoolName = availableSchools.find((s) => s.id === selectedSchoolId)?.name || 'School';

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col">
        <WebsiteStudioNav
          site={site}
          schoolId={selectedSchoolId}
          schools={availableSchools}
          onSelectSchool={setSelectedSchoolId}
        />
        <div className="flex-1 flex flex-col items-center justify-center p-8">
          <Loader2 className="w-10 h-10 animate-spin text-indigo-500 mb-4" />
          <p className="text-sm text-slate-400">Loading website studio...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col">
      <WebsiteStudioNav
        site={site}
        schoolId={selectedSchoolId}
        schoolName={activeSchoolName}
        schools={availableSchools}
        onSelectSchool={setSelectedSchoolId}
        onPublishToggle={handlePublishToggle}
        isPublishing={publishing}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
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

        {/* Quick Stats Grid */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
            <div className="flex items-center justify-between text-slate-400 text-xs font-medium mb-1">
              <span>Total Pages</span>
              <FileText className="w-4 h-4 text-indigo-400" />
            </div>
            <div className="text-2xl font-bold text-white">{stats.totalPages}</div>
            <div className="text-[11px] text-slate-500 mt-1">
              {stats.publishedPages} published live
            </div>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
            <div className="flex items-center justify-between text-slate-400 text-xs font-medium mb-1">
              <span>Media Assets</span>
              <ImageIcon className="w-4 h-4 text-teal-400" />
            </div>
            <div className="text-2xl font-bold text-white">{stats.mediaCount}</div>
            <div className="text-[11px] text-slate-500 mt-1">Images & documents in library</div>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
            <div className="flex items-center justify-between text-slate-400 text-xs font-medium mb-1">
              <span>New Enquiries</span>
              <Inbox className="w-4 h-4 text-amber-400" />
            </div>
            <div className="text-2xl font-bold text-white">{stats.newEnquiries}</div>
            <div className="text-[11px] text-slate-500 mt-1">Awaiting admissions triage</div>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
            <div className="flex items-center justify-between text-slate-400 text-xs font-medium mb-1">
              <span>Public Status</span>
              <Globe className="w-4 h-4 text-purple-400" />
            </div>
            <div className="text-xl font-bold capitalize text-white flex items-center gap-2">
              <span
                className={`w-2.5 h-2.5 rounded-full ${
                  site?.status === 'PUBLISHED' ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
              {site?.status || 'Draft'}
            </div>
            <div className="text-[11px] text-slate-500 mt-1 truncate">
              {site?.subdomain ? `${site.subdomain}.schoolos.site` : 'No subdomain set'}
            </div>
          </div>
        </div>

        {/* Quick Hub Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Link
            href="/dashboard/website/pages"
            className="group bg-slate-900/60 hover:bg-slate-900 border border-slate-800 hover:border-indigo-500/50 rounded-xl p-5 transition flex flex-col justify-between"
          >
            <div>
              <div className="w-9 h-9 rounded-lg bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 flex items-center justify-center mb-3 group-hover:scale-105 transition">
                <FileText className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-bold text-white">Pages & Block Editor</h3>
              <p className="text-xs text-slate-400 mt-1">
                Compose pages with 12 modular section block types and manage SEO slugs.
              </p>
            </div>
            <div className="mt-4 text-xs font-semibold text-indigo-400 flex items-center gap-1">
              Manage Pages &rarr;
            </div>
          </Link>

          <Link
            href="/dashboard/website/navigation"
            className="group bg-slate-900/60 hover:bg-slate-900 border border-slate-800 hover:border-teal-500/50 rounded-xl p-5 transition flex flex-col justify-between"
          >
            <div>
              <div className="w-9 h-9 rounded-lg bg-teal-500/10 border border-teal-500/20 text-teal-400 flex items-center justify-center mb-3 group-hover:scale-105 transition">
                <MenuIcon className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-bold text-white">Navigation Menus</h3>
              <p className="text-xs text-slate-400 mt-1">
                Build nested header and footer navigation menus with internal page linking.
              </p>
            </div>
            <div className="mt-4 text-xs font-semibold text-teal-400 flex items-center gap-1">
              Edit Menus &rarr;
            </div>
          </Link>

          <Link
            href="/dashboard/website/media"
            className="group bg-slate-900/60 hover:bg-slate-900 border border-slate-800 hover:border-purple-500/50 rounded-xl p-5 transition flex flex-col justify-between"
          >
            <div>
              <div className="w-9 h-9 rounded-lg bg-purple-500/10 border border-purple-500/20 text-purple-400 flex items-center justify-center mb-3 group-hover:scale-105 transition">
                <ImageIcon className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-bold text-white">Media Library</h3>
              <p className="text-xs text-slate-400 mt-1">
                Upload images and documents securely with presigned cloud verification.
              </p>
            </div>
            <div className="mt-4 text-xs font-semibold text-purple-400 flex items-center gap-1">
              Manage Media &rarr;
            </div>
          </Link>

          <Link
            href="/dashboard/website/enquiries"
            className="group bg-slate-900/60 hover:bg-slate-900 border border-slate-800 hover:border-amber-500/50 rounded-xl p-5 transition flex flex-col justify-between"
          >
            <div>
              <div className="w-9 h-9 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center mb-3 group-hover:scale-105 transition">
                <Inbox className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-bold text-white">Admissions Enquiries</h3>
              <p className="text-xs text-slate-400 mt-1">
                Review prospective student leads, triage statuses, and convert to enrollments.
              </p>
            </div>
            <div className="mt-4 text-xs font-semibold text-amber-400 flex items-center gap-1">
              View Inbox &rarr;
            </div>
          </Link>
        </div>

        {/* General Settings Form */}
        <form onSubmit={handleSaveSettings} className="space-y-8">
          {/* Site Identity & Subdomain */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-6">
            <div className="flex items-center gap-2 border-b border-slate-800 pb-4">
              <Sliders className="w-5 h-5 text-indigo-400" />
              <h2 className="text-base font-bold text-white">Site Identity & Domain Configuration</h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Website Title *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. St. Jude International Academy"
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Tagline / Motto
                </label>
                <input
                  type="text"
                  value={tagline}
                  onChange={(e) => setTagline(e.target.value)}
                  placeholder="e.g. Nurturing Tomorrow's Visionary Leaders"
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Description (Global Meta Description)
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="A brief overview of your school for search engine previews..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Subdomain *
                </label>
                <div className="flex items-center bg-slate-950 border border-slate-800 rounded-lg overflow-hidden focus-within:border-indigo-500">
                  <input
                    type="text"
                    required
                    value={subdomain}
                    onChange={(e) => setSubdomain(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                    placeholder="st-jude"
                    className="bg-transparent px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:outline-none flex-1"
                  />
                  <span className="px-3 text-xs text-slate-500 bg-slate-900 border-l border-slate-800 py-2">
                    .schoolos.site
                  </span>
                </div>
                <div className="mt-1 flex items-center gap-1.5 text-xs">
                  {subdomainStatus.checking ? (
                    <span className="text-slate-400 flex items-center gap-1">
                      <Loader2 className="w-3 h-3 animate-spin" /> Checking availability...
                    </span>
                  ) : subdomainStatus.available ? (
                    <span className="text-emerald-400 flex items-center gap-1">
                      <Check className="w-3 h-3" /> {subdomainStatus.message}
                    </span>
                  ) : subdomainStatus.message ? (
                    <span className="text-amber-400 flex items-center gap-1">
                      <AlertCircle className="w-3 h-3" /> {subdomainStatus.message}
                    </span>
                  ) : null}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Custom Domain (Optional)
                </label>
                <input
                  type="text"
                  value={customDomain}
                  onChange={(e) => setCustomDomain(e.target.value)}
                  placeholder="e.g. www.stjudeschool.org"
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
                <p className="text-[10px] text-slate-500 mt-1">
                  Point your CNAME record to cname.schoolos.site
                </p>
              </div>
            </div>
          </div>

          {/* Template Theme Selector */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-6">
            <div className="flex items-center gap-2 border-b border-slate-800 pb-4">
              <Sparkles className="w-5 h-5 text-indigo-400" />
              <div>
                <h2 className="text-base font-bold text-white">Template Theme</h2>
                <p className="text-xs text-slate-400">
                  Select a tailored visual archetype for typography, layout spacing, and card styles.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Academy Classic */}
              <div
                onClick={() => setTemplateTheme('ACADEMY_CLASSIC')}
                style={
                  templateTheme === 'ACADEMY_CLASSIC'
                    ? { borderColor: '#6366f1', backgroundColor: 'rgba(49, 46, 129, 0.28)', boxShadow: '0 0 0 2px rgba(99, 102, 241, 0.35)' }
                    : undefined
                }
                className={`cursor-pointer rounded-xl border p-4 transition flex flex-col justify-between ${
                  templateTheme === 'ACADEMY_CLASSIC'
                    ? 'border-indigo-500 bg-indigo-950/30 ring-2 ring-indigo-500/20'
                    : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold text-white">Academy Classic</span>
                    {templateTheme === 'ACADEMY_CLASSIC' && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full" style={{ backgroundColor: '#6366f1', color: '#fff' }}>
                        Active
                      </span>
                    )}
                  </div>
                  <div className="h-24 rounded-lg bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900 border border-slate-800 p-3 flex flex-col justify-center">
                    <div className="font-serif text-sm font-semibold text-amber-200">
                      Excellence & Tradition
                    </div>
                    <div className="text-[10px] text-slate-400 mt-1">
                      Serif headers, formal crests, structured navy/gold borders.
                    </div>
                  </div>
                </div>
                <p className="text-[11px] text-slate-400 mt-3">
                  Ideal for established prep schools, grammar academies, and legacy institutions.
                </p>
              </div>

              {/* Innovation Modern */}
              <div
                onClick={() => setTemplateTheme('INNOVATION_MODERN')}
                style={
                  templateTheme === 'INNOVATION_MODERN'
                    ? { borderColor: '#14b8a6', backgroundColor: 'rgba(19, 78, 74, 0.28)', boxShadow: '0 0 0 2px rgba(20, 184, 166, 0.35)' }
                    : undefined
                }
                className={`cursor-pointer rounded-xl border p-4 transition flex flex-col justify-between ${
                  templateTheme === 'INNOVATION_MODERN'
                    ? 'border-teal-500 bg-teal-950/30 ring-2 ring-teal-500/20'
                    : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold text-white">Innovation Modern</span>
                    {templateTheme === 'INNOVATION_MODERN' && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full" style={{ backgroundColor: '#14b8a6', color: '#fff' }}>
                        Active
                      </span>
                    )}
                  </div>
                  <div className="h-24 rounded-lg bg-gradient-to-br from-slate-900 via-teal-950 to-slate-900 border border-slate-800 p-3 flex flex-col justify-center">
                    <div className="font-sans text-sm font-bold text-teal-200">
                      Tech & Future Forward
                    </div>
                    <div className="text-[10px] text-slate-400 mt-1">
                      Sleek sans-serif, high-contrast, rounded cards, subtle glass gradients.
                    </div>
                  </div>
                </div>
                <p className="text-[11px] text-slate-400 mt-3">
                  Ideal for STEM academies, international colleges, and modern day schools.
                </p>
              </div>

              {/* Montessori Vibrant */}
              <div
                onClick={() => setTemplateTheme('MONTESSORI_VIBRANT')}
                style={
                  templateTheme === 'MONTESSORI_VIBRANT'
                    ? { borderColor: '#f59e0b', backgroundColor: 'rgba(120, 53, 15, 0.28)', boxShadow: '0 0 0 2px rgba(245, 158, 11, 0.35)' }
                    : undefined
                }
                className={`cursor-pointer rounded-xl border p-4 transition flex flex-col justify-between ${
                  templateTheme === 'MONTESSORI_VIBRANT'
                    ? 'border-amber-500 bg-amber-950/30 ring-2 ring-amber-500/20'
                    : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold text-white">Montessori Vibrant</span>
                    {templateTheme === 'MONTESSORI_VIBRANT' && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full" style={{ backgroundColor: '#f59e0b', color: '#0f172a' }}>
                        Active
                      </span>
                    )}
                  </div>
                  <div className="h-24 rounded-lg bg-gradient-to-br from-slate-900 via-amber-950 to-slate-900 border border-slate-800 p-3 flex flex-col justify-center">
                    <div className="font-sans text-sm font-bold text-amber-300">
                      Playful & Holistic
                    </div>
                    <div className="text-[10px] text-slate-400 mt-1">
                      Warm earthy palettes, soft rounded pill containers, child-friendly typography.
                    </div>
                  </div>
                </div>
                <p className="text-[11px] text-slate-400 mt-3">
                  Ideal for primary schools, nurseries, kindergartens, and experiential programs.
                </p>
              </div>
            </div>
          </div>

          {/* Branding & Palette */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-6">
            <div className="flex items-center gap-2 border-b border-slate-800 pb-4">
              <Palette className="w-5 h-5 text-indigo-400" />
              <div>
                <h2 className="text-base font-bold text-white">Branding & Color Palette</h2>
                <p className="text-xs text-slate-400">
                  Custom colors are dynamically injected as CSS variables into the public renderer.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
              {/* Primary */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Primary Color
                </label>
                <div className="flex items-center gap-2 bg-slate-950 border border-slate-800 rounded-lg p-2">
                  <input
                    type="color"
                    value={primaryColor}
                    onChange={(e) => setPrimaryColor(e.target.value)}
                    className="w-8 h-8 rounded border-none bg-transparent cursor-pointer"
                  />
                  <input
                    type="text"
                    value={primaryColor}
                    onChange={(e) => setPrimaryColor(e.target.value)}
                    className="bg-transparent text-xs text-white focus:outline-none uppercase font-mono flex-1"
                  />
                </div>
              </div>

              {/* Secondary */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Secondary Color
                </label>
                <div className="flex items-center gap-2 bg-slate-950 border border-slate-800 rounded-lg p-2">
                  <input
                    type="color"
                    value={secondaryColor}
                    onChange={(e) => setSecondaryColor(e.target.value)}
                    className="w-8 h-8 rounded border-none bg-transparent cursor-pointer"
                  />
                  <input
                    type="text"
                    value={secondaryColor}
                    onChange={(e) => setSecondaryColor(e.target.value)}
                    className="bg-transparent text-xs text-white focus:outline-none uppercase font-mono flex-1"
                  />
                </div>
              </div>

              {/* Accent */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Accent Color
                </label>
                <div className="flex items-center gap-2 bg-slate-950 border border-slate-800 rounded-lg p-2">
                  <input
                    type="color"
                    value={accentColor}
                    onChange={(e) => setAccentColor(e.target.value)}
                    className="w-8 h-8 rounded border-none bg-transparent cursor-pointer"
                  />
                  <input
                    type="text"
                    value={accentColor}
                    onChange={(e) => setAccentColor(e.target.value)}
                    className="bg-transparent text-xs text-white focus:outline-none uppercase font-mono flex-1"
                  />
                </div>
              </div>
            </div>

            {/* Website Theme (Light / Dark) Selector */}
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-200">
                  Website Theme
                </label>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Primary sets your dominant website background, header, and footer. Secondary shapes buttons, CTA banners, cards, and forms. Accent highlights icons and active links. Light or Dark automatically adjusts tonal depth and readable contrast.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-md">
                {(
                  [
                    {
                      id: 'LIGHT',
                      label: 'Light Theme',
                      hint: 'Vibrant Primary canvas with lighter Secondary cards & forms',
                    },
                    {
                      id: 'DARK',
                      label: 'Dark Theme',
                      hint: 'Deep Primary-toned canvas with rich Secondary cards & forms',
                    },
                  ] as const
                ).map((option) => {
                  const selected = websiteThemeMode === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      data-testid={`website-theme-${option.id.toLowerCase()}`}
                      onClick={() => setWebsiteThemeMode(option.id)}
                      className={`text-left rounded-lg border px-3.5 py-2.5 transition ${
                        selected
                          ? 'border-indigo-500 bg-indigo-950/40 text-white'
                          : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <div className="text-xs font-semibold">{option.label}</div>
                      <div className="text-[10px] text-slate-400 mt-0.5">{option.hint}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Logo and Favicon Asset Selectors */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-2">
              {/* Logo */}
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-lg bg-slate-900 border border-slate-800 overflow-hidden flex items-center justify-center">
                    {logoRef?.url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={logoRef.url} alt="Logo" className="w-full h-full object-contain p-1" />
                    ) : (
                      <ImageIcon className="w-6 h-6 text-slate-600" />
                    )}
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-white">School Logo</h4>
                    <p className="text-[10px] text-slate-400">
                      {logoRef ? 'Custom logo selected' : 'No logo assigned'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {logoRef && (
                    <button
                      type="button"
                      onClick={() => setLogoRef(null)}
                      className="text-xs text-red-400 hover:text-red-300"
                    >
                      Remove
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setPickerConfig({ open: true, target: 'logo' })}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white transition"
                  >
                    {logoRef ? 'Change' : 'Select'}
                  </button>
                </div>
              </div>

              {/* Favicon */}
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-lg bg-slate-900 border border-slate-800 overflow-hidden flex items-center justify-center">
                    {faviconRef?.url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={faviconRef.url} alt="Favicon" className="w-6 h-6 object-contain" />
                    ) : (
                      <Globe className="w-6 h-6 text-slate-600" />
                    )}
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-white">Browser Favicon</h4>
                    <p className="text-[10px] text-slate-400">
                      {faviconRef ? 'Custom favicon selected' : 'Default favicon'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {faviconRef && (
                    <button
                      type="button"
                      onClick={() => setFaviconRef(null)}
                      className="text-xs text-red-400 hover:text-red-300"
                    >
                      Remove
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setPickerConfig({ open: true, target: 'favicon' })}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white transition"
                  >
                    {faviconRef ? 'Change' : 'Select'}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Social Links */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-6">
            <div className="flex items-center gap-2 border-b border-slate-800 pb-4">
              <Share2 className="w-5 h-5 text-indigo-400" />
              <div>
                <h2 className="text-base font-bold text-white">Social Media Links</h2>
                <p className="text-xs text-slate-400">
                  Displayed in public website header and footer navigation menus.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Facebook</label>
                <input
                  type="url"
                  value={facebook}
                  onChange={(e) => setFacebook(e.target.value)}
                  placeholder="https://facebook.com/yourschool"
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">X (Twitter)</label>
                <input
                  type="url"
                  value={twitter}
                  onChange={(e) => setTwitter(e.target.value)}
                  placeholder="https://x.com/yourschool"
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Instagram</label>
                <input
                  type="url"
                  value={instagram}
                  onChange={(e) => setInstagram(e.target.value)}
                  placeholder="https://instagram.com/yourschool"
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">LinkedIn</label>
                <input
                  type="url"
                  value={linkedin}
                  onChange={(e) => setLinkedin(e.target.value)}
                  placeholder="https://linkedin.com/company/yourschool"
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">YouTube</label>
                <input
                  type="url"
                  value={youtube}
                  onChange={(e) => setYoutube(e.target.value)}
                  placeholder="https://youtube.com/@yourschool"
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>
          </div>

          {/* Analytics & Custom Scripts */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-6">
            <div className="flex items-center gap-2 border-b border-slate-800 pb-4">
              <Code className="w-5 h-5 text-indigo-400" />
              <div>
                <h2 className="text-base font-bold text-white">Analytics & Custom Scripts</h2>
                <p className="text-xs text-slate-400">
                  Track visitors and embed third-party verification tags safely.
                </p>
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Google Analytics Measurement ID
                </label>
                <input
                  type="text"
                  value={analyticsId}
                  onChange={(e) => setAnalyticsId(e.target.value)}
                  placeholder="G-XXXXXXXXXX"
                  className="w-full max-w-sm bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 font-mono"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Header Scripts (injected inside &lt;head&gt;)
                  </label>
                  <textarea
                    rows={3}
                    value={headerScripts}
                    onChange={(e) => setHeaderScripts(e.target.value)}
                    placeholder="<!-- Custom meta, fonts, or tracking tags -->"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg p-3 text-xs text-white font-mono placeholder-slate-600 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Footer Scripts (injected before &lt;/body&gt;)
                  </label>
                  <textarea
                    rows={3}
                    value={footerScripts}
                    onChange={(e) => setFooterScripts(e.target.value)}
                    placeholder="<!-- Custom chat widgets or tracking pixels -->"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg p-3 text-xs text-white font-mono placeholder-slate-600 focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Sticky Bottom Save Action */}
          <div className="sticky bottom-4 bg-slate-900/90 backdrop-blur-md border border-slate-800 rounded-2xl p-4 flex items-center justify-between shadow-2xl">
            <div className="text-xs text-slate-400">
              Changes affect live public site upon saving.
            </div>
            <ReadOnlyGuard>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-lg shadow-indigo-600/30 transition disabled:opacity-50"
            >
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Saving Changes...</span>
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  <span>Save Settings</span>
                </>
              )}
            </button>
            </ReadOnlyGuard>
          </div>
        </form>
      </main>

      {/* Asset Picker Modal */}
      {site && (
        <AssetPickerModal
          isOpen={pickerConfig.open}
          onClose={() => setPickerConfig({ open: false, target: 'logo' })}
          schoolId={selectedSchoolId}
          siteId={site.id}
          title={pickerConfig.target === 'logo' ? 'Select School Logo' : 'Select Browser Favicon'}
          onSelect={(media) => {
            if (pickerConfig.target === 'logo') {
              setLogoRef(media);
            } else {
              setFaviconRef(media);
            }
          }}
        />
      )}
    </div>
  );
}
