'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight, Sparkles } from 'lucide-react';
import { HeroBlockContent } from '@/lib/website/website-types';

interface HeroBlockProps {
  content: HeroBlockContent;
  schoolSlug?: string;
}

export function HeroBlock({ content, schoolSlug }: HeroBlockProps) {
  const alignment = content.alignment || 'CENTER';
  const alignClass =
    alignment === 'LEFT'
      ? 'text-left items-start'
      : alignment === 'RIGHT'
      ? 'text-right items-end'
      : 'text-center items-center';

  // Normalize CTA links: prepend /schools/[slug] if relative page link
  const resolveCta = (url?: string) => {
    if (!url) return '#';
    if (url.startsWith('http://') || url.startsWith('https://')) return url;
    if (url.startsWith('/schools/') || !schoolSlug) return url;
    return `/schools/${schoolSlug}${url.startsWith('/') ? url : `/${url}`}`;
  };

  const bgUrl = content.backgroundImage?.url;

  return (
    <section className="relative overflow-hidden py-24 sm:py-32 site-section">
      {/* Background Image & Gradient Overlays */}
      {bgUrl ? (
        <div
          className="absolute inset-0 bg-cover bg-center transition-all duration-700"
          style={{ backgroundImage: `url(${bgUrl})` }}
        >
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(to top, rgba(2, 6, 23, 0.85) 0%, rgba(2, 6, 23, 0.68) 60%, rgba(2, 6, 23, 0.45) 100%)',
            }}
          />
        </div>
      ) : (
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse at top, var(--site-accent-soft, rgba(245,158,11,0.12)), transparent 65%)',
          }}
        />
      )}

      <div className={`relative max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col z-10 ${bgUrl ? 'site-hero-overlay-text' : ''}`}>
        <div className={`flex flex-col ${alignClass} space-y-6 max-w-3xl ${alignment === 'CENTER' ? 'mx-auto' : ''}`}>
          {/* Badge */}
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold tracking-wide backdrop-blur-md site-accent-pill">
            <Sparkles className="w-3.5 h-3.5 site-accent-text" />
            <span>Welcome to Our Academic Community</span>
          </div>

          {/* Headline */}
          <h1 className={`text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-[1.15] ${bgUrl ? '' : 'site-text'}`}>
            {content.headline}
          </h1>

          {/* Subheadline */}
          {content.subheadline && (
            <p className={`text-lg sm:text-xl font-normal leading-relaxed max-w-2xl ${bgUrl ? '' : 'site-text-muted'}`}>
              {content.subheadline}
            </p>
          )}

          {/* CTA Buttons */}
          {(content.primaryCtaText || content.secondaryCtaText) && (
            <div className="pt-4 flex flex-wrap gap-4 items-center">
              {content.primaryCtaText && (
                <Link
                  href={resolveCta(content.primaryCtaUrl)}
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl font-bold text-sm shadow-xl hover:scale-105 transition duration-200 site-btn-primary"
                >
                  <span>{content.primaryCtaText}</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              )}

              {content.secondaryCtaText && (
                <Link
                  href={resolveCta(content.secondaryCtaUrl)}
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl font-semibold text-sm backdrop-blur-md hover:scale-105 transition duration-200 site-btn-secondary"
                >
                  <span>{content.secondaryCtaText}</span>
                </Link>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
