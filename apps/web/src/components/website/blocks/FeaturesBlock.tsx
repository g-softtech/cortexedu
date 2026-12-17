'use client';

import React from 'react';
import {
  CheckCircle2,
  BookOpen,
  GraduationCap,
  Sparkles,
  Trophy,
  Shield,
  Heart,
  Globe,
  Lightbulb,
} from 'lucide-react';
import { FeaturesBlockContent } from '@/lib/website/website-types';

const ICON_MAP: Record<string, any> = {
  BookOpen,
  GraduationCap,
  Sparkles,
  Trophy,
  Shield,
  Heart,
  Globe,
  Lightbulb,
};

interface FeaturesBlockProps {
  content: FeaturesBlockContent;
}

export function FeaturesBlock({ content }: FeaturesBlockProps) {
  const columns = content.columns || 3;
  const colClass =
    columns === 2
      ? 'md:grid-cols-2'
      : columns === 4
      ? 'sm:grid-cols-2 lg:grid-cols-4'
      : 'sm:grid-cols-2 lg:grid-cols-3';

  return (
    <section className="py-20 site-section-alt relative">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {(content.sectionTitle || content.sectionSubtitle) && (
          <div className="text-center max-w-3xl mx-auto mb-16 space-y-3">
            {content.sectionTitle && (
              <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight site-text">
                {content.sectionTitle}
              </h2>
            )}
            {content.sectionSubtitle && (
              <p className="text-base sm:text-lg site-text-muted">
                {content.sectionSubtitle}
              </p>
            )}
          </div>
        )}

        <div className={`grid grid-cols-1 ${colClass} gap-8`}>
          {(content.features || []).map((feat, idx) => {
            const IconComponent =
              feat.iconName && ICON_MAP[feat.iconName] ? ICON_MAP[feat.iconName] : CheckCircle2;

            return (
              <div
                key={idx}
                className="site-card rounded-2xl p-6 sm:p-8 transition duration-300 flex flex-col justify-between group shadow-lg"
              >
                <div>
                  <div className="w-12 h-12 rounded-xl flex items-center justify-center mb-6 group-hover:scale-110 transition duration-200 site-accent-pill">
                    {feat.iconImage?.url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={feat.iconImage.url} alt={feat.title} className="w-6 h-6 object-contain" />
                    ) : (
                      <IconComponent className="w-6 h-6" />
                    )}
                  </div>

                  <h3 className="text-lg font-bold site-card-text mb-2 transition">
                    {feat.title}
                  </h3>

                  <p className="text-sm site-card-muted leading-relaxed">
                    {feat.description}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
