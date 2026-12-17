'use client';

import React, { useState } from 'react';
import {
  Send,
  CheckCircle2,
  AlertCircle,
  Loader2,
  User,
  Mail,
  Phone,
  GraduationCap,
  MessageSquare,
} from 'lucide-react';
import { submitPublicEnquiry } from '@/lib/website/website-client';

interface PublicEnquiryFormProps {
  schoolSlug?: string;
  siteId?: string;
  schoolName?: string;
}

export function PublicEnquiryForm({
  schoolSlug,
  siteId,
  schoolName = 'Our School',
}: PublicEnquiryFormProps) {
  const [parentName, setParentName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [studentName, setStudentName] = useState('');
  const [prospectiveGrade, setProspectiveGrade] = useState('');
  const [message, setMessage] = useState('');
  const [honeypot, setHoneypot] = useState(''); // website_hp

  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      await submitPublicEnquiry({
        schoolSlug,
        siteId,
        parentName: parentName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        studentName: studentName.trim() || undefined,
        prospectiveGrade: prospectiveGrade.trim() || undefined,
        message: message.trim() || undefined,
        website_hp: honeypot,
      });

      setSubmitted(true);
    } catch (err: any) {
      console.error('Public enquiry submission failed:', err);
      setError(err.message || 'Failed to submit enquiry. Please check your information and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <div className="site-form rounded-3xl p-8 sm:p-12 text-center shadow-2xl space-y-4">
        <div className="w-16 h-16 rounded-2xl site-accent-pill flex items-center justify-center mx-auto">
          <CheckCircle2 className="w-8 h-8" />
        </div>
        <h3 className="text-2xl font-bold site-card-text">Admissions Enquiry Received</h3>
        <p className="text-sm site-card-muted max-w-md mx-auto leading-relaxed">
          Thank you for reaching out to {schoolName}. Our admissions counseling team has received your details and will contact you shortly to schedule an introductory consultation or campus tour.
        </p>
        <button
          onClick={() => {
            setSubmitted(false);
            setParentName('');
            setEmail('');
            setPhone('');
            setStudentName('');
            setProspectiveGrade('');
            setMessage('');
          }}
          className="mt-4 px-6 py-2.5 rounded-xl site-btn-secondary text-xs font-semibold transition"
        >
          Submit Another Enquiry
        </button>
      </div>
    );
  }

  return (
    <div className="site-form rounded-3xl p-6 sm:p-10 shadow-2xl">
      <div className="mb-8">
        <h3 className="text-2xl font-extrabold site-card-text">Admissions Consultation Enquiry</h3>
        <p className="text-xs site-card-muted mt-1">
          Complete the form below to request prospectus materials, schedule a personal campus walkthrough, or speak with an admissions officer.
        </p>
      </div>

      {error && (
        <div className="mb-6 p-4 rounded-xl bg-red-950/60 border border-red-800 text-red-200 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Anti-abuse Honeypot trap: hidden from humans, targeted by automated spam bots */}
        <div className="hidden" aria-hidden="true" style={{ display: 'none' }}>
          <label htmlFor="website_hp">Leave this field blank</label>
          <input
            id="website_hp"
            type="text"
            name="website_hp"
            tabIndex={-1}
            autoComplete="off"
            value={honeypot}
            onChange={(e) => setHoneypot(e.target.value)}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold site-card-text mb-1">
              Parent / Guardian Full Name *
            </label>
            <div className="relative">
              <User className="w-4 h-4 site-accent-text absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                required
                value={parentName}
                onChange={(e) => setParentName(e.target.value)}
                placeholder="e.g. John Doe"
                className="w-full site-input rounded-xl pl-9 pr-3 py-2.5 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold site-card-text mb-1">
              Email Address *
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 site-accent-text absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="parent@example.com"
                className="w-full site-input rounded-xl pl-9 pr-3 py-2.5 text-xs"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold site-card-text mb-1">
              Phone Number *
            </label>
            <div className="relative">
              <Phone className="w-4 h-4 site-accent-text absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+1 (555) 234-5678"
                className="w-full site-input rounded-xl pl-9 pr-3 py-2.5 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold site-card-text mb-1">
              Prospective Student Name
            </label>
            <div className="relative">
              <GraduationCap className="w-4 h-4 site-accent-text absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={studentName}
                onChange={(e) => setStudentName(e.target.value)}
                placeholder="e.g. David Doe"
                className="w-full site-input rounded-xl pl-9 pr-3 py-2.5 text-xs"
              />
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold site-card-text mb-1">
            Grade / Level of Interest
          </label>
          <input
            type="text"
            value={prospectiveGrade}
            onChange={(e) => setProspectiveGrade(e.target.value)}
            placeholder="e.g. Grade 1, Primary 4, Year 7, Kindergarten"
            className="w-full site-input rounded-xl px-3 py-2.5 text-xs"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold site-card-text mb-1">
            Questions / Special Inquiries
          </label>
          <textarea
            rows={3}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Tell us about your child's learning interests, extracurricular passions, or questions regarding our academic curriculum..."
            className="w-full site-input rounded-xl p-3 text-xs"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-3.5 rounded-xl font-bold text-xs shadow-xl transition flex items-center justify-center gap-2 site-btn-primary"
        >
          {submitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Transmitting Enquiry...</span>
            </>
          ) : (
            <>
              <Send className="w-4 h-4" />
              <span>Submit Admissions Enquiry</span>
            </>
          )}
        </button>
      </form>
    </div>
  );
}
