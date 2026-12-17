'use client';

import React from 'react';
import { Quote, Star } from 'lucide-react';
import { TestimonialsBlockContent } from '@/lib/website/website-types';

interface TestimonialsBlockProps {
  content: TestimonialsBlockContent;
}

export function TestimonialsBlock({ content }: TestimonialsBlockProps) {
  const items = content.items || [];
  if (items.length === 0) return null;

  return (
    <section className="py-20 site-section-alt">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {content.title && (
          <div className="text-center max-w-3xl mx-auto mb-16 space-y-2">
            <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight site-text">
              {content.title}
            </h2>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {items.map((item, idx) => (
            <div
              key={idx}
              className="site-card rounded-3xl p-8 flex flex-col justify-between shadow-xl relative group transition"
            >
              <div>
                <Quote className="w-8 h-8 opacity-80 mb-4 site-accent-text" />
                <p className="site-card-text text-sm sm:text-base leading-relaxed italic mb-6">
                  &ldquo;{item.quote}&rdquo;
                </p>
              </div>

              <div className="flex items-center gap-3 pt-4" style={{ borderTop: '1px solid var(--site-surface-border)' }}>
                <div className="w-11 h-11 rounded-full overflow-hidden shrink-0 site-accent-pill flex items-center justify-center font-bold text-sm">
                  {item.avatarImage?.url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.avatarImage.url}
                      alt={item.authorName}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    item.authorName.slice(0, 1).toUpperCase()
                  )}
                </div>

                <div>
                  <h4 className="text-sm font-bold site-card-text">{item.authorName}</h4>
                  {item.authorRole && (
                    <p className="text-xs site-card-muted">{item.authorRole}</p>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
