import test from 'node:test';
import assert from 'node:assert/strict';
import 'reflect-metadata';
import { db, PlatformRole } from '../../../packages/database/dist/index.js';
import { AuthService } from '../dist/modules/identity/services/auth.service.js';

// Read-only DB safety gate: abort if DATABASE_URL is not schoolos_v2_test
const idCheck = await db.$queryRawUnsafe('SELECT current_database() AS db, inet_server_port() AS port, session_user, current_user');
if (idCheck[0]?.db !== 'schoolos_v2_test') {
  throw new Error(`Expected schoolos_v2_test, got '${idCheck[0]?.db}'`);
}

test('AuthService: SUPER_ADMIN identity routes to /dashboard/platform and selects platform-root cleanly (read-only)', async () => {
  const mockUserRepo = {
    findById: async (id) => {
      if (id === 'super-1') {
        return {
          id: 'super-1',
          email: 'super@schoolos.test',
          firstName: 'Platform',
          lastName: 'Owner',
          platformRole: PlatformRole.SUPER_ADMIN,
          isActive: true,
          isSuspended: false,
        };
      }
      return {
        id: 'admin-1',
        email: 'admin@soat.test',
        firstName: 'School',
        lastName: 'Admin',
        platformRole: PlatformRole.USER,
        isActive: true,
        isSuspended: false,
      };
    },
  };

  const mockTenantRepo = {
    getUserMemberships: async () => [
      {
        tenantId: 'ten-soat',
        tenant: { name: 'SOAT Trust' },
        roleAssignments: [
          {
            schoolId: 'sch-soat',
            school: { tenantId: 'ten-soat' },
            role: { code: 'SCHOOL_ADMIN' },
          },
        ],
      },
    ],
    getUserSchoolAccess: async () => [
      {
        tenantId: 'ten-soat',
        schoolId: 'sch-soat',
        campusId: null,
        school: { id: 'sch-soat', name: 'SOAT Academy' },
        campus: null,
      },
    ],
  };

  const origStudentFind = db.student.findFirst;
  const origGuardianFind = db.guardian.findFirst;
  db.student.findFirst = async () => null;
  db.guardian.findFirst = async () => null;

  try {
    const authService = new AuthService(mockUserRepo, mockTenantRepo, {}, {});

    // 1. SUPER_ADMIN identity context routes to /dashboard/platform without inheriting a schoolId
    const superCtx = await authService.getIdentityContext('super-1');
    assert.equal(superCtx.platformRole, PlatformRole.SUPER_ADMIN);
    assert.equal(superCtx.portalType, 'SUPER_ADMIN');
    assert.equal(superCtx.accessLevel, 'PLATFORM_SUPER_ADMIN');
    assert.equal(superCtx.redirectUrl, '/dashboard/platform');
    assert.equal(superCtx.schoolId, undefined);
    assert.equal(superCtx.tenantId, undefined);

    // 2. selectWorkspace('platform-root') returns explicit PLATFORM workspace
    const wsSelection = await authService.selectWorkspace('super-1', { tenantId: 'platform-root' });
    assert.deepEqual(wsSelection.activeWorkspace, {
      type: 'PLATFORM',
      id: 'platform-root',
      name: 'SchoolOS Platform Administration',
      accessLevel: 'PLATFORM_SUPER_ADMIN',
      role: 'SUPER_ADMIN',
    });

    // 3. School Admin retains existing /dashboard redirect and school context
    const schoolAdminCtx = await authService.getIdentityContext('admin-1');
    assert.equal(schoolAdminCtx.platformRole, PlatformRole.USER);
    assert.equal(schoolAdminCtx.portalType, 'SCHOOL_ADMIN');
    assert.equal(schoolAdminCtx.redirectUrl, '/dashboard');
    assert.equal(schoolAdminCtx.schoolId, 'sch-soat');
    assert.equal(schoolAdminCtx.schoolName, 'SOAT Academy');
  } finally {
    db.student.findFirst = origStudentFind;
    db.guardian.findFirst = origGuardianFind;
    await db.$disconnect();
  }
});
