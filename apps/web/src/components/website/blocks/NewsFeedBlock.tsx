'use client';

import React from 'react';
import Link from 'next/link';
import { Newspaper, Calendar, ArrowRight } from 'lucide-react';
import { NewsFeedBlockContent } from '@/lib/website/website-types';

interface NewsFeedBlockProps {
  content: NewsFeedBlockContent;
  schoolSlug?: string;
}

export function NewsFeedBlock({ content, schoolSlug }: NewsFeedBlockProps) {
  const items = content.items || [];
  if (items.length === 0) return null;

  return (
    <section className="py-20 site-section-alt">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {content.title && (
          <div className="text-center max-w-2xl mx-auto mb-16">
            <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight site-text flex items-center justify-center gap-2">
              <Newspaper className="w-8 h-8 site-accent-text" />
              <span>{content.title}</span>
            </h2>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {items.map((item, idx) => (
            <div
              key={idx}
              className="site-card rounded-3xl overflow-hidden shadow-xl transition duration-300 flex flex-col group"
            >
              {item.featuredImage?.url && (
                <div className="w-full h-48 overflow-hidden">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={item.featuredImage.url}
                    alt={item.headline}
                    className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                  />
                </div>
              )}

              <div className="p-6 flex-1 flex flex-col justify-between space-y-4">
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold site-accent-text">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>{item.date}</span>
                  </div>

                  <h3 className="text-base font-bold site-card-text transition leading-snug">
                    {item.headline}
                  </h3>

                  <p className="text-xs site-card-muted leading-relaxed line-clamp-3">
                    {item.summary}
                  </p>
                </div>

                {item.linkUrl && item.linkUrl !== '#' && (
                  <Link
                    href={item.linkUrl}
                    className="inline-flex items-center gap-1.5 text-xs font-bold site-accent-text hover:underline pt-2"
                  >
                    <span>Read Full Story</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
