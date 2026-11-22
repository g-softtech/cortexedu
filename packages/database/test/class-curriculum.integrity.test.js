/**
 * SchoolOS Class Curriculum & Subject Offerings Storage Engine Integrity Test Suite (Step 5D.3)
 * Targets dedicated disposable test database: schoolos_v2_test
 */

const assert = require('assert');
const {
  OfferingType,
  OfferingStatus,
  SubjectGroupStatus,
  SubjectStatus,
  AcademicStatus,
  SchoolStatus,
  TenantStatus,
} = require('../dist/index.js');
const { createIsolatedTestClient, createTestMaintenanceClient, verifyLiveTargetConnection } = require('./test-helper.js');

const { prisma, targetDb } = createIsolatedTestClient('schoolos_v2_test');
const { maintPrisma } = createTestMaintenanceClient('schoolos_v2_test');

let passed = 0;
let total = 0;

async function test(name, fn) {
  total++;
  try {
    await fn();
    console.log(`  ✓ [${total}] ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ✗ [${total}] ${name}`);
    console.error('    Error:', err.message);
    throw err;
  }
}

async function runClassCurriculumIntegrityTests() {
  await verifyLiveTargetConnection(prisma, 'schoolos_v2_test');
  console.log(`Starting SchoolOS Class Curriculum Integrity Tests on verified target: ${targetDb}...\n`);

  const tracked = {
    tenantIds: [],
    schoolIds: [],
    campusIds: [],
    academicYearIds: [],
    classIds: [],
    classArmIds: [],
    subjectIds: [],
    subjectGroupIds: [],
    offeringIds: [],
  };

  try {
    // -------------------------------------------------------------
    // Setup Core Fixtures
    // -------------------------------------------------------------
    const timestamp = Date.now();
    const tenant = await prisma.tenant.create({
      data: {
        name: `Curriculum Test Tenant ${timestamp}`,
        slug: `test-curr-tenant-${timestamp}`,
        status: TenantStatus.ACTIVE,
      },
    });
    tracked.tenantIds.push(tenant.id);

    const school = await prisma.school.create({
      data: {
        tenantId: tenant.id,
        name: 'Curriculum Test School',
        code: `CURR-SCH-${timestamp}`,
        status: SchoolStatus.ACTIVE,
      },
    });
    tracked.schoolIds.push(school.id);

    const campus = await prisma.campus.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: 'Curriculum Main Campus',
        code: `CAMP-${timestamp}`,
        status: SchoolStatus.ACTIVE,
      },
    });
    tracked.campusIds.push(campus.id);

    const academicYear = await prisma.academicYear.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `2026/2027 Curriculum Session ${timestamp}`,
        code: `AY-CURR-${timestamp}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2027-07-31'),
        isCurrent: true,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.academicYearIds.push(academicYear.id);

    const testClass = await prisma.class.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `SS1 Curriculum Class ${timestamp}`,
        code: `SS1-CURR-${timestamp}`,
        displayOrder: 1,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classIds.push(testClass.id);

    const armA = await prisma.classArm.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        classId: testClass.id,
        campusId: campus.id,
        name: 'Arm A',
        code: `A-${timestamp}`,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classArmIds.push(armA.id);

    const armB = await prisma.classArm.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        classId: testClass.id,
        campusId: campus.id,
        name: 'Arm B',
        code: `B-${timestamp}`,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classArmIds.push(armB.id);

    const subjectMath = await prisma.subject.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `Mathematics ${timestamp}`,
        normalizedName: `MATHEMATICS ${timestamp}`.toUpperCase(),
        code: `MTH-${timestamp}`,
        normalizedCode: `MTH-${timestamp}`.toUpperCase(),
        status: SubjectStatus.ACTIVE,
      },
    });
    tracked.subjectIds.push(subjectMath.id);

    const subjectPhysics = await prisma.subject.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `Physics ${timestamp}`,
        normalizedName: `PHYSICS ${timestamp}`.toUpperCase(),
        code: `PHY-${timestamp}`,
        normalizedCode: `PHY-${timestamp}`.toUpperCase(),
        status: SubjectStatus.ACTIVE,
      },
    });
    tracked.subjectIds.push(subjectPhysics.id);

    // -------------------------------------------------------------
    // Test Group 1: SubjectGroup Storage & Scoped Constraints
    // -------------------------------------------------------------
    console.log('--- Test Group 1: SubjectGroup Constraints & Lifecycle ---');

    let groupSciences;
    await test('SubjectGroup Creation & Scoped Unique Key Enforcement', async () => {
      groupSciences = await prisma.subjectGroup.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          name: 'Sciences Track',
          normalizedName: 'SCIENCES TRACK',
          code: `SCI-${timestamp}`,
          normalizedCode: `SCI-${timestamp}`.toUpperCase(),
          status: SubjectGroupStatus.ACTIVE,
        },
      });
      tracked.subjectGroupIds.push(groupSciences.id);
      assert.ok(groupSciences.id);
      assert.strictEqual(groupSciences.status, 'ACTIVE');

      // Attempt duplicate normalizedName
      let dupNameErr = null;
      try {
        await prisma.subjectGroup.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            name: 'Sciences Track Dup',
            normalizedName: 'SCIENCES TRACK',
            code: `DIFF-${timestamp}`,
            normalizedCode: `DIFF-${timestamp}`.toUpperCase(),
          },
        });
      } catch (e) {
        dupNameErr = e;
      }
      assert.ok(dupNameErr, 'Expected unique constraint error for duplicate normalizedName');

      // Attempt duplicate normalizedCode
      let dupCodeErr = null;
      try {
        await prisma.subjectGroup.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            name: 'Different Name Track',
            normalizedName: 'DIFFERENT NAME TRACK',
            code: `SCI-${timestamp}`,
            normalizedCode: `SCI-${timestamp}`.toUpperCase(),
          },
        });
      } catch (e) {
        dupCodeErr = e;
      }
      assert.ok(dupCodeErr, 'Expected unique constraint error for duplicate normalizedCode');
    });

    await test('SubjectGroup Soft Archival and Historical Retention', async () => {
      const groupArts = await prisma.subjectGroup.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          name: 'Arts Track',
          normalizedName: 'ARTS TRACK',
          code: `ART-${timestamp}`,
          normalizedCode: `ART-${timestamp}`.toUpperCase(),
          status: SubjectGroupStatus.ACTIVE,
        },
      });
      tracked.subjectGroupIds.push(groupArts.id);

      const archived = await prisma.subjectGroup.update({
        where: { id: groupArts.id },
        data: { status: SubjectGroupStatus.ARCHIVED },
      });
      assert.strictEqual(archived.status, 'ARCHIVED');
    });

    // -------------------------------------------------------------
    // Test Group 2: Composite Foreign Key Containment & MATCH SIMPLE
    // -------------------------------------------------------------
    console.log('\n--- Test Group 2: Composite Containment & Relational Integrity ---');

    await test('Composite ClassArm Unique Key exists and validates arm-to-class containment', async () => {
      // 1. Create valid arm-specific offering
      const armOffering = await prisma.classSubjectOffering.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: academicYear.id,
          classId: testClass.id,
          classArmId: armA.id,
          subjectId: subjectMath.id,
          subjectGroupId: groupSciences.id,
          offeringType: OfferingType.COMPULSORY,
          periodsPerWeek: 5,
          status: OfferingStatus.ACTIVE,
        },
      });
      tracked.offeringIds.push(armOffering.id);
      assert.ok(armOffering.id);
      assert.strictEqual(armOffering.periodsPerWeek, 5);

      // 2. Create another class in same school
      const foreignClass = await prisma.class.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          name: `Foreign Class ${timestamp}`,
          code: `FC-${timestamp}`,
          displayOrder: 2,
          status: AcademicStatus.ACTIVE,
        },
      });
      tracked.classIds.push(foreignClass.id);

      // Attempt to link foreignClass with armA (which belongs to testClass)
      // Database engine composite foreign key must reject this at the PostgreSQL level!
      let fkViolation = null;
      try {
        await prisma.classSubjectOffering.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            academicYearId: academicYear.id,
            classId: foreignClass.id, // Mismatched classId!
            classArmId: armA.id,     // Arm belongs to testClass!
            subjectId: subjectMath.id,
            periodsPerWeek: 4,
            status: OfferingStatus.ACTIVE,
          },
        });
      } catch (e) {
        fkViolation = e;
      }
      assert.ok(fkViolation, 'PostgreSQL engine MUST reject cross-class arm linkage via composite foreign key');
    });

    await test('MATCH SIMPLE Nullable Composite Semantics: Class-Wide offering with classArmId = null succeeds', async () => {
      // Create class-wide offering for Physics (different subject to avoid conflict with Math armA)
      const cwOffering = await prisma.classSubjectOffering.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: academicYear.id,
          classId: testClass.id,
          classArmId: null, // Class-wide!
          subjectId: subjectPhysics.id,
          subjectGroupId: groupSciences.id,
          offeringType: OfferingType.COMPULSORY,
          periodsPerWeek: 4,
          status: OfferingStatus.ACTIVE,
        },
      });
      tracked.offeringIds.push(cwOffering.id);
      assert.ok(cwOffering.id);
      assert.strictEqual(cwOffering.classArmId, null);
    });

    // -------------------------------------------------------------
    // Test Group 3: Storage Engine Partial Unique Indexes
    // -------------------------------------------------------------
    console.log('\n--- Test Group 3: Partial Unique Index Invariant Backstops ---');

    await test('Partial Unique Index: Rejects duplicate active offering for same Arm and Subject', async () => {
      let armDupErr = null;
      try {
        await prisma.classSubjectOffering.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            academicYearId: academicYear.id,
            classId: testClass.id,
            classArmId: armA.id,
            subjectId: subjectMath.id, // Duplicate active offering on Arm A!
            periodsPerWeek: 3,
            status: OfferingStatus.ACTIVE,
          },
        });
      } catch (e) {
        armDupErr = e;
      }
      assert.ok(armDupErr, 'PostgreSQL partial unique index idx_active_arm_subject_offering must reject duplicate');
    });

    await test('Partial Unique Index: Rejects duplicate active class-wide offering for same Class and Subject', async () => {
      let cwDupErr = null;
      try {
        await prisma.classSubjectOffering.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            academicYearId: academicYear.id,
            classId: testClass.id,
            classArmId: null,
            subjectId: subjectPhysics.id, // Duplicate active class-wide offering!
            periodsPerWeek: 4,
            status: OfferingStatus.ACTIVE,
          },
        });
      } catch (e) {
        cwDupErr = e;
      }
      assert.ok(cwDupErr, 'PostgreSQL partial unique index idx_active_class_wide_subject_offering must reject duplicate');
    });

    await test('Historical Preservation: Deactivating an offering permits creating a replacement active offering', async () => {
      // Create a temporary offering on Arm B for Math
      const tempOffering = await prisma.classSubjectOffering.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: academicYear.id,
          classId: testClass.id,
          classArmId: armB.id,
          subjectId: subjectMath.id,
          periodsPerWeek: 5,
          status: OfferingStatus.ACTIVE,
        },
      });
      tracked.offeringIds.push(tempOffering.id);

      // Deactivate it
      await prisma.classSubjectOffering.update({
        where: { id: tempOffering.id },
        data: { status: OfferingStatus.INACTIVE },
      });

      // Now create a replacement active offering on Arm B for Math - should SUCCEED because old one is INACTIVE
      const replacement = await prisma.classSubjectOffering.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: academicYear.id,
          classId: testClass.id,
          classArmId: armB.id,
          subjectId: subjectMath.id,
          periodsPerWeek: 6,
          status: OfferingStatus.ACTIVE,
        },
      });
      tracked.offeringIds.push(replacement.id);
      assert.ok(replacement.id);
      assert.strictEqual(replacement.periodsPerWeek, 6);
    });

    // -------------------------------------------------------------
    // Test Group 4: Referential Action Restrictions (onDelete: Restrict)
    // -------------------------------------------------------------
    console.log('\n--- Test Group 4: onDelete Restrict Integrity ---');

    await test('onDelete Restrict prevents dropping Subject when offerings reference it', async () => {
      // Use maintenance client to verify DB-level FK RESTRICT check
      const deleteClient = maintPrisma || prisma;
      let restrictErr = null;
      try {
        await deleteClient.subject.delete({ where: { id: subjectMath.id } });
      } catch (e) {
        restrictErr = e;
      }
      assert.ok(
        restrictErr && (restrictErr.code === 'P2003' || restrictErr.message.includes('foreign key') || restrictErr.message.includes('Foreign key')),
        'Expected onDelete Restrict foreign key violation when deleting referenced Subject'
      );
    });

    await test('onDelete Restrict prevents dropping SubjectGroup when offerings reference it', async () => {
      // Use maintenance client to verify DB-level FK RESTRICT check
      const deleteClient = maintPrisma || prisma;
      let restrictErr = null;
      try {
        await deleteClient.subjectGroup.delete({ where: { id: groupSciences.id } });
      } catch (e) {
        restrictErr = e;
      }
      assert.ok(
        restrictErr && (restrictErr.code === 'P2003' || restrictErr.message.includes('foreign key') || restrictErr.message.includes('Foreign key')),
        'Expected onDelete Restrict foreign key violation when deleting referenced SubjectGroup'
      );
    });

    console.log(`\nAll ${passed}/${total} Class Curriculum Integrity Tests PASSED cleanly!`);

  } finally {
    // Teardown tracked fixtures in reverse order using maintenance client for privileged cleanup
    try {
      const cleanupClient = maintPrisma || prisma;
      if (tracked.offeringIds.length > 0) {
        await cleanupClient.classSubjectOffering.deleteMany({ where: { id: { in: tracked.offeringIds } } });
      }
      if (tracked.subjectGroupIds.length > 0) {
        await cleanupClient.subjectGroup.deleteMany({ where: { id: { in: tracked.subjectGroupIds } } });
      }
      if (tracked.subjectIds.length > 0) {
        await cleanupClient.subject.deleteMany({ where: { id: { in: tracked.subjectIds } } });
      }
      if (tracked.classArmIds.length > 0) {
        await cleanupClient.classArm.deleteMany({ where: { id: { in: tracked.classArmIds } } });
      }
      if (tracked.classIds.length > 0) {
        await cleanupClient.class.deleteMany({ where: { id: { in: tracked.classIds } } });
      }
      if (tracked.academicYearIds.length > 0) {
        await cleanupClient.academicYear.deleteMany({ where: { id: { in: tracked.academicYearIds } } });
      }
      if (tracked.campusIds.length > 0) {
        await cleanupClient.campus.deleteMany({ where: { id: { in: tracked.campusIds } } });
      }
      if (tracked.schoolIds.length > 0) {
        await cleanupClient.school.deleteMany({ where: { id: { in: tracked.schoolIds } } });
      }
      if (tracked.tenantIds.length > 0) {
        await cleanupClient.tenant.deleteMany({ where: { id: { in: tracked.tenantIds } } });
      }
    } catch (teardownErr) {
      console.error('Teardown cleanup error:', teardownErr.message);
    } finally {
      if (maintPrisma) {
        await maintPrisma.$disconnect();
      }
      await prisma.$disconnect();
    }
  }
}

runClassCurriculumIntegrityTests().catch((err) => {
  console.error('FATAL TEST RUN ERROR:', err);
  process.exit(1);
});
