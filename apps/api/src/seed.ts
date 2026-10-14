import * as dotenv from "dotenv";
import * as path from "path";
dotenv.config({ path: path.resolve(process.cwd(), ".env.development") });
dotenv.config({ path: path.resolve(process.cwd(), ".env") });
dotenv.config({ path: path.resolve(__dirname, "../../.env.development") });
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

import { db, PlatformRole, TenantStatus, SchoolStatus, MembershipStatus } from "@schoolos/database";
import * as argon2 from "argon2";

async function seed() {
  console.log("=== SEEDING DETERMINISTIC TEST IDENTITIES IN schoolos_v2_dev ===");

  // 1. Password hashes
  const password = "Password123!";
  const passwordHash = await argon2.hash(password);

  // 2. Global Platform Super Admin (Business Login)
  const superAdmin = await db.user.upsert({
    where: { email: "admin@schoolos.test" },
    update: { passwordHash, isActive: true, isSuspended: false, platformRole: PlatformRole.SUPER_ADMIN },
    create: {
      email: "admin@schoolos.test",
      passwordHash,
      firstName: "Platform",
      lastName: "SuperAdmin",
      platformRole: PlatformRole.SUPER_ADMIN,
      isActive: true,
      isSuspended: false,
    },
  });
  console.log("✓ Platform Super Admin:", superAdmin.email);

  // 3. Demo Tenant & School
  const tenant = await db.tenant.upsert({
    where: { slug: "demo-academy" },
    update: { status: TenantStatus.ACTIVE },
    create: {
      name: "SchoolOS Demo Academy",
      slug: "demo-academy",
      status: TenantStatus.ACTIVE,
    },
  });

  const school = await db.school.upsert({
    where: { tenantId_code: { tenantId: tenant.id, code: "DEMO-MAIN" } },
    update: { status: SchoolStatus.ACTIVE },
    create: {
      tenantId: tenant.id,
      name: "Demo Academy Main Campus",
      code: "DEMO-MAIN",
      status: SchoolStatus.ACTIVE,
    },
  });

  // 4. Tenant Admin Role
  const tenantAdminRole = await db.role.upsert({
    where: { tenantId_code: { tenantId: tenant.id, code: "TENANT_ADMIN" } },
    update: {},
    create: {
      tenantId: tenant.id,
      name: "Tenant Administrator",
      code: "TENANT_ADMIN",
      isSystem: true,
    },
  });

  // 5. Tenant Admin User
  const tenantAdminUser = await db.user.upsert({
    where: { email: "tenant.admin@schoolos.test" },
    update: { passwordHash, isActive: true, isSuspended: false, platformRole: PlatformRole.USER },
    create: {
      email: "tenant.admin@schoolos.test",
      passwordHash,
      firstName: "Sarah",
      lastName: "Connor",
      platformRole: PlatformRole.USER,
      isActive: true,
      isSuspended: false,
    },
  });

  const membership = await db.tenantMembership.upsert({
    where: { tenantId_userId: { tenantId: tenant.id, userId: tenantAdminUser.id } },
    update: { status: MembershipStatus.ACTIVE },
    create: {
      tenantId: tenant.id,
      userId: tenantAdminUser.id,
      status: MembershipStatus.ACTIVE,
    },
  });

  await db.memberRoleAssignment.upsert({
    where: { membershipId_roleId: { membershipId: membership.id, roleId: tenantAdminRole.id } },
    update: {},
    create: {
      membershipId: membership.id,
      roleId: tenantAdminRole.id,
    },
  });

  await db.userSchoolAccess.upsert({
    where: { userId_schoolId: { userId: tenantAdminUser.id, schoolId: school.id } },
    update: { status: MembershipStatus.ACTIVE },
    create: {
      userId: tenantAdminUser.id,
      tenantId: tenant.id,
      schoolId: school.id,
      status: MembershipStatus.ACTIVE,
    },
  });
  console.log("✓ Tenant Administrator:", tenantAdminUser.email, "->", tenant.name);

  // 6. Suspended User (for security testing)
  const suspendedUser = await db.user.upsert({
    where: { email: "suspended@schoolos.test" },
    update: { isSuspended: true, suspendedReason: "Compliance investigation" },
    create: {
      email: "suspended@schoolos.test",
      passwordHash,
      firstName: "Suspended",
      lastName: "User",
      platformRole: PlatformRole.USER,
      isActive: true,
      isSuspended: true,
      suspendedReason: "Compliance investigation",
    },
  });
  console.log("✓ Suspended User:", suspendedUser.email);

  console.log("=== SEED COMPLETE ===");
  process.exit(0);
}

seed().catch(err => {
  console.error("Seed error:", err);
  process.exit(1);
});
