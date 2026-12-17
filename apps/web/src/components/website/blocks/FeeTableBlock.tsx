'use client';

import React from 'react';
import { CreditCard, Info } from 'lucide-react';
import { FeeTableBlockContent } from '@/lib/website/website-types';

interface FeeTableBlockProps {
  content: FeeTableBlockContent;
}

export function FeeTableBlock({ content }: FeeTableBlockProps) {
  const rows = content.rows || [];
  const symbol = content.currencySymbol || '$';

  return (
    <section className="py-20 site-section">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto mb-14 space-y-2">
          {content.title && (
            <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight site-text flex items-center justify-center gap-2">
              <CreditCard className="w-8 h-8 site-accent-text" />
              <span>{content.title}</span>
            </h2>
          )}
          {content.academicSession && (
            <p className="text-sm font-semibold site-text-muted">
              {content.academicSession}
            </p>
          )}
        </div>

        <div className="site-card rounded-3xl overflow-hidden shadow-2xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase font-bold site-card-muted" style={{ borderBottom: '1px solid var(--site-surface-border)' }}>
                <tr>
                  <th scope="col" className="px-6 py-4">
                    Grade / Level
                  </th>
                  <th scope="col" className="px-6 py-4">
                    Tuition Fee
                  </th>
                  <th scope="col" className="px-6 py-4">
                    Mandatory Levies
                  </th>
                  <th scope="col" className="px-6 py-4">
                    Notes & Inclusions
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, idx) => (
                  <tr key={idx} className="transition" style={{ borderTop: idx > 0 ? '1px solid var(--site-surface-border)' : undefined }}>
                    <td className="px-6 py-4 font-bold site-card-text whitespace-nowrap">
                      {row.gradeLevel}
                    </td>
                    <td className="px-6 py-4 font-extrabold font-mono site-accent-text">
                      {symbol}
                      {row.tuition}
                    </td>
                    <td className="px-6 py-4 font-mono site-card-text">
                      {row.mandatoryFees ? `${symbol}${row.mandatoryFees}` : '—'}
                    </td>
                    <td className="px-6 py-4 text-xs site-card-muted">
                      {row.notes || 'Full academic syllabus, library & computer lab access'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="p-4 flex items-center gap-2 text-xs site-card-muted" style={{ borderTop: '1px solid var(--site-surface-border)' }}>
            <Info className="w-4 h-4 site-accent-text shrink-0" />
            <span>
              Installment payment schedules and family sibling discounts are available upon consultation with the Bursary Office.
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
