'use client';

import React from 'react';
import { StatsCounterBlockContent } from '@/lib/website/website-types';

interface StatsCounterBlockProps {
  content: StatsCounterBlockContent;
}

export function StatsCounterBlock({ content }: StatsCounterBlockProps) {
  const stats = content.stats || [];
  if (stats.length === 0) return null;

  return (
    <section className="py-16 relative overflow-hidden site-section-alt">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        {content.title && (
          <div className="text-center max-w-2xl mx-auto mb-12">
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight site-text">
              {content.title}
            </h2>
          </div>
        )}

        <div className="grid grid-cols-2 md:grid-cols-4 gap-8 text-center">
          {stats.map((stat, idx) => (
            <div key={idx} className="site-card rounded-2xl p-6 shadow-md">
              <div className="text-4xl sm:text-5xl lg:text-6xl font-black tracking-tight site-accent-text">
                {stat.prefix}
                {stat.value}
                {stat.suffix}
              </div>
              <p className="mt-2 text-xs sm:text-sm font-medium site-card-muted uppercase tracking-wider">
                {stat.label}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
