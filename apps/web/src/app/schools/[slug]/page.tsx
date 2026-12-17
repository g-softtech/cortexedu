'use client';

import React, { useState, useEffect, use } from 'react';
import Link from 'next/link';
import {
  Globe,
  Loader2,
  AlertCircle,
  FileQuestion,
  Sparkles,
} from 'lucide-react';
import { PublicSiteResolved } from '@/lib/website/website-types';
import { resolvePublicSite } from '@/lib/website/website-client';
import { SectionRenderer } from '@/components/website/blocks/SectionRenderer';
import { PublicEnquiryForm } from '@/components/website/PublicEnquiryForm';

interface SchoolPublicHomePageProps {
  params: Promise<{ slug: string }> | { slug: string };
}

export default function SchoolPublicHomePage({ params }: SchoolPublicHomePageProps) {
  const resolvedParams = 'then' in params ? use(params) : params;
  const slug = resolvedParams.slug;

  const [siteData, setSiteData] = useState<PublicSiteResolved | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    async function fetchHome() {
      try {
        const resolved = await resolvePublicSite(slug);
        if (isMounted) {
          if (!resolved) {
            setError(
              `The website for '${slug}' is currently in draft mode or being configured. Please check back soon.`
            );
          } else {
            setSiteData(resolved);
          }
        }
      } catch (err: any) {
        if (isMounted) {
          setError(err.message || 'Failed to load school website.');
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    fetchHome();
    return () => {
      isMounted = false;
    };
  }, [slug]);

  if (loading) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center p-8 site-section">
        <Loader2 className="w-10 h-10 animate-spin site-accent-text mb-4" />
        <p className="text-sm site-text-muted">Loading school website...</p>
      </div>
    );
  }

  if (error || !siteData) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center p-8 site-section text-center">
        <div className="w-16 h-16 rounded-2xl site-accent-pill flex items-center justify-center mb-4">
          <Globe className="w-8 h-8" />
        </div>
        <h2 className="text-2xl font-bold site-text mb-2">Website Under Construction</h2>
        <p className="text-sm site-text-muted max-w-md mx-auto leading-relaxed">
          {error || 'This school portal has not published a live home page yet.'}
        </p>
        <div className="mt-6 flex items-center gap-3">
          <Link
            href="/dashboard/website"
            className="px-5 py-2.5 rounded-xl site-btn-primary text-xs font-bold shadow-lg transition"
          >
            Open Website Studio
          </Link>
        </div>
      </div>
    );
  }

  const sections = siteData.homePage?.sections || [];

  return (
    <div className="space-y-0">
      {/* Home Page Section Blocks */}
      {sections.length === 0 ? (
        <section className="py-24 text-center site-section">
          <div className="max-w-md mx-auto px-4">
            <Sparkles className="w-10 h-10 site-accent-text mx-auto mb-3" />
            <h2 className="text-xl font-bold site-text">Welcome to {siteData.site.title}</h2>
            <p className="text-xs site-text-muted mt-2">
              Content is being prepared by the school administration. Check back shortly!
            </p>
          </div>
        </section>
      ) : (
        sections.map((sec) => (
          <SectionRenderer key={sec.id} section={sec} schoolSlug={slug} />
        ))
      )}

      {/* Public Admissions Consultation & Enquiry Form Anchor */}
      <section id="enquire" className="py-24 site-section-alt relative">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <PublicEnquiryForm
            schoolSlug={slug}
            siteId={siteData.site.id}
            schoolName={siteData.site.title}
          />
        </div>
      </section>
    </div>
  );
}
