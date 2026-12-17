'use client';

import React, { useState, useEffect, use } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Globe,
  Menu as MenuIcon,
  X,
  Phone,
  Mail,
  MapPin,
  ExternalLink,
  ChevronDown,
  Sparkles,
  ArrowRight,
  ShieldCheck,
  Sun,
  Moon,
} from 'lucide-react';
import {
  PublicSiteResolved,
  WebsiteNavigationItem,
} from '@/lib/website/website-types';
import {
  resolvePublicSite,
  resolvePublicMenu,
} from '@/lib/website/website-client';
import { shouldShowBuiltInHomeLink } from '@/components/website/navigation-helpers';
import {
  buildSimplifiedSiteThemeVars,
  getPublicThemeStorageKey,
  resolveEffectivePublicTheme,
  WebsiteThemeMode,
} from '@/components/website/branding-helpers';
import { WebsiteBrandingProvider } from '@/components/website/branding-context';

interface SchoolPublicLayoutProps {
  children: React.ReactNode;
  params: Promise<{ slug: string }> | { slug: string };
}

export default function SchoolPublicLayout({
  children,
  params,
}: SchoolPublicLayoutProps) {
  const resolvedParams = 'then' in params ? use(params) : params;
  const slug = resolvedParams.slug;
  const pathname = usePathname();

  const [siteData, setSiteData] = useState<PublicSiteResolved | null>(null);
  const [headerMenu, setHeaderMenu] = useState<WebsiteNavigationItem[]>([]);
  const [footerMenu, setFooterMenu] = useState<WebsiteNavigationItem[]>([]);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [visitorThemeOverride, setVisitorThemeOverride] = useState<WebsiteThemeMode | null>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(getPublicThemeStorageKey(slug));
      if (saved === 'LIGHT' || saved === 'DARK') {
        setVisitorThemeOverride(saved);
      }
    } catch {
      // Ignore storage access errors
    }
  }, [slug]);

  useEffect(() => {
    let isMounted = true;
    async function loadPublicData() {
      try {
        const [site, header, footer] = await Promise.all([
          resolvePublicSite(slug),
          resolvePublicMenu(slug, 'HEADER'),
          resolvePublicMenu(slug, 'FOOTER'),
        ]);

        if (isMounted) {
          setSiteData(site);
          setHeaderMenu(header);
          setFooterMenu(footer);
        }
      } catch (err) {
        console.error('Failed to load public website shell:', err);
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    loadPublicData();
    return () => {
      isMounted = false;
    };
  }, [slug]);

  const schoolObj = (siteData?.site as any)?.school;
  const schoolSettings = schoolObj?.settings;
  const branding = siteData?.site?.branding || {
    logoUrl: schoolObj?.logoUrl || schoolSettings?.logoUrl,
    primaryColor: schoolSettings?.primaryColor,
    secondaryColor: schoolSettings?.secondaryColor,
    accentColor: schoolSettings?.accentColor,
  };
  const theme = siteData?.site?.templateTheme || 'ACADEMY_CLASSIC';

  const primaryColor = branding?.primaryColor || '#1e3a8a';
  const secondaryColor = branding?.secondaryColor || '#0d9488';
  const accentColor = branding?.accentColor || '#f59e0b';

  const themeClass =
    theme === 'INNOVATION_MODERN'
      ? 'theme-innovation-modern font-sans'
      : theme === 'MONTESSORI_VIBRANT'
      ? 'theme-montessori-vibrant font-sans'
      : 'theme-academy-classic font-serif';

  // Normalize internal links to /schools/[slug]/...
  const normalizeUrl = (url: string) => {
    if (!url) return '#';
    if (url.startsWith('http://') || url.startsWith('https://')) return url;
    if (url.startsWith('/schools/')) return url;
    if (url === '/') return `/schools/${slug}`;
    return `/schools/${slug}${url.startsWith('/') ? url : `/${url}`}`;
  };

  const schoolTitle = siteData?.site?.title || siteData?.site?.school?.name || slug;
  const schoolTagline = siteData?.site?.tagline || 'Excellence in Education';
  const logoUrl = branding?.logoUrl;
  const schoolDefaultTheme: WebsiteThemeMode =
    siteData?.site?.themeConfig?.websiteThemeMode === 'LIGHT' ? 'LIGHT' : 'DARK';
  const activeThemeMode: WebsiteThemeMode = resolveEffectivePublicTheme(
    schoolDefaultTheme,
    visitorThemeOverride
  );

  const handleToggleVisitorTheme = () => {
    const next: WebsiteThemeMode = activeThemeMode === 'LIGHT' ? 'DARK' : 'LIGHT';
    setVisitorThemeOverride(next);
    try {
      window.localStorage.setItem(getPublicThemeStorageKey(slug), next);
    } catch {
      // Ignore storage access errors
    }
  };

  const themeVars = buildSimplifiedSiteThemeVars(
    { primaryColor, secondaryColor, accentColor },
    activeThemeMode
  );

  return (
    <WebsiteBrandingProvider palette={{ primaryColor, secondaryColor, accentColor, themeMode: activeThemeMode }}>
    <div
      data-public-theme={activeThemeMode.toLowerCase()}
      className={`public-site-root min-h-screen flex flex-col ${themeClass}`}
      style={themeVars as React.CSSProperties}
    >
      {/* Unified 3-Colour Semantic Theme Rules */}
      <style jsx global>{`
        .public-site-root {
          background-color: var(--site-bg) !important;
          color: var(--site-fg) !important;
        }
        .public-site-root main {
          background: transparent !important;
          color: var(--site-fg) !important;
        }
        .public-site-root .site-section {
          background-color: var(--site-bg) !important;
          color: var(--site-fg) !important;
        }
        .public-site-root .site-section-alt {
          background-color: var(--site-bg-alt) !important;
          color: var(--site-alt-fg) !important;
          border-top: 1px solid var(--site-border) !important;
          border-bottom: 1px solid var(--site-border) !important;
        }
        .public-site-root .site-card {
          background-color: var(--site-surface) !important;
          color: var(--site-surface-fg) !important;
          border: 1px solid var(--site-surface-border) !important;
        }
        .public-site-root .site-card:hover {
          background-color: var(--site-surface-hover) !important;
        }
        .public-site-root .site-form {
          background-color: var(--site-form-bg) !important;
          color: var(--site-form-fg) !important;
          border: 1px solid var(--site-surface-border) !important;
        }
        .public-site-root .site-input {
          background-color: var(--site-input-bg) !important;
          color: var(--site-input-fg) !important;
          border: 1px solid var(--site-input-border) !important;
        }
        .public-site-root .site-input::placeholder {
          color: var(--site-input-muted) !important;
          opacity: 0.85;
        }
        .public-site-root .site-btn-primary {
          background-color: var(--site-btn-bg) !important;
          color: var(--site-btn-fg) !important;
          border: 1px solid var(--site-btn-border) !important;
        }
        .public-site-root .site-btn-primary:hover:not(:disabled) {
          background-color: var(--site-btn-hover) !important;
        }
        .public-site-root .site-btn-primary:disabled {
          opacity: 0.55;
          cursor: not-allowed;
        }
        .public-site-root .site-btn-secondary {
          background-color: var(--site-btn-sec-bg) !important;
          color: var(--site-btn-sec-fg) !important;
          border: 1px solid var(--site-btn-sec-border) !important;
        }
        .public-site-root .site-text {
          color: var(--site-fg) !important;
        }
        .public-site-root .site-text-muted {
          color: var(--site-muted) !important;
        }
        .public-site-root .site-card-text {
          color: var(--site-surface-fg) !important;
        }
        .public-site-root .site-card-muted {
          color: var(--site-surface-muted) !important;
        }
        .public-site-root .site-accent-text {
          color: var(--site-accent) !important;
        }
        .public-site-root .site-accent-pill {
          background-color: var(--site-accent-soft) !important;
          color: var(--site-accent) !important;
          border: 1px solid var(--site-accent) !important;
        }
        .public-site-root .website-cta-banner {
          background: linear-gradient(135deg, var(--site-banner-bg) 0%, var(--site-banner-bg-end) 100%) !important;
          border: 1px solid var(--site-banner-border) !important;
          color: var(--site-banner-fg) !important;
        }
        .public-site-root .website-cta-banner h2 {
          color: var(--site-banner-fg) !important;
        }
        .public-site-root .website-cta-banner p {
          color: var(--site-banner-muted) !important;
        }
        .public-site-root .site-hero-overlay-text,
        .public-site-root .site-hero-overlay-text h1,
        .public-site-root .site-hero-overlay-text p {
          color: #f8fafc !important;
        }
        .public-site-root a:focus-visible,
        .public-site-root button:focus-visible,
        .public-site-root input:focus-visible,
        .public-site-root textarea:focus-visible,
        .public-site-root select:focus-visible {
          outline: 2px solid var(--site-accent) !important;
          outline-offset: 2px;
        }
        .theme-academy-classic h1,
        .theme-academy-classic h2,
        .theme-academy-classic h3 {
          font-family: Georgia, Cambria, 'Times New Roman', Times, serif;
          letter-spacing: -0.015em;
        }
        .theme-innovation-modern {
          font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
        }
        .theme-innovation-modern h1,
        .theme-innovation-modern h2,
        .theme-innovation-modern h3 {
          font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
          letter-spacing: -0.025em;
        }
        .theme-montessori-vibrant {
          font-family: ui-rounded, 'Hiragino Maru Gothic ProN', Quicksand, Comfortaa, sans-serif;
        }
        .theme-montessori-vibrant h1,
        .theme-montessori-vibrant h2,
        .theme-montessori-vibrant h3 {
          font-family: ui-rounded, 'Hiragino Maru Gothic ProN', Quicksand, Comfortaa, sans-serif;
        }
        .theme-montessori-vibrant a,
        .theme-montessori-vibrant button {
          border-radius: 9999px !important;
        }
        .public-site-root header {
          background-color: var(--site-header-bg) !important;
          color: var(--site-header-fg) !important;
          border-bottom: 1px solid var(--site-border) !important;
        }
        .public-site-root header .site-header-link {
          color: var(--site-header-muted) !important;
        }
        .public-site-root header .site-header-link:hover {
          color: var(--site-header-fg) !important;
          background-color: var(--site-accent-soft) !important;
        }
        .public-site-root header .website-nav-active {
          color: var(--site-accent) !important;
          background-color: var(--site-accent-soft) !important;
          border-bottom: 2px solid var(--site-accent) !important;
        }
        .public-site-root footer {
          background-color: var(--site-footer-bg) !important;
          color: var(--site-footer-fg) !important;
          border-top: 1px solid var(--site-border) !important;
        }
        .public-site-root footer .site-footer-muted {
          color: var(--site-footer-muted) !important;
        }
      `}</style>

      {/* Header Scripts if any */}
      {siteData?.site && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              '@context': 'https://schema.org',
              '@type': 'EducationalOrganization',
              name: schoolTitle,
              url: `https://${slug}.schoolos.site`,
              logo: logoUrl || undefined,
              description: siteData.site.description || schoolTagline,
            }),
          }}
        />
      )}

      {/* Sticky Top Navigation Bar */}
      <header className="sticky top-0 z-40 backdrop-blur-md transition duration-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-20 flex items-center justify-between gap-4">
          {/* School Brand / Logo */}
          <Link
            href={`/schools/${slug}`}
            className="flex items-center gap-3.5 group select-none"
          >
            {logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={logoUrl}
                alt={schoolTitle}
                className="w-11 h-11 shrink-0 object-contain rounded-lg p-0.5"
              />
            ) : (
              <div
                className="w-11 h-11 shrink-0 rounded-xl flex items-center justify-center font-bold text-lg shadow-lg transition group-hover:scale-105 site-btn-primary"
              >
                {schoolTitle.slice(0, 1).toUpperCase()}
              </div>
            )}

            <div>
              <div className="text-base sm:text-lg font-bold tracking-tight transition leading-tight" style={{ color: 'var(--site-header-fg)' }}>
                {schoolTitle}
              </div>
              <p className="text-[11px] tracking-wide font-normal truncate max-w-[200px] sm:max-w-xs" style={{ color: 'var(--site-header-muted)' }}>
                {schoolTagline}
              </p>
            </div>
          </Link>

          {/* Desktop Navigation Links */}
          <nav className="hidden md:flex items-center space-x-1 lg:space-x-2">
            {shouldShowBuiltInHomeLink(headerMenu, slug, normalizeUrl) && (
              <Link
                href={`/schools/${slug}`}
                className={`px-3.5 py-2 rounded-lg text-xs font-bold transition ${
                  pathname === `/schools/${slug}`
                    ? 'website-nav-active'
                    : 'site-header-link'
                }`}
              >
                Home
              </Link>
            )}

            {headerMenu.map((item) => {
              const itemUrl = normalizeUrl(item.url);
              const isActive = pathname === itemUrl;

              return (
                <div key={item.id} className="relative group">
                  <Link
                    href={itemUrl}
                    target={item.target || '_self'}
                    className={`px-3.5 py-2 rounded-lg text-xs font-bold transition flex items-center gap-1 ${
                      isActive
                        ? 'website-nav-active'
                        : 'site-header-link'
                    }`}
                  >
                    <span>{item.label}</span>
                    {item.children && item.children.length > 0 && (
                      <ChevronDown className="w-3 h-3 site-accent-text" />
                    )}
                  </Link>

                  {/* Dropdown Menu */}
                  {item.children && item.children.length > 0 && (
                    <div className="absolute left-0 top-full mt-1 w-48 rounded-xl site-card shadow-2xl p-2 hidden group-hover:block transition">
                      {item.children.map((child) => (
                        <Link
                          key={child.id}
                          href={normalizeUrl(child.url)}
                          target={child.target || '_self'}
                          className="block px-3 py-1.5 rounded-lg text-xs site-card-text hover:opacity-80 transition"
                        >
                          {child.label}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>

          {/* Header Action Button, Visitor Theme Toggle & Mobile Toggle */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              data-testid="public-theme-toggle"
              onClick={handleToggleVisitorTheme}
              aria-pressed={activeThemeMode === 'DARK'}
              aria-label={`Current theme: ${activeThemeMode === 'LIGHT' ? 'Light Mode' : 'Dark Mode'}. Switch to ${activeThemeMode === 'LIGHT' ? 'Dark Mode' : 'Light Mode'}`}
              title={`Current theme: ${activeThemeMode === 'LIGHT' ? 'Light Mode' : 'Dark Mode'} (click to switch to ${activeThemeMode === 'LIGHT' ? 'Dark Mode' : 'Light Mode'})`}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold site-btn-secondary transition"
            >
              {activeThemeMode === 'LIGHT' ? (
                <Sun className="w-3.5 h-3.5 site-accent-text" />
              ) : (
                <Moon className="w-3.5 h-3.5 site-accent-text" />
              )}
              <span className="hidden sm:inline">
                {activeThemeMode === 'LIGHT' ? 'Light Mode' : 'Dark Mode'}
              </span>
              <span className="sm:hidden">
                {activeThemeMode === 'LIGHT' ? 'Light' : 'Dark'}
              </span>
            </button>

            <Link
              href={`/schools/${slug}#enquire`}
              className="hidden sm:inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold shadow-lg hover:scale-105 transition site-btn-primary"
            >
              <span>Apply / Enquire</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>

            {/* Mobile Menu Button */}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="md:hidden p-2 rounded-lg site-btn-secondary transition"
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <MenuIcon className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Dropdown Panel */}
        {mobileMenuOpen && (
          <div className="md:hidden px-4 py-4 space-y-2" style={{ borderTop: '1px solid var(--site-border)', backgroundColor: 'var(--site-header-bg)' }}>
            {shouldShowBuiltInHomeLink(headerMenu, slug, normalizeUrl) && (
              <Link
                href={`/schools/${slug}`}
                onClick={() => setMobileMenuOpen(false)}
                className={`block px-3 py-2 rounded-lg text-xs font-bold ${
                  pathname === `/schools/${slug}` ? 'website-nav-active' : 'site-header-link'
                }`}
              >
                Home
              </Link>
            )}
            {headerMenu.map((item) => (
              <div key={item.id} className="space-y-1">
                <Link
                  href={normalizeUrl(item.url)}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`block px-3 py-2 rounded-lg text-xs font-bold ${
                    pathname === normalizeUrl(item.url) ? 'website-nav-active' : 'site-header-link'
                  }`}
                >
                  {item.label}
                </Link>
                {item.children &&
                  item.children.map((child) => (
                    <Link
                      key={child.id}
                      href={normalizeUrl(child.url)}
                      onClick={() => setMobileMenuOpen(false)}
                      className="block pl-6 pr-3 py-1.5 rounded-lg text-xs site-header-link"
                    >
                      {child.label}
                    </Link>
                  ))}
              </div>
            ))}
            <div className="pt-2">
              <Link
                href={`/schools/${slug}#enquire`}
                onClick={() => setMobileMenuOpen(false)}
                className="w-full text-center block py-2.5 rounded-xl text-xs font-bold shadow-lg site-btn-primary"
              >
                Apply / Enquire Now
              </Link>
            </div>
          </div>
        )}
      </header>

      {/* Main Page Content */}
      <main className="flex-1">{children}</main>

      {/* Public School Footer */}
      <footer className="pt-16 pb-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
            {/* School Brand */}
            <div className="md:col-span-2 space-y-4">
              <div className="flex items-center gap-3">
                {logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={logoUrl} alt={schoolTitle} className="w-10 h-10 object-contain rounded-lg" />
                ) : (
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center font-bold text-base shadow-md site-btn-primary"
                  >
                    {schoolTitle.slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div>
                  <h3 className="text-base font-bold" style={{ color: 'var(--site-footer-fg)' }}>{schoolTitle}</h3>
                  <p className="text-xs site-footer-muted">{schoolTagline}</p>
                </div>
              </div>

              <p className="text-xs site-footer-muted max-w-sm leading-relaxed">
                {siteData?.site?.description ||
                  'Nurturing future leaders through academic excellence, character development, and holistic innovation.'}
              </p>

              {/* Social Links */}
              {siteData?.site?.socialLinks && (
                <div className="flex items-center gap-3 pt-2">
                  {Object.entries(siteData.site.socialLinks).map(([platform, url]) => {
                    if (!url) return null;
                    return (
                      <Link
                        key={platform}
                        href={url as string}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-8 h-8 rounded-lg site-btn-secondary flex items-center justify-center text-xs font-bold transition capitalize"
                      >
                        {platform.slice(0, 2).toUpperCase()}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Quick Links Column */}
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider mb-4 site-accent-text">
                Explore
              </h4>
              <ul className="space-y-2 text-xs">
                {shouldShowBuiltInHomeLink(headerMenu, slug, normalizeUrl) && (
                  <li>
                    <Link
                      href={`/schools/${slug}`}
                      className="site-footer-muted hover:underline transition"
                    >
                      Home
                    </Link>
                  </li>
                )}
                {headerMenu.slice(0, 5).map((m) => (
                  <li key={m.id}>
                    <Link
                      href={normalizeUrl(m.url)}
                      className="site-footer-muted hover:underline transition"
                    >
                      {m.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            {/* Footer Menu Column */}
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider mb-4 site-accent-text">
                Admissions & Community
              </h4>
              <ul className="space-y-2 text-xs">
                <li>
                  <Link
                    href={`/schools/${slug}#enquire`}
                    className="site-footer-muted hover:underline transition"
                  >
                    Admissions Enquiry
                  </Link>
                </li>
                {footerMenu.map((m) => (
                  <li key={m.id}>
                    <Link
                      href={normalizeUrl(m.url)}
                      className="site-footer-muted hover:underline transition"
                    >
                      {m.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Bottom Copyright & SchoolOS v2 Badge */}
          <div className="pt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs site-footer-muted" style={{ borderTop: '1px solid var(--site-border)' }}>
            <p>
              &copy; {new Date().getFullYear()} {schoolTitle}. All rights reserved.
            </p>
            <div className="flex items-center gap-1.5 site-footer-muted">
              <ShieldCheck className="w-4 h-4 site-accent-text" />
              <span>Powered by SchoolOS v2</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
    </WebsiteBrandingProvider>
  );
}
