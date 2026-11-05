/**
 * SchoolOS v2 — Priority 2 Acceptance Reconciliation Fixture Seed Script
 * 
 * Reconciles:
 * 1. TC-BRW-B3: Multi-role approval boundary (Dual-role Principal + School Admin vs Principal-only)
 * 2. TC-BRW-F1: School-specific administrative queue scoping across multiple schools (School A1 vs School A2)
 * 
 * Target: schoolos_v2_disposable_recon ONLY.
 * Hard abort if run against any other database.
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const {
  PrismaClient,
  Prisma,
  CBTExamStatus,
  CBTQuestionType,
  AcademicStatus,
  SchoolStatus,
  TenantStatus,
  Gender,
  PlatformRole,
  StaffStatus,
  AssignmentRole,
  AssignmentStatus,
} = require("../apps/api/node_modules/@schoolos/database");
const argon2 = require("../apps/api/node_modules/argon2");

const TARGET_DB = "schoolos_v2_disposable_recon";
const prisma = new PrismaClient({
  datasources: {
    db: {
      url: `postgresql://schoolos:schoolos_password@localhost:5432/${TARGET_DB}`,
    },
  },
});

async function main() {
  console.log(`=== SEEDING PRIORITY 2 RECONCILIATION FIXTURES ON '${TARGET_DB}' ===\n`);

  // 1. Mandatory safety check: Verify database identity
  const [dbIdentity] = await prisma.$queryRaw`SELECT current_database() as db;`;
  console.log(`[SAFETY CHECK] Connected to database: '${dbIdentity.db}'`);
  if (dbIdentity.db !== TARGET_DB) {
    throw new Error(
      `CRITICAL ABORT: Script attempted to run against '${dbIdentity.db}'! Expected '${TARGET_DB}'. Execution cancelled.`
    );
  }

  const ids = {
    tenantId: crypto.randomUUID(),
    schoolA1Id: crypto.randomUUID(),
    campusA1Id: crypto.randomUUID(),
    schoolA2Id: crypto.randomUUID(),
    campusA2Id: crypto.randomUUID(),

    schoolAdminRoleId: crypto.randomUUID(),
    principalRoleId: crypto.randomUUID(),
    teacherRoleId: crypto.randomUUID(),

    // Dual-role user (holds both PRINCIPAL and SCHOOL_ADMIN)
    dualPrincipalAdminUserId: crypto.randomUUID(),
    dualPrincipalAdminStaffId: crypto.randomUUID(),

    // Principal-only user (holds PRINCIPAL only)
    principalAloneUserId: crypto.randomUUID(),
    principalAloneStaffId: crypto.randomUUID(),

    // School Admin A1 (scoped to School A1 only)
    adminA1UserId: crypto.randomUUID(),
    adminA1StaffId: crypto.randomUUID(),

    // Teacher A1 (School A1)
    teacherA1UserId: crypto.randomUUID(),
    teacherA1StaffId: crypto.randomUUID(),
    teacherA1AssignmentId: crypto.randomUUID(),

    // Teacher A2 (School A2)
    teacherA2UserId: crypto.randomUUID(),
    teacherA2StaffId: crypto.randomUUID(),
    teacherA2AssignmentId: crypto.randomUUID(),

    // Academic A1
    academicYearA1Id: crypto.randomUUID(),
    termA1Id: crypto.randomUUID(),
    classA1Id: crypto.randomUUID(),
    armA1Id: crypto.randomUUID(),
    subjectA1Id: crypto.randomUUID(),

    // Academic A2
    academicYearA2Id: crypto.randomUUID(),
    termA2Id: crypto.randomUUID(),
    classA2Id: crypto.randomUUID(),
    armA2Id: crypto.randomUUID(),
    subjectA2Id: crypto.randomUUID(),

    // Pending exams
    examA1PendingId: crypto.randomUUID(), // In School A1
    examA2PendingId: crypto.randomUUID(), // In School A2
  };

  const passwordHash = await argon2.hash("Password123!");

  // 2. Tenant and Two Distinct Schools (School A1 and School A2)
  console.log("Creating Tenant, School A1, and School A2...");
  const tenant = await prisma.tenant.create({
    data: {
      id: ids.tenantId,
      name: "Reconciliation Tenant",
      slug: "recon-tenant",
      status: TenantStatus.ACTIVE,
    },
  });

  const schoolA1 = await prisma.school.create({
    data: {
      id: ids.schoolA1Id,
      tenantId: tenant.id,
      name: "Reconciliation Academy Alpha",
      code: "SCH_RECON_A1",
      status: SchoolStatus.ACTIVE,
    },
  });

  const campusA1 = await prisma.campus.create({
    data: {
      id: ids.campusA1Id,
      tenantId: tenant.id,
      schoolId: schoolA1.id,
      name: "Alpha Main Campus",
      code: "CMP_RECON_A1",
    },
  });

  const schoolA2 = await prisma.school.create({
    data: {
      id: ids.schoolA2Id,
      tenantId: tenant.id,
      name: "Reconciliation Academy Beta",
      code: "SCH_RECON_A2",
      status: SchoolStatus.ACTIVE,
    },
  });

  const campusA2 = await prisma.campus.create({
    data: {
      id: ids.campusA2Id,
      tenantId: tenant.id,
      schoolId: schoolA2.id,
      name: "Beta Main Campus",
      code: "CMP_RECON_A2",
    },
  });

  // 3. Roles
  console.log("Creating Roles...");
  const adminRole = await prisma.role.create({
    data: {
      id: ids.schoolAdminRoleId,
      tenantId: tenant.id,
      name: "School Administrator",
      code: "SCHOOL_ADMIN",
    },
  });

  const principalRole = await prisma.role.create({
    data: {
      id: ids.principalRoleId,
      tenantId: tenant.id,
      name: "School Principal",
      code: "PRINCIPAL",
    },
  });

  const teacherRole = await prisma.role.create({
    data: {
      id: ids.teacherRoleId,
      tenantId: tenant.id,
      name: "Subject Teacher",
      code: "TEACHER",
    },
  });

  // 4. Academic Structure for School A1 and School A2
  console.log("Creating Academic Structures...");
  const yearA1 = await prisma.academicYear.create({
    data: {
      id: ids.academicYearA1Id,
      tenantId: tenant.id,
      schoolId: schoolA1.id,
      name: "2026/2027 Session Alpha",
      code: "AY26_A1",
      startDate: new Date("2026-09-01"),
      endDate: new Date("2027-07-31"),
      status: AcademicStatus.ACTIVE,
    },
  });

  const termA1 = await prisma.academicTerm.create({
    data: {
      id: ids.termA1Id,
      tenantId: tenant.id,
      schoolId: schoolA1.id,
      academicYearId: yearA1.id,
      name: "First Term Alpha",
      code: "T1_A1",
      startDate: new Date("2026-09-01"),
      endDate: new Date("2026-12-15"),
      status: AcademicStatus.ACTIVE,
    },
  });

  const classA1 = await prisma.class.create({
    data: {
      id: ids.classA1Id,
      tenantId: tenant.id,
      schoolId: schoolA1.id,
      name: "SS 1 Alpha",
      code: "SS1_A1",
    },
  });

  const armA1 = await prisma.classArm.create({
    data: {
      id: ids.armA1Id,
      tenantId: tenant.id,
      schoolId: schoolA1.id,
      classId: classA1.id,
      campusId: campusA1.id,
      name: "Gold Arm Alpha",
      code: "GLD_A1",
    },
  });

  const subjectA1 = await prisma.subject.create({
    data: {
      id: ids.subjectA1Id,
      tenantId: tenant.id,
      schoolId: schoolA1.id,
      name: "Physics Alpha",
      normalizedName: "physics alpha",
      code: "PHY_A1",
      normalizedCode: "phy_a1",
    },
  });

  // School A2
  const yearA2 = await prisma.academicYear.create({
    data: {
      id: ids.academicYearA2Id,
      tenantId: tenant.id,
      schoolId: schoolA2.id,
      name: "2026/2027 Session Beta",
      code: "AY26_A2",
      startDate: new Date("2026-09-01"),
      endDate: new Date("2027-07-31"),
      status: AcademicStatus.ACTIVE,
    },
  });

  const termA2 = await prisma.academicTerm.create({
    data: {
      id: ids.termA2Id,
      tenantId: tenant.id,
      schoolId: schoolA2.id,
      academicYearId: yearA2.id,
      name: "First Term Beta",
      code: "T1_A2",
      startDate: new Date("2026-09-01"),
      endDate: new Date("2026-12-15"),
      status: AcademicStatus.ACTIVE,
    },
  });

  const classA2 = await prisma.class.create({
    data: {
      id: ids.classA2Id,
      tenantId: tenant.id,
      schoolId: schoolA2.id,
      name: "SS 1 Beta",
      code: "SS1_A2",
    },
  });

  const armA2 = await prisma.classArm.create({
    data: {
      id: ids.armA2Id,
      tenantId: tenant.id,
      schoolId: schoolA2.id,
      classId: classA2.id,
      campusId: campusA2.id,
      name: "Silver Arm Beta",
      code: "SLV_A2",
    },
  });

  const subjectA2 = await prisma.subject.create({
    data: {
      id: ids.subjectA2Id,
      tenantId: tenant.id,
      schoolId: schoolA2.id,
      name: "Chemistry Beta",
      normalizedName: "chemistry beta",
      code: "CHM_A2",
      normalizedCode: "chm_a2",
    },
  });

  // 5. Users and Profiles
  console.log("Creating Users and Staff Profiles...");

  // User 1: Dual-role Principal + School Admin (for TC-BRW-B3 reconciliation)
  const dualUser = await prisma.user.create({
    data: {
      id: ids.dualPrincipalAdminUserId,
      email: "principal.admin@schoolos.test",
      passwordHash,
      firstName: "Penelope",
      lastName: "DualPrincipalAdmin",
      platformRole: PlatformRole.USER,
      tenantMemberships: {
        create: {
          tenantId: tenant.id,
          status: "ACTIVE",
          roleAssignments: {
            create: [
              { roleId: principalRole.id },
              { roleId: adminRole.id }, // Holds BOTH roles
            ],
          },
        },
      },
      schoolAccess: {
        create: {
          tenantId: tenant.id,
          schoolId: schoolA1.id,
          campusId: null, // school-wide
          status: "ACTIVE",
        },
      },
    },
  });

  await prisma.staffProfile.create({
    data: {
      id: ids.dualPrincipalAdminStaffId,
      tenantId: tenant.id,
      schoolId: schoolA1.id,
      primaryCampusId: campusA1.id,
      userId: dualUser.id,
      staffNumber: "STF-DUAL-PRIN-ADM",
      status: StaffStatus.ACTIVE,
      firstName: "Penelope",
      lastName: "DualPrincipalAdmin",
      gender: Gender.FEMALE,
      dateOfBirth: new Date("1978-07-22"),
    },
  });

  // User 2: Principal-only user (holds PRINCIPAL alone)
  const principalAloneUser = await prisma.user.create({
    data: {
      id: ids.principalAloneUserId,
      email: "principal.alone@schoolos.test",
      passwordHash,
      firstName: "Peter",
      lastName: "PrincipalAlone",
      platformRole: PlatformRole.USER,
      tenantMemberships: {
        create: {
          tenantId: tenant.id,
          status: "ACTIVE",
          roleAssignments: { create: { roleId: principalRole.id } },
        },
      },
      schoolAccess: {
        create: {
          tenantId: tenant.id,
          schoolId: schoolA1.id,
          campusId: null, // school-wide
          status: "ACTIVE",
        },
      },
    },
  });

  await prisma.staffProfile.create({
    data: {
      id: ids.principalAloneStaffId,
      tenantId: tenant.id,
      schoolId: schoolA1.id,
      primaryCampusId: campusA1.id,
      userId: principalAloneUser.id,
      staffNumber: "STF-PRIN-ALONE",
      status: StaffStatus.ACTIVE,
      firstName: "Peter",
      lastName: "PrincipalAlone",
      gender: Gender.MALE,
      dateOfBirth: new Date("1975-04-10"),
    },
  });

  // User 3: School Admin A1 (strictly scoped to School A1, NO access to School A2)
  const adminA1User = await prisma.user.create({
    data: {
      id: ids.adminA1UserId,
      email: "admin.a1@schoolos.test",
      passwordHash,
      firstName: "Sarah",
      lastName: "AdminA1",
      platformRole: PlatformRole.USER,
      tenantMemberships: {
        create: {
          tenantId: tenant.id,
          status: "ACTIVE",
          roleAssignments: { create: { roleId: adminRole.id } },
        },
      },
      schoolAccess: {
        create: {
          tenantId: tenant.id,
          schoolId: schoolA1.id, // Strictly School A1
          campusId: null, // school-wide in A1
          status: "ACTIVE",
        },
      },
    },
  });

  await prisma.staffProfile.create({
    data: {
      id: ids.adminA1StaffId,
      tenantId: tenant.id,
      schoolId: schoolA1.id,
      primaryCampusId: campusA1.id,
      userId: adminA1User.id,
      staffNumber: "STF-ADM-A1",
      status: StaffStatus.ACTIVE,
      firstName: "Sarah",
      lastName: "AdminA1",
      gender: Gender.FEMALE,
      dateOfBirth: new Date("1982-11-14"),
    },
  });

  // User 4: Teacher A1 (School A1)
  const teacherA1User = await prisma.user.create({
    data: {
      id: ids.teacherA1UserId,
      email: "teacher.a1@schoolos.test",
      passwordHash,
      firstName: "Albert",
      lastName: "TeacherA1",
      platformRole: PlatformRole.USER,
      tenantMemberships: {
        create: {
          tenantId: tenant.id,
          status: "ACTIVE",
          roleAssignments: { create: { roleId: teacherRole.id } },
        },
      },
      schoolAccess: {
        create: {
          tenantId: tenant.id,
          schoolId: schoolA1.id,
          campusId: campusA1.id,
          status: "ACTIVE",
        },
      },
    },
  });

  const teacherA1Staff = await prisma.staffProfile.create({
    data: {
      id: ids.teacherA1StaffId,
      tenantId: tenant.id,
      schoolId: schoolA1.id,
      primaryCampusId: campusA1.id,
      userId: teacherA1User.id,
      staffNumber: "STF-TCH-A1",
      status: StaffStatus.ACTIVE,
      firstName: "Albert",
      lastName: "TeacherA1",
      gender: Gender.MALE,
      dateOfBirth: new Date("1985-05-15"),
    },
  });

  await prisma.teacherSubjectAssignment.create({
    data: {
      id: ids.teacherA1AssignmentId,
      tenantId: tenant.id,
      schoolId: schoolA1.id,
      staffProfileId: teacherA1Staff.id,
      academicYearId: yearA1.id,
      subjectId: subjectA1.id,
      classId: classA1.id,
      classArmId: armA1.id,
      role: AssignmentRole.PRIMARY,
      status: AssignmentStatus.ACTIVE,
    },
  });

  // User 5: Teacher A2 (School A2)
  const teacherA2User = await prisma.user.create({
    data: {
      id: ids.teacherA2UserId,
      email: "teacher.a2@schoolos.test",
      passwordHash,
      firstName: "Barnaby",
      lastName: "TeacherA2",
      platformRole: PlatformRole.USER,
      tenantMemberships: {
        create: {
          tenantId: tenant.id,
          status: "ACTIVE",
          roleAssignments: { create: { roleId: teacherRole.id } },
        },
      },
      schoolAccess: {
        create: {
          tenantId: tenant.id,
          schoolId: schoolA2.id,
          campusId: campusA2.id,
          status: "ACTIVE",
        },
      },
    },
  });

  const teacherA2Staff = await prisma.staffProfile.create({
    data: {
      id: ids.teacherA2StaffId,
      tenantId: tenant.id,
      schoolId: schoolA2.id,
      primaryCampusId: campusA2.id,
      userId: teacherA2User.id,
      staffNumber: "STF-TCH-A2",
      status: StaffStatus.ACTIVE,
      firstName: "Barnaby",
      lastName: "TeacherA2",
      gender: Gender.MALE,
      dateOfBirth: new Date("1987-03-12"),
    },
  });

  await prisma.teacherSubjectAssignment.create({
    data: {
      id: ids.teacherA2AssignmentId,
      tenantId: tenant.id,
      schoolId: schoolA2.id,
      staffProfileId: teacherA2Staff.id,
      academicYearId: yearA2.id,
      subjectId: subjectA2.id,
      classId: classA2.id,
      classArmId: armA2.id,
      role: AssignmentRole.PRIMARY,
      status: AssignmentStatus.ACTIVE,
    },
  });

  // 6. Examinations in Separate Schools
  console.log("Creating Examinations in School A1 and School A2...");

  // Exam A1: In School A1 (Pending Approval)
  await prisma.cBTExam.create({
    data: {
      id: ids.examA1PendingId,
      tenantId: tenant.id,
      schoolId: schoolA1.id,
      academicYearId: yearA1.id,
      termId: termA1.id,
      classId: classA1.id,
      classArmId: armA1.id,
      subjectId: subjectA1.id,
      authorId: teacherA1Staff.id,
      title: "SS1 Physics Mid-Term (School A1 Pending)",
      instructions: "Official mid-term examination for School Alpha candidates.",
      durationMinutes: 45,
      totalMarks: new Prisma.Decimal("20.00"),
      passMarks: new Prisma.Decimal("10.00"),
      startDateTime: new Date(Date.now() + 86400000),
      endDateTime: new Date(Date.now() + 172800000),
      status: CBTExamStatus.PENDING_APPROVAL,
      submittedBy: teacherA1User.id,
      submittedAt: new Date(),
      version: 1,
      questions: {
        create: [
          {
            id: crypto.randomUUID(),
            questionType: CBTQuestionType.SINGLE_CHOICE,
            questionText: "What is the unit of power?",
            points: new Prisma.Decimal("20.00"),
            orderIndex: 0,
            options: {
              create: [
                { id: crypto.randomUUID(), content: "Watt", isCorrect: true, orderIndex: 0 },
                { id: crypto.randomUUID(), content: "Volt", isCorrect: false, orderIndex: 1 },
              ],
            },
          },
        ],
      },
    },
  });

  // Exam A2: In School A2 (Pending Approval)
  await prisma.cBTExam.create({
    data: {
      id: ids.examA2PendingId,
      tenantId: tenant.id,
      schoolId: schoolA2.id, // Strictly School A2
      academicYearId: yearA2.id,
      termId: termA2.id,
      classId: classA2.id,
      classArmId: armA2.id,
      subjectId: subjectA2.id,
      authorId: teacherA2Staff.id,
      title: "SS1 Chemistry Mid-Term (School A2 Pending)",
      instructions: "Official mid-term examination for School Beta candidates.",
      durationMinutes: 45,
      totalMarks: new Prisma.Decimal("20.00"),
      passMarks: new Prisma.Decimal("10.00"),
      startDateTime: new Date(Date.now() + 86400000),
      endDateTime: new Date(Date.now() + 172800000),
      status: CBTExamStatus.PENDING_APPROVAL,
      submittedBy: teacherA2User.id,
      submittedAt: new Date(),
      version: 1,
      questions: {
        create: [
          {
            id: crypto.randomUUID(),
            questionType: CBTQuestionType.SINGLE_CHOICE,
            questionText: "What is the atomic number of Carbon?",
            points: new Prisma.Decimal("20.00"),
            orderIndex: 0,
            options: {
              create: [
                { id: crypto.randomUUID(), content: "6", isCorrect: true, orderIndex: 0 },
                { id: crypto.randomUUID(), content: "12", isCorrect: false, orderIndex: 1 },
              ],
            },
          },
        ],
      },
    },
  });

  // 7. Persist IDs
  fs.writeFileSync(
    path.join(__dirname, "reconciliation-fixture-ids.json"),
    JSON.stringify(ids, null, 2)
  );
  console.log(`\n✓ Fixture IDs written to scripts/reconciliation-fixture-ids.json`);
  console.log("=== RECONCILIATION FIXTURE PROVISIONING COMPLETED SUCCESSFULLY ===");
}

main()
  .catch((e) => {
    console.error("Reconciliation fixture provisioning error:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
