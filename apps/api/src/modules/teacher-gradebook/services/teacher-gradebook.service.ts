import { db } from "@schoolos/database";
import { GradebookPathwayService } from "./gradebook-pathway.service.js";
import {
    Injectable,
    Optional,
    ForbiddenException,
    NotFoundException,
    BadRequestException,
    ConflictException,
    UnprocessableEntityException,
} from "@nestjs/common";
import {
    Prisma,
    AssignmentRole,
    AssignmentStatus,
    PlatformRole,
    WorkflowStatus,
    ScoreProvenance,
} from "@schoolos/database";
import { TeacherGradebookRepository } from "../repositories/teacher-gradebook.repository.js";
import { ResultsEngineService } from "../../gradebook-config/services/results-engine.service.js";
import { extractRolesForSchool } from "../../common/auth/role-resolution.helper.js";
import {
    GetGradebookMatrixQueryDto,
    SaveDraftGradebookDto,
    SubmitGradebookDto,
    GetScoreAuditHistoryDto,
    HistoricalCorrectionDto,
} from "../dto/teacher-gradebook.dto.js";

export interface TeacherCohortAuth {
    tenantId: string;
    schoolId: string;
    userId: string;
    isPrimaryTeacher: boolean;
    role: string;
    assignmentId?: string;
}

@Injectable()
export class TeacherGradebookService {
    constructor(
        private readonly repo: TeacherGradebookRepository,
        private readonly resultsEngine: ResultsEngineService,
        private readonly pathwayService: GradebookPathwayService,
    ) { }

    /**
     * Authorizes the requesting user against the target class/arm/subject cohort.
     * Teachers must hold an ACTIVE TeacherSubjectAssignment.
     * Platform/School Admins have administrative oversight.
     */
    async authorizeTeacherAccess(
        userId: string,
        schoolId: string,
        cohort: { academicYearId: string; classId: string; subjectId: string; classArmId?: string | null }
    ): Promise<TeacherCohortAuth> {
        const user = await this.repo.client.user.findUnique({
            where: { id: userId },
            include: {
                tenantMemberships: {
                    where: { status: "ACTIVE" },
                    include: {
                        roleAssignments: {
                            include: { role: true },
                        },
                    },
                },
                schoolAccess: {
                    where: { status: "ACTIVE" },
                },
            },
        });

        if (!user || user.isSuspended || !user.isActive) {
            throw new ForbiddenException("Authenticated identity not found or suspended.");
        }

        const school = await this.repo.client.school.findUnique({ where: { id: schoolId } });
        if (!school) {
            throw new NotFoundException("School not found.");
        }

        // 1. Super Admin
        if (user.platformRole === PlatformRole.SUPER_ADMIN) {
            return {
                tenantId: school.tenantId,
                schoolId,
                userId,
                isPrimaryTeacher: true,
                role: "SUPER_ADMIN",
            };
        }

        // 2. Tenant / School Admin
        const membership = user.tenantMemberships.find((m) => m.tenantId === school.tenantId);
        if (!membership) {
            throw new ForbiddenException("User does not belong to this organization.");
        }

        const roleCodes = extractRolesForSchool(membership.roleAssignments, schoolId, school.tenantId);
        if (roleCodes.includes("TENANT_ADMIN")) {
            return {
                tenantId: school.tenantId,
                schoolId,
                userId,
                isPrimaryTeacher: true,
                role: "ADMIN",
            };
        }

        // All school-level actors (SCHOOL_ADMIN, TEACHER, etc.) must have an active schoolAccess record
        const hasSchoolAccess = user.schoolAccess.some((sa) => sa.schoolId === schoolId);
        if (!hasSchoolAccess) {
            throw new ForbiddenException("User lacks active authorization for this school.");
        }

        if (roleCodes.includes("SCHOOL_ADMIN")) {
            return {
                tenantId: school.tenantId,
                schoolId,
                userId,
                isPrimaryTeacher: true,
                role: "ADMIN",
            };
        }

        // 3. Teacher Subject Assignment Gate
        const assignment = await this.repo.findTeacherAssignment({
            tenantId: school.tenantId,
            schoolId,
            userId,
            academicYearId: cohort.academicYearId,
            classId: cohort.classId,
            subjectId: cohort.subjectId,
            classArmId: cohort.classArmId,
        });

        if (!assignment) {
            throw new ForbiddenException({
                code: "TEACHER_NOT_ASSIGNED",
                message: "You are not authorized to access or enter scores for this subject and class cohort.",
            });
        }

        const isPrimaryTeacher = assignment.role === AssignmentRole.PRIMARY;

        return {
            tenantId: school.tenantId,
            schoolId,
            userId,
            isPrimaryTeacher,
            role: assignment.role,
            assignmentId: assignment.id,
        };
    }

    // -------------------------------------------------------------
    // 0. GET CONTEXT OPTIONS FOR DEDICATED GRADEBOOK PORTAL
    // -------------------------------------------------------------

    async getContextOptions(userId: string, schoolId: string, requestedYearId?: string) {
        const user = await this.repo.client.user.findUnique({
            where: { id: userId },
            include: {
                tenantMemberships: {
                    where: { status: "ACTIVE" },
                    include: {
                        roleAssignments: {
                            include: { role: true },
                        },
                    },
                },
                schoolAccess: {
                    where: { status: "ACTIVE" },
                },
            },
        });

        if (!user || user.isSuspended || !user.isActive) {
            throw new ForbiddenException("Authenticated identity not found or suspended.");
        }

        const school = await this.repo.client.school.findUnique({ where: { id: schoolId } });
        if (!school) {
            throw new NotFoundException("School not found.");
        }

        const isSuperAdmin = user.platformRole === PlatformRole.SUPER_ADMIN;
        let isTenantAdmin = false;
        let isSchoolAdmin = false;

        if (!isSuperAdmin) {
            const membership = user.tenantMemberships.find((m) => m.tenantId === school.tenantId);
            if (!membership) {
                throw new ForbiddenException("User does not belong to this organization.");
            }

            const roleCodes = extractRolesForSchool(membership.roleAssignments, schoolId, school.tenantId);
            isTenantAdmin = roleCodes.includes("TENANT_ADMIN");

            if (!isTenantAdmin) {
                const hasSchoolAccess = user.schoolAccess.some((sa) => sa.schoolId === schoolId);
                if (!hasSchoolAccess) {
                    throw new ForbiddenException("User lacks active authorization for this school.");
                }
            }

            isSchoolAdmin = roleCodes.includes("SCHOOL_ADMIN");
        }

        const isAdmin = isSuperAdmin || isTenantAdmin || isSchoolAdmin;

        if (isAdmin) {
            // 1. Administrators discover all active years, terms, classes with arms, and subjects for the school
            const academicYears = await this.repo.client.academicYear.findMany({
                where: { tenantId: school.tenantId, schoolId, status: "ACTIVE" },
                include: {
                    terms: {
                        where: { status: "ACTIVE" },
                        orderBy: { startDate: "asc" },
                        select: { id: true, name: true, isCurrent: true, startDate: true, endDate: true },
                    },
                },
                orderBy: [{ isCurrent: "desc" }, { startDate: "desc" }],
            });

            const classes = await this.repo.client.class.findMany({
                where: { tenantId: school.tenantId, schoolId, status: "ACTIVE" },
                include: {
                    arms: {
                        where: { status: "ACTIVE" },
                        orderBy: { name: "asc" },
                        select: { id: true, name: true, code: true },
                    },
                },
                orderBy: [{ displayOrder: "asc" }, { name: "asc" }],
            });

            const subjects = await this.repo.client.subject.findMany({
                where: { tenantId: school.tenantId, schoolId, status: "ACTIVE" },
                orderBy: { name: "asc" },
                select: { id: true, name: true, code: true },
            });

            return {
                isAdmin: true,
                academicYears: academicYears.map((y) => ({
                    id: y.id,
                    name: y.name,
                    isCurrent: y.isCurrent,
                    terms: y.terms.map((t) => ({ id: t.id, name: t.name, isCurrent: t.isCurrent })),
                })),
                classes: classes.map((c) => ({
                    id: c.id,
                    name: c.name,
                    code: c.code,
                    arms: c.arms.map((a) => ({ id: a.id, name: a.name, code: a.code })),
                })),
                subjects: subjects.map((s) => ({ id: s.id, name: s.name, code: s.code })),
            };
        }

        // 2. Teachers (and Principals without SCHOOL_ADMIN): scoped strictly to active assignments
        const staffProfile = await this.repo.client.staffProfile.findFirst({
            where: {
                tenantId: school.tenantId,
                schoolId,
                userId,
                status: "ACTIVE",
            },
        });

        if (!staffProfile) {
            return {
                isAdmin: false,
                academicYears: [],
                classes: [],
                subjects: [],
                assignments: [],
            };
        }

        const assignments = await this.repo.client.teacherSubjectAssignment.findMany({
            where: {
                tenantId: school.tenantId,
                schoolId,
                staffProfileId: staffProfile.id,
                status: "ACTIVE",
                ...(requestedYearId ? { academicYearId: requestedYearId } : {}),
            },
            include: {
                academicYear: {
                    include: {
                        terms: {
                            where: { status: "ACTIVE" },
                            orderBy: { startDate: "asc" },
                            select: { id: true, name: true, isCurrent: true },
                        },
                    },
                },
                class: {
                    include: {
                        arms: {
                            where: { status: "ACTIVE" },
                            orderBy: { name: "asc" },
                            select: { id: true, name: true, code: true },
                        },
                    },
                },
                classArm: {
                    select: { id: true, name: true, code: true },
                },
                subject: {
                    select: { id: true, name: true, code: true },
                },
            },
        });

        const yearMap = new Map<string, any>();
        const classMap = new Map<string, any>();
        const subjectMap = new Map<string, any>();
        const assignmentSummaries: Array<{
            academicYearId: string;
            classId: string;
            classArmId: string | null;
            subjectId: string;
            role: string;
        }> = [];

        for (const a of assignments) {
            if (a.academicYear && !yearMap.has(a.academicYear.id)) {
                yearMap.set(a.academicYear.id, {
                    id: a.academicYear.id,
                    name: a.academicYear.name,
                    isCurrent: a.academicYear.isCurrent,
                    terms: a.academicYear.terms.map((t) => ({ id: t.id, name: t.name, isCurrent: t.isCurrent })),
                });
            }

            if (a.class) {
                if (!classMap.has(a.class.id)) {
                    classMap.set(a.class.id, {
                        id: a.class.id,
                        name: a.class.name,
                        code: a.class.code,
                        arms: [],
                    });
                }
                const clsObj = classMap.get(a.class.id);
                if (a.classArm) {
                    if (!clsObj.arms.some((arm: any) => arm.id === a.classArm!.id)) {
                        clsObj.arms.push({ id: a.classArm.id, name: a.classArm.name, code: a.classArm.code });
                    }
                } else if (a.class.arms && a.class.arms.length > 0) {
                    for (const arm of a.class.arms) {
                        if (!clsObj.arms.some((existingArm: any) => existingArm.id === arm.id)) {
                            clsObj.arms.push({ id: arm.id, name: arm.name, code: arm.code });
                        }
                    }
                }
            }

            if (a.subject && !subjectMap.has(a.subject.id)) {
                subjectMap.set(a.subject.id, {
                    id: a.subject.id,
                    name: a.subject.name,
                    code: a.subject.code,
                });
            }

            assignmentSummaries.push({
                academicYearId: a.academicYearId,
                classId: a.classId,
                classArmId: a.classArmId,
                subjectId: a.subjectId,
                role: a.role,
            });
        }

        return {
            isAdmin: false,
            academicYears: Array.from(yearMap.values()),
            classes: Array.from(classMap.values()),
            subjects: Array.from(subjectMap.values()),
            assignments: assignmentSummaries,
        };
    }

    // -------------------------------------------------------------
    // 1. GET GRADEBOOK SCORE MATRIX
    // -------------------------------------------------------------

    async getMatrix(userId: string, query: GetGradebookMatrixQueryDto) {
        const auth = await this.authorizeTeacherAccess(userId, query.schoolId, {
            academicYearId: query.academicYearId,
            classId: query.classId,
            subjectId: query.subjectId,
            classArmId: query.classArmId,
        });

        const targetArmId = query.classArmId || null;

        // Fetch components
        const components = await this.repo.getApplicableComponents({
            tenantId: auth.tenantId,
            schoolId: auth.schoolId,
            academicYearId: query.academicYearId,
            termId: query.termId,
            classId: query.classId,
            subjectId: query.subjectId,
            classArmId: targetArmId,
        });

        // Fetch enrolled students
        const rawEnrollments = await this.repo.getEnrolledStudents({
            tenantId: auth.tenantId,
            schoolId: auth.schoolId,
            academicYearId: query.academicYearId,
            classId: query.classId,
            classArmId: targetArmId,
        });

        let enrollments = rawEnrollments;
        if (rawEnrollments.length > 0) {
            const offering = await db.classSubjectOffering.findFirst({
                where: {
                    tenantId: auth.tenantId,
                    schoolId: auth.schoolId,
                    academicYearId: query.academicYearId,
                    classId: query.classId,
                    subjectId: query.subjectId,
                    status: "ACTIVE",
                },
                select: { id: true, classId: true, classArmId: true, subjectGroupId: true, offeringType: true },
            });
            if (offering) {
                const selections = await db.studentSubjectSelection.findMany({
                    where: {
                        enrollmentId: { in: rawEnrollments.map((e) => e.id) },
                        classSubjectOfferingId: offering.id,
                        status: "ACTIVE",
                    },
                    select: { enrollmentId: true },
                });
                const selMap = new Map<string, Set<string>>();
                for (const sel of selections) {
                    if (!selMap.has(sel.enrollmentId)) selMap.set(sel.enrollmentId, new Set());
                    selMap.get(sel.enrollmentId)!.add(offering.id);
                }
                enrollments = this.pathwayService.filterEligibleRoster(rawEnrollments as any, offering, selMap) as any;
            }
        }

        const enrollmentIds = enrollments.map((e) => e.id);
        const groupIds = Array.from(
            new Set(enrollments.map((e: any) => e.subjectGroupId).filter(Boolean))
        ) as string[];
        const subjectGroupMap = new Map<string, { id: string; name: string; code: string }>();
        if (groupIds.length > 0) {
            const groups = await db.subjectGroup.findMany({
                where: { id: { in: groupIds }, tenantId: auth.tenantId, schoolId: auth.schoolId },
                select: { id: true, name: true, code: true },
            });
            for (const g of groups) subjectGroupMap.set(g.id, g);
        }

        // Fetch existing subject results and scores
        const subjectResults = await this.repo.getSubjectResults({
            tenantId: auth.tenantId,
            schoolId: auth.schoolId,
            academicYearId: query.academicYearId,
            termId: query.termId,
            enrollmentIds,
            subjectId: query.subjectId,
        });

        const resultMap = new Map(subjectResults.map((sr) => [sr.enrollmentId, sr]));

        // Fetch submission status
        const submission = await this.repo.getSubmission({
            tenantId: auth.tenantId,
            schoolId: auth.schoolId,
            academicYearId: query.academicYearId,
            termId: query.termId,
            classId: query.classId,
            subjectId: query.subjectId,
            classArmId: targetArmId,
        });

        const submissionStatus = submission?.status || WorkflowStatus.DRAFT;
        const isLocked = submissionStatus !== WorkflowStatus.DRAFT && submissionStatus !== WorkflowStatus.REJECTED;

        // Assemble student rows
        const students = enrollments.map((enrollment) => {
            const result = resultMap.get(enrollment.id);
            const scoresRecord: Record<string, any> = {};

            if (result && result.scores) {
                for (const s of result.scores) {
                    scoresRecord[s.assessmentComponentId] = {
                        id: s.id,
                        score: s.score !== null ? Number(s.score) : null,
                        maxScore: Number(s.maxScore),
                        weight: Number(s.weight),
                        isAbsent: s.isAbsent,
                        isExempt: s.isExempt,
                        provenance: s.provenance,
                        version: s.version,
                    };
                }
            }

            return {
                studentId: enrollment.student.id,
                enrollmentId: enrollment.id,
                studentNumber: enrollment.student.studentNumber,
                subjectGroup: (enrollment as any).subjectGroupId
                    ? subjectGroupMap.get((enrollment as any).subjectGroupId) || null
                    : null,
                firstName: enrollment.student.firstName,
                lastName: enrollment.student.lastName,
                middleName: enrollment.student.middleName,
                photoUrl: enrollment.student.photoUrl,
                subjectResultId: result?.id || null,
                expectedVersion: result?.version || 1,
                scores: scoresRecord,
                totalScore: result?.totalScore !== null && result?.totalScore !== undefined ? Number(result.totalScore) : null,
                letterGrade: result?.letterGrade || null,
                remark: result?.remark || null,
                isIncomplete: result ? result.isIncomplete : true,
            };
        });

        return {
            components,
            students,
            submission: {
                id: submission?.id || null,
                status: submissionStatus,
                version: submission?.version || 1,
                submittedBy: submission?.submittedBy || null,
                submittedAt: submission?.submittedAt || null,
                canSubmit: !isLocked && auth.isPrimaryTeacher,
                isPrimaryTeacher: auth.isPrimaryTeacher,
                assignmentRole: auth.role,
            },
            permissions: {
                role: auth.role,
                isPrimaryTeacher: auth.isPrimaryTeacher,
                canEdit: !isLocked,
                canSubmit: !isLocked && auth.isPrimaryTeacher,
            },
        };
    }

    // -------------------------------------------------------------
    // 2. SAVE DRAFT SCORES (AUTOSAVE & MANUAL SAVE)
    // -------------------------------------------------------------

    async saveDraft(userId: string, dto: SaveDraftGradebookDto) {
        const auth = await this.authorizeTeacherAccess(userId, dto.schoolId, {
            academicYearId: dto.academicYearId,
            classId: dto.classId,
            subjectId: dto.subjectId,
            classArmId: dto.classArmId,
        });

        const targetArmId = dto.classArmId || null;

        // Check submission status
        const submission = await this.repo.getSubmission({
            tenantId: auth.tenantId,
            schoolId: auth.schoolId,
            academicYearId: dto.academicYearId,
            termId: dto.termId,
            classId: dto.classId,
            subjectId: dto.subjectId,
            classArmId: targetArmId,
        });

        if (submission && submission.status !== WorkflowStatus.DRAFT && submission.status !== WorkflowStatus.REJECTED) {
            throw new ConflictException({
                code: "GRADEBOOK_LOCKED",
                message: `Cannot edit scores: Gradebook has already been submitted or published (status: ${submission.status}).`,
            });
        }

        // Resolve applicable components for scope and bounds validation
        const applicableComponents = await this.repo.getApplicableComponents({
            tenantId: auth.tenantId,
            schoolId: auth.schoolId,
            academicYearId: dto.academicYearId,
            termId: dto.termId,
            classId: dto.classId,
            subjectId: dto.subjectId,
            classArmId: targetArmId,
        });

        const componentMap = new Map(applicableComponents.map((c) => [c.id, c]));

        // Normalize entries: support both grouped entries and flat scores array
        let entries = dto.entries;
        if (!entries || entries.length === 0) {
            if (dto.scores && dto.scores.length > 0) {
                const enrollments = await this.repo.getEnrolledStudents({
                    tenantId: auth.tenantId,
                    schoolId: auth.schoolId,
                    academicYearId: dto.academicYearId,
                    classId: dto.classId,
                    classArmId: targetArmId,
                });
                const enrollmentMap = new Map(enrollments.map((e) => [e.student.id, e.id]));

                const studentGroups = new Map<string, typeof dto.scores>();
                for (const sc of dto.scores) {
                    if (!studentGroups.has(sc.studentId)) {
                        studentGroups.set(sc.studentId, []);
                    }
                    studentGroups.get(sc.studentId)!.push(sc);
                }

                entries = [];
                for (const [studentId, scList] of studentGroups.entries()) {
                    const enrolId = scList[0].enrollmentId || enrollmentMap.get(studentId);
                    if (!enrolId) {
                        throw new BadRequestException(`Student ${studentId} is not enrolled in this class cohort.`);
                    }
                    const expVer = scList[0].expectedVersion !== undefined ? scList[0].expectedVersion : 1;
                    entries.push({
                        studentId,
                        enrollmentId: enrolId,
                        expectedVersion: expVer,
                        scores: scList.map((s) => ({
                            assessmentComponentId: s.assessmentComponentId,
                            score: s.score,
                            isAbsent: s.isAbsent,
                            isExempt: s.isExempt,
                            reason: s.reason,
                        })),
                    });
                }
            } else {
                throw new BadRequestException("Either 'entries' or 'scores' must be provided.");
            }
        }

        // Validate score ranges, absence/exemption, and component scope matching
        for (const entry of entries) {
            for (const s of entry.scores) {
                const comp = componentMap.get(s.assessmentComponentId);
                if (!comp) {
                    throw new UnprocessableEntityException({
                        code: "COMPONENT_SCOPE_MISMATCH",
                        message: `Assessment component ${s.assessmentComponentId} does not belong to this class and subject cohort.`,
                    });
                }

                if (s.isAbsent && s.isExempt) {
                    throw new BadRequestException({
                        code: "SCORE_ABSENT_EXEMPT_CONFLICT",
                        message: `A student cannot be marked as both absent and exempt for component '${comp.title}'.`,
                    });
                }

                if (s.score !== null && s.score !== undefined) {
                    if (s.score < 0 || s.score > comp.maxScore) {
                        throw new BadRequestException({
                            code: "SCORE_OUT_OF_RANGE",
                            message: `Score ${s.score} for component '${comp.title}' exceeds permitted range [0, ${comp.maxScore}].`,
                        });
                    }
                }
            }
        }

        // Execute atomic save within transaction
        return this.repo.executeInTransaction(async (tx) => {
            // 1. Row lock on parent Class to synchronize with configuration mutations and competing submissions
            await this.repo.lockParentClass(tx, dto.classId);

            // 1b. Re-verify submission status under the class lock (authoritative integrity check)
            if (targetArmId !== null) {
                // Arm-specific gradebook save: check exact arm submission
                const armSubm = await tx.gradebookSubmission.findFirst({
                    where: {
                        tenantId: auth.tenantId,
                        schoolId: auth.schoolId,
                        academicYearId: dto.academicYearId,
                        termId: dto.termId,
                        classId: dto.classId,
                        classArmId: targetArmId,
                        subjectId: dto.subjectId,
                    },
                });
                if (armSubm && armSubm.status !== WorkflowStatus.DRAFT && armSubm.status !== WorkflowStatus.REJECTED) {
                    throw new ConflictException({
                        code: "GRADEBOOK_LOCKED",
                        message: `Cannot edit scores: Arm gradebook has already been submitted or locked (status: ${armSubm.status}).`,
                    });
                }

                // Also check if parent class-wide gradebook was submitted
                const classWideSubm = await tx.gradebookSubmission.findFirst({
                    where: {
                        tenantId: auth.tenantId,
                        schoolId: auth.schoolId,
                        academicYearId: dto.academicYearId,
                        termId: dto.termId,
                        classId: dto.classId,
                        classArmId: null,
                        subjectId: dto.subjectId,
                    },
                });
                if (classWideSubm && classWideSubm.status !== WorkflowStatus.DRAFT && classWideSubm.status !== WorkflowStatus.REJECTED) {
                    throw new ConflictException({
                        code: "GRADEBOOK_LOCKED",
                        message: `Cannot edit scores: Parent class-wide gradebook has already been submitted or locked (status: ${classWideSubm.status}).`,
                    });
                }
            } else {
                // Class-wide gradebook save: check class-wide submission
                const classWideSubm = await tx.gradebookSubmission.findFirst({
                    where: {
                        tenantId: auth.tenantId,
                        schoolId: auth.schoolId,
                        academicYearId: dto.academicYearId,
                        termId: dto.termId,
                        classId: dto.classId,
                        classArmId: null,
                        subjectId: dto.subjectId,
                    },
                });
                if (classWideSubm && classWideSubm.status !== WorkflowStatus.DRAFT && classWideSubm.status !== WorkflowStatus.REJECTED) {
                    throw new ConflictException({
                        code: "GRADEBOOK_LOCKED",
                        message: `Cannot edit scores: Class-wide gradebook has already been submitted or locked (status: ${classWideSubm.status}).`,
                    });
                }

                // Also check if any arm of this class was individually submitted or locked
                const lockedArmSubmissions = await tx.gradebookSubmission.findMany({
                    where: {
                        tenantId: auth.tenantId,
                        schoolId: auth.schoolId,
                        academicYearId: dto.academicYearId,
                        termId: dto.termId,
                        classId: dto.classId,
                        subjectId: dto.subjectId,
                        classArmId: { not: null },
                        status: { not: WorkflowStatus.DRAFT },
                    },
                });
                if (lockedArmSubmissions.length > 0) {
                    const lockedArmIds = new Set(lockedArmSubmissions.map((s) => s.classArmId));
                    const entryEnrollmentIds = entries.map((e) => e.enrollmentId);
                    const studentArmEnrollments = await tx.studentEnrollment.findMany({
                        where: { id: { in: entryEnrollmentIds } },
                        select: { id: true, classArmId: true, student: { select: { firstName: true, lastName: true } } },
                    });
                    const conflictingStudent = studentArmEnrollments.find(
                        (se) => se.classArmId && lockedArmIds.has(se.classArmId)
                    );
                    if (conflictingStudent) {
                        throw new ConflictException({
                            code: "GRADEBOOK_LOCKED",
                            message: `Cannot edit scores: Student ${conflictingStudent.student.firstName} ${conflictingStudent.student.lastName} belongs to an arm gradebook that has already been submitted or locked.`,
                        });
                    }
                }
            }

            // 1c. Re-verify component applicability under the class lock
            const usedComponentIds = Array.from(
                new Set(entries.flatMap((e) => e.scores.map((s) => s.assessmentComponentId)))
            );
            const activeComponents = await tx.assessmentComponent.findMany({
                where: {
                    id: { in: usedComponentIds },
                    tenantId: auth.tenantId,
                    schoolId: auth.schoolId,
                    academicYearId: dto.academicYearId,
                    termId: dto.termId,
                    classId: dto.classId,
                    subjectId: dto.subjectId,
                    OR: [
                        { classArmId: targetArmId },
                        { classArmId: null },
                    ],
                },
            });
            if (activeComponents.length !== usedComponentIds.length) {
                throw new UnprocessableEntityException({
                    code: "COMPONENT_SCOPE_MISMATCH",
                    message: "One or more assessment components are no longer active or have been altered.",
                });
            }

            const updatedVersions: Record<string, number> = {};
            const calculatedSummaries: Record<string, {
                totalScore: number | null;
                letterGrade: string | null;
                remark: string | null;
                isIncomplete: boolean;
            }> = {};
            const savedScoresList: Array<{
                studentId: string;
                assessmentComponentId: string;
                version: number;
                provenance: ScoreProvenance;
            }> = [];

            for (const entry of entries) {
                // Find existing SubjectResult
                let subjectResult = await tx.subjectResult.findFirst({
                    where: {
                        tenantId: auth.tenantId,
                        schoolId: auth.schoolId,
                        academicYearId: dto.academicYearId,
                        termId: dto.termId,
                        enrollmentId: entry.enrollmentId,
                        subjectId: dto.subjectId,
                    },
                    include: {
                        scores: true,
                    },
                });

                if (subjectResult) {
                    // Optimistic Concurrency Check
                    if (subjectResult.version !== entry.expectedVersion) {
                        throw new ConflictException({
                            code: "STALE_RECORD_CONFLICT",
                            message: `Stale record conflict for student enrollment ${entry.enrollmentId}: expected version ${entry.expectedVersion}, but database has version ${subjectResult.version}. Please reload latest data.`,
                        });
                    }
                } else {
                    let subjectGroupIdSnapshot: string | null = null;
                    const offering = await tx.classSubjectOffering.findFirst({
                        where: {
                            tenantId: auth.tenantId,
                            schoolId: auth.schoolId,
                            academicYearId: dto.academicYearId,
                            classId: dto.classId,
                            subjectId: dto.subjectId,
                            status: "ACTIVE",
                        },
                        select: { id: true, classId: true, classArmId: true, subjectGroupId: true, offeringType: true },
                    });
                    const enrollmentRecord = await tx.studentEnrollment.findFirst({
                        where: { id: entry.enrollmentId, tenantId: auth.tenantId, schoolId: auth.schoolId },
                        select: { id: true, classId: true, classArmId: true, subjectGroupId: true },
                    });
                    if (offering && enrollmentRecord) {
                        const activeSel = await tx.studentSubjectSelection.findMany({
                            where: { enrollmentId: enrollmentRecord.id, classSubjectOfferingId: offering.id, status: "ACTIVE" },
                            select: { classSubjectOfferingId: true },
                        });
                        const resolved = await this.pathwayService.resolveScoreEntryPathwaySnapshot({
                            tenantId: auth.tenantId,
                            schoolId: auth.schoolId,
                            enrollment: enrollmentRecord,
                            offering,
                            activeSelectionOfferingIds: new Set(activeSel.map((s) => s.classSubjectOfferingId)),
                            overrideSubjectGroupId: (entry as any).overrideSubjectGroupId ?? null,
                            actorUserId: userId,
                        });
                        subjectGroupIdSnapshot = resolved.subjectGroupIdSnapshot;
                    }

                    // Create initial SubjectResult
                    subjectResult = await tx.subjectResult.create({
                        data: {
                            tenantId: auth.tenantId,
                            schoolId: auth.schoolId,
                            academicYearId: dto.academicYearId,
                            termId: dto.termId,
                            enrollmentId: entry.enrollmentId,
                            subjectId: dto.subjectId,
                            subjectGroupId: subjectGroupIdSnapshot,
                            version: 1,
                            isIncomplete: true,
                        },
                        include: {
                            scores: true,
                        },
                    });
                }

                const existingScoresMap = new Map(subjectResult.scores.map((s) => [s.assessmentComponentId, s]));

                for (const s of entry.scores) {
                    const comp = componentMap.get(s.assessmentComponentId)!;
                    const existingScore = existingScoresMap.get(s.assessmentComponentId);

                    const newScoreVal = s.score !== null && s.score !== undefined ? new Prisma.Decimal(s.score.toString()) : null;

                    if (existingScore) {
                        // Check for audit-log-worthy mutations
                        const scoreChanged = (existingScore.score === null && newScoreVal !== null) ||
                            (existingScore.score !== null && newScoreVal === null) ||
                            (existingScore.score !== null && newScoreVal !== null && !existingScore.score.equals(newScoreVal));
                        const absentChanged = existingScore.isAbsent !== s.isAbsent;
                        const exemptChanged = existingScore.isExempt !== s.isExempt;

                        if (scoreChanged || absentChanged || exemptChanged) {
                            const targetProvenance =
                                existingScore.provenance === ScoreProvenance.CBT
                                    ? ScoreProvenance.CBT_MANUAL_OVERRIDE
                                    : existingScore.provenance;

                            const customReason = s.reason?.trim() || dto.reason?.trim();
                            const defaultReason =
                                existingScore.provenance === ScoreProvenance.CBT ||
                                    existingScore.provenance === ScoreProvenance.CBT_MANUAL_OVERRIDE
                                    ? "Teacher draft score edit (CBT manual override)"
                                    : "Teacher draft score edit";

                            const auditReason = customReason || defaultReason;

                            await tx.scoreAuditLog.create({
                                data: {
                                    tenantId: auth.tenantId,
                                    schoolId: auth.schoolId,
                                    subjectResultId: subjectResult.id,
                                    assessmentScoreId: existingScore.id,
                                    studentId: entry.studentId,
                                    actorUserId: userId,
                                    actorRole: auth.role,
                                    previousScore: existingScore.score,
                                    newScore: newScoreVal,
                                    previousIsAbsent: existingScore.isAbsent,
                                    newIsAbsent: s.isAbsent,
                                    previousIsExempt: existingScore.isExempt,
                                    newIsExempt: s.isExempt,
                                    reason: auditReason,
                                },
                            });

                            const nextVersion = existingScore.version + 1;
                            await tx.assessmentScore.update({
                                where: { id: existingScore.id },
                                data: {
                                    score: newScoreVal,
                                    isAbsent: s.isAbsent,
                                    isExempt: s.isExempt,
                                    provenance: targetProvenance,
                                    version: nextVersion,
                                },
                            });
                            savedScoresList.push({
                                studentId: entry.studentId,
                                assessmentComponentId: s.assessmentComponentId,
                                version: nextVersion,
                                provenance: targetProvenance,
                            });
                        } else {
                            savedScoresList.push({
                                studentId: entry.studentId,
                                assessmentComponentId: s.assessmentComponentId,
                                version: existingScore.version,
                                provenance: existingScore.provenance,
                            });
                        }
                    } else {
                        // Create new AssessmentScore
                        const createdScore = await tx.assessmentScore.create({
                            data: {
                                tenantId: auth.tenantId,
                                schoolId: auth.schoolId,
                                subjectResultId: subjectResult.id,
                                assessmentComponentId: s.assessmentComponentId,
                                score: newScoreVal,
                                maxScore: new Prisma.Decimal(comp.maxScore.toString()),
                                weight: new Prisma.Decimal(comp.weight.toString()),
                                isAbsent: s.isAbsent,
                                isExempt: s.isExempt,
                                provenance: ScoreProvenance.MANUAL,
                                version: 1,
                            },
                        });

                        savedScoresList.push({
                            studentId: entry.studentId,
                            assessmentComponentId: s.assessmentComponentId,
                            version: 1,
                            provenance: ScoreProvenance.MANUAL,
                        });

                        const customReason = s.reason?.trim() || dto.reason?.trim();
                        const auditReason = customReason || "Initial draft score entry";

                        await tx.scoreAuditLog.create({
                            data: {
                                tenantId: auth.tenantId,
                                schoolId: auth.schoolId,
                                subjectResultId: subjectResult.id,
                                assessmentScoreId: createdScore.id,
                                studentId: entry.studentId,
                                actorUserId: userId,
                                actorRole: auth.role,
                                previousScore: null,
                                newScore: newScoreVal,
                                previousIsAbsent: false,
                                newIsAbsent: s.isAbsent,
                                previousIsExempt: false,
                                newIsExempt: s.isExempt,
                                reason: auditReason,
                            },
                        });
                    }
                }

                // Results Engine authoritative calculation
                const calcResult = await this.resultsEngine.recalculateSubjectResult(tx, {
                    tenantId: auth.tenantId,
                    schoolId: auth.schoolId,
                    subjectResultId: subjectResult.id,
                });

                updatedVersions[entry.studentId] = calcResult.subjectResult.version;
                calculatedSummaries[entry.studentId] = {
                    totalScore: calcResult.subjectResult.totalScore !== null && calcResult.subjectResult.totalScore !== undefined
                        ? Number(calcResult.subjectResult.totalScore)
                        : null,
                    letterGrade: calcResult.subjectResult.letterGrade || null,
                    remark: calcResult.subjectResult.remark || null,
                    isIncomplete: Boolean(calcResult.subjectResult.isIncomplete),
                };
            }

            // Ensure GradebookSubmission exists in DRAFT status
            const existingSubm = await tx.gradebookSubmission.findFirst({
                where: {
                    tenantId: auth.tenantId,
                    schoolId: auth.schoolId,
                    academicYearId: dto.academicYearId,
                    termId: dto.termId,
                    classId: dto.classId,
                    classArmId: targetArmId,
                    subjectId: dto.subjectId,
                },
            });

            if (!existingSubm) {
                await tx.gradebookSubmission.create({
                    data: {
                        tenantId: auth.tenantId,
                        schoolId: auth.schoolId,
                        academicYearId: dto.academicYearId,
                        termId: dto.termId,
                        classId: dto.classId,
                        classArmId: targetArmId,
                        subjectId: dto.subjectId,
                        status: WorkflowStatus.DRAFT,
                        version: 1,
                    },
                });
            }

            // Invalidate any existing comments for students whose scores were updated
            const modifiedStudentIds = Object.keys(updatedVersions);
            if (modifiedStudentIds.length > 0) {
                await tx.studentReportCardComment.updateMany({
                    where: {
                        tenantId: auth.tenantId,
                        schoolId: auth.schoolId,
                        academicYearId: dto.academicYearId,
                        termId: dto.termId,
                        studentId: { in: modifiedStudentIds },
                    },
                    data: {
                        isStale: true,
                        status: "NEEDS_REVISION",
                        staleReason: "Gradebook scores modified. Previous comment requires re-evaluation.",
                    },
                });
            }

            return {
                success: true,
                status: "DRAFT",
                scores: savedScoresList,
                updatedVersions,
                calculations: calculatedSummaries,
            };
        });
    }

    // -------------------------------------------------------------
    // 3. SUBMIT GRADEBOOK (PRIMARY TEACHER GATE)
    // -------------------------------------------------------------

    async submitGradebook(userId: string, dto: SubmitGradebookDto) {
        const auth = await this.authorizeTeacherAccess(userId, dto.schoolId, {
            academicYearId: dto.academicYearId,
            classId: dto.classId,
            subjectId: dto.subjectId,
            classArmId: dto.classArmId,
        });

        // Primary Teacher Gate
        if (!auth.isPrimaryTeacher) {
            throw new ForbiddenException({
                code: "PRIMARY_TEACHER_REQUIRED",
                message: "Only the designated primary teacher may submit the gradebook. Co-teachers and assistants may only save drafts.",
            });
        }

        const targetArmId = dto.classArmId || null;

        // Check submission state
        const submission = await this.repo.getSubmission({
            tenantId: auth.tenantId,
            schoolId: auth.schoolId,
            academicYearId: dto.academicYearId,
            termId: dto.termId,
            classId: dto.classId,
            subjectId: dto.subjectId,
            classArmId: targetArmId,
        });

        if (submission && submission.status !== WorkflowStatus.DRAFT && submission.status !== WorkflowStatus.REJECTED) {
            throw new ConflictException({
                code: "GRADEBOOK_NOT_DRAFT",
                message: `Gradebook is currently in status '${submission.status}' and cannot be submitted.`,
            });
        }

        // Completeness verification across all enrolled students
        const applicableComponents = await this.repo.getApplicableComponents({
            tenantId: auth.tenantId,
            schoolId: auth.schoolId,
            academicYearId: dto.academicYearId,
            termId: dto.termId,
            classId: dto.classId,
            subjectId: dto.subjectId,
            classArmId: targetArmId,
        });

        if (applicableComponents.length === 0) {
            throw new BadRequestException({
                code: "NO_COMPONENTS_CONFIGURED",
                message: "Cannot submit gradebook: No assessment components configured for this cohort.",
            });
        }

        const enrollments = await this.repo.getEnrolledStudents({
            tenantId: auth.tenantId,
            schoolId: auth.schoolId,
            academicYearId: dto.academicYearId,
            classId: dto.classId,
            classArmId: targetArmId,
        });

        if (enrollments.length === 0) {
            throw new BadRequestException({
                code: "NO_ENROLLED_STUDENTS",
                message: "Cannot submit gradebook: No active enrolled students found in this class cohort.",
            });
        }

        const enrollmentIds = enrollments.map((e) => e.id);
        const groupIds = Array.from(
            new Set(enrollments.map((e: any) => e.subjectGroupId).filter(Boolean))
        ) as string[];
        const subjectGroupMap = new Map<string, { id: string; name: string; code: string }>();
        if (groupIds.length > 0) {
            const groups = await db.subjectGroup.findMany({
                where: { id: { in: groupIds }, tenantId: auth.tenantId, schoolId: auth.schoolId },
                select: { id: true, name: true, code: true },
            });
            for (const g of groups) subjectGroupMap.set(g.id, g);
        }
        const subjectResults = await this.repo.getSubjectResults({
            tenantId: auth.tenantId,
            schoolId: auth.schoolId,
            academicYearId: dto.academicYearId,
            termId: dto.termId,
            enrollmentIds,
            subjectId: dto.subjectId,
        });

        const resultMap = new Map(subjectResults.map((sr) => [sr.enrollmentId, sr]));
        const incompleteStudents: string[] = [];

        for (const enrollment of enrollments) {
            const result = resultMap.get(enrollment.id);
            if (!result) {
                incompleteStudents.push(`${enrollment.student.firstName} ${enrollment.student.lastName} (${enrollment.student.studentNumber}): No scores recorded`);
                continue;
            }

            const scoreMap = new Map(result.scores.map((s) => [s.assessmentComponentId, s]));
            for (const comp of applicableComponents) {
                const sc = scoreMap.get(comp.id);
                if (!sc || (sc.score === null && !sc.isAbsent && !sc.isExempt)) {
                    incompleteStudents.push(`${enrollment.student.firstName} ${enrollment.student.lastName}: Missing '${comp.title}'`);
                    break;
                }
            }
        }

        if (incompleteStudents.length > 0) {
            throw new UnprocessableEntityException({
                code: "INCOMPLETE_GRADEBOOK",
                message: `Cannot submit gradebook: ${incompleteStudents.length} student(s) have incomplete assessment records. All components must be recorded (scored, absent, or exempt) prior to submission.`,
                incompleteStudents,
            });
        }

        // Submit in transaction
        return this.repo.executeInTransaction(async (tx) => {
            await this.repo.lockParentClass(tx, dto.classId);

            const existingSubm = await tx.gradebookSubmission.findFirst({
                where: {
                    tenantId: auth.tenantId,
                    schoolId: auth.schoolId,
                    academicYearId: dto.academicYearId,
                    termId: dto.termId,
                    classId: dto.classId,
                    classArmId: targetArmId,
                    subjectId: dto.subjectId,
                },
            });

            if (existingSubm && existingSubm.status !== WorkflowStatus.DRAFT && existingSubm.status !== WorkflowStatus.REJECTED) {
                throw new ConflictException({
                    code: "GRADEBOOK_NOT_DRAFT",
                    message: `Gradebook is currently in status '${existingSubm.status}' and cannot be submitted.`,
                });
            }

            // If submitting an arm gradebook, ensure parent class-wide is not already submitted/locked
            if (targetArmId !== null) {
                const classWideSubm = await tx.gradebookSubmission.findFirst({
                    where: {
                        tenantId: auth.tenantId,
                        schoolId: auth.schoolId,
                        academicYearId: dto.academicYearId,
                        termId: dto.termId,
                        classId: dto.classId,
                        classArmId: null,
                        subjectId: dto.subjectId,
                    },
                });
                if (classWideSubm && classWideSubm.status !== WorkflowStatus.DRAFT) {
                    throw new ConflictException({
                        code: "GRADEBOOK_NOT_DRAFT",
                        message: `Parent class-wide gradebook is currently in status '${classWideSubm.status}' and cannot be submitted.`,
                    });
                }
            }

            let updatedSubm;
            if (existingSubm) {
                updatedSubm = await tx.gradebookSubmission.update({
                    where: { id: existingSubm.id },
                    data: {
                        status: WorkflowStatus.SUBMITTED,
                        submittedBy: userId,
                        submittedAt: new Date(),
                        version: { increment: 1 },
                    },
                });
            } else {
                updatedSubm = await tx.gradebookSubmission.create({
                    data: {
                        tenantId: auth.tenantId,
                        schoolId: auth.schoolId,
                        academicYearId: dto.academicYearId,
                        termId: dto.termId,
                        classId: dto.classId,
                        classArmId: targetArmId,
                        subjectId: dto.subjectId,
                        status: WorkflowStatus.SUBMITTED,
                        submittedBy: userId,
                        submittedAt: new Date(),
                        version: 1,
                    },
                });
            }

            // Record WorkflowAuditLog
            await tx.workflowAuditLog.create({
                data: {
                    tenantId: auth.tenantId,
                    schoolId: auth.schoolId,
                    gradebookSubmissionId: updatedSubm.id,
                    actorUserId: userId,
                    actorRole: auth.isPrimaryTeacher ? "PRIMARY_TEACHER" : "ADMIN",
                    fromStatus: existingSubm ? existingSubm.status : WorkflowStatus.DRAFT,
                    toStatus: WorkflowStatus.SUBMITTED,
                    reason: "Teacher submitted gradebook for administrative review",
                },
            });

            return {
                success: true,
                submissionId: updatedSubm.id,
                status: WorkflowStatus.SUBMITTED,
                submittedAt: updatedSubm.submittedAt,
            };
        });
    }

    // -------------------------------------------------------------
    // 4. GET SCORE AUDIT HISTORY (CHRONOLOGICAL AUDIT TRAIL)
    // -------------------------------------------------------------

    async getScoreAuditHistory(userId: string, dto: GetScoreAuditHistoryDto) {
        const auth = await this.authorizeTeacherAccess(userId, dto.schoolId, {
            academicYearId: dto.academicYearId,
            classId: dto.classId,
            subjectId: dto.subjectId,
            classArmId: dto.classArmId,
        });

        // Verify student enrollment
        const enrollment = await this.repo.client.studentEnrollment.findFirst({
            where: {
                tenantId: auth.tenantId,
                schoolId: auth.schoolId,
                studentId: dto.studentId,
                academicYearId: dto.academicYearId,
                classId: dto.classId,
                ...(dto.classArmId ? { classArmId: dto.classArmId } : {}),
            },
        });

        if (!enrollment) {
            throw new BadRequestException("Student is not enrolled in this class cohort.");
        }

        const subjectResult = await this.repo.client.subjectResult.findFirst({
            where: {
                tenantId: auth.tenantId,
                schoolId: auth.schoolId,
                academicYearId: dto.academicYearId,
                termId: dto.termId,
                subjectId: dto.subjectId,
                enrollmentId: enrollment.id,
            },
        });

        if (!subjectResult) {
            return [];
        }

        const logs = await this.repo.client.scoreAuditLog.findMany({
            where: {
                tenantId: auth.tenantId,
                schoolId: auth.schoolId,
                subjectResultId: subjectResult.id,
                studentId: dto.studentId,
                ...(dto.assessmentComponentId
                    ? {
                        assessmentScore: {
                            assessmentComponentId: dto.assessmentComponentId,
                        },
                    }
                    : {}),
            },
            include: {
                assessmentScore: {
                    include: {
                        assessmentComponent: {
                            include: {
                                assessmentType: true,
                            },
                        },
                    },
                },
            },
            orderBy: { createdAt: "asc" },
        });

        const actorUserIds = Array.from(new Set(logs.map((l) => l.actorUserId)));
        const actors = await this.repo.client.user.findMany({
            where: { id: { in: actorUserIds } },
            select: { id: true, firstName: true, lastName: true, email: true },
        });
        const actorMap = new Map(actors.map((u) => [u.id, u]));

        return logs.map((log) => {
            const actor = actorMap.get(log.actorUserId);
            const actorName = actor
                ? `${actor.firstName} ${actor.lastName}`.trim() || actor.email
                : log.actorRole;
            const comp = log.assessmentScore?.assessmentComponent;

            return {
                id: log.id,
                assessmentComponentId: comp?.id || log.assessmentScoreId,
                componentTitle: comp?.title || "Assessment Component",
                componentType: comp?.assessmentType?.name || "Continuous Assessment",
                maxScore: comp ? Number(comp.maxScore) : Number(log.assessmentScore?.maxScore || 100),
                previousScore: log.previousScore !== null ? Number(log.previousScore) : null,
                newScore: log.newScore !== null ? Number(log.newScore) : null,
                previousIsAbsent: log.previousIsAbsent,
                newIsAbsent: log.newIsAbsent,
                previousIsExempt: log.previousIsExempt,
                newIsExempt: log.newIsExempt,
                reason: log.reason,
                actorUserId: log.actorUserId,
                actorRole: log.actorRole,
                actorName,
                createdAt: log.createdAt,
            };
        });
    }

    // -------------------------------------------------------------
    // 5. ADMINISTRATIVE HISTORICAL CORRECTION
    // -------------------------------------------------------------

    async historicalCorrection(userId: string, dto: HistoricalCorrectionDto) {
        const user = await this.repo.client.user.findUnique({
            where: { id: userId },
            include: {
                tenantMemberships: {
                    where: { status: "ACTIVE" },
                    include: {
                        roleAssignments: {
                            include: { role: true },
                        },
                    },
                },
                schoolAccess: {
                    where: { status: "ACTIVE" },
                },
            },
        });

        if (!user || user.isSuspended || !user.isActive) {
            throw new ForbiddenException("Authenticated identity not found or suspended.");
        }

        const school = await this.repo.client.school.findUnique({ where: { id: dto.schoolId } });
        if (!school) {
            throw new NotFoundException("School not found.");
        }

        const isSuperAdmin = user.platformRole === PlatformRole.SUPER_ADMIN;
        const membership = user.tenantMemberships.find((m) => m.tenantId === school.tenantId);
        const roleCodes = extractRolesForSchool(membership?.roleAssignments, dto.schoolId, school.tenantId);
        const isTenantAdmin = roleCodes.includes("TENANT_ADMIN");
        const hasSchoolAccess = user.schoolAccess.some((sa) => sa.schoolId === dto.schoolId);
        const isSchoolAdmin = hasSchoolAccess && roleCodes.includes("SCHOOL_ADMIN");

        if (!isSuperAdmin && !isTenantAdmin && !isSchoolAdmin) {
            throw new ForbiddenException({
                code: "ADMINISTRATIVE_AUTHORITY_REQUIRED",
                message: "Historical corrections require administrative oversight (SCHOOL_ADMIN or higher).",
            });
        }

        if (!dto.correctionReason || dto.correctionReason.trim().length < 5) {
            throw new BadRequestException({
                code: "CORRECTION_REASON_REQUIRED",
                message: "A detailed correction reason (at least 5 characters) must be documented for historical corrections.",
            });
        }

        if (dto.isAbsent && dto.isExempt) {
            throw new BadRequestException({
                code: "SCORE_ABSENT_EXEMPT_CONFLICT",
                message: "A student cannot be marked as both absent and exempt.",
            });
        }

        return this.repo.executeInTransaction(async (tx) => {
            // 1. Lock parent class
            await this.repo.lockParentClass(tx, dto.classId);

            // 2. Fetch component and validate bounds
            const comp = await tx.assessmentComponent.findFirst({
                where: {
                    id: dto.assessmentComponentId,
                    tenantId: school.tenantId,
                    schoolId: dto.schoolId,
                    academicYearId: dto.academicYearId,
                    termId: dto.termId,
                    classId: dto.classId,
                    subjectId: dto.subjectId,
                    OR: [{ classArmId: dto.classArmId || null }, { classArmId: null }],
                },
            });

            if (!comp) {
                throw new UnprocessableEntityException({
                    code: "COMPONENT_SCOPE_MISMATCH",
                    message: "Assessment component does not belong to this class and subject cohort.",
                });
            }

            if (dto.newScore !== null && dto.newScore !== undefined) {
                if (dto.newScore < 0 || dto.newScore > Number(comp.maxScore)) {
                    throw new BadRequestException({
                        code: "SCORE_OUT_OF_RANGE",
                        message: `Score ${dto.newScore} exceeds component range [0, ${Number(comp.maxScore)}].`,
                    });
                }
            }

            // 3. Find student enrollment
            const enrollment = await tx.studentEnrollment.findFirst({
                where: {
                    tenantId: school.tenantId,
                    schoolId: dto.schoolId,
                    studentId: dto.studentId,
                    academicYearId: dto.academicYearId,
                    classId: dto.classId,
                    ...(dto.classArmId ? { classArmId: dto.classArmId } : {}),
                },
                include: { student: true },
            });

            if (!enrollment) {
                throw new BadRequestException({
                    code: "STUDENT_NOT_ENROLLED",
                    message: "Student is not enrolled in this class cohort.",
                });
            }

            // 4. Find SubjectResult
            let subjectResult = await tx.subjectResult.findFirst({
                where: {
                    tenantId: school.tenantId,
                    schoolId: dto.schoolId,
                    academicYearId: dto.academicYearId,
                    termId: dto.termId,
                    subjectId: dto.subjectId,
                    enrollmentId: enrollment.id,
                },
                include: { scores: true },
            });

            if (!subjectResult) {
                subjectResult = await tx.subjectResult.create({
                    data: {
                        tenantId: school.tenantId,
                        schoolId: dto.schoolId,
                        academicYearId: dto.academicYearId,
                        termId: dto.termId,
                        enrollmentId: enrollment.id,
                        subjectId: dto.subjectId,
                        version: 1,
                        isIncomplete: true,
                    },
                    include: { scores: true },
                });
            }

            // Concurrency check
            if (subjectResult.version !== dto.expectedVersion) {
                throw new ConflictException({
                    code: "STALE_RECORD_CONFLICT",
                    message: `Stale record conflict: expected version ${dto.expectedVersion}, but database has version ${subjectResult.version}.`,
                });
            }

            const existingScore = subjectResult.scores.find((s) => s.assessmentComponentId === dto.assessmentComponentId);
            const newScoreVal = dto.newScore !== null && dto.newScore !== undefined ? new Prisma.Decimal(dto.newScore.toString()) : null;

            const targetProvenance =
                existingScore?.provenance === ScoreProvenance.CBT || existingScore?.provenance === ScoreProvenance.CBT_MANUAL_OVERRIDE
                    ? ScoreProvenance.CBT_MANUAL_OVERRIDE
                    : ScoreProvenance.MANUAL;

            const actorRole = isSuperAdmin ? "SUPER_ADMIN" : isTenantAdmin ? "TENANT_ADMIN" : "SCHOOL_ADMIN";

            if (existingScore) {
                const nextScoreVersion = existingScore.version + 1;
                await tx.assessmentScore.update({
                    where: { id: existingScore.id },
                    data: {
                        score: newScoreVal,
                        isAbsent: dto.isAbsent,
                        isExempt: dto.isExempt,
                        provenance: targetProvenance,
                        version: nextScoreVersion,
                    },
                });

                await tx.scoreAuditLog.create({
                    data: {
                        tenantId: school.tenantId,
                        schoolId: dto.schoolId,
                        subjectResultId: subjectResult.id,
                        assessmentScoreId: existingScore.id,
                        studentId: dto.studentId,
                        actorUserId: userId,
                        actorRole,
                        previousScore: existingScore.score,
                        newScore: newScoreVal,
                        previousIsAbsent: existingScore.isAbsent,
                        newIsAbsent: dto.isAbsent,
                        previousIsExempt: existingScore.isExempt,
                        newIsExempt: dto.isExempt,
                        reason: `Historical correction: ${dto.correctionReason.trim()}`,
                    },
                });
            } else {
                const createdScore = await tx.assessmentScore.create({
                    data: {
                        tenantId: school.tenantId,
                        schoolId: dto.schoolId,
                        subjectResultId: subjectResult.id,
                        assessmentComponentId: dto.assessmentComponentId,
                        score: newScoreVal,
                        maxScore: new Prisma.Decimal(comp.maxScore.toString()),
                        weight: new Prisma.Decimal(comp.weight.toString()),
                        isAbsent: dto.isAbsent,
                        isExempt: dto.isExempt,
                        provenance: ScoreProvenance.MANUAL,
                        version: 1,
                    },
                });

                await tx.scoreAuditLog.create({
                    data: {
                        tenantId: school.tenantId,
                        schoolId: dto.schoolId,
                        subjectResultId: subjectResult.id,
                        assessmentScoreId: createdScore.id,
                        studentId: dto.studentId,
                        actorUserId: userId,
                        actorRole,
                        previousScore: null,
                        newScore: newScoreVal,
                        previousIsAbsent: false,
                        newIsAbsent: dto.isAbsent,
                        previousIsExempt: false,
                        newIsExempt: dto.isExempt,
                        reason: `Historical correction: ${dto.correctionReason.trim()}`,
                    },
                });
            }

            // Results Engine recalculation (with allowHistoricalCorrection for authorized administrative override)
            const calcResult = await this.resultsEngine.recalculateSubjectResult(tx, {
                tenantId: school.tenantId,
                schoolId: dto.schoolId,
                subjectResultId: subjectResult.id,
                allowHistoricalCorrection: true,
            });

            // Check submission
            const submission = await tx.gradebookSubmission.findFirst({
                where: {
                    tenantId: school.tenantId,
                    schoolId: dto.schoolId,
                    academicYearId: dto.academicYearId,
                    termId: dto.termId,
                    classId: dto.classId,
                    classArmId: dto.classArmId || null,
                    subjectId: dto.subjectId,
                },
            });

            if (submission) {
                await tx.workflowAuditLog.create({
                    data: {
                        tenantId: school.tenantId,
                        schoolId: dto.schoolId,
                        gradebookSubmissionId: submission.id,
                        actorUserId: userId,
                        actorRole,
                        fromStatus: submission.status,
                        toStatus: submission.status,
                        reason: `Historical correction for student ${enrollment.student.studentNumber}: ${dto.correctionReason.trim()}`,
                    },
                });

                if (submission.status === WorkflowStatus.PUBLISHED) {
                    await this.recalculateCohortRankings(tx, {
                        tenantId: school.tenantId,
                        schoolId: dto.schoolId,
                        academicYearId: dto.academicYearId,
                        termId: dto.termId,
                        classId: dto.classId,
                        classArmId: dto.classArmId || null,
                        subjectId: dto.subjectId,
                    });
                }
            }

            // Invalidate existing report card comment if present (mark as stale requiring revision)
            await tx.studentReportCardComment.updateMany({
                where: {
                    tenantId: school.tenantId,
                    schoolId: dto.schoolId,
                    academicYearId: dto.academicYearId,
                    termId: dto.termId,
                    studentId: dto.studentId,
                },
                data: {
                    isStale: true,
                    status: "NEEDS_REVISION",
                    staleReason: `Historical score correction in ${comp.title} (${existingScore?.score !== undefined && existingScore?.score !== null ? existingScore.score : "unentered"} -> ${newScoreVal !== null ? newScoreVal : "cleared"}) requires comment re-evaluation.`,
                },
            });

            return {
                studentId: dto.studentId,
                assessmentComponentId: dto.assessmentComponentId,
                score: dto.newScore !== undefined && dto.newScore !== null ? Number(dto.newScore) : null,
                isAbsent: dto.isAbsent,
                isExempt: dto.isExempt,
                provenance: targetProvenance,
                expectedVersion: calcResult.subjectResult.version,
                totalScore: calcResult.subjectResult.totalScore !== null ? Number(calcResult.subjectResult.totalScore) : null,
                letterGrade: calcResult.subjectResult.letterGrade,
                remark: calcResult.subjectResult.remark,
            };
        });
    }

    // -------------------------------------------------------------
    // 6. HELPER: RECALCULATE COHORT RANKINGS FOR PUBLISHED RESULTS
    // -------------------------------------------------------------

    private async recalculateCohortRankings(
        tx: Prisma.TransactionClient,
        cohort: {
            tenantId: string;
            schoolId: string;
            academicYearId: string;
            termId: string;
            classId: string;
            classArmId?: string | null;
            subjectId: string;
        }
    ) {
        const enrollments = await tx.studentEnrollment.findMany({
            where: {
                tenantId: cohort.tenantId,
                schoolId: cohort.schoolId,
                academicYearId: cohort.academicYearId,
                classId: cohort.classId,
                ...(cohort.classArmId ? { classArmId: cohort.classArmId } : {}),
            },
        });
        const enrollmentIds = enrollments.map((e) => e.id);

        const subjectResults = await tx.subjectResult.findMany({
            where: {
                tenantId: cohort.tenantId,
                schoolId: cohort.schoolId,
                academicYearId: cohort.academicYearId,
                termId: cohort.termId,
                subjectId: cohort.subjectId,
                enrollmentId: { in: enrollmentIds },
            },
            include: {
                enrollment: true,
            },
        });

        const eligibleForRank = subjectResults.filter(
            (r) => !r.isIncomplete && r.totalScore !== null
        );

        // Class-wide ranking (standard competition: 1, 2, 2, 4)
        eligibleForRank.sort((a, b) => Number(b.totalScore!) - Number(a.totalScore!));
        const classRankMap = new Map<string, number>();
        let currentRank = 1;
        for (let i = 0; i < eligibleForRank.length; i++) {
            if (i > 0 && Number(eligibleForRank[i].totalScore!) < Number(eligibleForRank[i - 1].totalScore!)) {
                currentRank = i + 1;
            }
            classRankMap.set(eligibleForRank[i].id, currentRank);
        }

        // Arm-specific ranking
        const armRankMap = new Map<string, number>();
        const resultsByArm = new Map<string, typeof eligibleForRank>();
        for (const r of eligibleForRank) {
            const armId = r.enrollment.classArmId || "NONE";
            if (!resultsByArm.has(armId)) {
                resultsByArm.set(armId, []);
            }
            resultsByArm.get(armId)!.push(r);
        }

        for (const [_, armResults] of resultsByArm.entries()) {
            armResults.sort((a, b) => Number(b.totalScore!) - Number(a.totalScore!));
            let aRank = 1;
            for (let i = 0; i < armResults.length; i++) {
                if (i > 0 && Number(armResults[i].totalScore!) < Number(armResults[i - 1].totalScore!)) {
                    aRank = i + 1;
                }
                armRankMap.set(armResults[i].id, aRank);
            }
        }

        for (const sr of subjectResults) {
            const cRank = classRankMap.get(sr.id) || null;
            const aRank = armRankMap.get(sr.id) || null;

            await tx.subjectResult.update({
                where: { id: sr.id },
                data: {
                    classRank: cRank,
                    armRank: aRank,
                    version: { increment: 1 },
                },
            });
        }
    }
}
