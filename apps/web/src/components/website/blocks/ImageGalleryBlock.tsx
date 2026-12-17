'use client';

import React, { useState } from 'react';
import { ImageGalleryBlockContent } from '@/lib/website/website-types';
import { X, ZoomIn } from 'lucide-react';

interface ImageGalleryBlockProps {
  content: ImageGalleryBlockContent;
}

export function ImageGalleryBlock({ content }: ImageGalleryBlockProps) {
  const [activeImage, setActiveImage] = useState<string | null>(null);

  const items = content.items || [];
  if (items.length === 0) return null;

  return (
    <section className="py-20 site-section-alt">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {(content.title || content.description) && (
          <div className="text-center max-w-3xl mx-auto mb-14 space-y-2">
            {content.title && (
              <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight site-text">
                {content.title}
              </h2>
            )}
            {content.description && (
              <p className="text-base site-text-muted">{content.description}</p>
            )}
          </div>
        )}

        {/* Gallery Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {items.map((item, idx) => {
            const url = item.media?.url;
            if (!url) return null;

            return (
              <div
                key={idx}
                onClick={() => setActiveImage(url)}
                className="group relative h-64 rounded-2xl overflow-hidden cursor-pointer site-card shadow-md"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={url}
                  alt={item.media?.altText || item.caption || `Gallery ${idx + 1}`}
                  className="w-full h-full object-cover group-hover:scale-110 transition duration-500"
                />

                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition duration-300 p-4 flex flex-col justify-end">
                  <div className="flex items-center justify-between text-white">
                    <span className="text-xs font-semibold truncate pr-2">
                      {item.caption || 'View Image'}
                    </span>
                    <ZoomIn className="w-4 h-4 site-accent-text shrink-0" />
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Lightbox Modal */}
        {activeImage && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-md p-4"
            onClick={() => setActiveImage(null)}
          >
            <div className="relative max-w-5xl max-h-[90vh]">
              <button
                onClick={() => setActiveImage(null)}
                className="absolute -top-10 right-0 text-white hover:text-slate-300 transition"
              >
                <X className="w-7 h-7" />
              </button>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={activeImage}
                alt="Enlarged view"
                className="max-w-full max-h-[85vh] rounded-xl object-contain shadow-2xl"
              />
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
