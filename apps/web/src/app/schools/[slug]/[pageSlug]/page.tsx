'use client';

import React, { useState, useEffect, use } from 'react';
import Link from 'next/link';
import {
  FileQuestion,
  Loader2,
  ArrowLeft,
} from 'lucide-react';
import { PublicPageResolved } from '@/lib/website/website-types';
import { resolvePublicPage } from '@/lib/website/website-client';
import { SectionRenderer } from '@/components/website/blocks/SectionRenderer';
import { PublicEnquiryForm } from '@/components/website/PublicEnquiryForm';

interface SchoolSubPageProps {
  params: Promise<{ slug: string; pageSlug: string }> | { slug: string; pageSlug: string };
}

export default function SchoolSubPage({ params }: SchoolSubPageProps) {
  const resolvedParams = 'then' in params ? use(params) : params;
  const { slug, pageSlug } = resolvedParams;

  const [pageData, setPageData] = useState<PublicPageResolved | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    let isMounted = true;
    async function fetchSubPage() {
      try {
        const resolved = await resolvePublicPage(slug, pageSlug);
        if (isMounted) {
          if (!resolved || !resolved.page) {
            setNotFound(true);
          } else {
            setPageData(resolved);
          }
        }
      } catch (err) {
        if (isMounted) setNotFound(true);
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    fetchSubPage();
    return () => {
      isMounted = false;
    };
  }, [slug, pageSlug]);

  if (loading) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center p-8 site-section">
        <Loader2 className="w-10 h-10 animate-spin site-accent-text mb-4" />
        <p className="text-sm site-text-muted">Loading page content...</p>
      </div>
    );
  }

  if (notFound || !pageData) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center p-8 site-section text-center">
        <div className="w-16 h-16 rounded-2xl site-card flex items-center justify-center mb-4">
          <FileQuestion className="w-8 h-8 site-accent-text" />
        </div>
        <h2 className="text-2xl font-bold site-text mb-2">Page Not Found</h2>
        <p className="text-sm site-text-muted max-w-md mx-auto leading-relaxed">
          The requested page &lsquo;/{pageSlug}&rsquo; does not exist or has not been published live.
        </p>
        <div className="mt-6 flex items-center gap-3">
          <Link
            href={`/schools/${slug}`}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl site-btn-primary text-xs font-bold shadow-lg transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Return to School Home</span>
          </Link>
        </div>
      </div>
    );
  }

  const { page } = pageData;
  const sections = page.sections || [];
  const isAdmissionsPage = pageSlug.toLowerCase().includes('admission') || pageSlug.toLowerCase().includes('enquir');

  return (
    <div className="space-y-0">
      {/* Page Section Blocks */}
      {sections.length === 0 ? (
        <section className="py-24 text-center site-section">
          <div className="max-w-md mx-auto px-4">
            <p className="text-xs site-text-muted">
              Sections are being composed for this page. Please check back shortly.
            </p>
          </div>
        </section>
      ) : (
        sections.map((sec) => (
          <SectionRenderer key={sec.id} section={sec} schoolSlug={slug} />
        ))
      )}

      {/* Auto-render enquiry form if admissions page */}
      {isAdmissionsPage && (
        <section id="enquire" className="py-24 site-section-alt">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
            <PublicEnquiryForm
              schoolSlug={slug}
              siteId={pageData.siteId}
              schoolName={page.title}
            />
          </div>
        </section>
      )}
    </div>
  );
}
