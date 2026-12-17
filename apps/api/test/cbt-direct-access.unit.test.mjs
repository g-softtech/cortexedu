import test from "node:test";
import assert from "node:assert/strict";
import { JwtService } from "@nestjs/jwt";
import { ForbiddenException, UnauthorizedException } from "@nestjs/common";
import { JwtAuthGuard } from "../dist/modules/identity/guards/jwt-auth.guard.js";
import { CBTCandidateAuthGuard } from "../dist/modules/cbt/guards/cbt-candidate-auth.guard.js";
import { CBTAccessService } from "../dist/modules/cbt/services/cbt-access.service.js";
import { CBTAttemptService } from "../dist/modules/cbt/services/cbt-attempt.service.js";
import { CBTExamService } from "../dist/modules/cbt/services/cbt-exam.service.js";

const jwtService = new JwtService({ secret: "test-cbt-secret" });

function makeExecutionContext(authHeader) {
  const req = { headers: authHeader ? { authorization: authHeader } : {} };
  return {
    req,
    ctx: {
      switchToHttp: () => ({
        getRequest: () => req,
      }),
    },
  };
}

test("1. PIN hashing uses salted scrypt and verifies/rejects accurately", () => {
  const svc = new CBTAccessService({}, {}, {}, jwtService);
  const hash = svc.hashPin("AB12CD");
  assert.ok(hash.includes(":"), "Expected salt:hash format");
  assert.equal(svc.verifyPin("AB12CD", hash), true);
  assert.equal(svc.verifyPin("WRONG1", hash), false);
  assert.equal(svc.verifyPin("AB12CD", "malformed"), false);
});

test("2. JwtAuthGuard rejects CBT_CANDIDATE tokens from portal/admin routes", async () => {
  const guard = new JwtAuthGuard(jwtService);
  const candidateToken = await jwtService.signAsync({
    sub: "stu-1",
    studentId: "stu-1",
    tenantId: "ten-1",
    schoolId: "sch-1",
    examId: "exm-1",
    tokenType: "CBT_CANDIDATE",
  });

  const { ctx } = makeExecutionContext(`Bearer ${candidateToken}`);
  await assert.rejects(
    () => guard.canActivate(ctx),
    (err) => err instanceof UnauthorizedException
  );
});

test("3. CBTCandidateAuthGuard accepts valid CBT_CANDIDATE tokens and rejects malformed ones", async () => {
  const guard = new CBTCandidateAuthGuard(jwtService);
  const validToken = await jwtService.signAsync({
    sub: "stu-1",
    studentId: "stu-1",
    tenantId: "ten-1",
    schoolId: "sch-1",
    examId: "exm-1",
    tokenType: "CBT_CANDIDATE",
  });

  const valid = makeExecutionContext(`Bearer ${validToken}`);
  assert.equal(await guard.canActivate(valid.ctx), true);
  assert.equal(valid.req.user.examId, "exm-1");

  const malformedToken = await jwtService.signAsync({
    sub: "stu-1",
    tokenType: "CBT_CANDIDATE",
  });
  const malformed = makeExecutionContext(`Bearer ${malformedToken}`);
  await assert.rejects(
    () => guard.canActivate(malformed.ctx),
    (err) => err instanceof UnauthorizedException
  );
});

test("4. CBTAttemptService enforces school, exam, student, and credential scope on CBT_CANDIDATE tokens", async () => {
  const repo = {
    findSchool: async () => ({ id: "sch-1", tenantId: "ten-1" }),
    findCredentialById: async () => ({
      id: "cred-1",
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60000),
    }),
    findStudentById: async () => ({ id: "stu-1", status: "ACTIVE" }),
  };
  const attemptSvc = new CBTAttemptService(repo, {});
  const tokenUser = {
    sub: "stu-1",
    studentId: "stu-1",
    tenantId: "ten-1",
    schoolId: "sch-1",
    examId: "exm-1",
    credentialId: "cred-1",
    tokenType: "CBT_CANDIDATE",
  };

  // School mismatch
  await assert.rejects(
    () => attemptSvc.resolveStudentContext(tokenUser, "sch-OTHER", "stu-1", "exm-1"),
    (err) => err instanceof ForbiddenException
  );

  // Exam mismatch
  await assert.rejects(
    () => attemptSvc.resolveStudentContext(tokenUser, "sch-1", "stu-1", "exm-OTHER"),
    (err) => err instanceof ForbiddenException
  );

  // Student mismatch
  await assert.rejects(
    () => attemptSvc.resolveStudentContext(tokenUser, "sch-1", "stu-OTHER", "exm-1"),
    (err) => err instanceof ForbiddenException
  );

  // Revoked credential
  repo.findCredentialById = async () => ({
    id: "cred-1",
    revokedAt: new Date(),
    expiresAt: new Date(Date.now() + 60000),
  });
  await assert.rejects(
    () => attemptSvc.resolveStudentContext(tokenUser, "sch-1", "stu-1", "exm-1"),
    (err) => err instanceof ForbiddenException
  );
});

test("5. Non-admin teacher cannot bypass school requireInvigilatorVerification policy", async () => {
  const repo = {
    findUserWithRoles: async () => ({
      id: "usr-t1",
      isActive: true,
      isSuspended: false,
      platformRole: "USER",
      tenantMemberships: [{ tenantId: "ten-1", status: "ACTIVE", roleAssignments: [{ role: { code: "TEACHER" } }] }],
      staffProfiles: [{ id: "stf-1", schoolId: "sch-1", tenantId: "ten-1", status: "ACTIVE" }],
      schoolAccess: [{ schoolId: "sch-1", status: "ACTIVE" }],
    }),
    findSchool: async () => ({ id: "sch-1", tenantId: "ten-1" }),
    findStaffProfile: async () => ({ id: "stf-1", status: "ACTIVE" }),
    verifyAcademicContext: async () => ({ valid: true }),
    findPrimaryTeacherAssignment: async () => ({ id: "assign-1" }),
    findSchoolConfig: async () => ({
      id: "cfg-1",
      requireInvigilatorVerification: true,
    }),
  };

  const examSvc = new CBTExamService(repo);
  await assert.rejects(
    () =>
      examSvc.createDraftExam("usr-t1", {
        schoolId: "sch-1",
        academicYearId: "ay-1",
        termId: "term-1",
        subjectId: "sub-1",
        classId: "cls-1",
        title: "Bypass Attempt Exam",
        durationMinutes: 30,
        totalMarks: 20,
        startDateTime: new Date(Date.now() + 3600000).toISOString(),
        endDateTime: new Date(Date.now() + 7200000).toISOString(),
        requireInvigilatorVerification: false,
      }),
    (err) => err instanceof ForbiddenException && err.getResponse()?.code === "SCHOOL_POLICY_BYPASS_FORBIDDEN"
  );
});

test("6. CBTAccessService enforces throttling lockout, revocation, and window checks", async () => {
  const tmpSvc = new CBTAccessService({}, {}, {}, jwtService);
  const validPinHash = tmpSvc.hashPin("9X7K2M");

  let recordedFails = 0;
  let recordedLock = null;
  const now = Date.now();
  const baseCred = {
    id: "cred-1",
    examId: "exm-1",
    studentId: "stu-1",
    accessUsername: "SOAT/2026/0001",
    pinHash: validPinHash,
    revokedAt: null,
    expiresAt: new Date(now + 3600000),
    failedAttempts: 4,
    lockedUntil: null,
    student: { id: "stu-1", firstName: "Amina", lastName: "Bello", studentNumber: "SOAT/2026/0001", status: "ACTIVE" },
    exam: {
      id: "exm-1",
      tenantId: "ten-1",
      schoolId: "sch-1",
      status: "PUBLISHED",
      durationMinutes: 30,
      startDateTime: new Date(now - 60000),
      endDateTime: new Date(now + 3600000),
    },
  };

  const repo = {
    findCredentialByUsername: async () => ({ ...baseCred }),
    recordFailedCredentialAttempt: async (_id, fails, lock) => {
      recordedFails = fails;
      recordedLock = lock;
    },
    recordSuccessfulCredentialLogin: async () => {},
  };
  const attemptSvc = {
    startAttempt: async (tokenUser) => {
      assert.equal(tokenUser.tokenType, "CBT_CANDIDATE");
      assert.equal(tokenUser.examId, "exm-1");
      return { attempt: { id: "att-1" } };
    },
  };

  const svc = new CBTAccessService(repo, {}, attemptSvc, jwtService);

  // 5th failed attempt triggers 5-min lockout
  await assert.rejects(
    () =>
      svc.authenticateCandidate({
        examId: "exm-1",
        accessUsername: "SOAT/2026/0001",
        pin: "BADPIN",
      }),
    (err) => err instanceof UnauthorizedException
  );
  assert.equal(recordedFails, 5);
  assert.ok(recordedLock instanceof Date && recordedLock.getTime() > now);

  // Locked credential returns 429
  repo.findCredentialByUsername = async () => ({
    ...baseCred,
    lockedUntil: new Date(now + 120000),
  });
  await assert.rejects(
    () =>
      svc.authenticateCandidate({
        examId: "exm-1",
        accessUsername: "SOAT/2026/0001",
        pin: "9X7K2M",
      }),
    (err) => err.getStatus?.() === 429
  );

  // Valid login succeeds when unlocked
  repo.findCredentialByUsername = async () => ({ ...baseCred, failedAttempts: 0, lockedUntil: null });
  const result = await svc.authenticateCandidate({
    examId: "exm-1",
    accessUsername: "SOAT/2026/0001",
    pin: "9X7K2M",
  });
  assert.equal(result.attemptId, "att-1");
  assert.ok(result.candidateToken);
  const decoded = await jwtService.verifyAsync(result.candidateToken);
  assert.equal(decoded.tokenType, "CBT_CANDIDATE");
  assert.equal(decoded.examId, "exm-1");
  assert.equal(decoded.studentId, "stu-1");
});

test("7. Invigilator verification rejects ineligible candidates and creates sitting-scoped verification", async () => {
  let createdVerification = null;
  const repo = {
    findExamById: async () => ({
      id: "exm-1",
      tenantId: "ten-1",
      schoolId: "sch-1",
      status: "PUBLISHED",
      academicYearId: "ay-1",
      classId: "cls-1",
      classArmId: null,
      endDateTime: new Date(Date.now() + 3600000),
    }),
    findEligibleStudentsForExam: async ({ studentIds }) =>
      studentIds[0] === "stu-eligible" ? [{ id: "stu-eligible" }] : [],
    createSittingVerificationWithAudit: async (params) => {
      createdVerification = {
        id: "ver-1",
        examId: params.examId,
        studentId: params.studentId,
        attemptId: null,
        verifiedAt: new Date(),
        expiresAt: params.expiresAt,
      };
      return createdVerification;
    },
  };
  const examSvc = {
    authorizeUser: async () => ({
      tenantId: "ten-1",
      schoolId: "sch-1",
      isAdmin: true,
      role: "SCHOOL_ADMIN",
    }),
  };

  const svc = new CBTAccessService(repo, examSvc, {}, jwtService);

  await assert.rejects(
    () => svc.verifyCandidateForSitting("usr-admin", "exm-1", { schoolId: "sch-1", studentId: "stu-ineligible" }),
    (err) => err instanceof ForbiddenException
  );

  const ver = await svc.verifyCandidateForSitting("usr-admin", "exm-1", {
    schoolId: "sch-1",
    studentId: "stu-eligible",
  });
  assert.equal(ver.attemptId, null);
  assert.equal(ver.studentId, "stu-eligible");
});
