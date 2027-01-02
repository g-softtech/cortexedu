import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { createHash, randomBytes } from "crypto";
import { db } from "@schoolos/database";
import {
  CreateAdmissionCycleDto,
  PublishAdmissionFormDto,
  SubmitAdmissionReviewDto,
  SubmitPublicApplicationDto,
  UpdatePublishedAdmissionFormDto,
} from "../dto/admissions.dto.js";
import { AdmissionsNotificationsService } from "./admissions-notifications.service.js";

const ADMISSIONS_ADMIN_ROLES = new Set(["SCHOOL_ADMIN", "TENANT_ADMIN", "ACADEMIC_ADMIN", "REGISTRAR"]);

export function hashTrackingToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

function generateRawTrackingToken(): string {
  return randomBytes(32).toString("base64url");
}

function generateApplicationRef(schoolCode: string): string {
  const cleanCode = (schoolCode || "SCH").replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 6) || "SCH";
  const year = new Date().getUTCFullYear();
  const suffix = randomBytes(4).toString("hex").toUpperCase().slice(0, 6);
  return `ADM-${cleanCode}-${year}-${suffix}`;
}

@Injectable()
export class AdmissionsService {
  constructor(
    private readonly notifications: AdmissionsNotificationsService
  ) {}
  async assertAuthorizedSchoolAccess(
    actor: { userId?: string; tenantId?: string; platformRole?: string },
    schoolId: string,
    requireWrite = false
  ) {
    const userId = actor?.userId;
    if (!userId) {
      throw new ForbiddenException("Authenticated user context is required.");
    }
    if (!schoolId) {
      throw new BadRequestException("schoolId is required.");
    }

    const school = await db.school.findUnique({
      where: { id: schoolId },
      select: { id: true, tenantId: true, code: true },
    });
    if (!school) {
      throw new NotFoundException("School not found.");
    }
    if (actor?.tenantId && actor.tenantId !== school.tenantId) {
      throw new ForbiddenException("Authenticated tenant does not match target school.");
    }
    const tenantId = actor?.tenantId || school.tenantId;

    if (actor.platformRole === "SUPER_ADMIN") {
      return { userId, tenantId, schoolId, schoolCode: school.code };
    }

    const schoolAccess = await db.userSchoolAccess.findFirst({
      where: { userId, tenantId, schoolId, status: "ACTIVE" },
      select: { id: true },
    });
    if (!schoolAccess) {
      throw new ForbiddenException("You do not have active access to this school.");
    }

    if (requireWrite) {
      const membership = await db.tenantMembership.findUnique({
        where: { tenantId_userId: { tenantId, userId } },
        include: { roleAssignments: { include: { role: { select: { code: true } } } } },
      });
      const hasRole =
        membership?.status === "ACTIVE" &&
        membership.roleAssignments.some(
          (ra: any) => (ra.schoolId === null || ra.schoolId === schoolId) && ADMISSIONS_ADMIN_ROLES.has(ra.role?.code)
        );
      if (!hasRole) {
        throw new ForbiddenException("Insufficient permissions to manage admissions.");
      }
    }

    return { userId, tenantId, schoolId, schoolCode: school.code };
  }

  async createCycle(tenantId: string, userId: string, dto: CreateAdmissionCycleDto) {
    const year = await db.academicYear.findFirst({
      where: { id: dto.academicYearId, tenantId, schoolId: dto.schoolId },
      select: { id: true },
    });
    if (!year) {
      throw new NotFoundException("Academic year not found for this school.");
    }

    return db.$transaction(async (tx: any) => {
      const cycle = await tx.admissionCycle.create({
        data: {
          tenantId,
          schoolId: dto.schoolId,
          academicYearId: dto.academicYearId,
          name: dto.name.trim(),
          status: dto.status || "DRAFT",
          opensAt: dto.opensAt ? new Date(dto.opensAt) : null,
          closesAt: dto.closesAt ? new Date(dto.closesAt) : null,
        },
      });
      await tx.securityAuditLog.create({
        data: {
          tenant: { connect: { id: tenantId } },
          user: { connect: { id: userId } },
          action: "SCHOOL_APPLICATION_SUBMITTED",
          resource: "admissions",
          metadata: { event: "ADMISSION_CYCLE_CREATED", schoolId: dto.schoolId, entityType: "AdmissionCycle", entityId: cycle.id, name: cycle.name, status: cycle.status },
        },
      });
      return cycle;
    });
  }

  async listCycles(tenantId: string, schoolId: string) {
    return db.admissionCycle.findMany({
      where: { tenantId, schoolId },
      include: { academicYear: { select: { id: true, name: true, code: true } } },
      orderBy: { createdAt: "desc" },
    });
  }

  async updateCycleStatus(
    tenantId: string,
    schoolId: string,
    cycleId: string,
    status: "DRAFT" | "OPEN" | "CLOSED" | "ARCHIVED",
    userId: string
  ) {
    return db.$transaction(async (tx: any) => {
      const existing = await tx.admissionCycle.findFirst({
        where: { id: cycleId, tenantId, schoolId },
      });
      if (!existing) {
        throw new NotFoundException("Admission cycle not found.");
      }
      const updated = await tx.admissionCycle.update({
        where: { id: cycleId },
        data: { status },
      });
      await tx.securityAuditLog.create({
        data: {
          tenant: { connect: { id: tenantId } },
          user: { connect: { id: userId } },
          action: "SCHOOL_APPLICATION_SUBMITTED",
          resource: "admissions",
          metadata: { event: "ADMISSION_CYCLE_STATUS_UPDATED", schoolId, entityType: "AdmissionCycle", entityId: cycleId, previousStatus: existing.status, newStatus: status },
        },
      });
      return updated;
    });
  }

  async updateCycle(
    tenantId: string,
    schoolId: string,
    cycleId: string,
    dto: { name?: string; status?: "DRAFT" | "OPEN" | "CLOSED" | "ARCHIVED"; opensAt?: string; closesAt?: string },
    userId: string
  ) {
    return db.$transaction(async (tx: any) => {
      const existing = await tx.admissionCycle.findFirst({
        where: { id: cycleId, tenantId, schoolId },
      });
      if (!existing) {
        throw new NotFoundException("Admission cycle not found.");
      }
      const nextOpensAt = dto.opensAt !== undefined ? new Date(dto.opensAt) : existing.opensAt;
      const nextClosesAt = dto.closesAt !== undefined ? new Date(dto.closesAt) : existing.closesAt;
      if (nextOpensAt && nextClosesAt && nextClosesAt < nextOpensAt) {
        throw new BadRequestException("Closing date must not be before opening date.");
      }
      const updated = await tx.admissionCycle.update({
        where: { id: cycleId },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.status !== undefined ? { status: dto.status } : {}),
          ...(dto.opensAt !== undefined ? { opensAt: nextOpensAt } : {}),
          ...(dto.closesAt !== undefined ? { closesAt: nextClosesAt } : {}),
        },
      });
      await tx.securityAuditLog.create({
        data: {
          tenant: { connect: { id: tenantId } },
          user: { connect: { id: userId } },
          action: "SCHOOL_APPLICATION_SUBMITTED",
          resource: "admissions",
          metadata: {
            event: "ADMISSION_CYCLE_UPDATED",
            schoolId,
            entityType: "AdmissionCycle",
            entityId: cycleId,
            previousStatus: existing.status,
            newStatus: updated.status,
          },
        },
      });
      return updated;
    });
  }

  private static readonly RESERVED_ADMISSION_FIELD_KEYS = new Set([
    "firstname",
    "lastname",
    "applicantfirstname",
    "applicantlastname",
    "applicantname",
    "applicantfullname",
    "guardianname",
    "guardianfullname",
    "parentname",
    "guardianemail",
    "guardiansemail",
    "guardianemailaddress",
    "parentemail",
    "guardianphone",
    "guardianphonenumber",
    "guardiansphonenumber",
    "parentphone",
    "intendedsubjectgroupid",
    "academicpathway",
    "intendedpathway",
  ]);

  private normalizeFieldKey(key: string): string {
    return String(key || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
  }

  private validateFieldsSchema(fieldsSchema: Array<{ key?: string; label?: string }>) {
    const seenKeys = new Set<string>();
    const seenLabels = new Set<string>();
    for (const field of fieldsSchema) {
      const rawKey = String(field?.key || "").trim();
      const rawLabel = String(field?.label || "").trim();
      const normalizedKey = this.normalizeFieldKey(rawKey);
      const normalizedLabel = this.normalizeFieldKey(rawLabel);
      if (!normalizedKey) {
        throw new BadRequestException("Each form field must have a valid key.");
      }
      if (
        AdmissionsService.RESERVED_ADMISSION_FIELD_KEYS.has(normalizedKey) ||
        (normalizedLabel && AdmissionsService.RESERVED_ADMISSION_FIELD_KEYS.has(normalizedLabel))
      ) {
        throw new BadRequestException(
          `Field "${rawLabel || rawKey}" (${rawKey}) is reserved because it duplicates a built-in applicant or guardian field.`
        );
      }
      if (seenKeys.has(normalizedKey)) {
        throw new BadRequestException(`Duplicate field key "${rawKey}" in form schema.`);
      }
      if (normalizedLabel && seenLabels.has(normalizedLabel)) {
        throw new BadRequestException(`Duplicate field label "${rawLabel}" in form schema.`);
      }
      seenKeys.add(normalizedKey);
      if (normalizedLabel) {
        seenLabels.add(normalizedLabel);
      }
    }
  }

  private validateRequiredDocuments(requiredDocuments?: any[]) {
    if (!requiredDocuments) return;
    if (!Array.isArray(requiredDocuments)) {
      throw new BadRequestException("requiredDocuments must be an array.");
    }
    const allowedSet = new Set(["PDF", "JPG", "JPEG", "PNG", "APPLICATION/PDF", "IMAGE/JPEG", "IMAGE/PNG"]);
    const seen = new Set<string>();
    for (const doc of requiredDocuments) {
      const key = String(doc?.key || "").trim();
      const label = String(doc?.label || "").trim();
      if (!key) throw new BadRequestException("Each required document must have a non-empty key.");
      const normKey = key.toLowerCase();
      if (seen.has(normKey)) throw new BadRequestException(`Duplicate document key "${key}".`);
      seen.add(normKey);
      if (!label) throw new BadRequestException(`Document "${key}" must have a non-empty label.`);
      if (typeof doc?.required !== "boolean") {
        throw new BadRequestException(`Document "${key}" must specify a boolean required flag.`);
      }
      if (!Array.isArray(doc?.allowedTypes) || doc.allowedTypes.length === 0) {
        throw new BadRequestException(`Document "${key}" must specify at least one allowed file type.`);
      }
      for (const t of doc.allowedTypes) {
        if (!allowedSet.has(String(t || "").trim().toUpperCase())) {
          throw new BadRequestException(`Unsupported document type "${t}" for "${key}". Allowed: PDF, JPG, PNG.`);
        }
      }
      if (typeof doc?.maxSizeBytes !== "number" || !Number.isFinite(doc.maxSizeBytes) || doc.maxSizeBytes <= 0 || doc.maxSizeBytes > 25 * 1024 * 1024) {
        throw new BadRequestException(`Document "${key}" maxSizeBytes must be between 1 and 26214400.`);
      }
    }
  }

  async publishForm(tenantId: string, userId: string, dto: PublishAdmissionFormDto) {
    const keys = dto.workflowStages.map((s) => s.key);
    if (new Set(keys).size !== keys.length) {
      throw new BadRequestException("Workflow stage keys must be unique.");
    }
    this.validateFieldsSchema(dto.fieldsSchema || []);
    this.validateRequiredDocuments(dto.requiredDocuments);

    const cycle = await db.admissionCycle.findFirst({
      where: { id: dto.cycleId, tenantId, schoolId: dto.schoolId },
    });
    if (!cycle) {
      throw new NotFoundException("Admission cycle not found for this school.");
    }

    const targetClass = await db.class.findFirst({
      where: { id: dto.targetClassId, tenantId, schoolId: dto.schoolId },
    });
    if (!targetClass) {
      throw new NotFoundException("Target class not found for this school.");
    }

    const publicToken = randomBytes(16).toString("base64url");
    return db.$transaction(async (tx: any) => {
      const form = await tx.publishedAdmissionForm.create({
        data: {
          publicToken,
          tenantId,
          schoolId: dto.schoolId,
          cycleId: dto.cycleId,
          academicYearId: cycle.academicYearId,
          targetClassId: dto.targetClassId,
          title: dto.title.trim(),
          description: dto.description?.trim() || null,
          fieldsSchema: dto.fieldsSchema as any,
          ...(dto.requiredDocuments !== undefined ? { requiredDocuments: dto.requiredDocuments as any } : {}),
          workflowStages: dto.workflowStages as any,
          isActive: true,
        },
      });
      await tx.securityAuditLog.create({
        data: {
          tenant: { connect: { id: tenantId } },
          user: { connect: { id: userId } },
          action: "SCHOOL_APPLICATION_SUBMITTED",
          resource: "admissions",
          metadata: { event: "ADMISSION_FORM_PUBLISHED", schoolId: dto.schoolId, entityType: "PublishedAdmissionForm", entityId: form.id, cycleId: dto.cycleId, targetClassId: dto.targetClassId },
        },
      });
      return form;
    });
  }

  async listForms(tenantId: string, schoolId: string) {
    return db.publishedAdmissionForm.findMany({
      where: { tenantId, schoolId },
      include: {
        cycle: { select: { id: true, name: true, status: true, opensAt: true, closesAt: true } },
        targetClass: { select: { id: true, name: true, code: true } },
        academicYear: { select: { id: true, name: true } },
        _count: { select: { applications: true } },
      },
      orderBy: { createdAt: "desc" },
    });
  }

  async updatePublishedForm(
    tenantId: string,
    schoolId: string,
    formId: string,
    userId: string,
    dto: UpdatePublishedAdmissionFormDto
  ) {
    if (dto.workflowStages) {
      const keys = dto.workflowStages.map((s) => s.key);
      if (new Set(keys).size !== keys.length) {
        throw new BadRequestException("Workflow stage keys must be unique.");
      }
    }
    if (dto.fieldsSchema !== undefined) {
      this.validateFieldsSchema(dto.fieldsSchema);
    }
    if (dto.requiredDocuments !== undefined) {
      this.validateRequiredDocuments(dto.requiredDocuments);
    }

    return db.$transaction(async (tx: any) => {
      const existing = await tx.publishedAdmissionForm.findFirst({
        where: { id: formId, tenantId, schoolId },
      });
      if (!existing) {
        throw new NotFoundException("Published admission form not found.");
      }

      if (dto.targetClassId && dto.targetClassId !== existing.targetClassId) {
        const appCount = await tx.admissionApplication.count({
          where: { publishedFormId: formId },
        });
        if (appCount > 0) {
          throw new ConflictException("Cannot change target class after applications have been submitted.");
        }
        const targetClass = await tx.class.findFirst({
          where: { id: dto.targetClassId, tenantId, schoolId },
          select: { id: true },
        });
        if (!targetClass) {
          throw new NotFoundException("Target class not found for this school.");
        }
      }

      const updated = await tx.publishedAdmissionForm.update({
        where: { id: formId },
        data: {
          ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
          ...(dto.description !== undefined ? { description: dto.description.trim() || null } : {}),
          ...(dto.targetClassId !== undefined ? { targetClassId: dto.targetClassId } : {}),
          ...(dto.fieldsSchema !== undefined ? { fieldsSchema: dto.fieldsSchema as any } : {}),
          ...(dto.requiredDocuments !== undefined ? { requiredDocuments: dto.requiredDocuments as any } : {}),
          ...(dto.workflowStages !== undefined ? { workflowStages: dto.workflowStages as any } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });

      await tx.securityAuditLog.create({
        data: {
          tenant: { connect: { id: tenantId } },
          user: { connect: { id: userId } },
          action: "SCHOOL_APPLICATION_SUBMITTED",
          resource: "admissions",
          metadata: {
            event: dto.isActive === false ? "ADMISSION_FORM_DEACTIVATED" : "ADMISSION_FORM_UPDATED",
            schoolId,
            entityType: "PublishedAdmissionForm",
            entityId: formId,
            isActive: updated.isActive,
          },
        },
      });

      return updated;
    });
  }

  async getPublicForm(publicToken: string) {
    const form = await db.publishedAdmissionForm.findUnique({
      where: { publicToken },
      include: {
        school: { select: { id: true, name: true, code: true } },
        cycle: { select: { id: true, name: true, status: true, opensAt: true, closesAt: true } },
        targetClass: { select: { id: true, name: true, code: true } },
        academicYear: { select: { id: true, name: true } },
      },
    });
    if (!form || !form.isActive) {
      throw new NotFoundException("Admission form not found or inactive.");
    }

    const now = new Date();
    const isOpen =
      form.cycle.status === "OPEN" &&
      (!form.cycle.opensAt || now >= form.cycle.opensAt) &&
      (!form.cycle.closesAt || now <= form.cycle.closesAt);

    if (!isOpen) {
      throw new ConflictException("This admission cycle is currently closed.");
    }

    const pathwayConfig = await db.classPathwayConfig.findUnique({
      where: {
        tenantId_schoolId_academicYearId_classId: {
          tenantId: form.tenantId,
          schoolId: form.schoolId,
          academicYearId: form.academicYearId,
          classId: form.targetClassId,
        },
      },
      select: { requiresPathway: true },
    });
    const requiresPathway = Boolean(pathwayConfig?.requiresPathway);
    const pathways = requiresPathway
      ? await db.subjectGroup.findMany({
          where: { tenantId: form.tenantId, schoolId: form.schoolId, status: "ACTIVE" },
          select: { id: true, name: true, code: true },
          orderBy: { name: "asc" },
        })
      : [];

    return {
      id: form.id,
      publicToken: form.publicToken,
      title: form.title,
      description: form.description,
      school: form.school,
      cycle: form.cycle,
      academicYear: form.academicYear,
      targetClass: form.targetClass,
      fieldsSchema: form.fieldsSchema,
      requiredDocuments: form.requiredDocuments,
      workflowStages: form.workflowStages,
      requiresPathway,
      pathways,
    };
  }

  async submitPublicApplication(publicToken: string, dto: SubmitPublicApplicationDto) {
    const formContext = await this.getPublicForm(publicToken);
    this.validateFormData(
      (formContext.fieldsSchema as any[]) || [],
      (dto.formData as Record<string, any>) || {}
    );
    const form = await db.publishedAdmissionForm.findUnique({
      where: { publicToken },
      include: { school: { select: { code: true } } },
    });
    if (!form) {
      throw new NotFoundException("Admission form not found.");
    }

    if (formContext.requiresPathway) {
      if (!dto.intendedSubjectGroupId) {
        throw new BadRequestException("An academic pathway selection is required for this class.");
      }
      const validGroup = await db.subjectGroup.findFirst({
        where: {
          id: dto.intendedSubjectGroupId,
          tenantId: form.tenantId,
          schoolId: form.schoolId,
          status: "ACTIVE",
        },
        select: { id: true },
      });
      if (!validGroup) {
        throw new BadRequestException("Selected academic pathway is invalid or inactive for this school.");
      }
    }

    const emailNorm = dto.guardianEmail.trim().toLowerCase();
    const firstNorm = dto.firstName.trim();
    const lastNorm = dto.lastName.trim();

    const duplicate = await db.admissionApplication.findFirst({
      where: {
        publishedFormId: form.id,
        status: { in: ["SUBMITTED", "ACKNOWLEDGED", "UNDER_REVIEW"] },
        applicant: {
          guardianEmail: emailNorm,
          firstName: { equals: firstNorm, mode: "insensitive" },
          lastName: { equals: lastNorm, mode: "insensitive" },
        },
      },
      select: { id: true },
    });
    if (duplicate) {
      throw new ConflictException("An active application already exists for this applicant and form.");
    }

    const rawTrackingToken = generateRawTrackingToken();
    const trackingTokenHash = hashTrackingToken(rawTrackingToken);

    let created: any = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      const applicationRef = generateApplicationRef(form.school.code);
      try {
        created = await db.$transaction(async (tx: any) => {
          const applicant = await tx.admissionApplicant.create({
            data: {
              tenantId: form.tenantId,
              schoolId: form.schoolId,
              firstName: firstNorm,
              lastName: lastNorm,
              dateOfBirth: dto.dateOfBirth ? new Date(dto.dateOfBirth) : null,
              gender: dto.gender || null,
              guardianName: dto.guardianName.trim(),
              guardianEmail: emailNorm,
              guardianPhone: dto.guardianPhone.trim(),
            },
          });
          const app = await tx.admissionApplication.create({
            data: {
              applicationRef,
              trackingTokenHash,
              tenantId: form.tenantId,
              schoolId: form.schoolId,
              publishedFormId: form.id,
              applicantId: applicant.id,
              intendedSubjectGroupId: dto.intendedSubjectGroupId || null,
              status: "SUBMITTED",
              formData: dto.formData as any,
            },
          });
          await tx.securityAuditLog.create({
            data: {
              tenant: { connect: { id: form.tenantId } },
              action: "SCHOOL_APPLICATION_SUBMITTED",
              resource: "admissions",
              metadata: { event: "ADMISSION_APPLICATION_SUBMITTED", schoolId: form.schoolId, entityType: "AdmissionApplication", entityId: app.id, applicationRef: app.applicationRef, publishedFormId: form.id },
            },
          });

          await this.notifications.enqueueNotification(tx, {
            tenantId: form.tenantId,
            schoolId: form.schoolId,
            applicationId: app.id,
            recipientEmail: dto.guardianEmail.trim(),
            eventType: "APPLICATION_SUBMITTED",
            idempotencyKey: `${app.id}:APPLICATION_SUBMITTED`,
            rawTrackingToken,
            templateContext: {
              schoolName: formContext.school?.name || "School",
              applicantName: `${dto.firstName.trim()} ${dto.lastName.trim()}`.trim(),
              guardianName: dto.guardianName.trim(),
              applicationRef: app.applicationRef,
            },
          });
          return app;
        });
        break;
      } catch (err: any) {
        if (err?.code === "P2002" && attempt < 4) continue;
        throw err;
      }
    }

    return {
      applicationId: created.id,
      applicationRef: created.applicationRef,
      trackingToken: rawTrackingToken,
      status: created.status,
    };
  }

  async trackByToken(rawToken: string) {
    const trackingTokenHash = hashTrackingToken(rawToken);
    const app = await db.admissionApplication.findUnique({
      where: { trackingTokenHash },
      select: {
        applicationRef: true,
        status: true,
        currentStageKey: true,
        submittedAt: true,
        acknowledgedAt: true,
        publishedForm: {
          select: {
            title: true,
            workflowStages: true,
            requiredDocuments: true,
            school: { select: { name: true, code: true } },
            targetClass: { select: { name: true, code: true } },
          },
        },
      },
    });
    if (!app) {
      throw new NotFoundException("Application tracking record not found.");
    }
    return app;
  }

  async listApplications(tenantId: string, schoolId: string, status?: string) {
    return db.admissionApplication.findMany({
      where: {
        tenantId,
        schoolId,
        ...(status ? { status: status as any } : {}),
      },
      select: {
        id: true,
        applicationRef: true,
        status: true,
        currentStageKey: true,
        submittedAt: true,
        acknowledgedAt: true,
        applicant: {
          select: { firstName: true, lastName: true, guardianName: true, guardianEmail: true, guardianPhone: true },
        },
        publishedForm: {
          select: { id: true, title: true, targetClass: { select: { id: true, name: true, code: true } } },
        },
        intendedSubjectGroup: { select: { id: true, name: true, code: true } },
      },
      orderBy: { submittedAt: "desc" },
    });
  }

  async getApplicationDetail(tenantId: string, schoolId: string, applicationId: string) {
    const app = await db.admissionApplication.findFirst({
      where: { id: applicationId, tenantId, schoolId },
      select: {
        id: true,
        applicationRef: true,
        status: true,
        currentStageKey: true,
        formData: true,
        submittedAt: true,
        acknowledgedAt: true,
        applicant: true,
        intendedSubjectGroup: { select: { id: true, name: true, code: true } },
        publishedForm: {
          select: {
            id: true,
            title: true,
            workflowStages: true,
            requiredDocuments: true,
            targetClass: { select: { id: true, name: true, code: true } },
          },
        },
        reviews: { orderBy: { createdAt: "asc" } },
      },
    });
    if (!app) {
      throw new NotFoundException("Admission application not found.");
    }
    return app;
  }

  async acknowledgeApplication(tenantId: string, schoolId: string, applicationId: string, userId: string) {
    return db.$transaction(async (tx: any) => {
      const app = await tx.admissionApplication.findFirst({
        where: { id: applicationId, tenantId, schoolId },
        include: { publishedForm: { select: { workflowStages: true } } },
      });
      if (!app) {
        throw new NotFoundException("Admission application not found.");
      }
      const stages = (app.publishedForm.workflowStages as Array<{ key: string }>) || [];
      const firstStageKey = stages[0]?.key || null;

      const res = await tx.admissionApplication.updateMany({
        where: { id: applicationId, tenantId, schoolId, status: "SUBMITTED" },
        data: {
          status: "ACKNOWLEDGED",
          currentStageKey: firstStageKey,
          acknowledgedAt: new Date(),
        },
      });
      if (res.count === 0) {
        throw new ConflictException("Application has already been acknowledged or is not in SUBMITTED status.");
      }

      await tx.securityAuditLog.create({
        data: {
          tenant: { connect: { id: tenantId } },
          user: { connect: { id: userId } },
          action: "SCHOOL_APPLICATION_SUBMITTED",
          resource: "admissions",
          metadata: { event: "ADMISSION_APPLICATION_ACKNOWLEDGED", schoolId, entityType: "AdmissionApplication", entityId: applicationId, previousStatus: "SUBMITTED", newStatus: "ACKNOWLEDGED", currentStageKey: firstStageKey },
        },
      });

      if (app.applicant?.guardianEmail) {
        await this.notifications.enqueueNotification(tx, {
          tenantId,
          schoolId,
          applicationId,
          recipientEmail: app.applicant.guardianEmail,
          eventType: "APPLICATION_ACKNOWLEDGED",
          idempotencyKey: `${applicationId}:APPLICATION_ACKNOWLEDGED`,
          templateContext: {
            schoolName: "Admissions",
            applicantName: `${app.applicant.firstName} ${app.applicant.lastName}`.trim(),
            guardianName: app.applicant.guardianName || "Parent/Guardian",
            applicationRef: app.applicationRef,
          },
        });
      }

      return { id: applicationId, status: "ACKNOWLEDGED", currentStageKey: firstStageKey };
    });
  }

  async submitReview(tenantId: string, schoolId: string, applicationId: string, userId: string, dto: SubmitAdmissionReviewDto) {
    return db.$transaction(async (tx: any) => {
      const app = await tx.admissionApplication.findFirst({
        where: { id: applicationId, tenantId, schoolId },
        include: { publishedForm: { select: { workflowStages: true } } },
      });
      if (!app) {
        throw new NotFoundException("Admission application not found.");
      }
      if (app.status !== "ACKNOWLEDGED" && app.status !== "UNDER_REVIEW") {
        throw new ConflictException(`Cannot review application in status ${app.status}.`);
      }

      const stages = (app.publishedForm.workflowStages as Array<{ key: string; type: string }>) || [];
      const stageIndex = stages.findIndex((s) => s.key === dto.stageKey);
      if (stageIndex === -1 || app.currentStageKey !== dto.stageKey) {
        throw new ConflictException("Stage key does not match the application's current active stage.");
      }

      if (stages[stageIndex].type === "EXAM" && dto.decision === "STAGE_PASS") {
        throw new ConflictException("EXAM stage cannot be completed in Phase 1; Phase 2 exam scoring is required.");
      }

      await tx.admissionReview.create({
        data: {
          tenantId,
          schoolId,
          applicationId,
          stageKey: dto.stageKey,
          decision: dto.decision,
          comments: dto.comments?.trim() || null,
          reviewerUserId: userId,
        },
      });

      let nextStatus = app.status;
      let nextStageKey: string | null = app.currentStageKey;
      if (dto.decision === "STAGE_FAIL") {
        nextStatus = "REJECTED";
      } else if (dto.decision === "WAITLIST") {
        nextStatus = "WAITLISTED";
      } else if (dto.decision === "STAGE_PASS") {
        nextStatus = "UNDER_REVIEW";
        nextStageKey = stageIndex < stages.length - 1 ? stages[stageIndex + 1].key : app.currentStageKey;
      }

      const updated = await tx.admissionApplication.updateMany({
        where: { id: applicationId, tenantId, schoolId, status: app.status, currentStageKey: app.currentStageKey },
        data: { status: nextStatus, currentStageKey: nextStageKey },
      });
      if (updated.count === 0) {
        throw new ConflictException("Application was modified concurrently.");
      }

      await tx.securityAuditLog.create({
        data: {
          tenant: { connect: { id: tenantId } },
          user: { connect: { id: userId } },
          action: "SCHOOL_APPLICATION_SUBMITTED",
          resource: "admissions",
          metadata: { event: "ADMISSION_STAGE_REVIEWED", schoolId, entityType: "AdmissionApplication", entityId: applicationId, stageKey: dto.stageKey, decision: dto.decision, previousStatus: app.status, newStatus: nextStatus },
        },
      });

      if (app.applicant?.guardianEmail) {
        const eventType =
          dto.decision === "WAITLIST"
            ? "APPLICATION_WAITLISTED"
            : dto.decision === "STAGE_FAIL"
            ? "APPLICATION_REJECTED"
            : "STAGE_ADVANCED";
        await this.notifications.enqueueNotification(tx, {
          tenantId,
          schoolId,
          applicationId,
          recipientEmail: app.applicant.guardianEmail,
          eventType,
          idempotencyKey: `${applicationId}:${eventType}:${dto.stageKey}`,
          templateContext: {
            schoolName: "Admissions",
            applicantName: `${app.applicant.firstName} ${app.applicant.lastName}`.trim(),
            guardianName: app.applicant.guardianName || "Parent/Guardian",
            applicationRef: app.applicationRef,
            stageLabel: nextStageKey || dto.stageKey,
            comments: dto.comments,
          },
        });
      }

      return { id: applicationId, status: nextStatus, currentStageKey: nextStageKey };
    });
  }

  async reissueTrackingToken(tenantId: string, schoolId: string, applicationId: string, userId: string) {
    const rawToken = generateRawTrackingToken();
    const trackingTokenHash = hashTrackingToken(rawToken);

    return db.$transaction(async (tx: any) => {
      const existing = await tx.admissionApplication.findFirst({
        where: { id: applicationId, tenantId, schoolId },
        select: { id: true, applicationRef: true },
      });
      if (!existing) {
        throw new NotFoundException("Admission application not found.");
      }

      await tx.admissionApplication.update({
        where: { id: applicationId },
        data: { trackingTokenHash },
      });
      await tx.securityAuditLog.create({
        data: {
          tenant: { connect: { id: tenantId } },
          user: { connect: { id: userId } },
          action: "SCHOOL_APPLICATION_SUBMITTED",
          resource: "admissions",
          metadata: { event: "ADMISSION_TRACKING_TOKEN_REISSUED", schoolId, entityType: "AdmissionApplication", entityId: applicationId, applicationRef: existing.applicationRef },
        },
      });

      if (existing.applicant?.guardianEmail) {
        await this.notifications.enqueueNotification(tx, {
          tenantId,
          schoolId,
          applicationId,
          recipientEmail: existing.applicant.guardianEmail,
          eventType: "TRACKING_TOKEN_REISSUED",
          idempotencyKey: `${applicationId}:TRACKING_TOKEN_REISSUED:${Date.now()}`,
          rawTrackingToken: rawToken,
          templateContext: {
            schoolName: "Admissions",
            applicantName: `${existing.applicant.firstName} ${existing.applicant.lastName}`.trim(),
            guardianName: existing.applicant.guardianName || "Parent/Guardian",
            applicationRef: existing.applicationRef,
          },
        });
      }

      return { applicationId, applicationRef: existing.applicationRef, trackingToken: rawToken };
    });
  }

  validateFormData(
    fieldsSchema: Array<{ key: string; label?: string; type: string; required?: boolean; options?: string[] }>,
    formData: Record<string, any>
  ) {
    const schema = Array.isArray(fieldsSchema) ? fieldsSchema : [];
    const data = formData && typeof formData === "object" && !Array.isArray(formData) ? formData : {};
    const allowedKeys = new Set(schema.map((f) => f.key));

    for (const key of Object.keys(data)) {
      if (!allowedKeys.has(key)) {
        throw new BadRequestException(`Unknown form field: ${key}`);
      }
    }

    for (const field of schema) {
      const val = data[field.key];
      const isEmpty = val === undefined || val === null || (typeof val === "string" && val.trim() === "");

      if (field.required) {
        if (field.type === "BOOLEAN" ? val !== true : isEmpty) {
          throw new BadRequestException(`${field.label || field.key} is required.`);
        }
      }
      if (isEmpty) continue;

      switch (field.type) {
        case "TEXT":
        case "TEXTAREA":
          if (typeof val !== "string") {
            throw new BadRequestException(`${field.label || field.key} must be a string.`);
          }
          break;
        case "NUMBER":
          if (typeof val !== "number" || !Number.isFinite(val)) {
            throw new BadRequestException(`${field.label || field.key} must be a valid number.`);
          }
          break;
        case "DATE":
          if (typeof val !== "string" || Number.isNaN(Date.parse(val))) {
            throw new BadRequestException(`${field.label || field.key} must be a valid date.`);
          }
          break;
        case "SELECT":
          if (typeof val !== "string" || !Array.isArray(field.options) || !field.options.includes(val)) {
            throw new BadRequestException(`${field.label || field.key} must be one of the configured options.`);
          }
          break;
        case "BOOLEAN":
          if (typeof val !== "boolean") {
            throw new BadRequestException(`${field.label || field.key} must be a boolean.`);
          }
          break;
        default:
          throw new BadRequestException(`Unsupported field type for ${field.key}.`);
      }
    }
  }
}
