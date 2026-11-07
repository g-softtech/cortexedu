/**
 * SchoolOS v2 — Preparation of Test Environment for Combined Acceptance
 *
 * Populates `schoolos_v2_test` with a clean, coherent, deterministic academic
 * hierarchy ready for end-to-end acceptance testing across CBT and Manual examinations.
 *
 * Safety Invariants:
 * - Operates ONLY on `schoolos_v2_test`.
 * - Zero access to `schoolos_v2_dev`.
 * - Idempotent upserts / creates; zero destructive resets or table drops.
 * - Saves output manifest to `scripts/combined-acceptance-fixture-ids.json`.
 */

const fs = require('fs');
const path = require('path');
const argon2 = require('../apps/api/node_modules/argon2');
const {
  PrismaClient,
  Prisma,
  PlatformRole,
  StudentStatus,
  EnrollmentStatus,
  StaffStatus,
  Gender,
  AssignmentRole,
  ScoreProvenance,
  ResultStatus,
  WorkflowStatus,
  CBTExamStatus,
  CBTQuestionType,
  CBTPublishingPolicy,
} = require('../packages/database/node_modules/@prisma/client');

const TEST_DB_URL = 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test?schema=public';

const prisma = new PrismaClient({
  datasources: { db: { url: TEST_DB_URL } },
});

async function prepareEnvironment() {
  console.log('========================================================================');
  console.log('STARTING COMBINED E2E ACCEPTANCE ENVIRONMENT PREPARATION (schoolos_v2_test)');
  console.log('========================================================================\n');

  // 1. SAFETY CHECK
  const [dbIdentity] = await prisma.$queryRaw`SELECT current_database() as db;`;
  console.log(`[SAFETY CHECK] Live database verified: ${dbIdentity.db}`);
  if (dbIdentity.db !== 'schoolos_v2_test') {
    throw new Error(`CRITICAL ABORT: Connected to '${dbIdentity.db}'! Expected 'schoolos_v2_test'.`);
  }

  const commonPassword = 'Password123!';
  const passwordHash = await argon2.hash(commonPassword);

  // 2. TENANT & SCHOOL RESOLUTION
  let tenant = await prisma.tenant.findUnique({
    where: { slug: 'apex-schools' },
  });
  if (!tenant) {
    tenant = await prisma.tenant.create({
      data: {
        name: 'Apex Collegiate Network',
        slug: 'apex-schools',
      },
    });
  }
  console.log(`✓ Tenant: ${tenant.name} (${tenant.id})`);

  // Ensure Standard Roles Exist in Tenant
  const requiredRoles = [
    { code: 'SUPER_ADMIN', name: 'Platform Super Admin' },
    { code: 'TENANT_ADMIN', name: 'Tenant Administrator' },
    { code: 'SCHOOL_ADMIN', name: 'School Administrator' },
    { code: 'TEACHER', name: 'Teacher' },
    { code: 'STUDENT', name: 'Student' },
    { code: 'GUARDIAN', name: 'Guardian' },
  ];

  const roleMap = {};
  for (const r of requiredRoles) {
    let role = await prisma.role.findFirst({
      where: { tenantId: tenant.id, code: r.code },
    });
    if (!role) {
      role = await prisma.role.create({
        data: {
          tenantId: tenant.id,
          code: r.code,
          name: r.name,
          isSystem: true,
        },
      });
    }
    roleMap[r.code] = role;
  }
  console.log(`✓ Roles verified for tenant: ${Object.keys(roleMap).join(', ')}`);

  // Resolve or create school
  let school = await prisma.school.findFirst({
    where: { tenantId: tenant.id, code: 'MAIN' },
  });
  if (!school) {
    school = await prisma.school.create({
      data: {
        tenantId: tenant.id,
        name: 'Apex Main School',
        code: 'MAIN',
      },
    });
  }
  console.log(`✓ School: ${school.name} (${school.id})`);

  // Resolve or create campus
  let campus = await prisma.campus.findFirst({
    where: { tenantId: tenant.id, schoolId: school.id, code: 'CAMPUS-MAIN' },
  });
  if (!campus) {
    campus = await prisma.campus.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: 'Apex Main Campus',
        code: 'CAMPUS-MAIN',
      },
    });
  }
  console.log(`✓ Campus: ${campus.name} (${campus.id})`);

  // 3. SCHOOL BRANDING CONFIGURATION
  let branding = await prisma.schoolBranding.findUnique({
    where: { tenantId_schoolId: { tenantId: tenant.id, schoolId: school.id } },
  });
  const brandingData = {
    tenantId: tenant.id,
    schoolId: school.id,
    primaryColor: '#0A192E',
    secondaryColor: '#D2AD36',
    accentColor: '#039771',
    logoUrl: 'https://schoolos.test/logos/apex-crest.png',
    motto: 'Excellence and Integrity',
    address: '12 Innovation Drive, Victoria Island',
    city: 'Lagos',
    state: 'Lagos State',
    country: 'Nigeria',
    postalCode: '101241',
    phone: '+234 1 234 5678',
    email: 'info@apexschools.ng',
    website: 'https://apexschools.ng',
    reportHeaderLayout: 'STANDARD',
    watermarkEnabled: true,
    showRank: true,
    showAttendance: true,
    showGradeScale: true,
  };
  if (!branding) {
    branding = await prisma.schoolBranding.create({ data: brandingData });
  } else {
    branding = await prisma.schoolBranding.update({
      where: { tenantId_schoolId: { tenantId: tenant.id, schoolId: school.id } },
      data: brandingData,
    });
  }
  console.log(`✓ School Branding: Primary Navy (${branding.primaryColor}), Gold (${branding.secondaryColor}), Teal (${branding.accentColor})`);

  // 4. ACADEMIC SESSION & TERM
  let academicYear = await prisma.academicYear.findFirst({
    where: { tenantId: tenant.id, schoolId: school.id, code: 'AY_2026_2027' },
  });
  if (!academicYear) {
    academicYear = await prisma.academicYear.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: '2026/2027 Academic Session',
        code: 'AY_2026_2027',
        startDate: new Date('2026-09-01'),
        endDate: new Date('2027-07-20'),
        isCurrent: true,
      },
    });
  }
  console.log(`✓ Academic Year: ${academicYear.name} (${academicYear.id})`);

  let academicTerm = await prisma.academicTerm.findFirst({
    where: { tenantId: tenant.id, academicYearId: academicYear.id, code: 'T1_2026' },
  });
  if (!academicTerm) {
    academicTerm = await prisma.academicTerm.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        name: 'First Term',
        code: 'T1_2026',
        startDate: new Date('2026-09-01'),
        endDate: new Date('2026-12-18'),
        isCurrent: true,
      },
    });
  }
  console.log(`✓ Academic Term: ${academicTerm.name} (${academicTerm.id})`);

  // 5. CLASSES & ARMS
  let classSS1 = await prisma.class.findFirst({
    where: { tenantId: tenant.id, schoolId: school.id, code: 'SS1' },
  });
  if (!classSS1) {
    classSS1 = await prisma.class.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: 'Senior Secondary 1',
        code: 'SS1',
      },
    });
  }

  let armGold = await prisma.classArm.findFirst({
    where: { tenantId: tenant.id, schoolId: school.id, classId: classSS1.id, code: 'GOLD' },
  });
  if (!armGold) {
    armGold = await prisma.classArm.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        classId: classSS1.id,
        name: 'Gold',
        code: 'GOLD',
      },
    });
  }

  let armSilver = await prisma.classArm.findFirst({
    where: { tenantId: tenant.id, schoolId: school.id, classId: classSS1.id, code: 'SILVER' },
  });
  if (!armSilver) {
    armSilver = await prisma.classArm.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        classId: classSS1.id,
        name: 'Silver',
        code: 'SILVER',
      },
    });
  }
  console.log(`✓ Class: ${classSS1.name} with Arms: ${armGold.name}, ${armSilver.name}`);

  // 6. SUBJECTS
  const subjectDefs = [
    { name: 'Physics', code: 'PHY', normalizedName: 'physics', normalizedCode: 'phy' },
    { name: 'Mathematics', code: 'MTH', normalizedName: 'mathematics', normalizedCode: 'mth' },
    { name: 'English Language', code: 'ENG', normalizedName: 'english language', normalizedCode: 'eng' },
  ];
  const subjectMap = {};
  for (const s of subjectDefs) {
    let sub = await prisma.subject.findFirst({
      where: { tenantId: tenant.id, schoolId: school.id, code: s.code },
    });
    if (!sub) {
      sub = await prisma.subject.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          name: s.name,
          normalizedName: s.normalizedName,
          code: s.code,
          normalizedCode: s.normalizedCode,
          status: 'ACTIVE',
        },
      });
    }
    subjectMap[s.code] = sub;
  }
  console.log(`✓ Subjects: ${Object.keys(subjectMap).join(', ')}`);

  // 7. GRADING SCALE & BOUNDARIES (Standard WAEC Scale)
  let gradingScale = await prisma.gradingScale.findFirst({
    where: { tenantId: tenant.id, schoolId: school.id, code: 'SWS_2026' },
    include: { boundaries: true },
  });
  if (!gradingScale) {
    gradingScale = await prisma.gradingScale.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: 'Standard WAEC Scale',
        code: 'SWS_2026',
        isDefault: true,
        status: 'ACTIVE',
        boundaries: {
          create: [
            { minScore: 75, maxScore: 100, letterGrade: 'A1', gradePoint: 4.0, remark: 'Distinction', sequenceOrder: 1 },
            { minScore: 70, maxScore: 74, letterGrade: 'B2', gradePoint: 3.5, remark: 'Very Good', sequenceOrder: 2 },
            { minScore: 65, maxScore: 69, letterGrade: 'B3', gradePoint: 3.0, remark: 'Good', sequenceOrder: 3 },
            { minScore: 60, maxScore: 64, letterGrade: 'C4', gradePoint: 2.5, remark: 'Credit', sequenceOrder: 4 },
            { minScore: 50, maxScore: 59, letterGrade: 'C6', gradePoint: 2.0, remark: 'Credit', sequenceOrder: 5 },
            { minScore: 45, maxScore: 49, letterGrade: 'D7', gradePoint: 1.5, remark: 'Pass', sequenceOrder: 6 },
            { minScore: 40, maxScore: 44, letterGrade: 'E8', gradePoint: 1.0, remark: 'Pass', sequenceOrder: 7 },
            { minScore: 0, maxScore: 39, letterGrade: 'F9', gradePoint: 0.0, remark: 'Fail', sequenceOrder: 8 },
          ],
        },
      },
      include: { boundaries: true },
    });
  }
  console.log(`✓ Grading Scale: ${gradingScale.name} with ${gradingScale.boundaries.length} boundaries`);

  let academicGradingConfig = await prisma.academicGradingConfig.findFirst({
    where: {
      tenantId: tenant.id,
      schoolId: school.id,
      academicYearId: academicYear.id,
      termId: academicTerm.id,
    },
  });
  if (!academicGradingConfig) {
    academicGradingConfig = await prisma.academicGradingConfig.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: academicTerm.id,
        gradingScaleId: gradingScale.id,
      },
    });
  }

  // 8. ASSESSMENT TYPES
  let caType = await prisma.assessmentType.findFirst({
    where: { tenantId: tenant.id, schoolId: school.id, code: 'CA' },
  });
  if (!caType) {
    caType = await prisma.assessmentType.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: 'Continuous Assessment',
        code: 'CA',
        category: 'CONTINUOUS_ASSESSMENT',
      },
    });
  }

  let examType = await prisma.assessmentType.findFirst({
    where: { tenantId: tenant.id, schoolId: school.id, code: 'EXAM' },
  });
  if (!examType) {
    examType = await prisma.assessmentType.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: 'Terminal Examination',
        code: 'EXAM',
        category: 'EXAMINATION',
      },
    });
  }
  console.log(`✓ Assessment Types: ${caType.name} (CA), ${examType.name} (EXAM)`);

  // 9. ASSESSMENT COMPONENTS
  // Helper to ensure component
  async function ensureComponent(subjectId, assessmentTypeId, title, maxScore, weight, seq) {
    let comp = await prisma.assessmentComponent.findFirst({
      where: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: academicTerm.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        subjectId,
        title,
      },
    });
    if (!comp) {
      comp = await prisma.assessmentComponent.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: academicYear.id,
          termId: academicTerm.id,
          classId: classSS1.id,
          classArmId: armGold.id,
          subjectId,
          assessmentTypeId,
          title,
          maxScore: new Prisma.Decimal(maxScore.toFixed(2)),
          weight: new Prisma.Decimal(weight.toFixed(2)),
          sequenceOrder: seq,
        },
      });
    }
    return comp;
  }

  // Physics Components (CA Manual 30 + CBT Exam 70)
  const phyCAComp = await ensureComponent(subjectMap['PHY'].id, caType.id, 'Mid-Term CA Test', 30, 30, 1);
  const phyCBTComp = await ensureComponent(subjectMap['PHY'].id, examType.id, 'Terminal Examination (CBT)', 70, 70, 2);

  // Mathematics Components (CA Manual 30 + Paper Exam Manual 70)
  const mthCAComp = await ensureComponent(subjectMap['MTH'].id, caType.id, 'Continuous Assessment', 30, 30, 1);
  const mthExamComp = await ensureComponent(subjectMap['MTH'].id, examType.id, 'Terminal Examination (Paper)', 70, 70, 2);

  // English Language Components (CA Manual 30 + Paper Exam Manual 70)
  const engCAComp = await ensureComponent(subjectMap['ENG'].id, caType.id, 'Continuous Assessment', 30, 30, 1);
  const engExamComp = await ensureComponent(subjectMap['ENG'].id, examType.id, 'Terminal Examination (Paper)', 70, 70, 2);

  console.log(`✓ Assessment Components configured for Physics, Math, English`);

  // 10. TEST ACCOUNTS & ROLES (Password: Password123!)
  async function ensureUser(email, firstName, lastName, roleCode) {
    let user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      user = await prisma.user.create({
        data: {
          email,
          passwordHash,
          firstName,
          lastName,
          platformRole: roleCode === 'SUPER_ADMIN' ? PlatformRole.SUPER_ADMIN : PlatformRole.USER,
          isActive: true,
          isSuspended: false,
          tenantMemberships: {
            create: {
              tenantId: tenant.id,
              status: 'ACTIVE',
              roleAssignments: { create: { roleId: roleMap[roleCode].id } },
            },
          },
          schoolAccess: {
            create: { tenantId: tenant.id, schoolId: school.id, status: 'ACTIVE' },
          },
        },
      });
    } else {
      // Ensure active and password reset to Password123!
      await prisma.user.update({
        where: { id: user.id },
        data: { passwordHash, isActive: true, isSuspended: false },
      });
      // Ensure membership
      const mem = await prisma.tenantMembership.findFirst({
        where: { userId: user.id, tenantId: tenant.id },
      });
      if (!mem) {
        await prisma.tenantMembership.create({
          data: {
            userId: user.id,
            tenantId: tenant.id,
            status: 'ACTIVE',
            roleAssignments: { create: { roleId: roleMap[roleCode].id } },
          },
        });
      }
      const sa = await prisma.userSchoolAccess.findFirst({
        where: { userId: user.id, schoolId: school.id },
      });
      if (!sa) {
        await prisma.userSchoolAccess.create({
          data: { userId: user.id, tenantId: tenant.id, schoolId: school.id, status: 'ACTIVE' },
        });
      }
    }
    return user;
  }

  // School Admin
  const adminUser = await ensureUser('admin@apex.test', 'Grace', 'Hopper', 'SCHOOL_ADMIN');
  console.log(`✓ Admin: ${adminUser.email} (Password123!)`);

  // Science Teacher (Physics & Math)
  const scienceTeacherUser = await ensureUser('teacher.science@apex.test', 'Ada', 'Lovelace', 'TEACHER');
  let scienceStaff = await prisma.staffProfile.findFirst({ where: { userId: scienceTeacherUser.id } });
  if (!scienceStaff) {
    scienceStaff = await prisma.staffProfile.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        userId: scienceTeacherUser.id,
        primaryCampusId: campus.id,
        staffNumber: 'STF-SCI-001',
        firstName: 'Ada',
        lastName: 'Lovelace',
        gender: Gender.FEMALE,
        dateOfBirth: new Date('1985-12-10'),
        staffType: 'TEACHING',
        status: StaffStatus.ACTIVE,
      },
    });
  }

  // Arts Teacher (English Language)
  const artsTeacherUser = await ensureUser('teacher.arts@apex.test', 'William', 'Shakespeare', 'TEACHER');
  let artsStaff = await prisma.staffProfile.findFirst({ where: { userId: artsTeacherUser.id } });
  if (!artsStaff) {
    artsStaff = await prisma.staffProfile.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        userId: artsTeacherUser.id,
        primaryCampusId: campus.id,
        staffNumber: 'STF-ART-002',
        firstName: 'William',
        lastName: 'Shakespeare',
        gender: Gender.MALE,
        dateOfBirth: new Date('1982-04-23'),
        staffType: 'TEACHING',
        status: StaffStatus.ACTIVE,
      },
    });
  }

  // Teacher Subject Assignments
  async function ensureAssignment(staffProfileId, subjectId, role = AssignmentRole.PRIMARY) {
    let assign = await prisma.teacherSubjectAssignment.findFirst({
      where: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        staffProfileId,
        subjectId,
        classId: classSS1.id,
        classArmId: armGold.id,
      },
    });
    if (!assign) {
      assign = await prisma.teacherSubjectAssignment.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: academicYear.id,
          staffProfileId,
          subjectId,
          classId: classSS1.id,
          classArmId: armGold.id,
          role,
          status: 'ACTIVE',
        },
      });
    }
    return assign;
  }
  await ensureAssignment(scienceStaff.id, subjectMap['PHY'].id, AssignmentRole.PRIMARY);
  await ensureAssignment(scienceStaff.id, subjectMap['MTH'].id, AssignmentRole.PRIMARY);
  await ensureAssignment(artsStaff.id, subjectMap['ENG'].id, AssignmentRole.PRIMARY);
  console.log(`✓ Teachers assigned: Ada Lovelace (Physics, Math) & William Shakespeare (English)`);

  // 11. CANDIDATE STUDENTS (Distinct Academic Profiles)
  async function ensureCandidate(email, firstName, lastName, studentNumber, gender, targetArmId) {
    const user = await ensureUser(email, firstName, lastName, 'STUDENT');
    let student = await prisma.student.findFirst({
      where: { tenantId: tenant.id, schoolId: school.id, studentNumber },
    });
    if (!student) {
      student = await prisma.student.create({
        data: {
          id: user.id, // 1:1 ID binding for seamless auth
          tenantId: tenant.id,
          schoolId: school.id,
          studentNumber,
          firstName,
          lastName,
          gender,
          status: StudentStatus.ACTIVE,
        },
      });
    }

    let enrollment = await prisma.studentEnrollment.findFirst({
      where: {
        tenantId: tenant.id,
        schoolId: school.id,
        studentId: student.id,
        academicYearId: academicYear.id,
      },
    });
    if (!enrollment) {
      enrollment = await prisma.studentEnrollment.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          studentId: student.id,
          academicYearId: academicYear.id,
          classId: classSS1.id,
          classArmId: targetArmId,
          campusId: campus.id,
          status: EnrollmentStatus.ACTIVE,
        },
      });
    }
    return { user, student, enrollment };
  }

  // Student 1: Adewale Kareem (High Achiever, Distinction Profile)
  const cand1 = await ensureCandidate('student.kareem@apex.test', 'Adewale', 'Kareem', 'APX/2026/001', Gender.MALE, armGold.id);
  // Student 2: Chioma Eze (Average Performer, Credit Profile)
  const cand2 = await ensureCandidate('student.chioma@apex.test', 'Chioma', 'Eze', 'APX/2026/002', Gender.FEMALE, armGold.id);
  // Student 3: Ibrahim Suleiman (Struggling Performer, Remediation Profile)
  const cand3 = await ensureCandidate('student.ibrahim@apex.test', 'Ibrahim', 'Suleiman', 'APX/2026/003', Gender.MALE, armGold.id);
  // Student 4: Zainab Yusuf (Enrolled in Silver Arm — Ineligible for Gold cohort CBT)
  const cand4 = await ensureCandidate('student.zainab@apex.test', 'Zainab', 'Yusuf', 'APX/2026/004', Gender.FEMALE, armSilver.id);
  console.log(`✓ Students prepared: Adewale (Rank 1 candidate), Chioma (Rank 2 candidate), Ibrahim (Rank 3 candidate), Zainab (Silver arm)`);

  // 12. GUARDIAN ACCOUNT (Linked to Adewale Kareem)
  const guardianUser = await ensureUser('guardian.kareem@apex.test', 'Rasheed', 'Kareem', 'GUARDIAN');
  let guardianProfile = await prisma.guardian.findFirst({
    where: { tenantId: tenant.id, email: guardianUser.email },
  });
  if (!guardianProfile) {
    guardianProfile = await prisma.guardian.create({
      data: {
        tenantId: tenant.id,
        firstName: 'Rasheed',
        lastName: 'Kareem',
        email: guardianUser.email,
        phone: '+234 803 111 2233',
      },
    });
  }
  let studentGuardianLink = await prisma.studentGuardian.findFirst({
    where: { guardianId: guardianProfile.id, studentId: cand1.student.id },
  });
  if (!studentGuardianLink) {
    studentGuardianLink = await prisma.studentGuardian.create({
      data: {
        tenantId: tenant.id,
        guardianId: guardianProfile.id,
        studentId: cand1.student.id,
        relationship: 'FATHER',
        isPrimary: true,
      },
    });
  }
  console.log(`✓ Guardian: Rasheed Kareem (${guardianUser.email}) linked to Adewale Kareem`);

  // 13. CBT EXAMINATION READY FOR LIVE SITTING
  let cbtExam = await prisma.cBTExam.findFirst({
    where: {
      tenantId: tenant.id,
      schoolId: school.id,
      assessmentComponentId: phyCBTComp.id,
    },
    include: { questions: { include: { options: true } } },
  });

  const now = new Date();
  const examStart = new Date(now.getTime() - 3600000); // 1 hour ago
  const examEnd = new Date(now.getTime() + 7 * 86400000); // 7 days from now

  if (!cbtExam) {
    cbtExam = await prisma.cBTExam.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: academicTerm.id,
        subjectId: subjectMap['PHY'].id,
        classId: classSS1.id,
        classArmId: armGold.id,
        assessmentComponentId: phyCBTComp.id,
        authorId: scienceStaff.id,
        title: 'SS1 Physics Terminal CBT Examination',
        instructions: 'Answer all 3 objective questions. Your timer begins upon opening. Ensure you click Submit Examination when done.',
        durationMinutes: 30,
        totalMarks: new Prisma.Decimal('70.00'),
        passMarks: new Prisma.Decimal('35.00'),
        startDateTime: examStart,
        endDateTime: examEnd,
        status: CBTExamStatus.PUBLISHED,
        randomizeQuestions: true,
        randomizeOptions: true,
        allowReview: true,
        showScoreImmediate: true,
        questions: {
          create: [
            {
              questionType: CBTQuestionType.SINGLE_CHOICE,
              questionText: "What is Newton's First Law of Motion primarily concerned with?",
              points: new Prisma.Decimal('20.00'),
              orderIndex: 1,
              options: {
                create: [
                  { content: 'The law of inertia and balanced forces', isCorrect: true, orderIndex: 1 },
                  { content: 'Force equals mass times acceleration', isCorrect: false, orderIndex: 2 },
                  { content: 'For every action, there is an equal and opposite reaction', isCorrect: false, orderIndex: 3 },
                  { content: 'The law of universal gravitation', isCorrect: false, orderIndex: 4 },
                ],
              },
            },
            {
              questionType: CBTQuestionType.MULTIPLE_CHOICE,
              questionText: 'Select all physical quantities that are VECTOR quantities (possess both magnitude and direction):',
              points: new Prisma.Decimal('30.00'),
              orderIndex: 2,
              options: {
                create: [
                  { content: 'Velocity', isCorrect: true, orderIndex: 1 },
                  { content: 'Force', isCorrect: true, orderIndex: 2 },
                  { content: 'Speed', isCorrect: false, orderIndex: 3 },
                  { content: 'Mass', isCorrect: false, orderIndex: 4 },
                ],
              },
            },
            {
              questionType: CBTQuestionType.TRUE_FALSE,
              questionText: 'True or False: In a closed, isolated physical system, the total mechanical energy is always conserved.',
              points: new Prisma.Decimal('20.00'),
              orderIndex: 3,
              options: {
                create: [
                  { content: 'True', isCorrect: true, orderIndex: 1 },
                  { content: 'False', isCorrect: false, orderIndex: 2 },
                ],
              },
            },
          ],
        },
      },
      include: { questions: { include: { options: true } } },
    });
  }

  // Update presentation and published payload
  const publishedPayload = {
    questions: cbtExam.questions.map(q => ({
      id: q.id,
      questionType: q.questionType,
      questionText: q.questionText,
      points: Number(q.points),
      options: q.options.map(o => ({ id: o.id, content: o.content, isCorrect: o.isCorrect })),
    })),
  };
  const presentationPayload = {
    questions: cbtExam.questions.map(q => ({
      id: q.id,
      questionType: q.questionType,
      questionText: q.questionText,
      points: Number(q.points),
      options: q.options.map(o => ({ id: o.id, content: o.content })),
    })),
  };
  await prisma.cBTExam.update({
    where: { id: cbtExam.id },
    data: {
      status: CBTExamStatus.PUBLISHED,
      startDateTime: examStart,
      endDateTime: examEnd,
      publishedPayload,
      presentationPayload,
    },
  });
  console.log(`✓ CBT Exam PUBLISHED: "${cbtExam.title}" (3 questions, 70 pts total)`);

  // Ensure CBT School Config is DIRECT_PUBLISH
  let cbtConfig = await prisma.cBTSchoolConfig.findUnique({
    where: { tenantId_schoolId: { tenantId: tenant.id, schoolId: school.id } },
  });
  if (!cbtConfig) {
    cbtConfig = await prisma.cBTSchoolConfig.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        publishingPolicy: CBTPublishingPolicy.DIRECT_PUBLISH,
      },
    });
  }

  // 14. PRE-SEED CONTINUOUS ASSESSMENT (CA) DRAFT SCORES
  // This allows the teacher to observe existing CA scores in Gradebook, enter Exam scores,
  // or sync CBT scores to immediately complete the subject results!
  async function ensureSubjectResult(enrollmentId, subjectId) {
    let sr = await prisma.subjectResult.findFirst({
      where: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: academicTerm.id,
        enrollmentId,
        subjectId,
      },
    });
    if (!sr) {
      sr = await prisma.subjectResult.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: academicYear.id,
          termId: academicTerm.id,
          enrollmentId,
          subjectId,
          status: ResultStatus.DRAFT,
          isIncomplete: true,
          version: 1,
        },
      });
    }
    return sr;
  }

  async function ensureCAScore(subjectResultId, assessmentComponentId, score) {
    let sc = await prisma.assessmentScore.findFirst({
      where: {
        tenantId: tenant.id,
        schoolId: school.id,
        subjectResultId,
        assessmentComponentId,
      },
    });
    if (!sc) {
      sc = await prisma.assessmentScore.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          subjectResultId,
          assessmentComponentId,
          score: new Prisma.Decimal(score.toFixed(2)),
          maxScore: new Prisma.Decimal('30.00'),
          weight: new Prisma.Decimal('30.00'),
          provenance: ScoreProvenance.MANUAL,
          version: 1,
        },
      });
    }
    return sc;
  }

  // Seed CA scores for Students 1, 2, 3 across Physics, Math, English
  // Student 1 (Adewale): 28/30 in Physics, 27/30 in Math, 28/30 in English
  const sr1Phy = await ensureSubjectResult(cand1.enrollment.id, subjectMap['PHY'].id);
  await ensureCAScore(sr1Phy.id, phyCAComp.id, 28.0);
  const sr1Mth = await ensureSubjectResult(cand1.enrollment.id, subjectMap['MTH'].id);
  await ensureCAScore(sr1Mth.id, mthCAComp.id, 27.0);
  const sr1Eng = await ensureSubjectResult(cand1.enrollment.id, subjectMap['ENG'].id);
  await ensureCAScore(sr1Eng.id, engCAComp.id, 28.0);

  // Student 2 (Chioma): 18/30 in Physics, 19/30 in Math, 20/30 in English
  const sr2Phy = await ensureSubjectResult(cand2.enrollment.id, subjectMap['PHY'].id);
  await ensureCAScore(sr2Phy.id, phyCAComp.id, 18.0);
  const sr2Mth = await ensureSubjectResult(cand2.enrollment.id, subjectMap['MTH'].id);
  await ensureCAScore(sr2Mth.id, mthCAComp.id, 19.0);
  const sr2Eng = await ensureSubjectResult(cand2.enrollment.id, subjectMap['ENG'].id);
  await ensureCAScore(sr2Eng.id, engCAComp.id, 20.0);

  // Student 3 (Ibrahim): 11/30 in Physics, 12/30 in Math, 10/30 in English
  const sr3Phy = await ensureSubjectResult(cand3.enrollment.id, subjectMap['PHY'].id);
  await ensureCAScore(sr3Phy.id, phyCAComp.id, 11.0);
  const sr3Mth = await ensureSubjectResult(cand3.enrollment.id, subjectMap['MTH'].id);
  await ensureCAScore(sr3Mth.id, mthCAComp.id, 12.0);
  const sr3Eng = await ensureSubjectResult(cand3.enrollment.id, subjectMap['ENG'].id);
  await ensureCAScore(sr3Eng.id, engCAComp.id, 10.0);

  console.log(`✓ CA Draft scores pre-seeded: Student 1 (high), Student 2 (average), Student 3 (struggling)`);

  // Ensure Initial DRAFT Gradebook Submissions exist so Gradebook matrix loads instantly
  async function ensureGradebookSubmission(subjectId, authorUserId) {
    let sub = await prisma.gradebookSubmission.findFirst({
      where: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: academicTerm.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        subjectId,
      },
    });
    if (!sub) {
      sub = await prisma.gradebookSubmission.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: academicYear.id,
          termId: academicTerm.id,
          classId: classSS1.id,
          classArmId: armGold.id,
          subjectId,
          status: WorkflowStatus.DRAFT,
          submittedBy: authorUserId,
        },
      });
    }
    return sub;
  }
  const subPhy = await ensureGradebookSubmission(subjectMap['PHY'].id, scienceTeacherUser.id);
  const subMth = await ensureGradebookSubmission(subjectMap['MTH'].id, scienceTeacherUser.id);
  const subEng = await ensureGradebookSubmission(subjectMap['ENG'].id, artsTeacherUser.id);
  console.log(`✓ Gradebook Submissions initialized in DRAFT for Physics, Mathematics, and English Language`);

  // 15. WRITE COMPREHENSIVE OUTPUT MANIFEST
  const manifest = {
    generatedAt: new Date().toISOString(),
    environment: 'schoolos_v2_test',
    commonPassword,
    tenant: {
      id: tenant.id,
      name: tenant.name,
      slug: tenant.slug,
    },
    school: {
      id: school.id,
      name: school.name,
      code: school.code,
    },
    campus: {
      id: campus.id,
      name: campus.name,
      code: campus.code,
    },
    academicYear: {
      id: academicYear.id,
      name: academicYear.name,
      code: academicYear.code,
    },
    academicTerm: {
      id: academicTerm.id,
      name: academicTerm.name,
      code: academicTerm.code,
    },
    class: {
      id: classSS1.id,
      name: classSS1.name,
      code: classSS1.code,
      armGold: { id: armGold.id, name: armGold.name, code: armGold.code },
      armSilver: { id: armSilver.id, name: armSilver.name, code: armSilver.code },
    },
    subjects: {
      physics: { id: subjectMap['PHY'].id, name: 'Physics', code: 'PHY' },
      mathematics: { id: subjectMap['MTH'].id, name: 'Mathematics', code: 'MTH' },
      english: { id: subjectMap['ENG'].id, name: 'English Language', code: 'ENG' },
    },
    components: {
      physicsCA: { id: phyCAComp.id, title: phyCAComp.title, maxScore: 30, weight: 30 },
      physicsCBT: { id: phyCBTComp.id, title: phyCBTComp.title, maxScore: 70, weight: 70 },
      mathCA: { id: mthCAComp.id, title: mthCAComp.title, maxScore: 30, weight: 30 },
      mathExam: { id: mthExamComp.id, title: mthExamComp.title, maxScore: 70, weight: 70 },
      englishCA: { id: engCAComp.id, title: engCAComp.title, maxScore: 30, weight: 30 },
      englishExam: { id: engExamComp.id, title: engExamComp.title, maxScore: 70, weight: 70 },
    },
    cbtExam: {
      id: cbtExam.id,
      title: cbtExam.title,
      durationMinutes: cbtExam.durationMinutes,
      totalMarks: 70.0,
      passMarks: 35.0,
      status: 'PUBLISHED',
      questionCount: cbtExam.questions.length,
    },
    accounts: {
      schoolAdmin: {
        email: adminUser.email,
        name: `${adminUser.firstName} ${adminUser.lastName}`,
        role: 'SCHOOL_ADMIN',
        password: commonPassword,
      },
      scienceTeacher: {
        email: scienceTeacherUser.email,
        name: `${scienceTeacherUser.firstName} ${scienceTeacherUser.lastName}`,
        role: 'TEACHER',
        assignedSubjects: ['Physics', 'Mathematics'],
        password: commonPassword,
      },
      artsTeacher: {
        email: artsTeacherUser.email,
        name: `${artsTeacherUser.firstName} ${artsTeacherUser.lastName}`,
        role: 'TEACHER',
        assignedSubjects: ['English Language'],
        password: commonPassword,
      },
      student1High: {
        email: cand1.user.email,
        studentId: cand1.student.id,
        name: `${cand1.user.firstName} ${cand1.user.lastName}`,
        studentNumber: cand1.student.studentNumber,
        expectedProfile: 'Rank 1 Distinction (High Achiever)',
        password: commonPassword,
      },
      student2Avg: {
        email: cand2.user.email,
        studentId: cand2.student.id,
        name: `${cand2.user.firstName} ${cand2.user.lastName}`,
        studentNumber: cand2.student.studentNumber,
        expectedProfile: 'Rank 2 Credit (Average Performer)',
        password: commonPassword,
      },
      student3Low: {
        email: cand3.user.email,
        studentId: cand3.student.id,
        name: `${cand3.user.firstName} ${cand3.user.lastName}`,
        studentNumber: cand3.student.studentNumber,
        expectedProfile: 'Rank 3 Needs Improvement (Struggling)',
        password: commonPassword,
      },
      student4Ineligible: {
        email: cand4.user.email,
        studentId: cand4.student.id,
        name: `${cand4.user.firstName} ${cand4.user.lastName}`,
        studentNumber: cand4.student.studentNumber,
        arm: 'Silver (Ineligible for Gold CBT)',
        password: commonPassword,
      },
      guardian1: {
        email: guardianUser.email,
        name: `${guardianUser.firstName} ${guardianUser.lastName}`,
        linkedStudent: 'Adewale Kareem',
        password: commonPassword,
      },
    },
  };

  const manifestPath = path.resolve(__dirname, 'combined-acceptance-fixture-ids.json');
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');
  console.log(`\n✓ Output manifest saved to: ${manifestPath}`);
  console.log('\n========================================================================');
  console.log('COMBINED ACCEPTANCE TEST ENVIRONMENT READY (schoolos_v2_test)');
  console.log('========================================================================');
}

prepareEnvironment()
  .catch((err) => {
    console.error('Environment preparation failed:', err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
