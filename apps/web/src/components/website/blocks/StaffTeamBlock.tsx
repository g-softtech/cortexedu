'use client';

import React from 'react';
import { StaffTeamBlockContent } from '@/lib/website/website-types';

interface StaffTeamBlockProps {
  content: StaffTeamBlockContent;
}

export function StaffTeamBlock({ content }: StaffTeamBlockProps) {
  const members = content.members || [];
  if (members.length === 0) return null;

  return (
    <section className="py-20 site-section-alt">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {(content.title || content.subtitle) && (
          <div className="text-center max-w-3xl mx-auto mb-16 space-y-3">
            {content.title && (
              <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight site-text">
                {content.title}
              </h2>
            )}
            {content.subtitle && (
              <p className="text-base site-text-muted">{content.subtitle}</p>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
          {members.map((m, idx) => (
            <div
              key={idx}
              className="site-card rounded-3xl overflow-hidden shadow-xl transition duration-300 flex flex-col group"
            >
              <div className="w-full h-64 overflow-hidden relative">
                {m.photo?.url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={m.photo.url}
                    alt={m.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center font-bold text-4xl site-card-muted">
                    {m.name.slice(0, 1).toUpperCase()}
                  </div>
                )}
              </div>

              <div className="p-6 flex-1 flex flex-col justify-between">
                <div>
                  <h3 className="text-lg font-bold site-card-text transition">
                    {m.name}
                  </h3>
                  <p className="text-xs font-semibold uppercase tracking-wider mt-1 site-accent-text">
                    {m.role}
                  </p>
                  {m.bio && (
                    <p className="text-xs site-card-muted leading-relaxed mt-3 line-clamp-3">
                      {m.bio}
                    </p>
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
