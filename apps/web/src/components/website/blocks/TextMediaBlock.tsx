'use client';

import React from 'react';
import { TextMediaBlockContent } from '@/lib/website/website-types';

interface TextMediaBlockProps {
  content: TextMediaBlockContent;
}

export function TextMediaBlock({ content }: TextMediaBlockProps) {
  const placement = content.mediaPlacement || 'RIGHT';

  const isRow = placement === 'LEFT' || placement === 'RIGHT';
  const isMediaFirst = placement === 'LEFT' || placement === 'TOP';

  const mediaNode = content.media?.url ? (
    <div className="relative rounded-2xl overflow-hidden shadow-2xl site-card group">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={content.media.url}
        alt={content.media.altText || content.title}
        className="w-full h-auto object-cover group-hover:scale-105 transition duration-500"
        style={{ maxHeight: '420px', width: '100%', objectFit: 'cover' }}
      />
      {content.media.caption && (
        <p className="p-3 text-xs site-card-muted italic" style={{ borderTop: '1px solid var(--site-surface-border)' }}>
          {content.media.caption}
        </p>
      )}
    </div>
  ) : null;

  const textNode = (
    <div className="space-y-4">
      <div
        className="w-12 h-1 rounded-full"
        style={{ backgroundColor: 'var(--site-accent, #f59e0b)' }}
      />
      <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight site-text leading-tight">
        {content.title}
      </h2>
      <div
        className="site-text-muted text-base leading-relaxed space-y-4"
        dangerouslySetInnerHTML={{ __html: content.bodyHtml }}
      />
    </div>
  );

  return (
    <section className="py-20 site-section">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {isRow ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 lg:gap-16 items-center">
            {isMediaFirst ? (
              <>
                <div>{mediaNode}</div>
                <div>{textNode}</div>
              </>
            ) : (
              <>
                <div>{textNode}</div>
                <div>{mediaNode}</div>
              </>
            )}
          </div>
        ) : (
          <div className="max-w-4xl mx-auto space-y-8">
            {isMediaFirst ? (
              <>
                <div>{mediaNode}</div>
                <div>{textNode}</div>
              </>
            ) : (
              <>
                <div>{textNode}</div>
                <div>{mediaNode}</div>
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
