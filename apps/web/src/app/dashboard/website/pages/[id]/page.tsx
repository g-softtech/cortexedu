'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useAuth, TenantWorkspace } from '@/context/auth-context';
import {
  Layers,
  Plus,
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  Trash2,
  Eye,
  EyeOff,
  Edit2,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Star,
  Sparkles,
  ChevronDown,
  ChevronUp,
  Save,
  Image as ImageIcon,
  HelpCircle,
  Users,
  CreditCard,
  Newspaper,
  Phone,
  BarChart3,
  AlignLeft,
  Grid,
  Check,
  X,
} from 'lucide-react';
import { WebsiteStudioNav } from '@/components/website/WebsiteStudioNav';
import { AssetPickerModal } from '@/components/website/AssetPickerModal';
import {
  WebsiteSite,
  WebsitePage,
  WebsiteSection,
  CanonicalSectionType,
  AuthoritativeMediaRef,
} from '@/lib/website/website-types';
import {
  getWebsiteSite,
  getWebsitePage,
  listWebsiteSections,
  createWebsiteSection,
  updateWebsiteSection,
  deleteWebsiteSection,
  reorderWebsiteSections,
} from '@/lib/website/website-client';
import {
  SectionBackgroundMode,
  SectionStylesConfig,
  isValidHexColor,
} from '@/components/website/branding-helpers';

const SECTION_TEMPLATES: Record<CanonicalSectionType, { name: string; desc: string; icon: any; defaultContent: any }> = {
  HERO: {
    name: 'Hero Banner',
    desc: 'Prominent header banner with headline, call-to-action buttons, and background image.',
    icon: Sparkles,
    defaultContent: {
      headline: 'Inspiring Excellence, Igniting Potential',
      subheadline: 'A world-class educational experience equipping students for lifelong global leadership.',
      primaryCtaText: 'Apply for Admission',
      primaryCtaUrl: '/admissions',
      secondaryCtaText: 'Virtual Tour',
      secondaryCtaUrl: '/about',
      alignment: 'CENTER',
    },
  },
  FEATURES: {
    name: 'Key Features & Pillars',
    desc: 'Grid showcase of core values, unique curriculum pillars, and learning advantages.',
    icon: Grid,
    defaultContent: {
      sectionTitle: 'Why Choose Our Academy',
      sectionSubtitle: 'Empowering young minds through holistic development and rigorous academics',
      columns: 3,
      features: [
        { title: 'Global STEM Curriculum', description: 'Hands-on robotics, coding, and empirical science labs from elementary grades.' },
        { title: 'Holistic Arts & Sports', description: 'Championship athletic facilities, fine arts studios, and performing arts auditoriums.' },
        { title: 'Dedicated Faculty', description: '100% certified educators with average 10+ years of dedicated teaching excellence.' },
      ],
    },
  },
  TEXT_MEDIA: {
    name: 'Editorial Text & Media',
    desc: 'Rich descriptive story or Welcome from the Principal with side-by-side photo.',
    icon: AlignLeft,
    defaultContent: {
      title: "Welcome from the Principal's Desk",
      bodyHtml: 'For over three decades, our academy has remained dedicated to intellectual rigor, moral integrity, and community service. Every student is recognized, nurtured, and challenged to exceed their highest aspirations.',
      mediaPlacement: 'RIGHT',
    },
  },
  IMAGE_GALLERY: {
    name: 'Photo Gallery Showcase',
    desc: 'Visual masonry or grid of campus grounds, science labs, and student activities.',
    icon: ImageIcon,
    defaultContent: {
      title: 'Life Across Campus',
      description: 'Glimpses of daily vibrant student life, state-of-the-art facilities, and sports.',
      layout: 'GRID',
      items: [],
    },
  },
  CTA_BANNER: {
    name: 'Call to Action Banner',
    desc: 'Full-width high-conversion invitation to apply, book a private campus tour, or enquire.',
    icon: Star,
    defaultContent: {
      title: 'Admissions Now Open for Next Academic Session',
      subtitle: 'Limited places available across Early Years, Primary, and Secondary colleges.',
      ctaText: 'Schedule a Private Tour',
      ctaUrl: '/admissions',
      styleVariant: 'PRIMARY',
    },
  },
  FAQ: {
    name: 'Frequently Asked Questions',
    desc: 'Accordion list answering common parent questions about admissions, fees, and buses.',
    icon: HelpCircle,
    defaultContent: {
      title: 'Frequently Asked Questions',
      subtitle: 'Everything you need to know about joining our vibrant school community',
      items: [
        { question: 'What is the teacher-to-student ratio?', answer: 'We maintain a strict maximum 1:15 ratio across all classes to guarantee individualized attention.' },
        { question: 'Is school bus transportation available?', answer: 'Yes, comprehensive air-conditioned bus routes operate across major residential zones.' },
        { question: 'When is the application deadline?', answer: 'Rolling admissions operate year-round, with primary intake assessments held each term.' },
      ],
    },
  },
  TESTIMONIALS: {
    name: 'Parent & Alumni Testimonials',
    desc: 'Heartfelt reviews, ratings, and quotes from parents, students, and notable alumni.',
    icon: Users,
    defaultContent: {
      title: 'What Families Say About Us',
      items: [
        { quote: 'The level of care and academic discipline here is unmatched. Both my children thrive beyond expectations.', authorName: 'Dr. Sarah Jenkins', authorRole: 'Parent of Grade 6 & 9 Students' },
        { quote: 'Attending this school gave me the confidence and STEM foundation to pursue biomedical engineering at university.', authorName: 'Michael Adeyemi', authorRole: 'Alumnus, Class of 2022' },
      ],
    },
  },
  CONTACT_INFO: {
    name: 'Campus Contact & Location',
    desc: 'Detailed campus street address, telephone, admissions email, and office hours.',
    icon: Phone,
    defaultContent: {
      title: 'Visit Our Campus',
      addressLines: ['12 Academy Way, Victoria Island', 'Lagos, Nigeria'],
      phoneNumbers: ['+234 1 234 5678', '+234 800 123 4567'],
      emails: ['admissions@schoolos.site', 'info@schoolos.site'],
      officeHours: 'Monday – Friday: 7:30 AM – 4:30 PM',
    },
  },
  STATS_COUNTER: {
    name: 'Impact Statistics Counter',
    desc: 'Numerical milestones highlighting pass rates, university acceptance, and history.',
    icon: BarChart3,
    defaultContent: {
      title: 'Key Milestones at a Glance',
      stats: [
        { value: '100', suffix: '%', label: 'University Acceptance' },
        { value: '35', suffix: '+', label: 'Years of Educational Heritage' },
        { value: '1:12', label: 'Student-to-Teacher Ratio' },
        { value: '45', suffix: '+', label: 'Extracurricular Clubs' },
      ],
    },
  },
  STAFF_TEAM: {
    name: 'Leadership & Faculty Team',
    desc: 'Profiles of the Board of Governors, Head of School, and Senior Faculty.',
    icon: Users,
    defaultContent: {
      title: 'Our School Leadership',
      subtitle: 'Dedicated administrators and passionate pedagogical leaders',
      members: [
        { name: 'Dr. Arthur Sterling', role: 'Head of School / Director', bio: 'Ph.D. in Educational Administration from Oxford with 25+ years leading global top-tier schools.' },
        { name: 'Mrs. Folake Balogun', role: 'Head of Academics & Curriculum', bio: 'M.Ed. in Curriculum Innovation; specialist in STEM integration and personalized learning.' },
      ],
    },
  },
  FEE_TABLE: {
    name: 'Tuition & Fee Breakdown',
    desc: 'Transparent schedule of tuition, development levies, and examination fees by grade.',
    icon: CreditCard,
    defaultContent: {
      title: 'Tuition & Fee Schedule',
      academicSession: '2026/2027 Academic Session',
      currencySymbol: '$',
      rows: [
        { gradeLevel: 'Early Years (Pre-K – K2)', tuition: '4,500', mandatoryFees: '350', notes: 'Includes daily hot lunch and activity materials' },
        { gradeLevel: 'Primary (Grades 1 – 5)', tuition: '6,200', mandatoryFees: '450', notes: 'Includes textbook loan and robotics lab access' },
        { gradeLevel: 'Secondary (Grades 6 – 12)', tuition: '8,500', mandatoryFees: '600', notes: 'Includes laboratory access and college counseling' },
      ],
    },
  },
  NEWS_FEED: {
    name: 'News & Announcements Feed',
    desc: 'Recent school events, sports victories, science fairs, and term dates.',
    icon: Newspaper,
    defaultContent: {
      title: 'Latest Announcements & Stories',
      items: [
        { headline: 'Annual Science & Innovation Fair 2026', date: 'November 15, 2026', summary: 'Over 80 student exhibits showcased groundbreaking solutions in clean energy and robotics.', linkUrl: '#' },
        { headline: 'Inter-House Athletic Championship Finals', date: 'November 10, 2026', summary: 'Blue House emerges victorious in a thrilling finish at the national stadium.', linkUrl: '#' },
      ],
    },
  },
};

export default function SectionBlockVisualEditorPage() {
  const params = useParams();
  const pageId = params?.id as string;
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
  const [page, setPage] = useState<WebsitePage | null>(null);
  const [sections, setSections] = useState<WebsiteSection[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Add block modal state
  const [addBlockModalOpen, setAddBlockModalOpen] = useState(false);
  const [creatingBlock, setCreatingBlock] = useState(false);

  // Edit block state
  const [editingSectionId, setEditingSectionId] = useState<string | null>(null);
  const [editFormContent, setEditFormContent] = useState<any>({});
  const [editFormTitle, setEditFormTitle] = useState('');
  const [editFormStyles, setEditFormStyles] = useState<SectionStylesConfig>({
    backgroundMode: 'INHERIT',
  });
  const [savingSection, setSavingSection] = useState(false);

  // Asset picker state
  const [pickerConfig, setPickerConfig] = useState<{
    open: boolean;
    callback: (media: AuthoritativeMediaRef) => void;
    title: string;
  }>({ open: false, callback: () => {}, title: 'Select Media Asset' });

  // Fetch page and sections
  const fetchEditorData = useCallback(async () => {
    if (!selectedSchoolId || !pageId) return;
    setLoading(true);
    try {
      const siteData = await getWebsiteSite(selectedSchoolId);
      setSite(siteData);

      const [pageData, sectionsList] = await Promise.all([
        getWebsitePage(selectedSchoolId, pageId, siteData.id),
        listWebsiteSections(selectedSchoolId, pageId, siteData.id),
      ]);

      setPage(pageData);
      setSections(sectionsList);
    } catch (err: any) {
      console.error('Failed to load page editor:', err);
      setNotice({ type: 'error', message: err.message || 'Failed to load page editor data.' });
    } finally {
      setLoading(false);
    }
  }, [selectedSchoolId, pageId]);

  useEffect(() => {
    fetchEditorData();
  }, [fetchEditorData]);

  // Handle Add Block
  const handleAddBlock = async (type: CanonicalSectionType) => {
    if (!selectedSchoolId || !site || !page) return;
    setCreatingBlock(true);
    setNotice(null);

    const template = SECTION_TEMPLATES[type];

    try {
      const newSection = await createWebsiteSection(selectedSchoolId, page.id, site.id, {
        type,
        title: template.name,
        displayOrder: sections.length,
        isVisible: true,
        content: JSON.parse(JSON.stringify(template.defaultContent)),
      });

      setSections((prev) => [...prev, newSection]);
      setAddBlockModalOpen(false);
      setNotice({ type: 'success', message: `Added '${template.name}' block to page.` });

      // Automatically open editor for new block
      setEditingSectionId(newSection.id);
      setEditFormTitle(newSection.title || '');
      setEditFormContent(JSON.parse(JSON.stringify(newSection.content)));
      setEditFormStyles(
        (newSection as any).styles || { backgroundMode: 'INHERIT' }
      );
    } catch (err: any) {
      console.error('Failed to create section:', err);
      setNotice({ type: 'error', message: err.message || 'Failed to add section block.' });
    } finally {
      setCreatingBlock(false);
    }
  };

  // Toggle Visibility
  const handleToggleVisibility = async (sec: WebsiteSection) => {
    if (!selectedSchoolId || !site || !page) return;

    try {
      const updated = await updateWebsiteSection(selectedSchoolId, page.id, sec.id, site.id, {
        isVisible: !sec.isVisible,
      });

      setSections((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
    } catch (err: any) {
      console.error('Failed to toggle visibility:', err);
      setNotice({ type: 'error', message: err.message || 'Failed to toggle visibility.' });
    }
  };

  // Move Section Up / Down
  const handleMoveSection = async (index: number, direction: 'UP' | 'DOWN') => {
    if (!selectedSchoolId || !site || !page) return;
    const targetIndex = direction === 'UP' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= sections.length) return;

    const newSections = [...sections];
    const temp = newSections[index];
    newSections[index] = newSections[targetIndex];
    newSections[targetIndex] = temp;

    setSections(newSections);

    try {
      await reorderWebsiteSections(
        selectedSchoolId,
        page.id,
        site.id,
        newSections.map((s) => s.id)
      );
    } catch (err: any) {
      console.error('Failed to reorder sections:', err);
      fetchEditorData();
    }
  };

  // Delete Section
  const handleDeleteSection = async (sec: WebsiteSection) => {
    if (!selectedSchoolId || !site || !page) return;
    const confirmed = window.confirm(
      `Are you sure you want to delete this '${sec.title || sec.type}' block?`
    );
    if (!confirmed) return;

    try {
      await deleteWebsiteSection(selectedSchoolId, page.id, sec.id, site.id);
      setSections((prev) => prev.filter((s) => s.id !== sec.id));
      if (editingSectionId === sec.id) {
        setEditingSectionId(null);
      }
      setNotice({ type: 'success', message: 'Section block deleted.' });
    } catch (err: any) {
      console.error('Failed to delete section:', err);
      setNotice({ type: 'error', message: err.message || 'Failed to delete section block.' });
    }
  };

  // Save Section Edits
  const handleSaveSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSchoolId || !site || !page || !editingSectionId) return;

    setSavingSection(true);
    setNotice(null);

    try {
      const sanitizedContent = JSON.parse(JSON.stringify(editFormContent || {}));
      if (sanitizedContent.backgroundImage && typeof sanitizedContent.backgroundImage === 'object') {
        delete sanitizedContent.backgroundImage.url;
        delete sanitizedContent.backgroundImage.storageKey;
      }
      if (sanitizedContent.media && typeof sanitizedContent.media === 'object') {
        delete sanitizedContent.media.url;
        delete sanitizedContent.media.storageKey;
      }

      if (
        editFormStyles.backgroundMode === 'CUSTOM' &&
        !isValidHexColor(editFormStyles.customBackgroundColor)
      ) {
        setNotice({
          type: 'error',
          message: 'Please enter a valid hex color (e.g. #1E3A8A) for the custom section background.',
        });
        setSavingSection(false);
        return;
      }

      const stylesPayload: SectionStylesConfig =
        editFormStyles.backgroundMode === 'CUSTOM'
          ? {
              backgroundMode: 'CUSTOM',
              customBackgroundColor: editFormStyles.customBackgroundColor?.trim(),
            }
          : { backgroundMode: editFormStyles.backgroundMode || 'INHERIT' };

      const updated = await updateWebsiteSection(selectedSchoolId, page.id, editingSectionId, site.id, {
        title: editFormTitle.trim() || undefined,
        content: sanitizedContent,
        styles: stylesPayload,
      });

      setSections((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      setNotice({ type: 'success', message: 'Section block updated successfully.' });
      setEditingSectionId(null);
    } catch (err: any) {
      console.error('Failed to update section:', err);
      setNotice({ type: 'error', message: err.message || 'Failed to update section.' });
    } finally {
      setSavingSection(false);
    }
  };

  const startEditSection = (sec: WebsiteSection) => {
    if (editingSectionId === sec.id) {
      setEditingSectionId(null);
      return;
    }
    setEditingSectionId(sec.id);
    setEditFormTitle(sec.title || '');
    setEditFormContent(JSON.parse(JSON.stringify(sec.content || {})));
    setEditFormStyles(
      (sec as any).styles && typeof (sec as any).styles === 'object'
        ? { ...(sec as any).styles }
        : { backgroundMode: 'INHERIT' }
    );
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col">
        <WebsiteStudioNav site={site} schoolId={selectedSchoolId} schools={availableSchools} />
        <div className="flex-1 flex flex-col items-center justify-center p-8">
          <Loader2 className="w-10 h-10 animate-spin text-indigo-500 mb-4" />
          <p className="text-sm text-slate-400">Loading block editor...</p>
        </div>
      </div>
    );
  }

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

        {/* Top Breadcrumb & Page Info */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-5">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-400 mb-1">
              <Link
                href="/dashboard/website/pages"
                className="hover:text-white flex items-center gap-1 transition"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Pages</span>
              </Link>
              <span>/</span>
              <span className="text-indigo-400 font-semibold">{page?.title}</span>
            </div>

            <div className="flex items-center gap-3">
              <h2 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
                <Layers className="w-5 h-5 text-indigo-400" />
                <span>{page?.title}</span>
              </h2>

              {page?.isHome && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
                  <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                  HOME PAGE
                </span>
              )}

              <span
                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wider ${
                  page?.status === 'PUBLISHED'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                    : 'bg-slate-700/50 text-slate-300 border border-slate-600'
                }`}
              >
                {page?.status}
              </span>
            </div>
          </div>

          <button
            onClick={() => setAddBlockModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-lg shadow-indigo-600/30 transition"
          >
            <Plus className="w-4 h-4" />
            <span>Add Section Block</span>
          </button>
        </div>

        {/* Section Blocks List */}
        {sections.length === 0 ? (
          <div className="py-24 text-center border-2 border-dashed border-slate-800 rounded-2xl bg-slate-900/30">
            <Layers className="w-12 h-12 text-slate-600 mx-auto mb-3" />
            <h3 className="text-sm font-bold text-white">No section blocks on this page</h3>
            <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
              Assemble this page by choosing from the 12 canonical section blocks (e.g. Hero, Features, Staff, FAQs).
            </p>
            <button
              onClick={() => setAddBlockModalOpen(true)}
              className="mt-4 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white transition"
            >
              Add First Block
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {sections.map((sec, idx) => {
              const template = SECTION_TEMPLATES[sec.type] || {
                name: sec.type,
                icon: Layers,
              };
              const Icon = template.icon;
              const isEditing = editingSectionId === sec.id;

              return (
                <div
                  key={sec.id}
                  className={`bg-slate-900 border rounded-2xl transition overflow-hidden ${
                    isEditing
                      ? 'border-indigo-500/80 shadow-2xl shadow-indigo-500/10'
                      : 'border-slate-800 hover:border-slate-700'
                  }`}
                >
                  {/* Block Header Bar */}
                  <div className="p-4 sm:p-5 flex items-center justify-between gap-4 bg-slate-900/80">
                    <div className="flex items-center gap-3">
                      {/* Reorder Buttons */}
                      <div className="flex items-center gap-1 text-slate-500">
                        <button
                          disabled={idx === 0}
                          onClick={() => handleMoveSection(idx, 'UP')}
                          className="p-1 rounded hover:bg-slate-800 hover:text-white disabled:opacity-30 disabled:hover:bg-transparent"
                          title="Move up"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          disabled={idx === sections.length - 1}
                          onClick={() => handleMoveSection(idx, 'DOWN')}
                          className="p-1 rounded hover:bg-slate-800 hover:text-white disabled:opacity-30 disabled:hover:bg-transparent"
                          title="Move down"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="w-8 h-8 rounded-lg bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 flex items-center justify-center shrink-0">
                        <Icon className="w-4 h-4" />
                      </div>

                      <div>
                        <div className="flex items-center gap-2">
                          <h4 className="text-sm font-bold text-white">
                            {sec.title || template.name}
                          </h4>
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-400">
                            {sec.type}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 truncate max-w-md mt-0.5">
                          {sec.content?.headline ||
                            sec.content?.title ||
                            sec.content?.sectionTitle ||
                            'Configured block'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {/* Visibility Toggle */}
                      <button
                        onClick={() => handleToggleVisibility(sec)}
                        className={`p-1.5 rounded-lg border transition ${
                          sec.isVisible
                            ? 'bg-slate-800 border-slate-700 text-emerald-400 hover:text-emerald-300'
                            : 'bg-slate-800 border-slate-700 text-slate-500 hover:text-slate-400'
                        }`}
                        title={sec.isVisible ? 'Visible on public site' : 'Hidden from public site'}
                      >
                        {sec.isVisible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                      </button>

                      {/* Edit Content Toggle */}
                      <button
                        onClick={() => startEditSection(sec)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                          isEditing
                            ? 'bg-indigo-600 text-white border-indigo-500'
                            : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700 hover:text-white'
                        }`}
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                        <span>{isEditing ? 'Close' : 'Edit'}</span>
                      </button>

                      {/* Delete */}
                      <button
                        onClick={() => handleDeleteSection(sec)}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-red-900/40 border border-slate-700 text-slate-400 hover:text-red-300 transition"
                        title="Delete block"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Inline Visual Block Editor Drawer */}
                  {isEditing && (
                    <form
                      onSubmit={handleSaveSection}
                      className="p-6 border-t border-slate-800 bg-slate-950/70 space-y-6"
                    >
                      <div>
                        <label className="block text-xs font-semibold text-slate-300 mb-1">
                          Block Internal Label
                        </label>
                        <input
                          type="text"
                          value={editFormTitle}
                          onChange={(e) => setEditFormTitle(e.target.value)}
                          placeholder="e.g. Hero Section, Core Values, Campus Tour Banner"
                          className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                        />
                      </div>

                      {/* Block Specific Form Fields */}
                      {((sec.type as string) === 'HERO' || (sec.type as string) === 'HERO_BANNER') && (
                        <div className="space-y-4">
                          <div>
                            <label className="block text-xs font-semibold text-slate-300 mb-1">
                              Headline *
                            </label>
                            <input
                              type="text"
                              required
                              value={editFormContent.headline || ''}
                              onChange={(e) =>
                                setEditFormContent({ ...editFormContent, headline: e.target.value })
                              }
                              className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-slate-300 mb-1">
                              Subheadline
                            </label>
                            <textarea
                              rows={2}
                              value={editFormContent.subheadline || ''}
                              onChange={(e) =>
                                setEditFormContent({ ...editFormContent, subheadline: e.target.value })
                              }
                              className="w-full bg-slate-900 border border-slate-800 rounded-lg p-3 text-xs text-white focus:outline-none focus:border-indigo-500"
                            />
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                              <label className="block text-xs font-semibold text-slate-300 mb-1">
                                Primary CTA Button Text
                              </label>
                              <input
                                type="text"
                                value={editFormContent.primaryCtaText || ''}
                                onChange={(e) =>
                                  setEditFormContent({ ...editFormContent, primaryCtaText: e.target.value })
                                }
                                placeholder="e.g. Apply Now"
                                className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-semibold text-slate-300 mb-1">
                                Primary CTA URL
                              </label>
                              <input
                                type="text"
                                value={editFormContent.primaryCtaUrl || ''}
                                onChange={(e) =>
                                  setEditFormContent({ ...editFormContent, primaryCtaUrl: e.target.value })
                                }
                                placeholder="/admissions"
                                className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                              <label className="block text-xs font-semibold text-slate-300 mb-1">
                                Secondary CTA Button Text
                              </label>
                              <input
                                type="text"
                                value={editFormContent.secondaryCtaText || ''}
                                onChange={(e) =>
                                  setEditFormContent({ ...editFormContent, secondaryCtaText: e.target.value })
                                }
                                placeholder="e.g. Virtual Tour"
                                className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-semibold text-slate-300 mb-1">
                                Secondary CTA URL
                              </label>
                              <input
                                type="text"
                                value={editFormContent.secondaryCtaUrl || ''}
                                onChange={(e) =>
                                  setEditFormContent({ ...editFormContent, secondaryCtaUrl: e.target.value })
                                }
                                placeholder="/about"
                                className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                              />
                            </div>
                          </div>

                          {/* Hero Background Image Picker */}
                          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex items-center justify-between gap-4">
                            <div className="flex items-center gap-3">
                              <div className="w-16 h-12 rounded bg-slate-800 overflow-hidden flex items-center justify-center">
                                {editFormContent.backgroundImage?.url ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img
                                    src={editFormContent.backgroundImage.url}
                                    alt="Background"
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <ImageIcon className="w-6 h-6 text-slate-600" />
                                )}
                              </div>
                              <div>
                                <h5 className="text-xs font-bold text-white">Hero Background Image</h5>
                                <p className="text-[10px] text-slate-400">
                                  {editFormContent.backgroundImage?.assetId
                                    ? `Asset selected (${editFormContent.backgroundImage.assetId.slice(0, 8)}...)`
                                    : 'Default gradient • Recommended: 1920 × 900 px (PNG/JPG/WEBP ≤ 5MB)'}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              {editFormContent.backgroundImage && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditFormContent({
                                      ...editFormContent,
                                      backgroundImage: undefined,
                                    })
                                  }
                                  className="text-xs text-red-400 hover:text-red-300"
                                >
                                  Clear
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  setPickerConfig({
                                    open: true,
                                    title: 'Choose Hero Background Image',
                                    callback: (media) =>
                                      setEditFormContent({
                                        ...editFormContent,
                                        backgroundImage: {
                                          assetId: media.assetId,
                                          url: media.url,
                                          altText: media.altText,
                                        },
                                      }),
                                  })
                                }
                                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white transition"
                              >
                                {editFormContent.backgroundImage ? 'Change' : 'Choose Media'}
                              </button>
                            </div>
                          </div>
                        </div>
                      )}

                      {((sec.type as string) === 'FEATURES' || (sec.type as string) === 'FEATURES_GRID') && (
                        <div className="space-y-4">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                              <label className="block text-xs font-semibold text-slate-300 mb-1">
                                Section Title
                              </label>
                              <input
                                type="text"
                                value={editFormContent.sectionTitle || ''}
                                onChange={(e) =>
                                  setEditFormContent({ ...editFormContent, sectionTitle: e.target.value })
                                }
                                className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-semibold text-slate-300 mb-1">
                                Subtitle
                              </label>
                              <input
                                type="text"
                                value={editFormContent.sectionSubtitle || ''}
                                onChange={(e) =>
                                  setEditFormContent({ ...editFormContent, sectionSubtitle: e.target.value })
                                }
                                className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                              />
                            </div>
                          </div>

                          <div className="space-y-3">
                            <div className="flex items-center justify-between">
                              <h5 className="text-xs font-bold text-slate-300">Feature Items</h5>
                              <button
                                type="button"
                                onClick={() =>
                                  setEditFormContent({
                                    ...editFormContent,
                                    features: [
                                      ...(editFormContent.features || []),
                                      { title: 'New Feature', description: 'Feature description' },
                                    ],
                                  })
                                }
                                className="text-xs font-semibold text-indigo-400 hover:text-indigo-300"
                              >
                                + Add Feature
                              </button>
                            </div>

                            {(editFormContent.features || []).map((feat: any, fIdx: number) => (
                              <div
                                key={fIdx}
                                className="bg-slate-900 border border-slate-800 rounded-xl p-3 flex items-start gap-3"
                              >
                                <div className="flex-1 space-y-2">
                                  <input
                                    type="text"
                                    value={feat.title || ''}
                                    onChange={(e) => {
                                      const updated = [...editFormContent.features];
                                      updated[fIdx].title = e.target.value;
                                      setEditFormContent({ ...editFormContent, features: updated });
                                    }}
                                    placeholder="Feature title"
                                    className="w-full bg-slate-950 border border-slate-800 rounded px-2.5 py-1 text-xs text-white"
                                  />
                                  <input
                                    type="text"
                                    value={feat.description || ''}
                                    onChange={(e) => {
                                      const updated = [...editFormContent.features];
                                      updated[fIdx].description = e.target.value;
                                      setEditFormContent({ ...editFormContent, features: updated });
                                    }}
                                    placeholder="Feature description"
                                    className="w-full bg-slate-950 border border-slate-800 rounded px-2.5 py-1 text-xs text-white"
                                  />
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const updated = editFormContent.features.filter(
                                      (_: any, i: number) => i !== fIdx
                                    );
                                    setEditFormContent({ ...editFormContent, features: updated });
                                  }}
                                  className="text-red-400 hover:text-red-300 p-1"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {((sec.type as string) === 'TEXT_MEDIA' || (sec.type as string) === 'ABOUT_INTRO') && (
                        <div className="space-y-4">
                          <div>
                            <label className="block text-xs font-semibold text-slate-300 mb-1">
                              Section Title *
                            </label>
                            <input
                              type="text"
                              required
                              value={editFormContent.title || ''}
                              onChange={(e) =>
                                setEditFormContent({ ...editFormContent, title: e.target.value })
                              }
                              className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-slate-300 mb-1">
                              Editorial Text / Body HTML *
                            </label>
                            <textarea
                              rows={4}
                              required
                              value={editFormContent.bodyHtml || ''}
                              onChange={(e) =>
                                setEditFormContent({ ...editFormContent, bodyHtml: e.target.value })
                              }
                              className="w-full bg-slate-900 border border-slate-800 rounded-lg p-3 text-xs text-white focus:outline-none focus:border-indigo-500"
                            />
                          </div>

                          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex items-center justify-between gap-4">
                            <div className="flex items-center gap-3">
                              <div className="w-16 h-12 rounded bg-slate-800 overflow-hidden flex items-center justify-center">
                                {editFormContent.media?.url ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img
                                    src={editFormContent.media.url}
                                    alt="Media"
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <ImageIcon className="w-6 h-6 text-slate-600" />
                                )}
                              </div>
                              <div>
                                <h5 className="text-xs font-bold text-white">Illustration / Photo</h5>
                                <p className="text-[10px] text-slate-400">
                                  {editFormContent.media?.assetId
                                    ? `Asset selected (${editFormContent.media.assetId.slice(0, 8)}...)`
                                    : 'No media assigned'}
                                </p>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() =>
                                setPickerConfig({
                                  open: true,
                                  title: 'Choose Editorial Image',
                                  callback: (media) =>
                                    setEditFormContent({
                                      ...editFormContent,
                                      media: {
                                        assetId: media.assetId,
                                        url: media.url,
                                        altText: media.altText,
                                      },
                                    }),
                                })
                              }
                              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white transition"
                            >
                              Choose Media
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Generic JSON view / fallback for remaining blocks */}
                      {!['HERO', 'HERO_BANNER', 'FEATURES', 'FEATURES_GRID', 'TEXT_MEDIA', 'ABOUT_INTRO'].includes(sec.type as string) && (
                        <div className="space-y-4">
                          <div>
                            <label className="block text-xs font-semibold text-slate-300 mb-1">
                              Section Title
                            </label>
                            <input
                              type="text"
                              value={editFormContent.title || ''}
                              onChange={(e) =>
                                setEditFormContent({ ...editFormContent, title: e.target.value })
                              }
                              className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-slate-300 mb-1">
                              Block Content Payload (JSON)
                            </label>
                            <textarea
                              rows={8}
                              value={JSON.stringify(editFormContent, null, 2)}
                              onChange={(e) => {
                                try {
                                  setEditFormContent(JSON.parse(e.target.value));
                                } catch {
                                  // Invalid JSON during typing
                                }
                              }}
                              className="w-full bg-slate-900 border border-slate-800 rounded-lg p-3 text-xs text-indigo-300 font-mono focus:outline-none focus:border-indigo-500"
                            />
                            <p className="text-[10px] text-slate-500 mt-1">
                              Edit JSON payload directly or customize section properties.
                            </p>
                          </div>
                        </div>
                      )}

                      {/* Form Actions */}
                      <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-800">
                        <button
                          type="button"
                          onClick={() => setEditingSectionId(null)}
                          className="px-4 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-800 transition"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={savingSection}
                          className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition disabled:opacity-50"
                        >
                          {savingSection ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>Saving Block...</span>
                            </>
                          ) : (
                            <>
                              <Save className="w-3.5 h-3.5" />
                              <span>Save Block</span>
                            </>
                          )}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Add Block Modal */}
        {addBlockModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-4xl max-h-[85vh] flex flex-col shadow-2xl overflow-hidden text-white">
              <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
                <div>
                  <h3 className="text-base font-bold text-white">Choose Section Block</h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Select any of the 12 canonical section block types to add to your page.
                  </p>
                </div>
                <button
                  onClick={() => setAddBlockModalOpen(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-6 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {(Object.keys(SECTION_TEMPLATES) as CanonicalSectionType[]).map((type) => {
                  const t = SECTION_TEMPLATES[type];
                  const Icon = t.icon;

                  return (
                    <div
                      key={type}
                      onClick={() => handleAddBlock(type)}
                      className="group cursor-pointer rounded-xl border border-slate-800 bg-slate-950 p-4 hover:border-indigo-500/70 hover:bg-indigo-950/20 transition flex flex-col justify-between"
                    >
                      <div>
                        <div className="w-9 h-9 rounded-lg bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 flex items-center justify-center mb-3 group-hover:scale-105 transition">
                          <Icon className="w-5 h-5" />
                        </div>
                        <h4 className="text-xs font-bold text-white group-hover:text-indigo-400 transition">
                          {t.name}
                        </h4>
                        <p className="text-[11px] text-slate-400 mt-1 line-clamp-2">{t.desc}</p>
                      </div>

                      <div className="mt-4 flex items-center justify-between text-[10px] text-slate-500 font-mono">
                        <span>{type}</span>
                        <span className="text-indigo-400 font-semibold group-hover:translate-x-0.5 transition">
                          + Add &rarr;
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Asset Picker Modal */}
      {site && (
        <AssetPickerModal
          isOpen={pickerConfig.open}
          onClose={() => setPickerConfig({ ...pickerConfig, open: false })}
          schoolId={selectedSchoolId}
          siteId={site.id}
          title={pickerConfig.title}
          onSelect={(media) => {
            pickerConfig.callback(media);
          }}
        />
      )}
    </div>
  );
}
