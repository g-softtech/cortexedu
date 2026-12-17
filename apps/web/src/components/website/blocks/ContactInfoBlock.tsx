'use client';

import React from 'react';
import { MapPin, Phone, Mail, Clock } from 'lucide-react';
import { ContactInfoBlockContent } from '@/lib/website/website-types';

interface ContactInfoBlockProps {
  content: ContactInfoBlockContent;
}

export function ContactInfoBlock({ content }: ContactInfoBlockProps) {
  return (
    <section className="py-20 site-section">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {content.title && (
          <div className="text-center max-w-3xl mx-auto mb-16">
            <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight site-text">
              {content.title}
            </h2>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-start">
          {/* Contact Details Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            {/* Campus Address */}
            <div className="site-card rounded-2xl p-6 space-y-3">
              <div className="w-10 h-10 rounded-xl site-accent-pill flex items-center justify-center">
                <MapPin className="w-5 h-5" />
              </div>
              <h4 className="text-sm font-bold site-card-text">Campus Location</h4>
              <div className="text-xs site-card-muted space-y-1">
                {(content.addressLines || ['Main Campus Address']).map((line, i) => (
                  <p key={i}>{line}</p>
                ))}
              </div>
            </div>

            {/* Telephone */}
            <div className="site-card rounded-2xl p-6 space-y-3">
              <div className="w-10 h-10 rounded-xl site-accent-pill flex items-center justify-center">
                <Phone className="w-5 h-5" />
              </div>
              <h4 className="text-sm font-bold site-card-text">Admissions & Office Lines</h4>
              <div className="text-xs site-card-muted space-y-1">
                {(content.phoneNumbers || ['+1 (555) 123-4567']).map((phone, i) => (
                  <p key={i}>{phone}</p>
                ))}
              </div>
            </div>

            {/* Email Inquiries */}
            <div className="site-card rounded-2xl p-6 space-y-3">
              <div className="w-10 h-10 rounded-xl site-accent-pill flex items-center justify-center">
                <Mail className="w-5 h-5" />
              </div>
              <h4 className="text-sm font-bold site-card-text">Direct Email</h4>
              <div className="text-xs site-card-muted space-y-1">
                {(content.emails || ['admissions@schoolos.site']).map((email, i) => (
                  <p key={i}>{email}</p>
                ))}
              </div>
            </div>

            {/* Office Hours */}
            <div className="site-card rounded-2xl p-6 space-y-3">
              <div className="w-10 h-10 rounded-xl site-accent-pill flex items-center justify-center">
                <Clock className="w-5 h-5" />
              </div>
              <h4 className="text-sm font-bold site-card-text">Administrative Hours</h4>
              <p className="text-xs site-card-muted">
                {content.officeHours || 'Monday – Friday: 8:00 AM – 4:00 PM'}
              </p>
            </div>
          </div>

          {/* Map Embed or Campus Photo Box */}
          <div className="h-80 sm:h-96 rounded-3xl overflow-hidden shadow-2xl site-card flex items-center justify-center text-center p-6">
            {content.mapEmbedUrl ? (
              <iframe
                src={content.mapEmbedUrl}
                width="100%"
                height="100%"
                style={{ border: 0 }}
                allowFullScreen={false}
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                title="Campus Map"
              />
            ) : (
              <div className="space-y-2">
                <MapPin className="w-10 h-10 text-slate-600 mx-auto" />
                <h4 className="text-sm font-bold text-white">Campus Visitors Center</h4>
                <p className="text-xs text-slate-400 max-w-xs mx-auto">
                  Tours are scheduled during administrative hours. Please register at the main security gate upon arrival.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
