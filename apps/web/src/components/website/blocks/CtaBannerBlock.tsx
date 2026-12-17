'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight, Sparkles } from 'lucide-react';
import { CtaBannerBlockContent } from '@/lib/website/website-types';

interface CtaBannerBlockProps {
  content: CtaBannerBlockContent;
  schoolSlug?: string;
}

export function CtaBannerBlock({ content, schoolSlug }: CtaBannerBlockProps) {
  const resolveCta = (url: string) => {
    if (!url) return '#';
    if (url.startsWith('http://') || url.startsWith('https://')) return url;
    if (url.startsWith('/schools/') || !schoolSlug) return url;
    return `/schools/${schoolSlug}${url.startsWith('/') ? url : `/${url}`}`;
  };

  const variant = content.styleVariant || 'PRIMARY';

  const variantStyle =
    variant === 'PRIMARY'
      ? {
          background:
            'linear-gradient(135deg, var(--site-banner-bg, var(--school-primary, #1e3a8a)) 0%, var(--site-banner-bg-end, #0f172a) 100%)',
          borderColor: 'var(--site-banner-border, var(--school-primary, #1e3a8a))',
        }
      : variant === 'ACCENT'
      ? {
          background: 'linear-gradient(135deg, var(--school-accent, #f59e0b) 0%, #78350f 100%)',
          borderColor: 'var(--school-accent, #f59e0b)',
        }
      : (variant as string) === 'SECONDARY'
      ? {
          background: 'linear-gradient(135deg, var(--school-secondary, #0d9488) 0%, #0f172a 100%)',
          borderColor: 'var(--school-secondary, #0d9488)',
        }
      : {
          background: 'linear-gradient(135deg, #0f172a 0%, #020617 100%)',
          borderColor: '#334155',
        };

  return (
    <section className="py-16 px-4 sm:px-6 lg:px-8 site-section">
      <div className="website-cta-banner max-w-6xl mx-auto rounded-3xl p-8 sm:p-12 lg:p-16 shadow-2xl relative overflow-hidden text-center">
        <div className="relative z-10 max-w-3xl mx-auto space-y-4">
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight leading-tight">
            {content.title}
          </h2>

          {content.subtitle && (
            <p className="text-base sm:text-lg font-normal leading-relaxed">
              {content.subtitle}
            </p>
          )}

          <div className="pt-4">
            <Link
              href={resolveCta(content.ctaUrl)}
              className="inline-flex items-center gap-2 px-8 py-4 rounded-xl font-bold text-sm shadow-2xl hover:scale-105 transition duration-200 site-btn-primary"
            >
              <span>{content.ctaText}</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
