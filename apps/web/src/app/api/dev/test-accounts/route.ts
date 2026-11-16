import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export interface DevTestAccount {
  id: string;
  label: string;
  roleBadge: string;
  roleDescription: string;
  email: string;
  password: string;
  isDefault: boolean;
}

/**
 * Development-Only Test Accounts Endpoint
 *
 * Guardrails:
 * 1. Hard-locked against production environments (NODE_ENV === 'production').
 * 2. Cannot be enabled in production by any client-side NEXT_PUBLIC_* variable.
 * 3. Server-only execution ensures test credentials are NEVER bundled into client-side JS.
 * 4. Can be explicitly suppressed via server environment variable SCHOOLOS_ENABLE_DEV_TEST_LOGIN=false.
 */
export async function GET() {
  // Guardrail 1: Strictly reject in production runtime
  if (process.env.NODE_ENV === 'production') {
    return new NextResponse(null, { status: 404 });
  }

  // Guardrail 2: Server-side environment override (non-public, client cannot alter)
  if (process.env.SCHOOLOS_ENABLE_DEV_TEST_LOGIN === 'false') {
    return new NextResponse(null, { status: 404 });
  }

  // Active verified test accounts for the running local SchoolOS v2 environment
  const testAccounts: DevTestAccount[] = [
    {
      id: 'school-admin',
      label: 'Administrator',
      roleBadge: 'School Admin',
      roleDescription: 'Academic School A • School-Wide Administration',
      email: 'school.admin@schoolos.test',
      password: process.env.DEV_TEST_ADMIN_PASSWORD || 'Password123!',
      isDefault: true,
    },
    {
      id: 'teacher',
      label: 'Teacher',
      roleBadge: 'Teacher Self-Service',
      roleDescription: 'Academic School A • Physics Teacher (Gbemisola Jayeoba)',
      email: 'tosinjaiyeoba@yahoo.com',
      password: process.env.DEV_TEST_TEACHER_PASSWORD || 'password123',
      isDefault: false,
    },
    {
      id: 'student-ada',
      label: 'Student',
      roleBadge: 'CBT Candidate',
      roleDescription: 'Academic School A • Ada Lovelace (SS1 Gold)',
      email: 'ada.lovelace@schoolos.test',
      password: process.env.DEV_TEST_STUDENT_PASSWORD || 'AdaTestPass2026!',
      isDefault: false,
    },
    {
      id: 'guardian-ngozi',
      label: 'Guardian',
      roleBadge: 'Parent / Self-Service',
      roleDescription: 'Springfield Academy • Chief Ngozi Okonkwo (Wards: Emeka & Amara)',
      email: 'ngozi.okonkwo@family.test',
      password: process.env.DEV_TEST_GUARDIAN_PASSWORD || 'Password123!',
      isDefault: false,
    },
  ];

  return NextResponse.json(
    {
      environment: 'development',
      testAccounts,
    },
    {
      status: 200,
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
      },
    }
  );
}
