import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
} from "@nestjs/common";
import * as crypto from "crypto";
import {
  db,
  FinPaymentMethodOwnershipType,
  FinPaymentMethodStatus,
  FinPaymentMethodVerificationStatus,
  FinPaymentMethodAuditAction,
  FinMandateCaptureMethod,
  FinGatewayProvider,
} from "@schoolos/database";
import { GeneralLedgerService } from "./general-ledger.service.js";
import { TokenEncryptionService } from "./token-encryption.service.js";
import {
  RegisterPaymentMethodDto,
  ReplacePaymentMethodDto,
  RevokePaymentMethodDto,
  AuthorizePersonalCardDto,
  QueryPaymentMethodsDto,
} from "../dto/payment-method.dto.js";

export interface RequestAuditMetadata {
  ipAddress?: string;
  userAgent?: string;
}

@Injectable()
export class PaymentMethodRegistryService {
  constructor(
    private readonly glService: GeneralLedgerService,
    private readonly encryptionService: TokenEncryptionService
  ) {}

  /**
   * Sanitizes a payment method record for external / API exposure.
   * STRICT INVARIANT: tokenEncrypted is NEVER returned.
   */
  private sanitizePaymentMethod(method: any, mandate?: any) {
    const { tokenEncrypted, ...safeProps } = method;
    let tokenMasked = "[REDACTED]";
    if (tokenEncrypted) {
      try {
        const decrypted = this.encryptionService.decryptToken(tokenEncrypted);
        tokenMasked = this.encryptionService.redactToken(decrypted);
      } catch {
        tokenMasked = "[REDACTED]";
      }
    }
    return {
      ...safeProps,
      tokenMasked,
      mandate: mandate
        ? {
            id: mandate.id,
            mandateReference: mandate.mandateReference,
            mandateVersion: mandate.mandateVersion,
            ownershipType: mandate.ownershipType,
            termsVersion: mandate.termsVersion,
            scope: mandate.scope,
            captureMethod: mandate.captureMethod,
            termsAccepted: mandate.termsAccepted,
            cardholderConsentedAt: mandate.cardholderConsentedAt,
            isSchoolAuthorized: mandate.isSchoolAuthorized,
            schoolAuthorizedAt: mandate.schoolAuthorizedAt,
            schoolAuthorizationReference: mandate.schoolAuthorizationReference,
            isRevoked: mandate.isRevoked,
            revokedAt: mandate.revokedAt,
            revocationReason: mandate.revocationReason,
            auditChecksum: mandate.auditChecksum,
          }
        : undefined,
    };
  }

  /**
   * Register a new payment method with durable mandate evidence.
   */
  async registerPaymentMethod(
    userId: string,
    schoolId: string,
    dto: RegisterPaymentMethodDto,
    reqMeta: RequestAuditMetadata = {}
  ) {
    // 1. Strict server-side RBAC & School Isolation
    const auth = await this.glService.authorizeFinanceAccess(userId, schoolId);

    // 2. Strict Input Validation: No raw PAN / CVV in token
    if (/^\d{13,19}$/.test(dto.token.replace(/\s|-/g, ""))) {
      throw new BadRequestException(
        "Security violation: Raw card numbers (PAN) must never be passed as authorization tokens. Use provider tokenization."
      );
    }

    if (!dto.termsAccepted) {
      throw new BadRequestException("Cardholder mandate terms must be accepted to register a payment method.");
    }

    if (!dto.termsSnapshot || dto.termsSnapshot.trim().length === 0) {
      throw new BadRequestException("Mandate terms snapshot cannot be empty.");
    }

    // 3. Evaluate Personal Card Institutional Authorization
    let isSchoolAuthorized = false;
    let schoolAuthorizedAt: Date | null = null;
    let schoolAuthorizerUserId: string | null = null;
    let schoolAuthRef: string | null = null;

    if (dto.ownershipType === FinPaymentMethodOwnershipType.SCHOOL_OWNED) {
      // School-owned corporate card is authorized by the registering school admin/bursar
      isSchoolAuthorized = true;
      schoolAuthorizedAt = new Date();
      schoolAuthorizerUserId = userId;
      schoolAuthRef = "INSTITUTIONAL_ADMIN_REGISTRATION";
    } else {
      // Personal proprietor/director card requires explicit authorization
      if (dto.schoolAuthorizationReference && dto.schoolAuthorizationReference.trim().length > 0) {
        isSchoolAuthorized = true;
        schoolAuthorizedAt = new Date();
        schoolAuthorizerUserId = userId;
        schoolAuthRef = dto.schoolAuthorizationReference.trim();
      }
    }

    // 4. Charge-Eligibility Rule Invariant:
    // A payment method CANNOT become charge-eligible merely because a card token exists!
    // For personal cards, both cardholder consent AND explicit school authorization are mandatory.
    const isChargeEligible = isSchoolAuthorized;

    // 5. Encrypt provider authorization token at rest using AES-256-GCM
    const tokenEncrypted = this.encryptionService.encryptToken(dto.token);

    // 6. Generate durable audit checksum of mandate parameters
    const auditPayload = `${auth.tenantId}|${schoolId}|${dto.provider}|${dto.ownershipType}|${dto.cardholderName}|${dto.termsSnapshot}|${reqMeta.ipAddress || ""}`;
    const auditChecksum = crypto.createHash("sha256").update(auditPayload).digest("hex");

    const mandateReference = `MND-${schoolId.slice(0, 8).toUpperCase()}-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

    // Format masked PAN and last4
    const last4 = dto.last4 || (dto.maskedPan ? dto.maskedPan.slice(-4) : undefined);
    const maskedPan = dto.maskedPan || (last4 ? `•••• •••• •••• ${last4}` : undefined);

    return db.$transaction(async (tx) => {
      // Determine default status: if explicitly set or if this is the school's first active method
      const activeCount = await tx.finSchoolPaymentMethod.count({
        where: { tenantId: auth.tenantId, schoolId, status: FinPaymentMethodStatus.ACTIVE },
      });
      const shouldBeDefault = dto.isDefault !== undefined ? dto.isDefault : (activeCount === 0);

      // If setting as default, clear default on existing active cards for this school
      if (shouldBeDefault) {
        await tx.finSchoolPaymentMethod.updateMany({
          where: { tenantId: auth.tenantId, schoolId, isDefault: true },
          data: { isDefault: false },
        });
      }

      // Check for duplicate active token (prevent duplicate registrations)
      const existingActiveMethods = await tx.finSchoolPaymentMethod.findMany({
        where: {
          tenantId: auth.tenantId,
          schoolId,
          provider: dto.provider,
          status: FinPaymentMethodStatus.ACTIVE,
        },
      });

      for (const m of existingActiveMethods) {
        try {
          const decrypted = this.encryptionService.decryptToken(m.tokenEncrypted);
          if (decrypted === dto.token) {
            throw new ConflictException("This payment card token is already registered and active for this school.");
          }
        } catch (e: any) {
          if (e instanceof ConflictException) throw e;
          // Ignore decryption failures during duplicate check
        }
      }

      // Create Payment Method Record
      const paymentMethod = await tx.finSchoolPaymentMethod.create({
        data: {
          tenantId: auth.tenantId,
          schoolId,
          provider: dto.provider,
          ownershipType: dto.ownershipType,
          cardholderName: dto.cardholderName,
          cardholderEmail: dto.cardholderEmail,
          cardholderPhone: dto.cardholderPhone,
          cardholderRole: dto.cardholderRole,
          tokenEncrypted,
          keyId: "primary",
          maskedPan,
          last4,
          cardBrand: dto.cardBrand ? dto.cardBrand.toUpperCase() : undefined,
          expiryMonth: dto.expiryMonth,
          expiryYear: dto.expiryYear,
          status: FinPaymentMethodStatus.ACTIVE,
          verificationStatus: FinPaymentMethodVerificationStatus.TOKEN_RECORDED,
          isDefault: shouldBeDefault,
          isChargeEligible,
          registeredByUserId: userId,
          metadata: dto.metadata || {},
        },
      });

      // Create Mandate Record
      const mandate = await tx.finSchoolPaymentMandate.create({
        data: {
          tenantId: auth.tenantId,
          schoolId,
          paymentMethodId: paymentMethod.id,
          mandateReference,
          mandateVersion: 1,
          ownershipType: dto.ownershipType,
          termsVersion: dto.termsVersion || "2026.1",
          termsSnapshot: dto.termsSnapshot,
          scope: "TERM_PLATFORM_FEE_FALLBACK",
          captureMethod: dto.captureMethod || FinMandateCaptureMethod.DIGITAL_CONSENT_FORM,
          termsAccepted: true,
          cardholderConsentedAt: new Date(),
          cardholderConsentIp: reqMeta.ipAddress,
          cardholderConsentUserAgent: reqMeta.userAgent,
          isSchoolAuthorized,
          schoolAuthorizedAt,
          schoolAuthorizerUserId,
          schoolAuthorizationReference: schoolAuthRef,
          schoolAuthorizationDocumentRef: dto.schoolAuthorizationDocumentRef,
          auditChecksum,
          metadata: {
            registeredByRole: auth.role,
          },
        },
      });

      // Create Audit Logs
      await tx.finPaymentMethodAuditLog.create({
        data: {
          tenantId: auth.tenantId,
          schoolId,
          paymentMethodId: paymentMethod.id,
          action: FinPaymentMethodAuditAction.MANDATE_CONSENT_RECORDED,
          performedByUserId: userId,
          details: {
            mandateReference,
            captureMethod: mandate.captureMethod,
            cardholderName: dto.cardholderName,
            termsVersion: mandate.termsVersion,
            auditChecksum,
          },
          ipAddress: reqMeta.ipAddress,
          userAgent: reqMeta.userAgent,
        },
      });

      await tx.finPaymentMethodAuditLog.create({
        data: {
          tenantId: auth.tenantId,
          schoolId,
          paymentMethodId: paymentMethod.id,
          action: FinPaymentMethodAuditAction.METHOD_REGISTERED,
          performedByUserId: userId,
          details: {
            ownershipType: dto.ownershipType,
            provider: dto.provider,
            cardBrand: dto.cardBrand,
            last4,
            isChargeEligible,
            mandateReference,
          },
          ipAddress: reqMeta.ipAddress,
          userAgent: reqMeta.userAgent,
        },
      });

      if (isSchoolAuthorized) {
        await tx.finPaymentMethodAuditLog.create({
          data: {
            tenantId: auth.tenantId,
            schoolId,
            paymentMethodId: paymentMethod.id,
            action: FinPaymentMethodAuditAction.SCHOOL_AUTHORIZED,
            performedByUserId: userId,
            details: {
              authorizationReference: schoolAuthRef,
              ownershipType: dto.ownershipType,
            },
            ipAddress: reqMeta.ipAddress,
            userAgent: reqMeta.userAgent,
          },
        });
      }

      return this.sanitizePaymentMethod(paymentMethod, mandate);
    });
  }

  /**
   * Explicitly authorize a personal proprietor/director card for school liabilities.
   */
  async authorizePersonalCard(
    userId: string,
    schoolId: string,
    methodId: string,
    dto: AuthorizePersonalCardDto,
    reqMeta: RequestAuditMetadata = {}
  ) {
    const auth = await this.glService.authorizeFinanceAccess(userId, schoolId);

    return db.$transaction(async (tx) => {
      const method = await tx.finSchoolPaymentMethod.findFirst({
        where: { id: methodId, schoolId, tenantId: auth.tenantId },
        include: { mandates: { where: { isRevoked: false }, take: 1 } },
      });

      if (!method) {
        throw new NotFoundException("Payment method not found for this school.");
      }

      if (method.status !== FinPaymentMethodStatus.ACTIVE) {
        throw new BadRequestException(`Cannot authorize payment method with status '${method.status}'.`);
      }

      if (method.ownershipType === FinPaymentMethodOwnershipType.SCHOOL_OWNED) {
        throw new BadRequestException("School-owned cards do not require separate personal card authorization.");
      }

      const activeMandate = method.mandates[0];
      if (!activeMandate) {
        throw new NotFoundException("No active mandate found for this payment method.");
      }

      if (activeMandate.isSchoolAuthorized) {
        throw new BadRequestException("This personal payment method is already authorized by the school.");
      }

      // Update Mandate
      const updatedMandate = await tx.finSchoolPaymentMandate.update({
        where: { id: activeMandate.id },
        data: {
          isSchoolAuthorized: true,
          schoolAuthorizedAt: new Date(),
          schoolAuthorizerUserId: userId,
          schoolAuthorizationReference: dto.authorizationReference,
          schoolAuthorizationDocumentRef: dto.authorizationDocumentRef,
          metadata: dto.notes ? { notes: dto.notes } : undefined,
        },
      });

      // Update Payment Method Eligibility
      const updatedMethod = await tx.finSchoolPaymentMethod.update({
        where: { id: method.id },
        data: {
          isChargeEligible: true,
        },
      });

      // Record Audit
      await tx.finPaymentMethodAuditLog.create({
        data: {
          tenantId: auth.tenantId,
          schoolId,
          paymentMethodId: method.id,
          action: FinPaymentMethodAuditAction.SCHOOL_AUTHORIZED,
          performedByUserId: userId,
          details: {
            authorizationReference: dto.authorizationReference,
            notes: dto.notes,
            isChargeEligible: true,
          },
          ipAddress: reqMeta.ipAddress,
          userAgent: reqMeta.userAgent,
        },
      });

      await tx.finPaymentMethodAuditLog.create({
        data: {
          tenantId: auth.tenantId,
          schoolId,
          paymentMethodId: method.id,
          action: FinPaymentMethodAuditAction.ELIGIBILITY_CHANGED,
          performedByUserId: userId,
          details: {
            previousEligibility: false,
            newEligibility: true,
            reason: `Institutional authorization granted under resolution ${dto.authorizationReference}`,
          },
          ipAddress: reqMeta.ipAddress,
          userAgent: reqMeta.userAgent,
        },
      });

      return this.sanitizePaymentMethod(updatedMethod, updatedMandate);
    });
  }

  /**
   * Replace an existing payment method with a new one.
   * Preserves historical linkages and marks old method as replaced/revoked.
   */
  async replacePaymentMethod(
    userId: string,
    schoolId: string,
    oldMethodId: string,
    dto: ReplacePaymentMethodDto,
    reqMeta: RequestAuditMetadata = {}
  ) {
    const auth = await this.glService.authorizeFinanceAccess(userId, schoolId);

    const oldMethod = await db.finSchoolPaymentMethod.findFirst({
      where: { id: oldMethodId, schoolId, tenantId: auth.tenantId },
      include: { mandates: { where: { isRevoked: false } } },
    });

    if (!oldMethod) {
      throw new NotFoundException("Existing payment method to replace was not found.");
    }

    if (oldMethod.status === FinPaymentMethodStatus.REVOKED) {
      throw new BadRequestException("Cannot replace an already revoked payment method.");
    }

    // Register new method inside an atomic transaction
    return db.$transaction(async (tx) => {
      // 1. Revoke old method
      const revocationReason = dto.replacementReason || "Replaced by newly registered payment method";
      await tx.finSchoolPaymentMethod.update({
        where: { id: oldMethod.id },
        data: {
          status: FinPaymentMethodStatus.REVOKED,
          isDefault: false,
          isChargeEligible: false,
          revokedAt: new Date(),
          revokedReason: revocationReason,
          revokedByUserId: userId,
        },
      });

      // Revoke old mandates
      for (const m of oldMethod.mandates) {
        await tx.finSchoolPaymentMandate.update({
          where: { id: m.id },
          data: {
            isRevoked: true,
            revokedAt: new Date(),
            revocationReason,
            revokedByUserId: userId,
          },
        });
      }

      await tx.finPaymentMethodAuditLog.create({
        data: {
          tenantId: auth.tenantId,
          schoolId,
          paymentMethodId: oldMethod.id,
          action: FinPaymentMethodAuditAction.METHOD_REPLACED,
          performedByUserId: userId,
          details: { reason: revocationReason },
          ipAddress: reqMeta.ipAddress,
          userAgent: reqMeta.userAgent,
        },
      });

      await tx.finPaymentMethodAuditLog.create({
        data: {
          tenantId: auth.tenantId,
          schoolId,
          paymentMethodId: oldMethod.id,
          action: FinPaymentMethodAuditAction.METHOD_REVOKED,
          performedByUserId: userId,
          details: { reason: revocationReason },
          ipAddress: reqMeta.ipAddress,
          userAgent: reqMeta.userAgent,
        },
      });

      if (oldMethod.isChargeEligible) {
        await tx.finPaymentMethodAuditLog.create({
          data: {
            tenantId: auth.tenantId,
            schoolId,
            paymentMethodId: oldMethod.id,
            action: FinPaymentMethodAuditAction.ELIGIBILITY_CHANGED,
            performedByUserId: userId,
            details: {
              previousEligibility: true,
              newEligibility: false,
              reason: `Replaced by new payment method: ${revocationReason}`,
            },
            ipAddress: reqMeta.ipAddress,
            userAgent: reqMeta.userAgent,
          },
        });
      }

      // 2. Register new method linking to old
      const newMethodDto = dto.newMethod;
      const tokenEncrypted = this.encryptionService.encryptToken(newMethodDto.token);
      const last4 = newMethodDto.last4 || (newMethodDto.maskedPan ? newMethodDto.maskedPan.slice(-4) : undefined);
      const maskedPan = newMethodDto.maskedPan || (last4 ? `•••• •••• •••• ${last4}` : undefined);

      let isSchoolAuthorized = false;
      let schoolAuthorizedAt: Date | null = null;
      let schoolAuthorizerUserId: string | null = null;
      let schoolAuthRef: string | null = null;

      if (newMethodDto.ownershipType === FinPaymentMethodOwnershipType.SCHOOL_OWNED) {
        isSchoolAuthorized = true;
        schoolAuthorizedAt = new Date();
        schoolAuthorizerUserId = userId;
        schoolAuthRef = "INSTITUTIONAL_ADMIN_REPLACEMENT";
      } else if (newMethodDto.schoolAuthorizationReference) {
        isSchoolAuthorized = true;
        schoolAuthorizedAt = new Date();
        schoolAuthorizerUserId = userId;
        schoolAuthRef = newMethodDto.schoolAuthorizationReference.trim();
      }

      const isChargeEligible = isSchoolAuthorized;
      const mandateReference = `MND-${schoolId.slice(0, 8).toUpperCase()}-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
      const auditPayload = `${auth.tenantId}|${schoolId}|${newMethodDto.provider}|${newMethodDto.ownershipType}|${newMethodDto.cardholderName}|${newMethodDto.termsSnapshot}|${reqMeta.ipAddress || ""}`;
      const auditChecksum = crypto.createHash("sha256").update(auditPayload).digest("hex");

      const newPaymentMethod = await tx.finSchoolPaymentMethod.create({
        data: {
          tenantId: auth.tenantId,
          schoolId,
          provider: newMethodDto.provider,
          ownershipType: newMethodDto.ownershipType,
          cardholderName: newMethodDto.cardholderName,
          cardholderEmail: newMethodDto.cardholderEmail,
          cardholderPhone: newMethodDto.cardholderPhone,
          cardholderRole: newMethodDto.cardholderRole,
          tokenEncrypted,
          keyId: "primary",
          maskedPan,
          last4,
          cardBrand: newMethodDto.cardBrand ? newMethodDto.cardBrand.toUpperCase() : undefined,
          expiryMonth: newMethodDto.expiryMonth,
          expiryYear: newMethodDto.expiryYear,
          status: FinPaymentMethodStatus.ACTIVE,
          verificationStatus: FinPaymentMethodVerificationStatus.TOKEN_RECORDED,
          isDefault: newMethodDto.isDefault ?? true, // replacement inherits default preference
          isChargeEligible,
          replacesMethodId: oldMethod.id,
          registeredByUserId: userId,
          metadata: newMethodDto.metadata || {},
        },
      });

      // Update old method's replacedByMethodId
      await tx.finSchoolPaymentMethod.update({
        where: { id: oldMethod.id },
        data: { replacedByMethodId: newPaymentMethod.id },
      });

      const mandate = await tx.finSchoolPaymentMandate.create({
        data: {
          tenantId: auth.tenantId,
          schoolId,
          paymentMethodId: newPaymentMethod.id,
          mandateReference,
          mandateVersion: 1,
          ownershipType: newMethodDto.ownershipType,
          termsVersion: newMethodDto.termsVersion || "2026.1",
          termsSnapshot: newMethodDto.termsSnapshot,
          scope: "TERM_PLATFORM_FEE_FALLBACK",
          captureMethod: newMethodDto.captureMethod || FinMandateCaptureMethod.DIGITAL_CONSENT_FORM,
          termsAccepted: true,
          cardholderConsentedAt: new Date(),
          cardholderConsentIp: reqMeta.ipAddress,
          cardholderConsentUserAgent: reqMeta.userAgent,
          isSchoolAuthorized,
          schoolAuthorizedAt,
          schoolAuthorizerUserId,
          schoolAuthorizationReference: schoolAuthRef,
          schoolAuthorizationDocumentRef: newMethodDto.schoolAuthorizationDocumentRef,
          auditChecksum,
          metadata: { replacesMethodId: oldMethod.id },
        },
      });

      await tx.finPaymentMethodAuditLog.create({
        data: {
          tenantId: auth.tenantId,
          schoolId,
          paymentMethodId: newPaymentMethod.id,
          action: FinPaymentMethodAuditAction.MANDATE_CONSENT_RECORDED,
          performedByUserId: userId,
          details: {
            mandateReference,
            replacesMethodId: oldMethod.id,
            ownershipType: newMethodDto.ownershipType,
          },
          ipAddress: reqMeta.ipAddress,
          userAgent: reqMeta.userAgent,
        },
      });

      await tx.finPaymentMethodAuditLog.create({
        data: {
          tenantId: auth.tenantId,
          schoolId,
          paymentMethodId: newPaymentMethod.id,
          action: FinPaymentMethodAuditAction.METHOD_REGISTERED,
          performedByUserId: userId,
          details: {
            replacesMethodId: oldMethod.id,
            ownershipType: newMethodDto.ownershipType,
            isChargeEligible,
          },
          ipAddress: reqMeta.ipAddress,
          userAgent: reqMeta.userAgent,
        },
      });

      if (isSchoolAuthorized) {
        await tx.finPaymentMethodAuditLog.create({
          data: {
            tenantId: auth.tenantId,
            schoolId,
            paymentMethodId: newPaymentMethod.id,
            action: FinPaymentMethodAuditAction.SCHOOL_AUTHORIZED,
            performedByUserId: userId,
            details: {
              authorizationReference: schoolAuthRef,
              authorizedAt: schoolAuthorizedAt,
              isChargeEligible: true,
            },
            ipAddress: reqMeta.ipAddress,
            userAgent: reqMeta.userAgent,
          },
        });
      }

      return this.sanitizePaymentMethod(newPaymentMethod, mandate);
    });
  }

  /**
   * Revoke an active payment method.
   */
  async revokePaymentMethod(
    userId: string,
    schoolId: string,
    methodId: string,
    dto: RevokePaymentMethodDto,
    reqMeta: RequestAuditMetadata = {}
  ) {
    const auth = await this.glService.authorizeFinanceAccess(userId, schoolId);

    return db.$transaction(async (tx) => {
      const method = await tx.finSchoolPaymentMethod.findFirst({
        where: { id: methodId, schoolId, tenantId: auth.tenantId },
        include: { mandates: { where: { isRevoked: false } } },
      });

      if (!method) {
        throw new NotFoundException("Payment method not found.");
      }

      if (method.status === FinPaymentMethodStatus.REVOKED) {
        throw new BadRequestException("Payment method is already revoked.");
      }

      const updatedMethod = await tx.finSchoolPaymentMethod.update({
        where: { id: method.id },
        data: {
          status: FinPaymentMethodStatus.REVOKED,
          isDefault: false,
          isChargeEligible: false,
          revokedAt: new Date(),
          revokedReason: dto.reason,
          revokedByUserId: userId,
        },
      });

      for (const m of method.mandates) {
        await tx.finSchoolPaymentMandate.update({
          where: { id: m.id },
          data: {
            isRevoked: true,
            revokedAt: new Date(),
            revocationReason: dto.reason,
            revokedByUserId: userId,
          },
        });
      }

      await tx.finPaymentMethodAuditLog.create({
        data: {
          tenantId: auth.tenantId,
          schoolId,
          paymentMethodId: method.id,
          action: FinPaymentMethodAuditAction.METHOD_REVOKED,
          performedByUserId: userId,
          details: { reason: dto.reason },
          ipAddress: reqMeta.ipAddress,
          userAgent: reqMeta.userAgent,
        },
      });

      if (method.isChargeEligible) {
        await tx.finPaymentMethodAuditLog.create({
          data: {
            tenantId: auth.tenantId,
            schoolId,
            paymentMethodId: method.id,
            action: FinPaymentMethodAuditAction.ELIGIBILITY_CHANGED,
            performedByUserId: userId,
            details: {
              previousEligibility: true,
              newEligibility: false,
              reason: `Payment method revoked: ${dto.reason}`,
            },
            ipAddress: reqMeta.ipAddress,
            userAgent: reqMeta.userAgent,
          },
        });
      }

      return this.sanitizePaymentMethod(updatedMethod);
    });
  }

  /**
   * List payment methods for a school with multi-tenant scoping.
   */
  async listPaymentMethods(userId: string, schoolId: string, filter: QueryPaymentMethodsDto = {}) {
    const auth = await this.glService.authorizeFinanceAccess(userId, schoolId);

    const where: any = {
      tenantId: auth.tenantId,
      schoolId,
    };

    if (filter.status) where.status = filter.status;
    if (filter.ownershipType) where.ownershipType = filter.ownershipType;
    if (filter.provider) where.provider = filter.provider;

    const methods = await db.finSchoolPaymentMethod.findMany({
      where,
      orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
      include: {
        mandates: {
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
    });

    return methods.map((m) => this.sanitizePaymentMethod(m, m.mandates[0]));
  }

  /**
   * Get detailed payment method metadata with mandates and audit history.
   */
  async getPaymentMethodDetails(userId: string, schoolId: string, methodId: string) {
    const auth = await this.glService.authorizeFinanceAccess(userId, schoolId);

    const method = await db.finSchoolPaymentMethod.findFirst({
      where: { id: methodId, schoolId, tenantId: auth.tenantId },
      include: {
        mandates: { orderBy: { createdAt: "desc" } },
        auditLogs: { orderBy: { createdAt: "desc" } },
      },
    });

    if (!method) {
      throw new NotFoundException("Payment method not found.");
    }

    const sanitized = this.sanitizePaymentMethod(method, method.mandates[0]);
    return {
      ...sanitized,
      mandatesHistory: method.mandates,
      auditHistory: method.auditLogs,
    };
  }

  /**
   * Get audit log history for a specific payment method.
   */
  async getAuditHistory(userId: string, schoolId: string, methodId: string) {
    const auth = await this.glService.authorizeFinanceAccess(userId, schoolId);

    // Verify ownership
    const method = await db.finSchoolPaymentMethod.findFirst({
      where: { id: methodId, schoolId, tenantId: auth.tenantId },
      select: { id: true },
    });

    if (!method) {
      throw new NotFoundException("Payment method not found.");
    }

    return db.finPaymentMethodAuditLog.findMany({
      where: { paymentMethodId: methodId, schoolId, tenantId: auth.tenantId },
      orderBy: { createdAt: "desc" },
      include: {
        performedBy: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
      },
    });
  }
}
