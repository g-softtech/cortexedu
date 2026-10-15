import * as dotenv from "dotenv";
import * as path from "path";
dotenv.config({ path: path.resolve(process.cwd(), ".env.development") });
dotenv.config({ path: path.resolve(process.cwd(), ".env") });
dotenv.config({ path: path.resolve(__dirname, "../../.env.development") });
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

import { db, PlatformRole, TenantStatus, SchoolStatus, MembershipStatus, AcademicStatus, StudentStatus, Gender, GuardianRelationship } from "@schoolos/database";
import * as argon2 from "argon2";

async function seed() {
  console.log("=== SEEDING DETERMINISTIC HIERARCHY IDENTITIES IN schoolos_v2_dev ===");

  // 1. Common deterministic password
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
  console.log("  ✓ Platform Super Admin:", superAdmin.email);

  // 3. Organization (Tenant): Demo Academy Trust
  const tenant = await db.tenant.upsert({
    where: { slug: "demo-academy" },
    update: { name: "Demo Academy Trust", status: TenantStatus.ACTIVE },
    create: {
      name: "Demo Academy Trust",
      slug: "demo-academy",
      status: TenantStatus.ACTIVE,
      domain: "demo.schoolos.test",
    },
  });
  console.log("  ✓ Organization (Tenant):", tenant.name, `(${tenant.slug})`);

  // 4. Schools under Demo Academy Trust
  // School 1: Demo High School
  const highSchool = await db.school.upsert({
    where: { tenantId_code: { tenantId: tenant.id, code: "DHS" } },
    update: { name: "Demo High School", status: SchoolStatus.ACTIVE },
    create: {
      tenantId: tenant.id,
      name: "Demo High School",
      code: "DHS",
      status: SchoolStatus.ACTIVE,
    },
  });
  console.log("  ✓ School 1:", highSchool.name, `(${highSchool.code})`);

  // School 2: Demo Elementary School
  const elementarySchool = await db.school.upsert({
    where: { tenantId_code: { tenantId: tenant.id, code: "DES" } },
    update: { name: "Demo Elementary School", status: SchoolStatus.ACTIVE },
    create: {
      tenantId: tenant.id,
      name: "Demo Elementary School",
      code: "DES",
      status: SchoolStatus.ACTIVE,
    },
  });
  console.log("  ✓ School 2:", elementarySchool.name, `(${elementarySchool.code})`);

  // 5. Campuses under Schools
  // Campuses under Demo High School
  const campusHighMain = await db.campus.upsert({
    where: { schoolId_code: { schoolId: highSchool.id, code: "MAIN" } },
    update: { name: "High School Main Campus", status: SchoolStatus.ACTIVE },
    create: {
      tenantId: tenant.id,
      schoolId: highSchool.id,
      name: "High School Main Campus",
      code: "MAIN",
      status: SchoolStatus.ACTIVE,
    },
  });
  console.log("    ✓ Campus 1.1:", campusHighMain.name, "under", highSchool.name);

  const campusHighNorth = await db.campus.upsert({
    where: { schoolId_code: { schoolId: highSchool.id, code: "NORTH" } },
    update: { name: "High School North Wing", status: SchoolStatus.ACTIVE },
    create: {
      tenantId: tenant.id,
      schoolId: highSchool.id,
      name: "High School North Wing",
      code: "NORTH",
      status: SchoolStatus.ACTIVE,
    },
  });
  console.log("    ✓ Campus 1.2:", campusHighNorth.name, "under", highSchool.name);

  // Campus under Demo Elementary School
  const campusElemPrimary = await db.campus.upsert({
    where: { schoolId_code: { schoolId: elementarySchool.id, code: "PRIMARY" } },
    update: { name: "Elementary Primary Campus", status: SchoolStatus.ACTIVE },
    create: {
      tenantId: tenant.id,
      schoolId: elementarySchool.id,
      name: "Elementary Primary Campus",
      code: "PRIMARY",
      status: SchoolStatus.ACTIVE,
    },
  });
  console.log("    ✓ Campus 2.1:", campusElemPrimary.name, "under", elementarySchool.name);

  // 6. Roles in Tenant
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

  const schoolAdminRole = await db.role.upsert({
    where: { tenantId_code: { tenantId: tenant.id, code: "SCHOOL_ADMIN" } },
    update: {},
    create: {
      tenantId: tenant.id,
      name: "School Administrator",
      code: "SCHOOL_ADMIN",
      isSystem: true,
    },
  });

  const teacherRole = await db.role.upsert({
    where: { tenantId_code: { tenantId: tenant.id, code: "TEACHER" } },
    update: {},
    create: {
      tenantId: tenant.id,
      name: "Teacher",
      code: "TEACHER",
      isSystem: true,
    },
  });

  // Helper to ensure UserSchoolAccess
  async function ensureSchoolAccess(userId: string, tenantId: string, schoolId: string, campusId: string | null) {
    const existing = await db.userSchoolAccess.findFirst({
      where: { userId, tenantId, schoolId, campusId },
    });
    if (!existing) {
      return db.userSchoolAccess.create({
        data: { userId, tenantId, schoolId, campusId, status: MembershipStatus.ACTIVE },
      });
    }
    return existing;
  }

  // 7. Identity 2: Tenant Administrator (Organization-Wide Access)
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

  const membershipTA = await db.tenantMembership.upsert({
    where: { tenantId_userId: { tenantId: tenant.id, userId: tenantAdminUser.id } },
    update: { status: MembershipStatus.ACTIVE },
    create: { tenantId: tenant.id, userId: tenantAdminUser.id, status: MembershipStatus.ACTIVE },
  });

  await db.memberRoleAssignment.upsert({
    where: { membershipId_roleId: { membershipId: membershipTA.id, roleId: tenantAdminRole.id } },
    update: {},
    create: { membershipId: membershipTA.id, roleId: tenantAdminRole.id },
  });
  console.log("  ✓ Tenant Admin:", tenantAdminUser.email, "(Organization-Wide Access to all schools and campuses)");

  // 8. Identity 3: School Administrator (School-Wide Access to Demo High School, campusId = NULL)
  const schoolAdminUser = await db.user.upsert({
    where: { email: "school.admin@schoolos.test" },
    update: { passwordHash, isActive: true, isSuspended: false, platformRole: PlatformRole.USER },
    create: {
      email: "school.admin@schoolos.test",
      passwordHash,
      firstName: "Charles",
      lastName: "Xavier",
      platformRole: PlatformRole.USER,
      isActive: true,
      isSuspended: false,
    },
  });

  const membershipSA = await db.tenantMembership.upsert({
    where: { tenantId_userId: { tenantId: tenant.id, userId: schoolAdminUser.id } },
    update: { status: MembershipStatus.ACTIVE },
    create: { tenantId: tenant.id, userId: schoolAdminUser.id, status: MembershipStatus.ACTIVE },
  });

  await db.memberRoleAssignment.upsert({
    where: { membershipId_roleId: { membershipId: membershipSA.id, roleId: schoolAdminRole.id } },
    update: {},
    create: { membershipId: membershipSA.id, roleId: schoolAdminRole.id },
  });

  // School-wide access to Demo High School (campusId is null)
  await ensureSchoolAccess(schoolAdminUser.id, tenant.id, highSchool.id, null);
  console.log("  ✓ School Admin:", schoolAdminUser.email, "(School-Wide Access to Demo High School: all campuses)");

  // 9. Identity 4: Campus Teacher (Campus-Specific Access to North Wing only)
  const campusTeacherUser = await db.user.upsert({
    where: { email: "campus.teacher@schoolos.test" },
    update: { passwordHash, isActive: true, isSuspended: false, platformRole: PlatformRole.USER },
    create: {
      email: "campus.teacher@schoolos.test",
      passwordHash,
      firstName: "Grace",
      lastName: "Hopper",
      platformRole: PlatformRole.USER,
      isActive: true,
      isSuspended: false,
    },
  });

  const membershipCT = await db.tenantMembership.upsert({
    where: { tenantId_userId: { tenantId: tenant.id, userId: campusTeacherUser.id } },
    update: { status: MembershipStatus.ACTIVE },
    create: { tenantId: tenant.id, userId: campusTeacherUser.id, status: MembershipStatus.ACTIVE },
  });

  await db.memberRoleAssignment.upsert({
    where: { membershipId_roleId: { membershipId: membershipCT.id, roleId: teacherRole.id } },
    update: {},
    create: { membershipId: membershipCT.id, roleId: teacherRole.id },
  });

  // Campus-specific access to High School North Wing
  await ensureSchoolAccess(campusTeacherUser.id, tenant.id, highSchool.id, campusHighNorth.id);
  console.log("  ✓ Campus Teacher:", campusTeacherUser.email, "(Campus-Restricted Access to North Wing only)");

  // 10. Identity 5: Suspended User (Negative testing)
  const suspendedUser = await db.user.upsert({
    where: { email: "suspended@schoolos.test" },
    update: { isSuspended: true, suspendedReason: "Account suspended for compliance verification" },
    create: {
      email: "suspended@schoolos.test",
      passwordHash,
      firstName: "Suspended",
      lastName: "User",
      platformRole: PlatformRole.USER,
      isActive: true,
      isSuspended: true,
      suspendedReason: "Account suspended for compliance verification",
    },
  });
  console.log("  ✓ Suspended User:", suspendedUser.email, "(Access blocked)");


  // 11. Academic Structure for Demo High School (DHS)
  const academicYear = await db.academicYear.upsert({
    where: { schoolId_code: { schoolId: highSchool.id, code: "2026-2027" } },
    update: { isCurrent: true, status: AcademicStatus.ACTIVE },
    create: {
      tenantId: tenant.id,
      schoolId: highSchool.id,
      name: "2026/2027 Academic Session",
      code: "2026-2027",
      startDate: new Date("2026-09-01"),
      endDate: new Date("2027-07-20"),
      isCurrent: true,
      status: AcademicStatus.ACTIVE,
    },
  });
  console.log("  ✓ Academic Year:", academicYear.name, `(${academicYear.code})`);

  const term1 = await db.academicTerm.upsert({
    where: { academicYearId_code: { academicYearId: academicYear.id, code: "TERM-1" } },
    update: { isCurrent: true, status: AcademicStatus.ACTIVE },
    create: {
      tenantId: tenant.id,
      schoolId: highSchool.id,
      academicYearId: academicYear.id,
      name: "First Term",
      code: "TERM-1",
      startDate: new Date("2026-09-01"),
      endDate: new Date("2026-12-15"),
      isCurrent: true,
      status: AcademicStatus.ACTIVE,
    },
  });

  const term2 = await db.academicTerm.upsert({
    where: { academicYearId_code: { academicYearId: academicYear.id, code: "TERM-2" } },
    update: { isCurrent: false, status: AcademicStatus.ACTIVE },
    create: {
      tenantId: tenant.id,
      schoolId: highSchool.id,
      academicYearId: academicYear.id,
      name: "Second Term",
      code: "TERM-2",
      startDate: new Date("2027-01-10"),
      endDate: new Date("2027-04-10"),
      isCurrent: false,
      status: AcademicStatus.ACTIVE,
    },
  });
  console.log("    ✓ Terms:", term1.name, "(Current),", term2.name);

  // Classes for Demo High School
  const classSS1 = await db.class.upsert({
    where: { schoolId_code: { schoolId: highSchool.id, code: "SS1" } },
    update: { status: AcademicStatus.ACTIVE },
    create: {
      tenantId: tenant.id,
      schoolId: highSchool.id,
      name: "Senior Secondary 1",
      code: "SS1",
      displayOrder: 1,
      status: AcademicStatus.ACTIVE,
    },
  });

  const classSS2 = await db.class.upsert({
    where: { schoolId_code: { schoolId: highSchool.id, code: "SS2" } },
    update: { status: AcademicStatus.ACTIVE },
    create: {
      tenantId: tenant.id,
      schoolId: highSchool.id,
      name: "Senior Secondary 2",
      code: "SS2",
      displayOrder: 2,
      status: AcademicStatus.ACTIVE,
    },
  });
  console.log("  ✓ Classes:", classSS1.name, ",", classSS2.name);

  // Class Arms assigned to specific Campuses
  const armGold = await db.classArm.upsert({
    where: { classId_code: { classId: classSS1.id, code: "SS1-GOLD" } },
    update: { status: AcademicStatus.ACTIVE },
    create: {
      tenantId: tenant.id,
      schoolId: highSchool.id,
      classId: classSS1.id,
      campusId: campusHighMain.id, // High School Main Campus
      name: "Gold",
      code: "SS1-GOLD",
      capacity: 35,
      status: AcademicStatus.ACTIVE,
    },
  });

  const armSilver = await db.classArm.upsert({
    where: { classId_code: { classId: classSS1.id, code: "SS1-SILVER" } },
    update: { status: AcademicStatus.ACTIVE },
    create: {
      tenantId: tenant.id,
      schoolId: highSchool.id,
      classId: classSS1.id,
      campusId: campusHighNorth.id, // High School North Wing
      name: "Silver",
      code: "SS1-SILVER",
      capacity: 30,
      status: AcademicStatus.ACTIVE,
    },
  });
  console.log("    ✓ Arms: SS1 Gold (Main Campus), SS1 Silver (North Wing)");

  // 12. Student & Guardian Domain Seeds (Step 5A)
  // Demo Student 1: Emeka Okonkwo at High School Main Campus
  const student1 = await db.student.upsert({
    where: { schoolId_studentNumber: { schoolId: highSchool.id, studentNumber: "DHS/2026/0001" } },
    update: { currentCampusId: campusHighMain.id, status: StudentStatus.ACTIVE },
    create: {
      tenantId: tenant.id,
      schoolId: highSchool.id,
      currentCampusId: campusHighMain.id,
      studentNumber: "DHS/2026/0001",
      firstName: "Emeka",
      lastName: "Okonkwo",
      middleName: "Chidi",
      gender: Gender.MALE,
      dateOfBirth: new Date("2010-04-15"),
      admissionDate: new Date("2026-09-01"),
      nationality: "Nigerian",
      status: StudentStatus.ACTIVE,
    },
  });

  // Demo Student 2: Amina Yusuf at High School North Wing
  const student2 = await db.student.upsert({
    where: { schoolId_studentNumber: { schoolId: highSchool.id, studentNumber: "DHS/2026/0002" } },
    update: { currentCampusId: campusHighNorth.id, status: StudentStatus.ACTIVE },
    create: {
      tenantId: tenant.id,
      schoolId: highSchool.id,
      currentCampusId: campusHighNorth.id,
      studentNumber: "DHS/2026/0002",
      firstName: "Amina",
      lastName: "Yusuf",
      gender: Gender.FEMALE,
      dateOfBirth: new Date("2010-08-22"),
      admissionDate: new Date("2026-09-01"),
      nationality: "Nigerian",
      status: StudentStatus.ACTIVE,
    },
  });
  console.log("  ✓ Seeded Students:", student1.studentNumber, "(Main Campus),", student2.studentNumber, "(North Wing)");

  // Demo Guardian 1: Chief Ngozi Okonkwo
  let guardian1 = await db.guardian.findFirst({
    where: { tenantId: tenant.id, phone: "+2348030001111" }
  });
  if (!guardian1) {
    guardian1 = await db.guardian.create({
      data: {
        tenantId: tenant.id,
        firstName: "Chief Ngozi",
        lastName: "Okonkwo",
        email: "ngozi.okonkwo@family.test",
        phone: "+2348030001111",
        address: "14 Victoria Island, Lagos",
        occupation: "Civil Engineer",
      }
    });
  }

  // Demo Guardian 2: Alhaji Bello Yusuf
  let guardian2 = await db.guardian.findFirst({
    where: { tenantId: tenant.id, phone: "+2348030002222" }
  });
  if (!guardian2) {
    guardian2 = await db.guardian.create({
      data: {
        tenantId: tenant.id,
        firstName: "Alhaji Bello",
        lastName: "Yusuf",
        email: "bello.yusuf@family.test",
        phone: "+2348030002222",
        address: "8 Maitama District, Abuja",
        occupation: "Chartered Accountant",
      }
    });
  }
  console.log("  ✓ Seeded Guardians:", guardian1.firstName, guardian1.lastName, ",", guardian2.firstName, guardian2.lastName);

  // Link Primary Guardians
  await db.studentGuardian.upsert({
    where: { studentId_guardianId: { studentId: student1.id, guardianId: guardian1.id } },
    update: { isPrimary: true, isEmergencyContact: true },
    create: {
      tenantId: tenant.id,
      studentId: student1.id,
      guardianId: guardian1.id,
      relationship: GuardianRelationship.FATHER,
      isPrimary: true,
      isEmergencyContact: true,
    },
  });

  await db.studentGuardian.upsert({
    where: { studentId_guardianId: { studentId: student2.id, guardianId: guardian2.id } },
    update: { isPrimary: true, isEmergencyContact: true },
    create: {
      tenantId: tenant.id,
      studentId: student2.id,
      guardianId: guardian2.id,
      relationship: GuardianRelationship.FATHER,
      isPrimary: true,
      isEmergencyContact: true,
    },
  });
  console.log("    ✓ Linked Primary Guardians for Emeka Okonkwo and Amina Yusuf");

  // Sync SchoolSequence for 2026
  await db.schoolSequence.upsert({
    where: { schoolId_prefix_year: { schoolId: highSchool.id, prefix: "STUDENT", year: 2026 } },
    update: { currentValue: 2 },
    create: {
      tenantId: tenant.id,
      schoolId: highSchool.id,
      prefix: "STUDENT",
      year: 2026,
      currentValue: 2,
    },
  });
  console.log("    ✓ Synced SchoolSequence for DHS 2026 (currentValue: 2)");

  console.log("\n=== SEED COMPLETE ===");
  process.exit(0);
}

seed().catch(err => {
  console.error("Seed error:", err);
  process.exit(1);
});
