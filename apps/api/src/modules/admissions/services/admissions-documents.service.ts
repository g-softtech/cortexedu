import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from "@nestjs/common";
import { createHmac, randomUUID, timingSafeEqual } from "crypto";
import * as path from "path";
import { db } from "@schoolos/database";
import {
  IStorageProvider,
} from "../../website/interfaces/storage.provider.interface.js";
import { STORAGE_PROVIDER_TOKEN } from "../../website/constants/website.constants.js";
import { MagicByteValidator } from "../../website/utils/magic-byte.validator.js";
import {
  ConfirmDocumentUploadDto,
  CreateDocumentUploadIntentDto,
  ReviewAdmissionDocumentDto,
} from "../dto/admissions.dto.js";
import { hashTrackingToken } from "./admissions.service.js";
import { AdmissionsNotificationsService } from "./admissions-notifications.service.js";

const ALLOWED_DOC_MIMES: Record<string, string[]> = {
  "application/pdf": [".pdf"],
  "image/jpeg": [".jpg", ".jpeg"],
  "image/png": [".png"],
};
const DEFAULT_MAX_DOC_BYTES = 5 * 1024 * 1024; // 5 MB

interface UploadIntentPayload {
  jti: string;
  tenantId: string;
  schoolId: string;
  applicationId: string;
  documentKey: string;
  label: string;
  originalFilename: string;
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
  maxSizeBytes: number;
  exp: number;
}

@Injectable()
export class AdmissionsDocumentsService {
  private readonly consumedIntents = new Set<string>();

  constructor(
    @Inject(STORAGE_PROVIDER_TOKEN) private readonly storage: IStorageProvider,
    @Optional() private readonly notifications?: AdmissionsNotificationsService
  ) {}

  private getIntentSecret(): string {
    return (
      process.env.ADMISSIONS_DOC_INTENT_SECRET ||
      process.env.ADMISSIONS_TOKEN_ENCRYPTION_KEY ||
      "local-admissions-doc-intent-secret"
    );
  }

  private signIntent(payload: UploadIntentPayload): string {
    const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
    const sig = createHmac("sha256", this.getIntentSecret()).update(body).digest("base64url");
    return `${body}.${sig}`;
  }

  private verifyIntent(token: string): UploadIntentPayload {
    const parts = String(token || "").split(".");
    if (parts.length !== 2) {
      throw new BadRequestException("Invalid upload intent token.");
    }
    const [body, sig] = parts;
    const expectedSig = createHmac("sha256", this.getIntentSecret()).update(body).digest("base64url");
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new BadRequestException("Invalid upload intent signature.");
    }
    let parsed: UploadIntentPayload;
    try {
      parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    } catch {
      throw new BadRequestException("Malformed upload intent payload.");
    }
    if (!parsed?.jti || !parsed?.exp || Date.now() > parsed.exp) {
      throw new BadRequestException("Upload intent has expired.");
    }
    if (this.consumedIntents.has(parsed.jti)) {
      throw new ConflictException("Upload intent has already been used.");
    }
    return parsed;
  }

  private ensureStorage(): IStorageProvider {
    if (!this.storage) {
      throw new ServiceUnavailableException("Document storage provider is not configured.");
    }
    return this.storage;
  }

  async createUploadIntent(
    trackingToken: string,
    dto: CreateDocumentUploadIntentDto,
    client: any = db
  ) {
    const storage = this.ensureStorage();
    const tokenHash = hashTrackingToken(trackingToken);
    const app = await client.admissionApplication.findUnique({
      where: { trackingTokenHash: tokenHash },
      include: { publishedForm: { select: { requiredDocuments: true } } },
    });
    if (!app) {
      throw new NotFoundException("Application not found.");
    }

    const mime = dto.mimeType.toLowerCase().trim();
    const allowedExts = ALLOWED_DOC_MIMES[mime];
    if (!allowedExts) {
      throw new BadRequestException("Unsupported document MIME type. Allowed: PDF, JPG, PNG.");
    }

    const ext = path.extname(dto.originalFilename || "").toLowerCase();
    if (!allowedExts.includes(ext)) {
      throw new BadRequestException("File extension does not match declared MIME type.");
    }

    const reqDocs = Array.isArray(app.publishedForm?.requiredDocuments)
      ? (app.publishedForm.requiredDocuments as any[])
      : [];
    const matchedReq = reqDocs.find((d) => d?.key === dto.documentKey);
    const maxSizeBytes = matchedReq?.maxSizeBytes || DEFAULT_MAX_DOC_BYTES;
    if (dto.sizeBytes <= 0 || dto.sizeBytes > maxSizeBytes) {
      throw new BadRequestException(`File size exceeds maximum allowed (${maxSizeBytes} bytes).`);
    }

    const storageKey = `admissions/${app.tenantId}/${app.schoolId}/${app.id}/${randomUUID()}${ext}`;
    const presigned = await storage.generatePresignedUploadUrl({
      storageKey,
      mimeType: mime,
      fileSizeBytes: dto.sizeBytes,
      ttlSeconds: 300,
    });

    const intentToken = this.signIntent({
      jti: randomUUID(),
      tenantId: app.tenantId,
      schoolId: app.schoolId,
      applicationId: app.id,
      documentKey: dto.documentKey,
      label: matchedReq?.label || dto.documentKey,
      originalFilename: path.basename(dto.originalFilename).slice(0, 200),
      storageKey,
      mimeType: mime,
      sizeBytes: dto.sizeBytes,
      maxSizeBytes,
      exp: Date.now() + 5 * 60_000,
    });

    return {
      uploadUrl: presigned.uploadUrl,
      intentToken,
      expiresInSeconds: presigned.expiresInSeconds,
    };
  }

  async confirmUpload(
    trackingToken: string,
    dto: ConfirmDocumentUploadDto,
    client: any = db
  ) {
    const storage = this.ensureStorage();
    const tokenHash = hashTrackingToken(trackingToken);
    const app = await client.admissionApplication.findUnique({
      where: { trackingTokenHash: tokenHash },
      select: { id: true, tenantId: true, schoolId: true },
    });
    if (!app) {
      throw new NotFoundException("Application not found.");
    }

    const intent = this.verifyIntent(dto.intentToken);
    if (
      intent.applicationId !== app.id ||
      intent.tenantId !== app.tenantId ||
      intent.schoolId !== app.schoolId
    ) {
      throw new NotFoundException("Upload intent does not belong to this application.");
    }

    const head = await storage.headObject(intent.storageKey);
    if (!head) {
      throw new BadRequestException("Uploaded file not found in storage.");
    }
    if (head.contentLength <= 0 || head.contentLength > intent.maxSizeBytes) {
      await storage.deleteObject(intent.storageKey).catch(() => undefined);
      throw new BadRequestException("Uploaded file size is invalid or exceeds limit.");
    }

    const initialBytes = await storage.getByteRange(intent.storageKey, 0, 511);
    const magic = MagicByteValidator.validate(initialBytes, intent.mimeType, head.contentLength);
    if (!magic.valid) {
      await storage.deleteObject(intent.storageKey).catch(() => undefined);
      throw new BadRequestException(magic.error || "File signature validation failed.");
    }

    this.consumedIntents.add(intent.jti);

    try {
      return await client.$transaction(async (tx: any) => {
        const existingDocs = await tx.admApplicationDocument.findMany({
          where: {
            tenantId: app.tenantId,
            schoolId: app.schoolId,
            applicationId: app.id,
            documentKey: intent.documentKey,
          },
          orderBy: [{ version: "desc" }, { createdAt: "desc" }],
          select: { id: true, status: true, isCurrent: true, version: true },
        });

        const currentDoc = existingDocs.find((d: any) => d.isCurrent) ?? existingDocs[0];
        if (currentDoc) {
          if (currentDoc.status === "APPROVED") {
            throw new ConflictException("Approved document cannot be replaced.");
          }
          if (currentDoc.status !== "RESUBMISSION_REQUIRED" && currentDoc.status !== "REJECTED") {
            throw new ConflictException("Document is already submitted and awaiting review.");
          }
          await tx.admApplicationDocument.updateMany({
            where: {
              tenantId: app.tenantId,
              schoolId: app.schoolId,
              applicationId: app.id,
              documentKey: intent.documentKey,
              isCurrent: true,
            },
            data: { isCurrent: false },
          });
        }

        const nextVersion = (existingDocs[0]?.version ?? 0) + 1;

        const doc = await tx.admApplicationDocument.create({
          data: {
            tenantId: app.tenantId,
            schoolId: app.schoolId,
            applicationId: app.id,
            documentKey: intent.documentKey,
            label: intent.label,
            originalFilename: intent.originalFilename,
            storageKey: intent.storageKey,
            mimeType: intent.mimeType,
            sizeBytes: head.contentLength,
            status: "PENDING_REVIEW",
            isCurrent: true,
            version: nextVersion,
          },
        });

        await tx.securityAuditLog.create({
          data: {
            tenant: { connect: { id: app.tenantId } },
            action: "SCHOOL_APPLICATION_SUBMITTED",
            resource: "admissions",
            metadata: {
              event: "ADMISSION_DOCUMENT_UPLOADED",
              schoolId: app.schoolId,
              entityType: "AdmApplicationDocument",
              entityId: doc.id,
              applicationId: app.id,
              documentKey: intent.documentKey,
              version: nextVersion,
            },
          },
        });

        return {
          id: doc.id,
          documentKey: doc.documentKey,
          label: doc.label,
          originalFilename: doc.originalFilename,
          mimeType: doc.mimeType,
          sizeBytes: doc.sizeBytes,
          status: doc.status,
          isCurrent: doc.isCurrent,
          version: doc.version,
          createdAt: doc.createdAt,
        };
      });
    } catch (err) {
      await storage.deleteObject(intent.storageKey).catch(() => undefined);
      throw err;
    }
  }

  async listDocumentsByTrackingToken(trackingToken: string, client: any = db) {
    const tokenHash = hashTrackingToken(trackingToken);
    const app = await client.admissionApplication.findUnique({
      where: { trackingTokenHash: tokenHash },
      select: { id: true },
    });
    if (!app) {
      throw new NotFoundException("Application not found.");
    }
    return client.admApplicationDocument.findMany({
      where: { applicationId: app.id, isCurrent: true },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        documentKey: true,
        label: true,
        originalFilename: true,
        mimeType: true,
        sizeBytes: true,
        status: true,
        isCurrent: true,
        version: true,
        reviewRemarks: true,
        reviewedAt: true,
        createdAt: true,
      },
    });
  }

  async getPublicDownloadUrl(trackingToken: string, documentId: string, client: any = db) {
    const storage = this.ensureStorage();
    const tokenHash = hashTrackingToken(trackingToken);
    const app = await client.admissionApplication.findUnique({
      where: { trackingTokenHash: tokenHash },
      select: { id: true, tenantId: true, schoolId: true },
    });
    if (!app) {
      throw new NotFoundException("Application not found.");
    }
    const doc = await client.admApplicationDocument.findFirst({
      where: { id: documentId, applicationId: app.id, tenantId: app.tenantId, schoolId: app.schoolId },
    });
    if (!doc) {
      throw new NotFoundException("Document not found.");
    }
    const head = await storage.headObject(doc.storageKey);
    if (!head) {
      throw new NotFoundException("Document object not found in storage.");
    }
    if (typeof (storage as any).generatePresignedDownloadUrl !== "function") {
      throw new ServiceUnavailableException("Presigned download URL generation is not supported by storage provider.");
    }
    const downloadUrl = await (storage as any).generatePresignedDownloadUrl(
      doc.storageKey,
      60,
      doc.originalFilename
    );
    return { downloadUrl, expiresInSeconds: 60 };
  }

  async listDocumentsForAdmin(tenantId: string, schoolId: string, applicationId: string, client: any = db) {
    return client.admApplicationDocument.findMany({
      where: { tenantId, schoolId, applicationId },
      orderBy: [{ isCurrent: "desc" }, { version: "desc" }, { createdAt: "desc" }],
    });
  }

  async getAdminDownloadUrl(
    tenantId: string,
    schoolId: string,
    applicationId: string,
    documentId: string,
    client: any = db
  ) {
    const storage = this.ensureStorage();
    const doc = await client.admApplicationDocument.findFirst({
      where: { id: documentId, applicationId, tenantId, schoolId },
    });
    if (!doc) {
      throw new NotFoundException("Document not found.");
    }
    const head = await storage.headObject(doc.storageKey);
    if (!head) {
      throw new NotFoundException("Document object not found in storage.");
    }
    if (typeof (storage as any).generatePresignedDownloadUrl !== "function") {
      throw new ServiceUnavailableException("Presigned download URL generation is not supported by storage provider.");
    }
    const downloadUrl = await (storage as any).generatePresignedDownloadUrl(
      doc.storageKey,
      60,
      doc.originalFilename
    );
    return { downloadUrl, expiresInSeconds: 60 };
  }

  async reviewDocument(
    tenantId: string,
    schoolId: string,
    applicationId: string,
    documentId: string,
    reviewerUserId: string,
    dto: ReviewAdmissionDocumentDto,
    client: any = db
  ) {
    return client.$transaction(async (tx: any) => {
      const doc = await tx.admApplicationDocument.findFirst({
        where: { id: documentId, applicationId, tenantId, schoolId },
        include: {
          application: {
            include: { applicant: true },
          },
        },
      });
      if (!doc) {
        throw new NotFoundException("Document not found.");
      }
      if (!doc.isCurrent) {
        throw new ConflictException("Historical or superseded document versions cannot be reviewed.");
      }
      if (doc.status !== "PENDING_REVIEW") {
        throw new ConflictException(`Document cannot be reviewed while in ${doc.status} status.`);
      }

      const reviewResult = await tx.admApplicationDocument.updateMany({
        where: { id: documentId, isCurrent: true, status: "PENDING_REVIEW" },
        data: {
          status: dto.decision,
          reviewRemarks: dto.remarks?.trim() || null,
          reviewedById: reviewerUserId,
          reviewedAt: new Date(),
        },
      });
      if (reviewResult.count === 0) {
        throw new ConflictException("Document is no longer eligible for review.");
      }

      const updated = await tx.admApplicationDocument.findUnique({
        where: { id: documentId },
      });

      await tx.securityAuditLog.create({
        data: {
          tenant: { connect: { id: tenantId } },
          user: { connect: { id: reviewerUserId } },
          action: "SCHOOL_APPLICATION_SUBMITTED",
          resource: "admissions",
          metadata: {
            event: "ADMISSION_DOCUMENT_REVIEWED",
            schoolId,
            entityType: "AdmApplicationDocument",
            entityId: documentId,
            applicationId,
            decision: dto.decision,
          },
        },
      });

      if (
        (dto.decision === "RESUBMISSION_REQUIRED" || dto.decision === "REJECTED") &&
        doc.application?.applicant?.guardianEmail
      ) {
        await this.notifications?.enqueueNotification(tx, {
          tenantId,
          schoolId,
          applicationId,
          recipientEmail: doc.application.applicant.guardianEmail,
          eventType: "STAGE_ADVANCED",
          idempotencyKey: `${applicationId}:DOC_${documentId}:${dto.decision}`,
          templateContext: {
            schoolName: "Admissions",
            applicantName: `${doc.application.applicant.firstName} ${doc.application.applicant.lastName}`.trim(),
            guardianName: doc.application.applicant.guardianName || "Parent/Guardian",
            applicationRef: doc.application.applicationRef,
            stageLabel: `Document ${dto.decision.replace(/_/g, " ")}`,
            comments: dto.remarks,
          },
        });
      }

      return updated;
    });
  }
}
