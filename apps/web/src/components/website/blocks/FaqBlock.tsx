'use client';

import React, { useState } from 'react';
import { ChevronDown, HelpCircle } from 'lucide-react';
import { FaqBlockContent } from '@/lib/website/website-types';

interface FaqBlockProps {
  content: FaqBlockContent;
}

export function FaqBlock({ content }: FaqBlockProps) {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  const items = content.items || [];
  if (items.length === 0) return null;

  return (
    <section className="py-20 site-section">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        {(content.title || content.subtitle) && (
          <div className="text-center mb-14 space-y-3">
            {content.title && (
              <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight site-text flex items-center justify-center gap-2">
                <HelpCircle className="w-8 h-8 site-accent-text" />
                <span>{content.title}</span>
              </h2>
            )}
            {content.subtitle && (
              <p className="text-base site-text-muted">{content.subtitle}</p>
            )}
          </div>
        )}

        <div className="space-y-4">
          {items.map((item, idx) => {
            const isOpen = openIndex === idx;

            return (
              <div
                key={idx}
                className="site-card rounded-2xl overflow-hidden transition"
              >
                <button
                  onClick={() => setOpenIndex(isOpen ? null : idx)}
                  className="w-full p-5 sm:p-6 text-left flex items-center justify-between gap-4 transition cursor-pointer"
                >
                  <span className="text-base font-bold site-card-text">{item.question}</span>
                  <ChevronDown
                    className={`w-5 h-5 site-accent-text shrink-0 transition-transform duration-200 ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {isOpen && (
                  <div className="px-5 sm:px-6 pb-6 text-sm site-card-muted leading-relaxed pt-4" style={{ borderTop: '1px solid var(--site-surface-border)' }}>
                    {item.answer}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
