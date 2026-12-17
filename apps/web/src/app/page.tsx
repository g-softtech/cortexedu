'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  Globe,
  GraduationCap,
  LayoutDashboard,
  Menu,
  Moon,
  ShieldCheck,
  Sun,
  Users,
  X,
} from 'lucide-react';

const PALETTE = {
  navy: '#0F172A',
  navySoft: '#1E293B',
  teal: '#0D9488',
  emerald: '#10B981',
  gold: '#D97706',
  offWhite: '#F8FAFC',
  white: '#FFFFFF',
};

const CAPABILITIES = [
  {
    title: 'Student and Staff Management',
    icon: Users,
    items: [
      'Student registration and records.',
      'Guardian and family relationships.',
      'Staff records and role management.',
      'Teacher assignments and responsibilities.',
      'Campus, class and class-arm organisation.',
    ],
  },
  {
    title: 'Academics, Examinations and Results',
    icon: GraduationCap,
    items: [
      'Academic years, terms, subjects and curriculum.',
      'Gradebook and assessment management.',
      'CBT examination management and direct exam access.',
      'Automatic transfer of eligible submitted CBT scores into the gradebook.',
      'Grading, positions, report cards and published results.',
    ],
  },
  {
    title: 'School Finance and Payment Tracking',
    icon: CreditCard,
    items: [
      'Fee structures and fee items.',
      'Student invoices and receipts.',
      'Track who has paid, who has outstanding balances and how payments were made.',
      'Monitor payment history and payment methods/providers.',
      'Manage refunds, reconciliation, wallets and financial reports.',
    ],
  },
  {
    title: 'Attendance and Timetable',
    icon: Calendar,
    items: [
      'Student attendance tracking.',
      'Attendance monitoring and reporting.',
      'Timetable creation and management.',
      'Teacher schedules and class coordination.',
    ],
  },
  {
    title: 'Parent and Student Portals',
    icon: LayoutDashboard,
    items: [
      "Guardian access to linked children's information.",
      'Attendance, timetables, homework and results.',
      'Fee and payment information.',
      'Announcements and school updates.',
      'Optional independent student access according to school policy.',
    ],
  },
  {
    title: 'Homework, Communication and School Websites',
    icon: Globe,
    items: [
      'Homework creation and submission workflows.',
      'Teacher review and approval.',
      'Announcements and school communication.',
      'School services and marketplace capabilities.',
      'Individual school public websites through Website Builder.',
    ],
  },
];

const CHALLENGES = [
  {
    problem: 'Difficulty tracking school fee payments and outstanding balances.',
    solution: 'Structured fee items, automated invoicing, receipts, and clear paid-vs-outstanding visibility.',
  },
  {
    problem: 'Examination results and academic records scattered across different systems.',
    solution: 'Unified gradebook, CBT exam synchronisation, and published report cards in one place.',
  },
  {
    problem: 'Manual attendance and timetable administration.',
    solution: 'Digital attendance registers and conflict-aware timetable scheduling per class and teacher.',
  },
  {
    problem: 'Difficulty monitoring teacher and staff responsibilities.',
    solution: 'Role-scoped staff profiles, campus allocations, and subject-teacher assignments.',
  },
  {
    problem: 'Parents repeatedly visiting or calling the school for information.',
    solution: 'Dedicated Guardian Portal for attendance, timetables, homework, fees, and published results.',
  },
  {
    problem: 'Time-consuming paperwork and disconnected school operations.',
    solution: 'Connected workflows from admissions and setup through daily academics and finance.',
  },
  {
    problem: 'Management lacking a clear view of school performance.',
    solution: 'Real-time operational dashboards across enrollment, attendance, academics, and collections.',
  },
];

const WORKFLOWS = [
  {
    title: 'Examination to Results',
    steps: [
      'CBT examination',
      'Submitted attempts',
      'Gradebook synchronisation',
      'Teacher review',
      'Approved results',
      'Published report cards',
    ],
  },
  {
    title: 'Fee Management to Payment Tracking',
    steps: [
      'Fee structure',
      'Student invoice',
      'Payment',
      'Receipt',
      'Reconciliation',
      'Outstanding balance monitoring',
    ],
  },
  {
    title: 'Daily Academic Operations',
    steps: [
      'Student records',
      'Class allocation',
      'Teacher assignment',
      'Timetable',
      'Attendance',
      'Academic progress',
    ],
  },
];

const STAKEHOLDERS = [
  {
    role: 'School Owners and Management',
    benefit: 'Clear visibility over school operations, enrollment, academic progress, and fee collection across campuses.',
  },
  {
    role: 'School Administrators and Bursars',
    benefit: 'Streamlined student/staff records, fee structures, invoicing, receipts, reconciliation, and approvals.',
  },
  {
    role: 'Teachers and Academic Staff',
    benefit: 'Focused tools for attendance, timetables, homework, CBT exams, and gradebook entry.',
  },
  {
    role: 'Parents and Guardians',
    benefit: 'Self-service access to linked children’s attendance, timetables, homework, fee balances, and results.',
  },
  {
    role: 'Students',
    benefit: 'Policy-controlled access to timetables, homework, CBT examinations, and published academic results.',
  },
];

const ONBOARDING_STEPS = [
  'Apply for CortexEdu.',
  'Get your school workspace approved and activated.',
  'Configure your academic structure and school operations.',
  'Invite and onboard the relevant school users.',
  'Manage your school through one connected platform.',
];

export default function CortexEduLandingPage() {
  useEffect(() => {
    document.title = 'CortexEdu — School Management, Simplified.';
  }, []);
  const [demoOpen, setDemoOpen] = useState(false);
  const [demoSubmitted, setDemoSubmitted] = useState(false);
  const [demoSchool, setDemoSchool] = useState('');
  const [demoEmail, setDemoEmail] = useState('');
  const [demoPhone, setDemoPhone] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isDarkMode, setIsDarkMode] = useState(false);

  const surfaceBg = isDarkMode ? '#0F172A' : PALETTE.offWhite;
  const altSectionBg = isDarkMode ? '#111827' : PALETTE.white;
  const cardBg = isDarkMode ? '#1E293B' : PALETTE.white;
  const cardAltBg = isDarkMode ? '#1E293B' : PALETTE.offWhite;
  const headingColor = isDarkMode ? '#F8FAFC' : PALETTE.navy;
  const bodyColor = isDarkMode ? '#CBD5E1' : '#475569';
  const listTextColor = isDarkMode ? '#E2E8F0' : '#334155';
  const borderColor = isDarkMode ? 'rgba(255,255,255,0.12)' : '#E2E8F0';

  return (
    <div style={{ minHeight: '100vh', backgroundColor: surfaceBg, color: headingColor }}>
      {/* Top Navigation */}
      <header
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 40,
          backgroundColor: PALETTE.navy,
          borderBottom: '1px solid rgba(255,255,255,0.1)',
        }}
      >
        <div
          style={{
            maxWidth: '1280px',
            margin: '0 auto',
            padding: '1rem 1.5rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '1.5rem',
          }}
        >
          {/* Clean text wordmark (provisional until official logo exists) */}
          <Link
            href="/"
            style={{
              fontSize: '1.35rem',
              fontWeight: 800,
              letterSpacing: '-0.02em',
              color: PALETTE.white,
              textDecoration: 'none',
              whiteSpace: 'nowrap',
            }}
          >
            CortexEdu
          </Link>

          {/* Centered Desktop Navigation */}
          <nav
            aria-label="Primary Navigation"
            className="hidden md:flex"
            style={{
              alignItems: 'center',
              justifyContent: 'center',
              gap: '2rem',
              fontSize: '0.9rem',
              fontWeight: 500,
            }}
          >
            <a href="#capabilities" style={{ color: '#E2E8F0', textDecoration: 'none', whiteSpace: 'nowrap' }}>
              Capabilities
            </a>
            <a href="#challenges" style={{ color: '#E2E8F0', textDecoration: 'none', whiteSpace: 'nowrap' }}>
              Why CortexEdu
            </a>
            <a href="#workflows" style={{ color: '#E2E8F0', textDecoration: 'none', whiteSpace: 'nowrap' }}>
              Workflows
            </a>
            <a href="#get-started" style={{ color: '#E2E8F0', textDecoration: 'none', whiteSpace: 'nowrap' }}>
              Get Started
            </a>
          </nav>

          {/* Right Actions */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <Link
              href="/login"
              style={{
                padding: '0.5rem 0.95rem',
                borderRadius: '0.5rem',
                border: '1px solid rgba(255,255,255,0.22)',
                color: PALETTE.white,
                fontSize: '0.875rem',
                fontWeight: 600,
                textDecoration: 'none',
                whiteSpace: 'nowrap',
              }}
            >
              Login
            </Link>
            <Link
              href="/apply"
              className="hidden sm:inline-flex"
              style={{
                padding: '0.5rem 1rem',
                borderRadius: '0.5rem',
                backgroundColor: PALETTE.teal,
                color: PALETTE.white,
                fontSize: '0.875rem',
                fontWeight: 600,
                textDecoration: 'none',
                whiteSpace: 'nowrap',
              }}
            >
              Apply for CortexEdu
            </Link>
            <button
              type="button"
              aria-label={isDarkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              onClick={() => setIsDarkMode((v) => !v)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.5rem 0.75rem',
                borderRadius: '0.5rem',
                border: '1px solid rgba(255,255,255,0.22)',
                backgroundColor: 'rgba(255,255,255,0.06)',
                color: PALETTE.white,
                fontSize: '0.8rem',
                fontWeight: 600,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              {isDarkMode ? <Sun size={15} /> : <Moon size={15} />}
              <span className="hidden lg:inline">{isDarkMode ? 'Light Mode' : 'Dark Mode'}</span>
            </button>
            <button
              type="button"
              aria-label="Toggle Menu"
              className="md:hidden"
              onClick={() => setMobileMenuOpen((v) => !v)}
              style={{
                padding: '0.45rem',
                borderRadius: '0.5rem',
                border: '1px solid rgba(255,255,255,0.2)',
                background: 'transparent',
                color: PALETTE.white,
              }}
            >
              {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </div>

        {/* Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <div
            className="md:hidden"
            style={{
              borderTop: '1px solid rgba(255,255,255,0.1)',
              padding: '1rem 1.5rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.85rem',
              backgroundColor: PALETTE.navySoft,
            }}
          >
            <a href="#capabilities" onClick={() => setMobileMenuOpen(false)} style={{ color: '#E2E8F0', textDecoration: 'none' }}>
              Capabilities
            </a>
            <a href="#challenges" onClick={() => setMobileMenuOpen(false)} style={{ color: '#E2E8F0', textDecoration: 'none' }}>
              Why CortexEdu
            </a>
            <a href="#workflows" onClick={() => setMobileMenuOpen(false)} style={{ color: '#E2E8F0', textDecoration: 'none' }}>
              Workflows
            </a>
            <a href="#get-started" onClick={() => setMobileMenuOpen(false)} style={{ color: '#E2E8F0', textDecoration: 'none' }}>
              Get Started
            </a>
            <Link href="/apply" style={{ color: '#5EEAD4', fontWeight: 600, textDecoration: 'none' }}>
              Apply for CortexEdu
            </Link>
          </div>
        )}
      </header>

      {/* 1. Hero Section (Deep Navy foundation) */}
      <section style={{ backgroundColor: PALETTE.navy, color: PALETTE.white, padding: '4.5rem 1.5rem' }}>
        <div className="mx-auto grid max-w-7xl items-center gap-12 lg:grid-cols-2">
          <div className="space-y-6">
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.35rem 0.9rem',
                borderRadius: '9999px',
                backgroundColor: 'rgba(13, 148, 136, 0.18)',
                border: '1px solid rgba(94, 234, 212, 0.35)',
                color: '#5EEAD4',
                fontSize: '0.75rem',
                fontWeight: 700,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
              }}
            >
              <ShieldCheck size={14} />
              <span>Unified School Management Platform</span>
            </div>

            <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl lg:text-6xl" style={{ color: PALETTE.white }}>
              School Management, Simplified.
            </h1>

            <p className="max-w-xl text-base leading-relaxed sm:text-lg" style={{ color: '#CBD5E1' }}>
              Everything your school needs to manage students, teachers, academics, examinations,
              results, finances and daily operations — connected in one intelligent platform.
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <button
                type="button"
                onClick={() => {
                  setDemoSubmitted(false);
                  setDemoOpen(true);
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  padding: '0.8rem 1.5rem',
                  borderRadius: '0.5rem',
                  backgroundColor: PALETTE.gold,
                  color: PALETTE.white,
                  fontSize: '0.9rem',
                  fontWeight: 700,
                  border: 'none',
                  cursor: 'pointer',
                }}
              >
                <span>Request a Demo</span>
                <ArrowRight size={16} />
              </button>
              <Link
                href="/apply"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  padding: '0.8rem 1.5rem',
                  borderRadius: '0.5rem',
                  border: '1px solid rgba(255,255,255,0.28)',
                  backgroundColor: 'rgba(255,255,255,0.06)',
                  color: PALETTE.white,
                  fontSize: '0.9rem',
                  fontWeight: 600,
                  textDecoration: 'none',
                }}
              >
                <span>Apply for CortexEdu</span>
              </Link>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-700/70 shadow-2xl">
            <img
              src="/images/hero-schoolgirl.jpg"
              alt="Confident African schoolgirl holding books"
              className="h-[380px] w-full object-cover sm:h-[460px]"
            />
          </div>
        </div>
      </section>

      {/* 2. Product Capabilities */}
      <section id="capabilities" style={{ backgroundColor: surfaceBg, padding: '5rem 1.5rem' }}>
        <div className="mx-auto max-w-7xl">
          <div className="mx-auto max-w-3xl text-center">
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl" style={{ color: headingColor }}>
              Everything Your School Needs. All in One Place.
            </h2>
            <p className="mt-4 text-base" style={{ color: bodyColor }}>
              Built for real school operations — from admissions and daily academics to fee tracking and parent engagement.
            </p>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3" style={{ marginTop: '2.5rem', gap: '1.5rem' }}>
            {CAPABILITIES.map((cap) => {
              const Icon = cap.icon;
              return (
                <div
                  key={cap.title}
                  style={{
                    backgroundColor: cardBg,
                    border: `1px solid ${borderColor}`,
                    borderRadius: '1rem',
                    padding: '1.5rem',
                  }}
                >
                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      width: '2.75rem',
                      height: '2.75rem',
                      borderRadius: '0.75rem',
                      backgroundColor: 'rgba(13, 148, 136, 0.12)',
                      color: PALETTE.teal,
                      marginBottom: '1rem',
                    }}
                  >
                    <Icon size={20} />
                  </div>
                  <h3 className="text-lg font-bold" style={{ color: headingColor }}>{cap.title}</h3>
                  <ul className="mt-4 space-y-2.5 text-sm" style={{ color: listTextColor }}>
                    {cap.items.map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <CheckCircle2 size={16} style={{ color: PALETTE.teal, marginTop: '2px', flexShrink: 0 }} />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 3. Problems CortexEdu Solves */}
      <section id="challenges" style={{ backgroundColor: altSectionBg, borderTop: `1px solid ${borderColor}`, borderBottom: `1px solid ${borderColor}`, padding: '5rem 1.5rem' }}>
        <div className="mx-auto max-w-7xl">
          <div className="max-w-3xl">
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl" style={{ color: headingColor }}>
              Less Administrative Stress. More Control Over Your School.
            </h2>
            <p className="mt-4 text-base" style={{ color: bodyColor }}>
              Replace scattered spreadsheets, paper registers, and disconnected tools with one coherent system.
            </p>
          </div>

          <div className="grid md:grid-cols-2" style={{ marginTop: '2.5rem', gap: '1.5rem' }}>
            {CHALLENGES.map((item) => (
              <div
                key={item.problem}
                style={{
                  backgroundColor: cardAltBg,
                  border: `1px solid ${borderColor}`,
                  borderLeft: `4px solid ${PALETTE.gold}`,
                  borderRadius: '0.75rem',
                  padding: '1.25rem',
                }}
              >
                <p className="text-sm font-semibold" style={{ color: headingColor }}>{item.problem}</p>
                <p className="mt-2 text-sm" style={{ color: bodyColor }}>{item.solution}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 4. Practical Workflows */}
      <section id="workflows" style={{ backgroundColor: surfaceBg, padding: '5rem 1.5rem' }}>
        <div className="mx-auto max-w-7xl">
          <div className="mx-auto max-w-3xl text-center">
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl" style={{ color: headingColor }}>
              See How Everything Works Together.
            </h2>
            <p className="mt-4 text-base" style={{ color: bodyColor }}>
              End-to-end workflows that connect every department in your school.
            </p>
          </div>

          <div className="grid lg:grid-cols-3" style={{ marginTop: '2.5rem', gap: '1.5rem' }}>
            {WORKFLOWS.map((wf) => (
              <div
                key={wf.title}
                style={{
                  backgroundColor: cardBg,
                  border: `1px solid ${borderColor}`,
                  borderRadius: '1rem',
                  padding: '1.5rem',
                }}
              >
                <div className="mb-4 flex items-center gap-2" style={{ color: PALETTE.teal }}>
                  <ClipboardCheck size={20} />
                  <h3 className="text-lg font-bold" style={{ color: headingColor }}>{wf.title}</h3>
                </div>
                <ol className="space-y-3">
                  {wf.steps.map((step, idx) => (
                    <li key={step} className="flex items-center gap-3 text-sm" style={{ color: listTextColor }}>
                      <span
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          width: '1.5rem',
                          height: '1.5rem',
                          borderRadius: '9999px',
                          backgroundColor: 'rgba(13, 148, 136, 0.14)',
                          color: PALETTE.teal,
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          flexShrink: 0,
                        }}
                      >
                        {idx + 1}
                      </span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 5. Who CortexEdu Serves */}
      <section style={{ backgroundColor: altSectionBg, borderTop: `1px solid ${borderColor}`, borderBottom: `1px solid ${borderColor}`, padding: '5rem 1.5rem' }}>
        <div className="mx-auto max-w-7xl">
          <div className="max-w-3xl">
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl" style={{ color: headingColor }}>
              Built for Every Stakeholder in Your School.
            </h2>
            <p className="mt-4 text-base" style={{ color: bodyColor }}>
              Each user receives role-scoped access tailored to their responsibilities.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3" style={{ marginTop: '2.5rem', gap: '1.5rem' }}>
            {STAKEHOLDERS.map((s) => (
              <div
                key={s.role}
                style={{
                  backgroundColor: cardAltBg,
                  border: `1px solid ${borderColor}`,
                  borderRadius: '0.75rem',
                  padding: '1.25rem',
                }}
              >
                <h3 className="text-base font-bold" style={{ color: headingColor }}>{s.role}</h3>
                <p className="mt-2 text-sm" style={{ color: bodyColor }}>{s.benefit}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 6. How Schools Get Started (Deep Navy) */}
      <section id="get-started" style={{ backgroundColor: PALETTE.navy, color: PALETTE.white, padding: '5rem 1.5rem' }}>
        <div className="mx-auto max-w-7xl">
          <div className="mx-auto max-w-3xl text-center">
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl" style={{ color: PALETTE.white }}>
              Get Your School Started with CortexEdu.
            </h2>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-5" style={{ marginTop: '2.5rem', gap: '1.5rem' }}>
            {ONBOARDING_STEPS.map((step, idx) => (
              <div
                key={step}
                style={{
                  backgroundColor: PALETTE.navySoft,
                  border: '1px solid rgba(255,255,255,0.1)',
                  borderRadius: '0.75rem',
                  padding: '1.25rem',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: '2rem',
                    height: '2rem',
                    borderRadius: '0.5rem',
                    backgroundColor: PALETTE.teal,
                    color: PALETTE.white,
                    fontSize: '0.875rem',
                    fontWeight: 700,
                    marginBottom: '0.75rem',
                  }}
                >
                  {idx + 1}
                </div>
                <p className="text-sm font-medium" style={{ color: '#E2E8F0' }}>{step}</p>
              </div>
            ))}
          </div>

          <div className="text-center" style={{ marginTop: '2.5rem' }}>
            <Link
              href="/apply"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.8rem 1.5rem',
                borderRadius: '0.5rem',
                backgroundColor: PALETTE.gold,
                color: PALETTE.white,
                fontSize: '0.9rem',
                fontWeight: 700,
                textDecoration: 'none',
              }}
            >
              <span>Apply for CortexEdu</span>
              <ArrowRight size={16} />
            </Link>
          </div>
        </div>
      </section>

      {/* 7. Final Conversion Section */}
      <section style={{ backgroundColor: surfaceBg, padding: '5rem 1.5rem' }}>
        <div className="mx-auto max-w-4xl text-center">
          <BookOpen className="mx-auto mb-4" size={40} style={{ color: PALETTE.teal }} />
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl" style={{ color: headingColor }}>
            Your School Deserves Better Tools.
          </h2>
          <p className="mt-4 text-base" style={{ color: bodyColor }}>
            Bring your school&apos;s everyday operations together with CortexEdu.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-4" style={{ marginTop: '2.5rem' }}>
            <button
              type="button"
              onClick={() => {
                setDemoSubmitted(false);
                setDemoOpen(true);
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.8rem 1.5rem',
                borderRadius: '0.5rem',
                backgroundColor: PALETTE.gold,
                color: PALETTE.white,
                fontSize: '0.9rem',
                fontWeight: 700,
                border: 'none',
                cursor: 'pointer',
              }}
            >
              <span>Request a Demo</span>
              <ArrowRight size={16} />
            </button>
            <Link
              href="/apply"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.8rem 1.5rem',
                borderRadius: '0.5rem',
                backgroundColor: isDarkMode ? PALETTE.navySoft : PALETTE.navy,
                border: isDarkMode ? '1px solid rgba(255,255,255,0.22)' : 'none',
                color: PALETTE.white,
                fontSize: '0.9rem',
                fontWeight: 600,
                textDecoration: 'none',
              }}
            >
              <span>Apply for CortexEdu</span>
            </Link>
          </div>
        </div>
      </section>

      {/* 8. Footer */}
      <footer style={{ backgroundColor: PALETTE.navy, color: '#94A3B8', padding: '2.5rem 1.5rem', borderTop: '1px solid rgba(255,255,255,0.1)' }}>
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 text-sm sm:flex-row">
          <p>© {new Date().getFullYear()} CortexEdu. All rights reserved.</p>
          <div className="flex flex-wrap items-center gap-6">
            <a href="#capabilities" style={{ color: '#CBD5E1', textDecoration: 'none' }}>About CortexEdu</a>
            <button
              type="button"
              onClick={() => {
                setDemoSubmitted(false);
                setDemoOpen(true);
              }}
              style={{ color: '#CBD5E1', background: 'none', border: 'none', cursor: 'pointer', fontSize: 'inherit' }}
            >
              Contact
            </button>
            <Link href="/apply/status" style={{ color: '#CBD5E1', textDecoration: 'none' }}>Application Status</Link>
            <Link href="/login" style={{ color: '#CBD5E1', textDecoration: 'none' }}>Login</Link>
          </div>
        </div>
      </footer>

      {/* Request a Demo Modal */}
      {demoOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div style={{ width: '100%', maxWidth: '28rem', borderRadius: '1rem', backgroundColor: cardBg, color: headingColor, border: `1px solid ${borderColor}`, padding: '1.5rem' }}>
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold">Request a CortexEdu Demo</h3>
              <button
                type="button"
                onClick={() => setDemoOpen(false)}
                style={{ padding: '0.25rem', background: 'none', border: 'none', cursor: 'pointer', color: bodyColor }}
              >
                <X size={20} />
              </button>
            </div>

            {demoSubmitted ? (
              <div className="mt-4 space-y-4">
                <p className="text-sm" style={{ color: PALETTE.teal }}>
                  Thank you. Your demo enquiry for <strong>{demoSchool}</strong> has been noted. You can also submit a formal school application anytime.
                </p>
                <div className="flex justify-end gap-3">
                  <Link
                    href="/apply"
                    style={{ padding: '0.5rem 1rem', borderRadius: '0.5rem', backgroundColor: PALETTE.teal, color: PALETTE.white, fontSize: '0.875rem', fontWeight: 600, textDecoration: 'none' }}
                  >
                    Apply for CortexEdu
                  </Link>
                </div>
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setDemoSubmitted(true);
                }}
                className="mt-4 space-y-4"
              >
                <div>
                  <label className="mb-1 block text-xs font-medium" style={{ color: listTextColor }}>School Name</label>
                  <input
                    type="text"
                    required
                    value={demoSchool}
                    onChange={(e) => setDemoSchool(e.target.value)}
                    placeholder="e.g. Greenfield Academy"
                    style={{ width: '100%', borderRadius: '0.5rem', border: `1px solid ${borderColor}`, backgroundColor: isDarkMode ? '#0F172A' : PALETTE.white, color: headingColor, padding: '0.5rem 0.75rem', fontSize: '0.875rem' }}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium" style={{ color: listTextColor }}>Work Email</label>
                  <input
                    type="email"
                    required
                    value={demoEmail}
                    onChange={(e) => setDemoEmail(e.target.value)}
                    placeholder="admin@yourschool.edu"
                    style={{ width: '100%', borderRadius: '0.5rem', border: `1px solid ${borderColor}`, backgroundColor: isDarkMode ? '#0F172A' : PALETTE.white, color: headingColor, padding: '0.5rem 0.75rem', fontSize: '0.875rem' }}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium" style={{ color: listTextColor }}>Phone Number</label>
                  <input
                    type="tel"
                    required
                    value={demoPhone}
                    onChange={(e) => setDemoPhone(e.target.value)}
                    placeholder="+234 ..."
                    style={{ width: '100%', borderRadius: '0.5rem', border: `1px solid ${borderColor}`, backgroundColor: isDarkMode ? '#0F172A' : PALETTE.white, color: headingColor, padding: '0.5rem 0.75rem', fontSize: '0.875rem' }}
                  />
                </div>
                <div className="flex justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setDemoOpen(false)}
                    style={{ padding: '0.5rem 1rem', borderRadius: '0.5rem', border: `1px solid ${borderColor}`, background: cardAltBg, color: listTextColor, fontSize: '0.875rem', cursor: 'pointer' }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    style={{ padding: '0.5rem 1rem', borderRadius: '0.5rem', backgroundColor: PALETTE.teal, color: PALETTE.white, fontSize: '0.875rem', fontWeight: 600, border: 'none', cursor: 'pointer' }}
                  >
                    Submit Request
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
