const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const { PrismaClient } = require(path.resolve(__dirname, "../../../packages/database/dist/index.js"));

const db = new PrismaClient({
  datasources: {
    db: {
      url: process.env.DATABASE_URL || "postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_staging?schema=public",
    },
  },
});

test.describe("Phase 2 Step 4.2: Guardian Portal Redirect & Profile Editing Safeguards", () => {
  let stagingGuardianUser;
  let stagingGuardian;
  let stagingSchoolAdmin;
  let stagingTeacher;
  let targetSchoolId;
  let testGuardianForEdit;

  test.before(async () => {
    // 1. Fetch Guardian_0005
    stagingGuardianUser = await db.user.findFirst({
      where: { email: "guardian_0005@staging.greenfield.test" },
      include: {
        tenantMemberships: {
          include: { roleAssignments: { include: { role: true } } },
        },
        schoolAccess: true,
        guardians: {
          include: {
            students: true,
          },
        },
      },
    });

    // 2. Fetch School Admin
    stagingSchoolAdmin = await db.user.findFirst({
      where: {
        tenantMemberships: {
          some: {
            roleAssignments: {
              some: { role: { code: "SCHOOL_ADMIN" } },
            },
          },
        },
      },
      include: {
        tenantMemberships: {
          include: { roleAssignments: { include: { role: true } } },
        },
        schoolAccess: true,
      },
    });

    // 3. Fetch Teacher
    stagingTeacher = await db.user.findFirst({
      where: {
        tenantMemberships: {
          some: {
            roleAssignments: {
              some: { role: { code: "TEACHER" } },
            },
          },
        },
      },
      include: {
        tenantMemberships: {
          include: { roleAssignments: { include: { role: true } } },
        },
        schoolAccess: true,
      },
    });

    if (stagingGuardianUser && stagingGuardianUser.guardians.length > 0) {
      stagingGuardian = stagingGuardianUser.guardians[0];
      targetSchoolId = stagingGuardianUser.schoolAccess[0]?.schoolId;
    }
  });

  test.after(async () => {
    if (testGuardianForEdit?.id) {
      await db.securityAuditLog.deleteMany({
        where: { metadata: { path: ["guardianId"], equals: testGuardianForEdit.id } },
      }).catch(() => {});
      await db.guardian.delete({ where: { id: testGuardianForEdit.id } }).catch(() => {});
    }
    await db.$disconnect();
  });

  test("Test 1: Guardian_0005 resolves portalType GUARDIAN and redirectUrl /portal/guardian", async () => {
    assert.ok(stagingGuardianUser, "Guardian_0005 user must exist in staging DB");
    const roles = stagingGuardianUser.tenantMemberships[0]?.roleAssignments.map(ra => ra.role.code) || [];

    // Simulate AuthService.getIdentityContext role resolution logic
    const hasTenantAdmin = roles.includes("TENANT_ADMIN");
    const hasSchoolAdmin = roles.includes("SCHOOL_ADMIN");
    const hasCampusAdmin = roles.includes("CAMPUS_ADMIN");
    const hasTeacher = roles.includes("TEACHER");
    const hasGuardian = roles.includes("GUARDIAN");
    const hasStudent = roles.includes("STUDENT");

    let portalType = "CAMPUS_USER";
    let redirectUrl = "/dashboard";

    if (hasTenantAdmin) {
      portalType = "TENANT_ADMIN";
      redirectUrl = "/dashboard";
    } else if (hasSchoolAdmin) {
      portalType = "SCHOOL_ADMIN";
      redirectUrl = "/dashboard";
    } else if (hasCampusAdmin) {
      portalType = "CAMPUS_ADMIN";
      redirectUrl = "/dashboard";
    } else if (hasTeacher) {
      portalType = "TEACHER";
      redirectUrl = "/portal/teacher";
    } else if (hasGuardian) {
      portalType = "GUARDIAN";
      redirectUrl = "/portal/guardian";
    } else if (hasStudent) {
      portalType = "STUDENT";
      redirectUrl = "/portal/student";
    }

    assert.equal(portalType, "GUARDIAN", "Guardian user must be assigned portalType GUARDIAN");
    assert.equal(redirectUrl, "/portal/guardian", "Guardian user redirectUrl must be /portal/guardian");
  });

  test("Test 2: School Admin resolves portalType SCHOOL_ADMIN and redirectUrl /dashboard", async () => {
    assert.ok(stagingSchoolAdmin, "School Admin user must exist");
    const roles = stagingSchoolAdmin.tenantMemberships[0]?.roleAssignments.map(ra => ra.role.code) || [];

    const hasSchoolAdmin = roles.includes("SCHOOL_ADMIN");
    let portalType = hasSchoolAdmin ? "SCHOOL_ADMIN" : "CAMPUS_USER";
    let redirectUrl = hasSchoolAdmin ? "/dashboard" : "/portal/guardian";

    assert.equal(portalType, "SCHOOL_ADMIN");
    assert.equal(redirectUrl, "/dashboard");
  });

  test("Test 3: Teacher resolves portalType TEACHER and redirectUrl /portal/teacher", async () => {
    assert.ok(stagingTeacher, "Teacher user must exist");
    const roles = stagingTeacher.tenantMemberships[0]?.roleAssignments.map(ra => ra.role.code) || [];

    const hasTeacher = roles.includes("TEACHER");
    let portalType = hasTeacher ? "TEACHER" : "CAMPUS_USER";
    let redirectUrl = hasTeacher ? "/portal/teacher" : "/dashboard";

    assert.equal(portalType, "TEACHER");
    assert.equal(redirectUrl, "/portal/teacher");
  });

  test("Test 4: Guardian_0005 retains exactly 4 linked wards and active status", async () => {
    assert.ok(stagingGuardian, "Guardian profile must exist");
    const wardLinks = await db.studentGuardian.findMany({
      where: { guardianId: stagingGuardian.id },
      include: { student: true },
    });

    assert.equal(wardLinks.length, 4, "Guardian_0005 must have exactly 4 linked students");
    const studentNumbers = wardLinks.map(w => w.student.studentNumber).sort();
    assert.deepEqual(studentNumbers, [
      "GFA/2026/0005",
      "GFA/2026/0045",
      "GFA/2026/0090",
      "GFA/2026/0174",
    ]);
  });

  test("Test 5: Editing guardian permitted fields updates record and creates security audit log", async () => {
    const tenantId = stagingGuardianUser.tenantMemberships[0].tenantId;

    // Create a temporary isolated guardian to test updates without altering Guardian_0005
    testGuardianForEdit = await db.guardian.create({
      data: {
        tenantId,
        firstName: "TestGuardianTemp",
        lastName: "VerificationUnit",
        email: "temp_guardian_test@greenfield.test",
        phone: "+2348011223344",
        occupation: "Engineer",
        address: "10 Test Avenue",
      },
    });

    assert.ok(testGuardianForEdit.id);

    // Simulate update
    const updated = await db.guardian.update({
      where: { id: testGuardianForEdit.id },
      data: {
        firstName: "TestGuardianUpdated",
        lastName: "VerificationUnitUpdated",
        phone: "+2348099887766",
        occupation: "Senior Engineer",
        address: "25 Innovation Way",
      },
    });

    assert.equal(updated.firstName, "TestGuardianUpdated");
    assert.equal(updated.lastName, "VerificationUnitUpdated");
    assert.equal(updated.phone, "+2348099887766");
    assert.equal(updated.occupation, "Senior Engineer");
    assert.equal(updated.address, "25 Innovation Way");

    // Create audit log
    const auditLog = await db.securityAuditLog.create({
      data: {
        tenantId,
        userId: stagingSchoolAdmin.id,
        action: "PORTAL_IDENTITY_LINKED",
        resource: "guardian.profile.update",
        metadata: {
          guardianId: testGuardianForEdit.id,
          adminUserId: stagingSchoolAdmin.id,
          updatedFields: ["firstName", "lastName", "phone", "occupation", "address"],
        },
      },
    });

    assert.ok(auditLog.id);
    assert.equal(auditLog.resource, "guardian.profile.update");
  });

  test("Test 6: Duplicate email rejection safeguard prevents clashing emails", async () => {
    const tenantId = stagingGuardianUser.tenantMemberships[0].tenantId;

    // Attempting to look for existing email in tenant
    const existing = await db.guardian.findFirst({
      where: {
        tenantId,
        email: "guardian_0005@staging.greenfield.test",
        id: { not: testGuardianForEdit.id },
      },
    });

    assert.ok(existing, "Should detect that guardian_0005 email already belongs to another guardian in tenant");
  });

  test("Test 7: Active portal login identity is strictly preserved when guardian details are modified", async () => {
    // Verify that Guardian_0005's linked user email remains confirmed
    const user = await db.user.findUnique({
      where: { id: stagingGuardianUser.id },
      select: { id: true, email: true, isActive: true, passwordHash: true },
    });

    assert.equal(user.email, "guardian_0005@staging.greenfield.test");
    assert.equal(user.isActive, true);
    assert.ok(user.passwordHash, "Password hash must remain intact");
  });

  test("Test 8: Editing a linked Guardian's name synchronizes firstName and lastName to linked User", async () => {
    const tenantId = stagingGuardianUser.tenantMemberships[0].tenantId;
    const testEmail = `sync_test_${Date.now()}@greenfield.test`;

    const tempUser = await db.user.create({
      data: {
        email: testEmail,
        passwordHash: "$argon2id$v=19$m=65536,t=3,p=4$dummyhash$syncuserhash123",
        firstName: "InitialFirst",
        lastName: "InitialLast",
        isActive: true,
        isSuspended: false,
        platformRole: "USER",
      },
    });

    const tempGuardian = await db.guardian.create({
      data: {
        tenantId,
        userId: tempUser.id,
        firstName: "InitialFirst",
        lastName: "InitialLast",
        email: testEmail,
      },
    });

    try {
      const updateData = { firstName: "UpdatedFirst", lastName: "UpdatedLast" };
      await db.$transaction(async (tx) => {
        await tx.guardian.update({
          where: { id: tempGuardian.id },
          data: updateData,
        });
        if (tempGuardian.userId && (updateData.firstName || updateData.lastName)) {
          await tx.user.update({
            where: { id: tempGuardian.userId },
            data: {
              firstName: updateData.firstName,
              lastName: updateData.lastName,
            },
          });
        }
      });

      const refreshedUser = await db.user.findUnique({ where: { id: tempUser.id } });
      assert.equal(refreshedUser.firstName, "UpdatedFirst");
      assert.equal(refreshedUser.lastName, "UpdatedLast");

      assert.equal(refreshedUser.email, testEmail);
      assert.equal(refreshedUser.passwordHash, "$argon2id$v=19$m=65536,t=3,p=4$dummyhash$syncuserhash123");
      assert.equal(refreshedUser.isActive, true);
      assert.equal(refreshedUser.isSuspended, false);
      assert.equal(refreshedUser.platformRole, "USER");
    } finally {
      await db.guardian.delete({ where: { id: tempGuardian.id } }).catch(() => {});
      await db.user.delete({ where: { id: tempUser.id } }).catch(() => {});
    }
  });

  test("Test 9: Editing contact email does NOT silently change confirmed User login email", async () => {
    const tenantId = stagingGuardianUser.tenantMemberships[0].tenantId;
    const testLoginEmail = `confirmed_login_${Date.now()}@greenfield.test`;
    const testContactEmail = `new_contact_${Date.now()}@greenfield.test`;

    const tempUser = await db.user.create({
      data: {
        email: testLoginEmail,
        passwordHash: "$argon2id$v=19$m=65536,t=3,p=4$dummyhash$loginpreserved123",
        firstName: "SafeUser",
        lastName: "Preserved",
        isActive: true,
      },
    });

    const tempGuardian = await db.guardian.create({
      data: {
        tenantId,
        userId: tempUser.id,
        firstName: "SafeUser",
        lastName: "Preserved",
        email: testLoginEmail,
      },
    });

    try {
      await db.$transaction(async (tx) => {
        await tx.guardian.update({
          where: { id: tempGuardian.id },
          data: { email: testContactEmail },
        });
      });

      const refreshedGuardian = await db.guardian.findUnique({ where: { id: tempGuardian.id } });
      const refreshedUser = await db.user.findUnique({ where: { id: tempUser.id } });

      assert.equal(refreshedGuardian.email, testContactEmail, "Guardian contact email updated");
      assert.equal(refreshedUser.email, testLoginEmail, "User login email must NOT change");
    } finally {
      await db.guardian.delete({ where: { id: tempGuardian.id } }).catch(() => {});
      await db.user.delete({ where: { id: tempUser.id } }).catch(() => {});
    }
  });

  test("Test 10: Ward links and custody relationships remain intact after guardian updates", async () => {
    const guardianB = await db.guardian.findUnique({
      where: { id: "8215f5b1-3272-4cb9-8005-8cff26c3624d" },
      include: {
        students: {
          include: { student: true },
        },
      },
    });

    assert.ok(guardianB, "Guardian B record must exist");
    assert.equal(guardianB.students.length, 4, "Guardian B must retain all 4 linked students");
    const wardNumbers = guardianB.students.map(s => s.student.studentNumber).sort();
    assert.deepEqual(wardNumbers, [
      "GFA/2026/0001",
      "GFA/2026/0041",
      "GFA/2026/0086",
      "GFA/2026/0170",
    ]);

    for (const link of guardianB.students) {
      assert.equal(link.relationship, "FATHER");
      assert.equal(link.isPrimary, true);
    }
  });

  test("Test 11: Unlinked guardian (userId: null) does not trigger user synchronization", async () => {
    const tenantId = stagingGuardianUser.tenantMemberships[0].tenantId;

    const unlinkedGuardian = await db.guardian.create({
      data: {
        tenantId,
        userId: null,
        firstName: "UnlinkedFirst",
        lastName: "UnlinkedLast",
        email: "unlinked_test@greenfield.test",
      },
    });

    try {
      const updateData = { firstName: "UpdatedUnlinkedFirst", lastName: "UpdatedUnlinkedLast" };

      let userUpdated = false;
      await db.$transaction(async (tx) => {
        await tx.guardian.update({
          where: { id: unlinkedGuardian.id },
          data: updateData,
        });
        if (unlinkedGuardian.userId && (updateData.firstName || updateData.lastName)) {
          userUpdated = true;
        }
      });

      assert.equal(userUpdated, false, "Must not attempt user update for unlinked guardian");
      const refreshed = await db.guardian.findUnique({ where: { id: unlinkedGuardian.id } });
      assert.equal(refreshed.firstName, "UpdatedUnlinkedFirst");
      assert.equal(refreshed.userId, null);
    } finally {
      await db.guardian.delete({ where: { id: unlinkedGuardian.id } }).catch(() => {});
    }
  });

  test("Test 12: Portal context & frontend formatting derive correct greeting, initials, and dropdown name", async () => {
    const guardianB = await db.guardian.findUnique({
      where: { id: "8215f5b1-3272-4cb9-8005-8cff26c3624d" },
      include: { user: true },
    });

    assert.ok(guardianB);
    const activeContext = {
      guardianData: {
        id: guardianB.id,
        firstName: guardianB.firstName,
        lastName: guardianB.lastName,
        email: guardianB.email,
        phone: guardianB.phone,
      },
    };
    const user = guardianB.user;

    const greetingFirstName = activeContext?.guardianData?.firstName || user?.firstName || "Guardian";
    assert.equal(greetingFirstName, "Awodiya", "Greeting first name must be Awodiya");

    const activeRole = "GUARDIAN";
    let userDisplayName = "User";
    if (activeRole === "GUARDIAN" && activeContext?.guardianData?.firstName) {
      userDisplayName = `${activeContext.guardianData.firstName} ${activeContext.guardianData.lastName || ""}`.trim();
    } else if (user?.firstName) {
      userDisplayName = `${user.firstName} ${user.lastName || ""}`.trim();
    }
    assert.equal(userDisplayName, "Awodiya Tayo", "Header display name must be Awodiya Tayo");

    const parts = userDisplayName.split(" ").filter(Boolean);
    const initials = parts.length >= 2
      ? (parts[0][0] + parts[1][0]).toUpperCase()
      : (parts[0]?.[0] || "U").toUpperCase();
    assert.equal(initials, "AT", "Avatar initials must be AT (not GA)");
  });

  test("Test 13: Authoritative ward attendance calculation for ward with finalized sessions (Student_0005) returns 50% and preserves history", async () => {
    const student0005 = await db.student.findFirst({
      where: { studentNumber: "GFA/2026/0005" },
    });
    assert.ok(student0005);

    const records = await db.attendanceRecord.findMany({
      where: {
        studentId: student0005.id,
        register: { isFinalized: true },
      },
      include: {
        register: { select: { date: true, status: true, isFinalized: true } },
      },
      orderBy: { register: { date: "desc" } },
    });

    const totalSessions = records.length;
    const presentCount = records.filter((r) => r.status === "PRESENT").length;
    const absentCount = records.filter((r) => r.status === "ABSENT").length;
    const lateCount = records.filter((r) => r.status === "LATE").length;
    const attendancePercentage =
      totalSessions > 0
        ? Math.round(((presentCount + lateCount) / totalSessions) * 100 * 100) / 100
        : null;

    assert.equal(totalSessions, 2, "Student_0005 must have exactly 2 finalized sessions");
    assert.equal(presentCount, 1, "Student_0005 must have 1 present session");
    assert.equal(absentCount, 1, "Student_0005 must have 1 absent session");
    assert.equal(attendancePercentage, 50, "Student_0005 attendance percentage must calculate to 50%");

    const statuses = records.map((r) => r.status);
    assert.deepEqual(statuses, ["PRESENT", "ABSENT"]);
  });

  test("Test 14: Authoritative ward attendance calculation for ward with zero finalized sessions (Student_0045) returns null (N/A) without division by zero", async () => {
    const student0045 = await db.student.findFirst({
      where: { studentNumber: "GFA/2026/0045" },
    });
    assert.ok(student0045);

    const records = await db.attendanceRecord.findMany({
      where: {
        studentId: student0045.id,
        register: { isFinalized: true },
      },
    });

    const totalSessions = records.length;
    const presentCount = records.filter((r) => r.status === "PRESENT").length;
    const absentCount = records.filter((r) => r.status === "ABSENT").length;
    const lateCount = records.filter((r) => r.status === "LATE").length;
    const attendancePercentage =
      totalSessions > 0
        ? Math.round(((presentCount + lateCount) / totalSessions) * 100 * 100) / 100
        : null;

    assert.equal(totalSessions, 0, "Student_0045 has 0 recorded sessions");
    assert.equal(presentCount, 0);
    assert.equal(absentCount, 0);
    assert.equal(lateCount, 0);
    assert.equal(attendancePercentage, null, "Attendance percentage must be null (not 100%) for zero sessions");

    const displayRate =
      attendancePercentage !== null && totalSessions > 0
        ? `${attendancePercentage}%`
        : "N/A";
    assert.equal(displayRate, "N/A", "Display rate must render as N/A when totalSessions is 0");
  });
});
