import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  UnauthorizedException,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { CBTExamStatus, CBTAttemptStatus, StudentStatus } from "@schoolos/database";
import * as crypto from "crypto";
import { CBTRepository } from "../repositories/cbt.repository.js";
import { CBTExamService } from "./cbt-exam.service.js";
import { CBTAttemptService } from "./cbt-attempt.service.js";
import {
  IssueCredentialsDto,
  RevokeCredentialDto,
  VerifyCandidateDto,
  CandidateAccessLoginDto,
} from "../dto/cbt-access.dto.js";

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 5;

@Injectable()
export class CBTAccessService {
  private readonly logger = new Logger(CBTAccessService.name);

  constructor(
    private readonly repo: CBTRepository,
    private readonly examService: CBTExamService,
    private readonly attemptService: CBTAttemptService,
    private readonly jwtService: JwtService
  ) {}

  hashPin(pin: string): string {
    const salt = crypto.randomBytes(16).toString("hex");
    const derived = crypto.scryptSync(pin, salt, 64).toString("hex");
    return `${salt}:${derived}`;
  }

  verifyPin(pin: string, storedHash: string): boolean {
    const parts = storedHash.split(":");
    if (parts.length !== 2) return false;
    const [salt, keyHex] = parts;
    const keyBuf = Buffer.from(keyHex, "hex");
    const derivedBuf = crypto.scryptSync(pin, salt, 64);
    if (keyBuf.length !== derivedBuf.length) return false;
    return crypto.timingSafeEqual(keyBuf, derivedBuf);
  }

  private generateRandomPin(length = 6): string {
    const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
    let pin = "";
    for (let i = 0; i < length; i++) {
      pin += alphabet[crypto.randomInt(0, alphabet.length)];
    }
    return pin;
  }

  private async authorizeExamManager(userId: string, schoolId: string, examId: string) {
    const auth = await this.examService.authorizeUser(userId, schoolId);
    const exam = await this.repo.findExamById(examId);
    if (!exam || exam.tenantId !== auth.tenantId || exam.schoolId !== auth.schoolId) {
      throw new NotFoundException("CBT examination not found in this school.");
    }

    if (!auth.isAdmin && exam.authorId !== auth.staffProfileId) {
      const assignment = await this.repo.findPrimaryTeacherAssignment({
        tenantId: auth.tenantId,
        schoolId: auth.schoolId,
        userId,
        academicYearId: exam.academicYearId,
        subjectId: exam.subjectId,
        classId: exam.classId,
        classArmId: exam.classArmId,
      });
      if (!assignment) {
        throw new ForbiddenException(
          "You are not authorized to manage credentials or invigilation for this examination."
        );
      }
    }

    return { auth, exam };
  }

  /**
   * Issue or rotate exam-specific credentials for eligible enrolled students.
   * Plaintext PINs are returned ONLY once in this response and never stored.
   */
  async issueCredentials(userId: string, examId: string, dto: IssueCredentialsDto) {
    const { auth, exam } = await this.authorizeExamManager(userId, dto.schoolId, examId);

    if (
      exam.status !== CBTExamStatus.PUBLISHED &&
      exam.status !== CBTExamStatus.APPROVED &&
      (exam.status as string) !== "ACTIVE"
    ) {
      throw new BadRequestException({
        code: "EXAM_NOT_READY_FOR_CREDENTIALS",
        message: `Credentials can only be issued for APPROVED or PUBLISHED examinations (current status: '${exam.status}').`,
      });
    }

    const eligibleStudents = await this.repo.findEligibleStudentsForExam({
      tenantId: auth.tenantId,
      schoolId: auth.schoolId,
      academicYearId: exam.academicYearId,
      classId: exam.classId,
      classArmId: exam.classArmId,
      studentIds: dto.studentIds,
    });

    if (eligibleStudents.length === 0) {
      throw new BadRequestException({
        code: "NO_ELIGIBLE_STUDENTS",
        message: "No active enrolled students match this examination's cohort.",
      });
    }

    const expiresAt = dto.expiresAt ? new Date(dto.expiresAt) : exam.endDateTime;
    if (expiresAt <= new Date()) {
      throw new BadRequestException("Credential expiration timestamp must be in the future.");
    }

    const issuedWithPlaintext: Array<{
      studentId: string;
      studentName: string;
      studentNumber: string;
      accessUsername: string;
      pin: string;
      expiresAt: string;
    }> = [];

    const dbEntries: Array<{
      studentId: string;
      accessUsername: string;
      pinHash: string;
      expiresAt: Date;
    }> = [];

    for (const student of eligibleStudents) {
      const accessUsername = (student.studentNumber || `CAND-${student.id.slice(0, 8)}`).trim();
      const pin = this.generateRandomPin(6);
      const pinHash = this.hashPin(pin);

      dbEntries.push({
        studentId: student.id,
        accessUsername,
        pinHash,
        expiresAt,
      });

      issuedWithPlaintext.push({
        studentId: student.id,
        studentName: `${student.firstName} ${student.lastName}`.trim(),
        studentNumber: student.studentNumber,
        accessUsername,
        pin,
        expiresAt: expiresAt.toISOString(),
      });
    }

    await this.repo.upsertExamCredentialsWithAudit({
      tenantId: auth.tenantId,
      schoolId: auth.schoolId,
      examId: exam.id,
      actorUserId: userId,
      actorRole: auth.role || (auth.isAdmin ? "SCHOOL_ADMIN" : "TEACHER"),
      entries: dbEntries,
    });

    this.logger.log(
      `[CBT ACCESS] Issued/rotated ${dbEntries.length} credentials for exam ${exam.id} by user ${userId}`
    );

    return {
      examId: exam.id,
      examTitle: exam.title,
      accessUrl: `/cbt/access?examId=${exam.id}`,
      issuedCount: issuedWithPlaintext.length,
      credentials: issuedWithPlaintext,
    };
  }

  /**
   * List credential status, sitting verification state, and attempt status for an exam.
   * Never exposes pinHash.
   */
  async listExamCredentials(userId: string, schoolId: string, examId: string) {
    const { auth, exam } = await this.authorizeExamManager(userId, schoolId, examId);
    const schoolConfig = await this.repo.findSchoolConfig(auth.tenantId, auth.schoolId);
    const effectiveRequireVerification =
      exam.requireInvigilatorVerification ?? schoolConfig?.requireInvigilatorVerification ?? false;

    const { credentials, verifications, attempts } =
      await this.repo.listExamCredentialsWithDetails(auth.tenantId, auth.schoolId, exam.id);

    const eligibleStudents = await this.repo.findEligibleStudentsForExam({
      tenantId: auth.tenantId,
      schoolId: auth.schoolId,
      academicYearId: exam.academicYearId,
      classId: exam.classId,
      classArmId: exam.classArmId,
    });

    const now = new Date();
    const credByStudent = new Map(credentials.map((c) => [c.studentId, c]));
    const attemptByStudent = new Map(attempts.map((a) => [a.studentId, a]));

    const candidates = eligibleStudents.map((s) => {
      const cred = credByStudent.get(s.id);
      const attempt = attemptByStudent.get(s.id);
      const activeUnboundVerification = verifications.find(
        (v) =>
          v.studentId === s.id &&
          v.attemptId === null &&
          v.consumedAt === null &&
          v.expiresAt > now
      );
      const boundVerification = attempt
        ? verifications.find((v) => v.studentId === s.id && v.attemptId === attempt.id)
        : undefined;

      return {
        studentId: s.id,
        studentName: `${s.firstName} ${s.lastName}`.trim(),
        studentNumber: s.studentNumber,
        credential: cred
          ? {
              id: cred.id,
              accessUsername: cred.accessUsername,
              issuedAt: cred.issuedAt,
              expiresAt: cred.expiresAt,
              revokedAt: cred.revokedAt,
              lockedUntil: cred.lockedUntil,
              lastLoginAt: cred.lastLoginAt,
              isActive: !cred.revokedAt && cred.expiresAt > now,
            }
          : null,
        verification: activeUnboundVerification
          ? {
              id: activeUnboundVerification.id,
              status: "VERIFIED_FOR_SITTING",
              verifiedAt: activeUnboundVerification.verifiedAt,
              expiresAt: activeUnboundVerification.expiresAt,
            }
          : boundVerification
          ? {
              id: boundVerification.id,
              status: "CONSUMED_BY_ATTEMPT",
              verifiedAt: boundVerification.verifiedAt,
              attemptId: boundVerification.attemptId,
            }
          : null,
        attempt: attempt
          ? {
              id: attempt.id,
              status: attempt.status,
              startedAt: attempt.startedAt,
              submittedAt: attempt.submittedAt,
            }
          : null,
      };
    });

    return {
      examId: exam.id,
      examTitle: exam.title,
      accessUrl: `/cbt/access?examId=${exam.id}`,
      effectiveRequireVerification,
      examOverrideVerification: exam.requireInvigilatorVerification,
      schoolDefaultVerification: schoolConfig?.requireInvigilatorVerification ?? false,
      candidates,
    };
  }

  /**
   * Revoke an issued exam credential immediately.
   */
  async revokeCredential(
    userId: string,
    examId: string,
    credentialId: string,
    dto: RevokeCredentialDto
  ) {
    const { auth, exam } = await this.authorizeExamManager(userId, dto.schoolId, examId);
    const revoked = await this.repo.revokeExamCredentialWithAudit({
      tenantId: auth.tenantId,
      schoolId: auth.schoolId,
      examId: exam.id,
      credentialId,
      actorUserId: userId,
      actorRole: auth.role || (auth.isAdmin ? "SCHOOL_ADMIN" : "TEACHER"),
      reason: dto.reason,
    });

    return {
      credentialId: revoked.id,
      revokedAt: revoked.revokedAt,
    };
  }

  /**
   * Invigilator check-in: creates an attempt-scoped verification record for one sitting.
   */
  async verifyCandidateForSitting(userId: string, examId: string, dto: VerifyCandidateDto) {
    const auth = await this.examService.authorizeUser(userId, dto.schoolId);
    const exam = await this.repo.findExamById(examId);
    if (!exam || exam.tenantId !== auth.tenantId || exam.schoolId !== auth.schoolId) {
      throw new NotFoundException("CBT examination not found in this school.");
    }

    if (
      exam.status !== CBTExamStatus.PUBLISHED &&
      (exam.status as string) !== "ACTIVE"
    ) {
      throw new BadRequestException("Candidate verification is only permitted for PUBLISHED examinations.");
    }

    const eligible = await this.repo.findEligibleStudentsForExam({
      tenantId: auth.tenantId,
      schoolId: auth.schoolId,
      academicYearId: exam.academicYearId,
      classId: exam.classId,
      classArmId: exam.classArmId,
      studentIds: [dto.studentId],
    });

    if (eligible.length === 0) {
      throw new ForbiddenException({
        code: "CANDIDATE_NOT_ELIGIBLE",
        message: "Student is not active or not enrolled in the eligible cohort for this examination.",
      });
    }

    const verification = await this.repo.createSittingVerificationWithAudit({
      tenantId: auth.tenantId,
      schoolId: auth.schoolId,
      examId: exam.id,
      studentId: dto.studentId,
      actorUserId: userId,
      actorRole: auth.role || (auth.isAdmin ? "SCHOOL_ADMIN" : "INVIGILATOR"),
      expiresAt: exam.endDateTime,
      notes: dto.notes,
    });

    return {
      id: verification.id,
      examId: verification.examId,
      studentId: verification.studentId,
      verifiedAt: verification.verifiedAt,
      expiresAt: verification.expiresAt,
      attemptId: verification.attemptId,
    };
  }

  /**
   * Public non-sensitive exam metadata for the standalone /cbt/access page.
   */
  async getPublicExamAccessInfo(examId: string) {
    const exam = await this.repo.findPublicExamForAccess(examId);
    if (
      !exam ||
      (exam.status !== CBTExamStatus.PUBLISHED && (exam.status as string) !== "ACTIVE")
    ) {
      throw new NotFoundException("Published examination not found or not open for candidate access.");
    }

    const schoolConfig = await this.repo.findSchoolConfig(exam.tenantId, exam.schoolId);
    const requireInvigilatorVerification =
      exam.requireInvigilatorVerification ?? schoolConfig?.requireInvigilatorVerification ?? false;

    const now = new Date();
    return {
      examId: exam.id,
      title: exam.title,
      instructions: exam.instructions,
      schoolId: exam.school.id,
      schoolName: exam.school.name,
      subjectName: exam.subject?.name || null,
      className: exam.class?.name || null,
      classArmName: exam.classArm?.name || null,
      durationMinutes: exam.durationMinutes,
      totalMarks: Number(exam.totalMarks),
      startDateTime: exam.startDateTime,
      endDateTime: exam.endDateTime,
      isWindowOpen: now >= exam.startDateTime && now < exam.endDateTime,
      requireInvigilatorVerification,
    };
  }

  /**
   * Standalone candidate authentication using exam-specific credentials.
   * Issues a short-lived, exam-scoped CBT_CANDIDATE token and starts/resumes the attempt.
   */
  async authenticateCandidate(dto: CandidateAccessLoginDto) {
    const now = new Date();
    const credential = await this.repo.findCredentialByUsername(
      dto.examId,
      dto.accessUsername.trim()
    );

    if (!credential) {
      throw new UnauthorizedException({
        code: "INVALID_CBT_CREDENTIALS",
        message: "Invalid examination username or PIN.",
      });
    }

    const { exam, student } = credential;
    if (dto.schoolId && exam.schoolId !== dto.schoolId) {
      throw new ForbiddenException({
        code: "SCHOOL_SCOPE_MISMATCH",
        message: "Credential does not belong to the requested school.",
      });
    }

    // 1. Throttling / lockout check
    if (credential.lockedUntil && credential.lockedUntil > now) {
      throw new HttpException(
        {
          code: "CREDENTIAL_LOCKED",
          message: `Too many failed attempts. Please wait until ${credential.lockedUntil.toISOString()} before retrying.`,
        },
        HttpStatus.TOO_MANY_REQUESTS
      );
    }

    // 2. Revocation & expiry checks
    if (credential.revokedAt) {
      throw new ForbiddenException({
        code: "CREDENTIAL_REVOKED",
        message: "This examination credential has been revoked by the school.",
      });
    }
    if (credential.expiresAt <= now) {
      throw new ForbiddenException({
        code: "CREDENTIAL_EXPIRED",
        message: "This examination credential has expired.",
      });
    }

    // 3. Verify PIN
    const pinValid = this.verifyPin(dto.pin.trim().toUpperCase(), credential.pinHash) ||
      this.verifyPin(dto.pin.trim(), credential.pinHash);

    if (!pinValid) {
      const nextFailed = credential.failedAttempts + 1;
      const lockedUntil =
        nextFailed >= MAX_FAILED_ATTEMPTS
          ? new Date(now.getTime() + LOCKOUT_MINUTES * 60000)
          : null;
      await this.repo.recordFailedCredentialAttempt(credential.id, nextFailed, lockedUntil);
      throw new UnauthorizedException({
        code: "INVALID_CBT_CREDENTIALS",
        message: lockedUntil
          ? "Too many failed attempts. Credential temporarily locked for 5 minutes."
          : "Invalid examination username or PIN.",
      });
    }

    // 4. Exam status & scheduled window enforcement
    if (exam.status !== CBTExamStatus.PUBLISHED && (exam.status as string) !== "ACTIVE") {
      throw new ForbiddenException({
        code: "EXAM_NOT_PUBLISHED",
        message: "This examination is not currently published for sitting.",
      });
    }
    if (now < exam.startDateTime) {
      throw new ForbiddenException({
        code: "EXAM_NOT_STARTED",
        message: `Examination access opens at ${exam.startDateTime.toISOString()}.`,
      });
    }
    if (now >= exam.endDateTime) {
      throw new ForbiddenException({
        code: "EXAM_WINDOW_CLOSED",
        message: `Examination window closed at ${exam.endDateTime.toISOString()}.`,
      });
    }

    // 5. Student status check
    if (student.status !== StudentStatus.ACTIVE) {
      throw new ForbiddenException({
        code: "STUDENT_INACTIVE",
        message: "Student account is not active.",
      });
    }

    // 6. Issue short-lived, exam-scoped CBT_CANDIDATE token
    const ttlSeconds = Math.min(Math.max((exam.durationMinutes + 30) * 60, 1800), 14400);
    const candidateTokenPayload = {
      sub: student.id,
      studentId: student.id,
      tenantId: exam.tenantId,
      schoolId: exam.schoolId,
      examId: exam.id,
      credentialId: credential.id,
      tokenType: "CBT_CANDIDATE",
    };

    const candidateToken = await this.jwtService.signAsync(candidateTokenPayload, {
      expiresIn: ttlSeconds,
    });

    // 7. Start or resume attempt (enforces eligibility, single-attempt, and sitting-scoped invigilator verification)
    const attemptSession = await this.attemptService.startAttempt(candidateTokenPayload, {
      schoolId: exam.schoolId,
      examId: exam.id,
      studentId: student.id,
    });

    await this.repo.recordSuccessfulCredentialLogin(credential.id);

    const attemptId =
      (attemptSession as any)?.attempt?.id || (attemptSession as any)?.attemptId;

    return {
      candidateToken,
      expiresInSeconds: ttlSeconds,
      examId: exam.id,
      schoolId: exam.schoolId,
      attemptId,
      student: {
        id: student.id,
        firstName: student.firstName,
        lastName: student.lastName,
        studentNumber: student.studentNumber,
      },
    };
  }
}
