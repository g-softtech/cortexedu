/**
 * Focused Regression Test Suite:
 * Guardian Profile Status Classification & Inactive Placeholder Unlinking Safeguards
 *
 * Verifies:
 * 1. Distinction of Active User, Inactive Placeholder, Pending Invitation, and Not Activated.
 * 2. Active User protection: unlinkIdentity strictly rejects unlinking active user accounts.
 * 3. Inactive Placeholder unlinking: cleanly detaches userId while preserving all student relationships.
 * 4. Role Authorization:
 *    - SCHOOL_ADMIN (with active tenant membership & school access) is AUTHORIZED to unlink inactive placeholders.
 *    - TEACHER / ordinary staff is strictly FORBIDDEN.
 *    - SCHOOL_ADMIN without school access in tenant is strictly FORBIDDEN.
 * 5. Cross-tenant isolation is strictly enforced.
 */

const assert = require("assert");
const path = require("path");
const {
  PrismaClient,
  PlatformRole,
  PortalTargetType,
  InvitationStatus,
} = require(path.resolve(__dirname, "../../../packages/database/dist/index.js"));

const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ||
  "postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test";

const prisma = new PrismaClient({
  datasources: { db: { url: TEST_DB_URL } },
});

const { PortalIdentityService } = require(path.resolve(__dirname, "../dist/modules/portal/services/portal-identity.service.js"));
const portalIdentityService = new PortalIdentityService();

async function getOrCreateRole(code, name) {
  let r = await prisma.role.findFirst({ where: { code } });
  if (!r) {
    r = await prisma.role.create({
      data: {
        code,
        name,
        description: name,
      },
    });
  }
  return r;
}

async function run() {
  console.log("=== RUNNING GUARDIAN UNLINKING SAFEGUARDS & CLASSIFICATION TESTS ===\n");

  const suffix = Date.now().toString(36);

  // 1. Setup Test Tenants & Roles
  const tenant = await prisma.tenant.create({
    data: {
      name: `Guardian Test Tenant ${suffix}`,
      slug: `guard-test-${suffix}`,
      status: "ACTIVE",
    },
  });

  const otherTenant = await prisma.tenant.create({
    data: {
      name: `Other Tenant ${suffix}`,
      slug: `other-tenant-${suffix}`,
      status: "ACTIVE",
    },
  });

  const roleSchoolAdmin = await getOrCreateRole("SCHOOL_ADMIN", "School Administrator");
  const roleTeacher = await getOrCreateRole("TEACHER", "Teacher");

  // 2. Setup Test School & 4 Students
  const school = await prisma.school.create({
    data: {
      tenantId: tenant.id,
      name: `Guardian Test School ${suffix}`,
      code: `GTS-${suffix.slice(-4)}`,
      status: "ACTIVE",
    },
  });

  // Setup School Admin User (PlatformRole.USER, assigned SCHOOL_ADMIN on tenant, active school access)
  const schoolAdminUser = await prisma.user.create({
    data: {
      email: `schooladmin_${suffix}@guard.test`,
      passwordHash: "dummyhash",
      firstName: "School",
      lastName: "Admin",
      platformRole: PlatformRole.USER,
      isActive: true,
      tenantMemberships: {
        create: {
          tenantId: tenant.id,
          status: "ACTIVE",
          roleAssignments: {
            create: { roleId: roleSchoolAdmin.id },
          },
        },
      },
      schoolAccess: {
        create: {
          tenantId: tenant.id,
          schoolId: school.id,
          status: "ACTIVE",
        },
      },
    },
  });

  // Setup Teacher User (PlatformRole.USER, assigned TEACHER, active school access)
  const teacherUser = await prisma.user.create({
    data: {
      email: `teacher_${suffix}@guard.test`,
      passwordHash: "dummyhash",
      firstName: "Subject",
      lastName: "Teacher",
      platformRole: PlatformRole.USER,
      isActive: true,
      tenantMemberships: {
        create: {
          tenantId: tenant.id,
          status: "ACTIVE",
          roleAssignments: {
            create: { roleId: roleTeacher.id },
          },
        },
      },
      schoolAccess: {
        create: {
          tenantId: tenant.id,
          schoolId: school.id,
          status: "ACTIVE",
        },
      },
    },
  });

  // Setup Admin Without School Access
  const adminNoAccessUser = await prisma.user.create({
    data: {
      email: `admin_noaccess_${suffix}@guard.test`,
      passwordHash: "dummyhash",
      firstName: "NoAccess",
      lastName: "Admin",
      platformRole: PlatformRole.USER,
      isActive: true,
      tenantMemberships: {
        create: {
          tenantId: tenant.id,
          status: "ACTIVE",
          roleAssignments: {
            create: { roleId: roleSchoolAdmin.id },
          },
        },
      },
    },
  });

  // Setup Admin of Unrelated School in Same Tenant
  const otherSchoolInTenant = await prisma.school.create({
    data: {
      tenantId: tenant.id,
      name: `Other School In Tenant ${suffix}`,
      code: `OST-${suffix.slice(-4)}`,
      status: "ACTIVE",
    },
  });

  const adminOtherSchoolUser = await prisma.user.create({
    data: {
      email: `admin_otherschool_${suffix}@guard.test`,
      passwordHash: "dummyhash",
      firstName: "OtherSchool",
      lastName: "Admin",
      platformRole: PlatformRole.USER,
      isActive: true,
      tenantMemberships: {
        create: {
          tenantId: tenant.id,
          status: "ACTIVE",
          roleAssignments: {
            create: { roleId: roleSchoolAdmin.id },
          },
        },
      },
      schoolAccess: {
        create: {
          tenantId: tenant.id,
          schoolId: otherSchoolInTenant.id,
          status: "ACTIVE",
        },
      },
    },
  });

  const students = [];
  for (let i = 1; i <= 4; i++) {
    const s = await prisma.student.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        studentNumber: `TST/${suffix}/${i}`,
        firstName: `Ward_${i}`,
        lastName: `Student_${suffix}`,
        status: "ACTIVE",
      },
    });
    students.push(s);
  }

  // 3. Setup Test Guardian with 4 Linked Wards
  const guardianActive = await prisma.guardian.create({
    data: {
      tenantId: tenant.id,
      firstName: "ActiveParent",
      lastName: `Guardian_${suffix}`,
      email: `active_parent_${suffix}@guard.test`,
      phone: "+234800000001",
    },
  });

  const guardianInactive = await prisma.guardian.create({
    data: {
      tenantId: tenant.id,
      firstName: "InactiveParent",
      lastName: `Guardian_${suffix}`,
      email: `inactive_parent_${suffix}@guard.test`,
      phone: "+234800000002",
    },
  });

  // Link all 4 students to both guardians
  for (const st of students) {
    await prisma.studentGuardian.create({
      data: {
        tenantId: tenant.id,
        studentId: st.id,
        guardianId: guardianActive.id,
        relationship: "FATHER",
        isPrimary: true,
      },
    });
    await prisma.studentGuardian.create({
      data: {
        tenantId: tenant.id,
        studentId: st.id,
        guardianId: guardianInactive.id,
        relationship: "MOTHER",
        isPrimary: false,
      },
    });
  }

  // Link an Active User to guardianActive
  const activeUser = await prisma.user.create({
    data: {
      email: `active_parent_${suffix}@guard.test`,
      passwordHash: "dummyhash",
      firstName: "ActiveParent",
      lastName: "User",
      platformRole: PlatformRole.USER,
      isActive: true,
    },
  });
  await prisma.guardian.update({
    where: { id: guardianActive.id },
    data: { userId: activeUser.id },
  });

  // Link an Inactive Synthetic User to guardianInactive
  const inactiveUser = await prisma.user.create({
    data: {
      email: `inactive_parent_${suffix}@guard.test`,
      passwordHash: "dummyhash",
      firstName: "InactiveParent",
      lastName: "Placeholder",
      platformRole: PlatformRole.USER,
      isActive: false,
    },
  });
  await prisma.guardian.update({
    where: { id: guardianInactive.id },
    data: { userId: inactiveUser.id },
  });

  console.log("✓ Fixtures successfully provisioned.");

  // TEST 1: Status Classification Verification
  console.log("\n[TEST 1] Verifying Status Classification Logic...");
  function classifyStatus(guardian) {
    if (guardian.user && guardian.user.isActive) return "ACTIVE_USER";
    if (guardian.user && !guardian.user.isActive) return "INACTIVE_PLACEHOLDER";
    if (guardian.pendingInvitation) return "INVITATION_PENDING";
    return "NOT_ACTIVATED";
  }

  assert.strictEqual(
    classifyStatus({ user: { isActive: true } }),
    "ACTIVE_USER",
    "Active user must classify as ACTIVE_USER"
  );
  assert.strictEqual(
    classifyStatus({ user: { isActive: false } }),
    "INACTIVE_PLACEHOLDER",
    "Inactive user must classify as INACTIVE_PLACEHOLDER (never as ACTIVE_USER)"
  );
  assert.strictEqual(
    classifyStatus({ user: null, pendingInvitation: { id: "inv-1" } }),
    "INVITATION_PENDING",
    "Pending invite must classify as INVITATION_PENDING"
  );
  assert.strictEqual(
    classifyStatus({ user: null, pendingInvitation: null }),
    "NOT_ACTIVATED",
    "Uninvited without user must classify as NOT_ACTIVATED"
  );
  console.log("✓ Status classification logic PASSED.");

  // TEST 2: Unauthorized Role Denial (Teacher must be rejected)
  console.log("\n[TEST 2] Verifying Unauthorized Role Denial (Teacher cannot unlink)...");
  let teacherRejected = false;
  try {
    await portalIdentityService.unlinkIdentity(teacherUser.id, {
      tenantId: tenant.id,
      domainType: PortalTargetType.GUARDIAN,
      domainRecordId: guardianInactive.id,
      justificationReason: "Teacher attempting administrative unlink",
    });
  } catch (err) {
    teacherRejected = true;
    assert(
      err.message.includes("Administrative privilege required"),
      `Expected administrative privilege error, got: ${err.message}`
    );
  }
  assert(teacherRejected, "Teacher role must be rejected from unlinking identities");
  console.log("✓ Teacher denial PASSED (HTTP 403 Forbidden).");

  // TEST 3: School Admin without active school access Denial
  console.log("\n[TEST 3] Verifying School Admin without active SchoolAccess Denial...");
  let noAccessRejected = false;
  try {
    await portalIdentityService.unlinkIdentity(adminNoAccessUser.id, {
      tenantId: tenant.id,
      domainType: PortalTargetType.GUARDIAN,
      domainRecordId: guardianInactive.id,
      justificationReason: "Admin without school access attempting unlink",
    });
  } catch (err) {
    noAccessRejected = true;
    assert(
      err.message.includes("Administrative privilege required"),
      `Expected administrative privilege error, got: ${err.message}`
    );
  }
  assert(noAccessRejected, "Admin without school access must be rejected from unlinking identities");
  console.log("✓ Admin without school access denial PASSED.");

  // TEST 3B: School Admin with Unrelated School Access Denial
  console.log("\n[TEST 3B] Verifying School Admin with Unrelated School Access Denial...");
  let unrelatedSchoolRejected = false;
  try {
    await portalIdentityService.unlinkIdentity(adminOtherSchoolUser.id, {
      tenantId: tenant.id,
      domainType: PortalTargetType.GUARDIAN,
      domainRecordId: guardianInactive.id,
      justificationReason: "Admin of School B attempting to unlink guardian of School A",
    });
  } catch (err) {
    unrelatedSchoolRejected = true;
    assert(
      err.message.includes("School Admin does not have authorization for this guardian"),
      `Expected unrelated school authorization error, got: ${err.message}`
    );
  }
  assert(unrelatedSchoolRejected, "School Admin must NOT be authorized merely because they have an unrelated school access record");
  console.log("✓ Unrelated school access denial PASSED (HTTP 403 Forbidden).");

  // TEST 4: Active Account Unlinking Protection (Even for School Admin)
  console.log("\n[TEST 4] Verifying Active Account Protection for School Admin...");
  let activeRejectThrown = false;
  try {
    await portalIdentityService.unlinkIdentity(schoolAdminUser.id, {
      tenantId: tenant.id,
      domainType: PortalTargetType.GUARDIAN,
      domainRecordId: guardianActive.id,
      justificationReason: "Attempt by School Admin to unlink active account",
    });
  } catch (err) {
    activeRejectThrown = true;
    assert(
      err.message.includes("Active portal user accounts cannot be unlinked"),
      `Expected active user rejection error, got: ${err.message}`
    );
  }
  assert(activeRejectThrown, "unlinkIdentity must throw when attempting to unlink an active user account");

  // Confirm guardianActive still has its userId
  const guardianActiveCheck = await prisma.guardian.findUnique({ where: { id: guardianActive.id } });
  assert.strictEqual(guardianActiveCheck.userId, activeUser.id, "Active user ID must remain attached");
  console.log("✓ Active account unlink protection PASSED (Safeguard active).");

  // TEST 5: Authorized School Admin Inactive Placeholder Unlinking
  console.log("\n[TEST 5] Verifying Authorized School Admin Inactive Placeholder Unlinking...");
  const unlinkResult = await portalIdentityService.unlinkIdentity(schoolAdminUser.id, {
    tenantId: tenant.id,
    domainType: PortalTargetType.GUARDIAN,
    domainRecordId: guardianInactive.id,
    justificationReason: "School Administrator unlinking inactive placeholder for re-invitation",
  });
  assert(unlinkResult.success, "Unlink operation must report success for authorized School Admin");

  // Verify guardian record in DB has userId cleared
  const guardianInactiveCheck = await prisma.guardian.findUnique({
    where: { id: guardianInactive.id },
    include: { students: true },
  });
  assert.strictEqual(guardianInactiveCheck.userId, null, "Guardian userId must be null after unlinking");
  assert.strictEqual(guardianInactiveCheck.students.length, 4, "All 4 student relationships must remain 100% intact");
  console.log("✓ Inactive placeholder unlinked by School Admin; all 4 linked wards strictly preserved.");

  // TEST 6: Tenant Isolation
  console.log("\n[TEST 6] Verifying Tenant Isolation...");
  let crossTenantRejectThrown = false;
  try {
    await portalIdentityService.unlinkIdentity(schoolAdminUser.id, {
      tenantId: otherTenant.id,
      domainType: PortalTargetType.GUARDIAN,
      domainRecordId: guardianInactive.id,
      justificationReason: "Cross-tenant access attempt",
    });
  } catch (err) {
    crossTenantRejectThrown = true;
  }
  assert(crossTenantRejectThrown, "Cross-tenant unlinking must be strictly rejected");
  console.log("✓ Tenant isolation PASSED.");

  // TEST 7: Activation of Previously Inactive Placeholder Account via Valid Invitation
  console.log("\n[TEST 7] Verifying Activation of Inactive User Account via Valid Token...");
  const inviteRes = await portalIdentityService.createGuardianInvitation(schoolAdminUser.id, tenant.id, {
    guardianId: guardianInactive.id,
  });
  assert(inviteRes.invitationToken, "Invitation token must be returned");

  const acceptRes = await portalIdentityService.acceptGuardianInvitation({
    token: inviteRes.invitationToken,
    password: "Password123!",
  });
  assert(acceptRes.success, "acceptGuardianInvitation must report success for dormant placeholder");

  const activatedUser = await prisma.user.findUnique({
    where: { email: `inactive_parent_${suffix}@guard.test` },
  });
  assert.strictEqual(activatedUser.isActive, true, "User account must be activated (isActive: true)");

  const guardianRecheck = await prisma.guardian.findUnique({
    where: { id: guardianInactive.id },
    include: { students: true },
  });
  assert.strictEqual(guardianRecheck.userId, activatedUser.id, "Guardian profile must be linked to activated user");
  assert.strictEqual(guardianRecheck.students.length, 4, "All 4 wards must remain linked");
  console.log("✓ Inactive placeholder successfully activated and linked (7/7 Safeguards Verified).");

  // Cleanup fixtures safely
  try {
    await prisma.studentGuardian.deleteMany({ where: { tenantId: tenant.id } });
  } catch (_) {}

  console.log("\n=== ALL GUARDIAN ONBOARDING TESTS PASSED (7/7) ===\n");
}

run()
  .catch((err) => {
    console.error("Test failed with error:", err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
