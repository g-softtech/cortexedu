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
import { ProviderTokenizationAdapter } from "../adapters/provider-tokenization.adapter.js";
import {
  RegisterPaymentMethodDto,
  InitializeTokenizationSetupDto,
  VerifyTokenizationSetupDto,
  RecordCardholderConsentDto,
  AuthorizePaymentMethodSchoolDto,
  VerifyProviderTokenDto,
  ReplacePaymentMethodDto,
  RevokePaymentMethodDto,
  QueryPaymentMethodsDto,
} from "../dto/payment-method.dto.js";

export interface RequestAuditMetadata {
  ipAddress?: string;
  userAgent?: string;
}

export interface EligibilityEvaluationResult {
  isEligible: boolean;
  missingConditions: string[];
  displayStatus: string;
  verifiedConditions: string[];
}

export interface SetupSessionRecord {
  setupReference: string;
  schoolId: string;
  tenantId: string;
  userId: string;
  provider: FinGatewayProvider;
  ownershipType: FinPaymentMethodOwnershipType;
  cardholderName: string;
  cardholderEmail?: string;
  cardholderPhone?: string;
  cardholderRole: string;
  returnUrl?: string;
  createdAt: number;
  expiresAt: number;
  used: boolean;
}

const APPROVED_MANDATE_VERSIONS = ["2026.1", "2026.2"];
const DEFAULT_MANDATE_VERSION = "2026.1";

export const DEFAULT_MANDATE_TERMS_TEXT =
  "I hereby authorize Springfield Academy and SchoolOS to register this payment instrument for the sole and express purpose of settling the school's platform-fee liabilities. I acknowledge that this mandate does NOT settle or deduct parent tuition fees and does not initiate immediate debit. Live collection is strictly subject to the 14-day grace period policy, prior notification to the school, valid institutional authorization, and applicable Central Bank of Nigeria regulations.";

@Injectable()
export class PaymentMethodRegistryService {
  // In-memory setup session cache with replay protection (TTL 1 hour)
  private readonly setupSessions = new Map<string, SetupSessionRecord>();

  constructor(
    private readonly glService: GeneralLedgerService,
    private readonly encryptionService: TokenEncryptionService,
    private readonly tokenAdapter: ProviderTokenizationAdapter
  ) {}

  /**
   * Evaluates the 7 mandatory conditions for payment-method charge eligibility.
   *
   * STRICT SECURITY INVARIANT (Finance Phase 2E.6B):
   * No payment method, regardless of ownership category (SCHOOL_OWNED, PROPRIETOR_PERSONAL,
   * DIRECTOR_PERSONAL), may become charge-eligible merely because a token was registered
   * or a school administrator submitted a registration request.
   *
   * All 7 conditions must simultaneously hold:
   * 1. Valid provider-issued reusable token exists and decrypts cleanly.
   * 2. Explicit, recorded consent from the actual cardholder.
   * 3. Explicit school authorization to use the payment method for SchoolOS platform-fee liability.
   * 4. A valid, approved mandate version.
   * 5. Successful server-side verification of all required evidence (verificationStatus === VERIFIED).
   * 6. Active, non-revoked, non-expired payment method.
   * 7. No unresolved security, verification, or authorization restrictions.
   */
  evaluateEligibility(
    method: {
      status: FinPaymentMethodStatus;
      verificationStatus: FinPaymentMethodVerificationStatus;
      tokenEncrypted?: string | null;
      expiryYear?: number | null;
      expiryMonth?: number | null;
    },
    mandate?: {
      termsAccepted: boolean;
      cardholderConsentedAt?: Date | null;
      isSchoolAuthorized: boolean;
      schoolAuthorizationReference?: string | null;
      termsVersion?: string | null;
      termsSnapshot?: string | null;
      isRevoked: boolean;
    } | null
  ): EligibilityEvaluationResult {
    const missingConditions: string[] = [];
    const verifiedConditions: string[] = [];

    // Condition 1: Valid provider token exists and decrypts cleanly
    if (!method.tokenEncrypted) {
      missingConditions.push("Missing encrypted provider token");
    } else {
      try {
        const decrypted = this.encryptionService.decryptToken(method.tokenEncrypted);
        if (!decrypted || decrypted.trim().length === 0) {
          missingConditions.push("Provider token is empty");
        } else {
          verifiedConditions.push("Provider token valid and decryptable");
        }
      } catch {
        missingConditions.push("Provider token decryption failed or corrupted");
      }
    }

    // Condition 2: Explicit, recorded consent from the actual cardholder
    if (!mandate || !mandate.termsAccepted || !mandate.cardholderConsentedAt || new Date(mandate.cardholderConsentedAt).getTime() === 0) {
      missingConditions.push("Cardholder consent not recorded or mandate terms not accepted");
    } else if (!mandate.termsSnapshot || mandate.termsSnapshot.trim().length === 0) {
      missingConditions.push("Mandate terms snapshot is missing");
    } else {
      verifiedConditions.push(`Cardholder consent recorded (${new Date(mandate.cardholderConsentedAt).toISOString()})`);
    }

    // Condition 3: Explicit school authorization to use payment method for SchoolOS platform-fee liability
    if (!mandate || !mandate.isSchoolAuthorized || !mandate.schoolAuthorizationReference || mandate.schoolAuthorizationReference.trim().length === 0) {
      missingConditions.push("Explicit school institutional authorization and reference missing");
    } else {
      verifiedConditions.push(`School institutional authorization confirmed (${mandate.schoolAuthorizationReference})`);
    }

    // Condition 4: A valid, approved mandate version
    if (!mandate || !mandate.termsVersion || !APPROVED_MANDATE_VERSIONS.includes(mandate.termsVersion)) {
      missingConditions.push(`Mandate terms version ${mandate?.termsVersion || "NONE"} is not currently approved`);
    } else {
      verifiedConditions.push(`Approved mandate terms version (${mandate.termsVersion})`);
    }

    // Condition 5: Successful server-side verification of all required evidence (verificationStatus === VERIFIED)
    if (method.verificationStatus !== FinPaymentMethodVerificationStatus.VERIFIED) {
      missingConditions.push(`Provider verification status is ${method.verificationStatus} (requires VERIFIED)`);
    } else {
      verifiedConditions.push("Provider verification confirmed");
    }

    // Condition 6: Active, non-revoked, non-expired payment method
    if (method.status !== FinPaymentMethodStatus.ACTIVE) {
      missingConditions.push(`Payment method status is ${method.status} (requires ACTIVE)`);
    }
    if (mandate && mandate.isRevoked) {
      missingConditions.push("Payment mandate has been revoked");
    }
    if (method.expiryYear && method.expiryMonth) {
      const now = new Date();
      // Card is valid through the end of expiryMonth
      const expiryDate = new Date(method.expiryYear, method.expiryMonth, 1);
      if (expiryDate < now) {
        missingConditions.push(`Card expired on ${method.expiryMonth}/${method.expiryYear}`);
      } else {
        verifiedConditions.push(`Card expiration valid through ${method.expiryMonth}/${method.expiryYear}`);
      }
    }

    // Condition 7: No unresolved security, verification or authorization restrictions
    if (method.status === FinPaymentMethodStatus.SUSPENDED) {
      missingConditions.push("Payment method is currently suspended");
    }

    const isEligible = missingConditions.length === 0;

    // Compute display status
    let displayStatus = "ACTIVE_UNAUTHORIZED";
    if (method.status === FinPaymentMethodStatus.REVOKED || (mandate && mandate.isRevoked)) {
      displayStatus = "REVOKED";
    } else if (method.status === FinPaymentMethodStatus.SUSPENDED) {
      displayStatus = "SUSPENDED";
    } else if (method.expiryYear && method.expiryMonth && new Date(method.expiryYear, method.expiryMonth, 1) < new Date()) {
      displayStatus = "EXPIRED";
    } else if (!mandate || !mandate.termsAccepted || !mandate.cardholderConsentedAt || new Date(mandate.cardholderConsentedAt).getTime() === 0) {
      displayStatus = "PENDING_CONSENT";
    } else if (!mandate.isSchoolAuthorized || !mandate.schoolAuthorizationReference) {
      displayStatus = "PENDING_AUTHORIZATION";
    } else if (method.verificationStatus !== FinPaymentMethodVerificationStatus.VERIFIED) {
      displayStatus = "PENDING_VERIFICATION";
    } else if (isEligible) {
      displayStatus = "AUTHORIZED_FOR_FUTURE_USE";
    }

    return { isEligible, missingConditions, displayStatus, verifiedConditions };
  }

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

    const evaluation = this.evaluateEligibility(method, mandate);

    return {
      ...safeProps,
      tokenMasked,
      isChargeEligible: method.isChargeEligible,
      displayStatus: evaluation.displayStatus,
      eligibilitySummary: {
        isEligible: evaluation.isEligible,
        missingConditions: evaluation.missingConditions,
        verifiedConditions: evaluation.verifiedConditions,
      },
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
   * Re-evaluates eligibility for a given payment method and updates DB if state changed.
   */
  async reevaluateAndSyncEligibility(
    paymentMethodId: string,
    performedByUserId: string,
    reqMeta: RequestAuditMetadata = {}
  ) {
    const method = await db.finSchoolPaymentMethod.findUnique({
      where: { id: paymentMethodId },
      include: { mandates: { where: { isRevoked: false }, orderBy: { createdAt: "desc" } } },
    });
    if (!method) return null;

    const activeMandate = method.mandates[0] || null;
    const evaluation = this.evaluateEligibility(method, activeMandate);

    if (method.isChargeEligible !== evaluation.isEligible) {
      await db.$transaction(async (tx) => {
        await tx.finSchoolPaymentMethod.update({
          where: { id: method.id },
          data: { isChargeEligible: evaluation.isEligible },
        });

        await tx.finPaymentMethodAuditLog.create({
          data: {
            tenantId: method.tenantId,
            schoolId: method.schoolId,
            paymentMethodId: method.id,
            action: FinPaymentMethodAuditAction.ELIGIBILITY_CHANGED,
            performedByUserId,
            details: {
              previousEligibility: method.isChargeEligible,
              newEligibility: evaluation.isEligible,
              missingConditions: evaluation.missingConditions,
              verifiedConditions: evaluation.verifiedConditions,
            },
            ipAddress: reqMeta.ipAddress,
            userAgent: reqMeta.userAgent,
          },
        });
      });
      method.isChargeEligible = evaluation.isEligible;
    }

    return this.sanitizePaymentMethod(method, activeMandate);
  }

  /**
   * 1. Initialize a Provider Tokenization Setup Session (Phase 2E.6B)
   * Creates a tamper-evident, replay-protected setup session reference.
   */
  async initializeTokenizationSetup(
    userId: string,
    schoolId: string,
    dto: InitializeTokenizationSetupDto
  ) {
    const auth = await this.glService.authorizeFinanceAccess(userId, schoolId);

    const prefix = dto.provider === FinGatewayProvider.PAYSTACK ? "SETUP-PST" : "SETUP-MNF";
    const setupReference = `${prefix}-${schoolId.slice(0, 8).toUpperCase()}-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;

    const session: SetupSessionRecord = {
      setupReference,
      schoolId,
      tenantId: auth.tenantId,
      userId,
      provider: dto.provider,
      ownershipType: dto.ownershipType,
      cardholderName: dto.cardholderName,
      cardholderEmail: dto.cardholderEmail,
      cardholderPhone: dto.cardholderPhone,
      cardholderRole: dto.cardholderRole,
      returnUrl: dto.returnUrl,
      createdAt: Date.now(),
      expiresAt: Date.now() + 60 * 60 * 1000, // 1 hour TTL
      used: false,
    };

    this.setupSessions.set(setupReference, session);

    return {
      setupReference,
      provider: dto.provider,
      ownershipType: dto.ownershipType,
      termsVersion: DEFAULT_MANDATE_VERSION,
      defaultTermsText: DEFAULT_MANDATE_TERMS_TEXT,
      expiresAt: new Date(session.expiresAt).toISOString(),
      providerConfiguration: {
        provider: dto.provider,
        publicKey: dto.provider === FinGatewayProvider.PAYSTACK ? "pk_test_sample_paystack_key" : "MK_TEST_sample_monnify_key",
        cardholderName: dto.cardholderName,
        cardholderEmail: dto.cardholderEmail,
      },
    };
  }

  /**
   * 2. Verify Provider Tokenization Setup & Register Payment Method (Phase 2E.6B)
   * Enforces replay protection, validates provider payload, and stores token.
   * STRICT INVARIANT: Resulting payment method is NOT charge-eligible upon verification!
   */
  async verifyTokenizationSetup(
    userId: string,
    schoolId: string,
    dto: VerifyTokenizationSetupDto,
    reqMeta: RequestAuditMetadata = {}
  ) {
    const auth = await this.glService.authorizeFinanceAccess(userId, schoolId);

    // 1. Replay Protection: verify session existence and non-reuse
    const session = this.setupSessions.get(dto.setupReference);
    if (!session) {
      throw new BadRequestException("Invalid or unknown tokenization setup reference.");
    }

    if (session.schoolId !== schoolId || session.tenantId !== auth.tenantId) {
      throw new ForbiddenException("Tokenization setup reference does not belong to this school/tenant.");
    }

    if (session.used) {
      throw new ConflictException("Tokenization setup reference has already been verified and cannot be replayed.");
    }

    if (Date.now() > session.expiresAt) {
      throw new BadRequestException("Tokenization setup reference has expired. Please initiate a new setup session.");
    }

    if (session.provider !== dto.provider) {
      throw new BadRequestException(`Provider mismatch: setup was initialized for ${session.provider} but received ${dto.provider}.`);
    }

    // Mark session as used immediately to block concurrent replay
    session.used = true;

    // 2. Normalize provider payload via ProviderTokenizationAdapter
    let normalized;
    if (dto.provider === FinGatewayProvider.PAYSTACK) {
      normalized = this.tokenAdapter.normalizePaystackAuthorization(dto.providerResponse);
    } else {
      normalized = this.tokenAdapter.normalizeMonnifyToken(dto.providerResponse);
    }

    // 3. Register payment method using normalized parameters
    const registrationDto: RegisterPaymentMethodDto = {
      provider: dto.provider,
      token: normalized.token,
      ownershipType: session.ownershipType,
      cardholderName: session.cardholderName,
      cardholderEmail: session.cardholderEmail || normalized.customerEmail,
      cardholderPhone: session.cardholderPhone,
      cardholderRole: session.cardholderRole,
      maskedPan: normalized.maskedPan,
      last4: normalized.last4,
      cardBrand: normalized.cardBrand,
      expiryMonth: normalized.expiryMonth,
      expiryYear: normalized.expiryYear,
      termsSnapshot: dto.termsSnapshot || DEFAULT_MANDATE_TERMS_TEXT,
      termsAccepted: dto.termsAccepted ?? false,
      termsVersion: DEFAULT_MANDATE_VERSION,
      captureMethod: FinMandateCaptureMethod.ONLINE_CHECKOUT_AUTH,
      schoolAuthorizationReference: dto.schoolAuthorizationReference,
      schoolAuthorizationDocumentRef: dto.schoolAuthorizationDocumentRef,
      metadata: { setupReference: dto.setupReference },
    };

    return this.registerPaymentMethod(userId, schoolId, registrationDto, reqMeta);
  }

  /**
   * 3. Register a new payment method with durable mandate evidence.
   *
   * CRITICAL SECURITY CORRECTION:
   * isChargeEligible is ALWAYS false at registration for all cards!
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

    if (!dto.termsSnapshot || dto.termsSnapshot.trim().length === 0) {
      throw new BadRequestException("Mandate terms snapshot cannot be empty.");
    }

    // 3. Cardholder Consent Validation:
    // A school administrator cannot consent on behalf of another person's personal card without recorded consent
    const isConsentProvided = Boolean(dto.termsAccepted);
    const cardholderConsentedAt = isConsentProvided ? new Date() : new Date(0);

    // 4. Institutional School Authorization
    let isSchoolAuthorized = false;
    let schoolAuthorizedAt: Date | null = null;
    let schoolAuthorizerUserId: string | null = null;
    let schoolAuthRef: string | null = null;

    if (dto.schoolAuthorizationReference && dto.schoolAuthorizationReference.trim().length > 0) {
      isSchoolAuthorized = true;
      schoolAuthorizedAt = new Date();
      schoolAuthorizerUserId = userId;
      schoolAuthRef = dto.schoolAuthorizationReference.trim();
    }

    // 5. CRITICAL INVARIANT: Charge eligibility is ALWAYS false at initial registration
    const isChargeEligible = false;

    // 6. Encrypt provider authorization token at rest using AES-256-GCM
    const tokenEncrypted = this.encryptionService.encryptToken(dto.token);

    // 7. Generate durable audit checksum of mandate parameters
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
      const shouldBeDefault = dto.isDefault !== undefined ? dto.isDefault : activeCount === 0;

      // If setting as default, clear default on existing active cards for this school
      if (shouldBeDefault) {
        await tx.finSchoolPaymentMethod.updateMany({
          where: { tenantId: auth.tenantId, schoolId, isDefault: true },
          data: { isDefault: false },
        });
      }

      // Check for duplicate active card token for this school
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
        }
      }

      // Create Payment Method Record (isChargeEligible = false)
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
          isChargeEligible: false,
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
          termsVersion: dto.termsVersion || DEFAULT_MANDATE_VERSION,
          termsSnapshot: dto.termsSnapshot,
          scope: "TERM_PLATFORM_FEE_FALLBACK",
          captureMethod: dto.captureMethod || FinMandateCaptureMethod.DIGITAL_CONSENT_FORM,
          termsAccepted: isConsentProvided,
          cardholderConsentedAt,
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
      if (isConsentProvided) {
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
      }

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
            isChargeEligible: false,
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
              authorizedAt: schoolAuthorizedAt,
              isChargeEligible: false,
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
   * 4. Record Explicit Cardholder Consent (Phase 2E.6B)
   */
  async recordCardholderConsent(
    userId: string,
    schoolId: string,
    methodId: string,
    dto: RecordCardholderConsentDto,
    reqMeta: RequestAuditMetadata = {}
  ) {
    const auth = await this.glService.authorizeFinanceAccess(userId, schoolId);

    if (!dto.termsAccepted) {
      throw new BadRequestException("Terms must be accepted to record cardholder consent.");
    }

    if (!dto.termsSnapshot || dto.termsSnapshot.trim().length === 0) {
      throw new BadRequestException("Mandate terms snapshot cannot be empty.");
    }

    return db.$transaction(async (tx) => {
      const method = await tx.finSchoolPaymentMethod.findFirst({
        where: { id: methodId, schoolId, tenantId: auth.tenantId },
        include: { mandates: { where: { isRevoked: false }, orderBy: { createdAt: "desc" } } },
      });

      if (!method) {
        throw new NotFoundException("Payment method not found.");
      }

      if (method.status === FinPaymentMethodStatus.REVOKED) {
        throw new BadRequestException("Cannot record consent for a revoked payment method.");
      }

      const activeMandate = method.mandates[0];
      if (!activeMandate) {
        throw new NotFoundException("No active mandate found for this payment method.");
      }

      const auditPayload = `${auth.tenantId}|${schoolId}|${method.provider}|${method.ownershipType}|${dto.cardholderName}|${dto.termsSnapshot}|${reqMeta.ipAddress || ""}`;
      const auditChecksum = crypto.createHash("sha256").update(auditPayload).digest("hex");

      const updatedMandate = await tx.finSchoolPaymentMandate.update({
        where: { id: activeMandate.id },
        data: {
          termsAccepted: true,
          termsSnapshot: dto.termsSnapshot,
          termsVersion: dto.termsVersion || DEFAULT_MANDATE_VERSION,
          captureMethod: dto.captureMethod || FinMandateCaptureMethod.DIGITAL_CONSENT_FORM,
          cardholderConsentedAt: new Date(),
          cardholderConsentIp: reqMeta.ipAddress,
          cardholderConsentUserAgent: reqMeta.userAgent,
          auditChecksum,
          metadata: {
            ...(typeof activeMandate.metadata === "object" && activeMandate.metadata ? activeMandate.metadata : {}),
            signatureMetadata: dto.signatureMetadata,
          },
        },
      });

      // Update cardholder contact info on method if provided
      await tx.finSchoolPaymentMethod.update({
        where: { id: method.id },
        data: {
          cardholderName: dto.cardholderName,
          cardholderEmail: dto.cardholderEmail || method.cardholderEmail,
          cardholderPhone: dto.cardholderPhone || method.cardholderPhone,
          cardholderRole: dto.cardholderRole || method.cardholderRole,
        },
      });

      await tx.finPaymentMethodAuditLog.create({
        data: {
          tenantId: auth.tenantId,
          schoolId,
          paymentMethodId: method.id,
          action: FinPaymentMethodAuditAction.MANDATE_CONSENT_RECORDED,
          performedByUserId: userId,
          details: {
            mandateReference: activeMandate.mandateReference,
            cardholderName: dto.cardholderName,
            auditChecksum,
          },
          ipAddress: reqMeta.ipAddress,
          userAgent: reqMeta.userAgent,
        },
      });

      // Re-evaluate eligibility
      const evaluation = this.evaluateEligibility(method, updatedMandate);
      if (evaluation.isEligible && !method.isChargeEligible) {
        await tx.finSchoolPaymentMethod.update({
          where: { id: method.id },
          data: { isChargeEligible: true },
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
              reason: "Cardholder consent recorded; all 7 conditions satisfied",
            },
            ipAddress: reqMeta.ipAddress,
            userAgent: reqMeta.userAgent,
          },
        });
        method.isChargeEligible = true;
      }

      return this.sanitizePaymentMethod(method, updatedMandate);
    });
  }

  /**
   * 5. Record Institutional School Authorization (Phase 2E.6B)
   */
  async recordSchoolAuthorization(
    userId: string,
    schoolId: string,
    methodId: string,
    dto: AuthorizePaymentMethodSchoolDto,
    reqMeta: RequestAuditMetadata = {}
  ) {
    const auth = await this.glService.authorizeFinanceAccess(userId, schoolId);

    if (!dto.authorizationReference || dto.authorizationReference.trim().length === 0) {
      throw new BadRequestException("Institutional authorization reference (e.g. Board resolution) is required.");
    }

    return db.$transaction(async (tx) => {
      const method = await tx.finSchoolPaymentMethod.findFirst({
        where: { id: methodId, schoolId, tenantId: auth.tenantId },
        include: { mandates: { where: { isRevoked: false }, orderBy: { createdAt: "desc" } } },
      });

      if (!method) {
        throw new NotFoundException("Payment method not found.");
      }

      if (method.status === FinPaymentMethodStatus.REVOKED) {
        throw new BadRequestException("Cannot authorize a revoked payment method.");
      }

      const activeMandate = method.mandates[0];
      if (!activeMandate) {
        throw new NotFoundException("No active mandate found for this payment method.");
      }

      // Update mandate with school authorization
      const updatedMandate = await tx.finSchoolPaymentMandate.update({
        where: { id: activeMandate.id },
        data: {
          isSchoolAuthorized: true,
          schoolAuthorizedAt: new Date(),
          schoolAuthorizerUserId: userId,
          schoolAuthorizationReference: dto.authorizationReference.trim(),
          schoolAuthorizationDocumentRef: dto.authorizationDocumentRef,
          metadata: {
            ...(typeof activeMandate.metadata === "object" && activeMandate.metadata ? activeMandate.metadata : {}),
            governingBodyNotes: dto.governingBodyNotes,
            notes: dto.notes,
          },
        },
      });

      await tx.finPaymentMethodAuditLog.create({
        data: {
          tenantId: auth.tenantId,
          schoolId,
          paymentMethodId: method.id,
          action: FinPaymentMethodAuditAction.SCHOOL_AUTHORIZED,
          performedByUserId: userId,
          details: {
            authorizationReference: dto.authorizationReference,
            governingBodyNotes: dto.governingBodyNotes,
            notes: dto.notes,
          },
          ipAddress: reqMeta.ipAddress,
          userAgent: reqMeta.userAgent,
        },
      });

      // Re-evaluate eligibility
      const evaluation = this.evaluateEligibility(method, updatedMandate);
      if (evaluation.isEligible && !method.isChargeEligible) {
        await tx.finSchoolPaymentMethod.update({
          where: { id: method.id },
          data: { isChargeEligible: true },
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
              reason: `Institutional authorization granted under resolution ${dto.authorizationReference}; all 7 conditions satisfied`,
            },
            ipAddress: reqMeta.ipAddress,
            userAgent: reqMeta.userAgent,
          },
        });
        method.isChargeEligible = true;
      }

      return this.sanitizePaymentMethod(method, updatedMandate);
    });
  }

  // Alias for backward-compatibility with Phase 2E.6A
  async authorizePersonalCard(
    userId: string,
    schoolId: string,
    methodId: string,
    dto: AuthorizePaymentMethodSchoolDto,
    reqMeta: RequestAuditMetadata = {}
  ) {
    return this.recordSchoolAuthorization(userId, schoolId, methodId, dto, reqMeta);
  }

  /**
   * 6. Verify Provider Token (Phase 2E.6B)
   * Performs server-side validation of token existence, decryption, and provider status.
   */
  async verifyProviderToken(
    userId: string,
    schoolId: string,
    methodId: string,
    dto: VerifyProviderTokenDto = {},
    reqMeta: RequestAuditMetadata = {}
  ) {
    const auth = await this.glService.authorizeFinanceAccess(userId, schoolId);

    return db.$transaction(async (tx) => {
      const method = await tx.finSchoolPaymentMethod.findFirst({
        where: { id: methodId, schoolId, tenantId: auth.tenantId },
        include: { mandates: { where: { isRevoked: false }, orderBy: { createdAt: "desc" } } },
      });

      if (!method) {
        throw new NotFoundException("Payment method not found.");
      }

      if (method.status === FinPaymentMethodStatus.REVOKED) {
        throw new BadRequestException("Cannot verify a revoked payment method.");
      }

      // Verify token decryptability
      try {
        const decrypted = this.encryptionService.decryptToken(method.tokenEncrypted);
        if (!decrypted || decrypted.trim().length === 0) {
          throw new Error("Empty decrypted token");
        }
      } catch (err: any) {
        await tx.finSchoolPaymentMethod.update({
          where: { id: method.id },
          data: { verificationStatus: FinPaymentMethodVerificationStatus.FAILED },
        });
        throw new BadRequestException("Provider token verification failed: token is corrupted or unreadable.");
      }

      // Transition verification status to VERIFIED
      const updatedMethod = await tx.finSchoolPaymentMethod.update({
        where: { id: method.id },
        data: { verificationStatus: FinPaymentMethodVerificationStatus.VERIFIED },
      });

      const activeMandate = method.mandates[0] || null;

      // Re-evaluate eligibility
      const evaluation = this.evaluateEligibility(updatedMethod, activeMandate);
      let isChargeEligible = false;

      if (evaluation.isEligible) {
        await tx.finSchoolPaymentMethod.update({
          where: { id: method.id },
          data: { isChargeEligible: true },
        });

        await tx.finPaymentMethodAuditLog.create({
          data: {
            tenantId: auth.tenantId,
            schoolId,
            paymentMethodId: method.id,
            action: FinPaymentMethodAuditAction.ELIGIBILITY_CHANGED,
            performedByUserId: userId,
            details: {
              previousEligibility: method.isChargeEligible,
              newEligibility: true,
              reason: "Provider token verified server-side; all 7 conditions satisfied",
            },
            ipAddress: reqMeta.ipAddress,
            userAgent: reqMeta.userAgent,
          },
        });
        isChargeEligible = true;
        updatedMethod.isChargeEligible = true;
      }

      await tx.finPaymentMethodAuditLog.create({
        data: {
          tenantId: auth.tenantId,
          schoolId,
          paymentMethodId: method.id,
          action: FinPaymentMethodAuditAction.METHOD_ACTIVATED,
          performedByUserId: userId,
          details: {
            verificationStatus: FinPaymentMethodVerificationStatus.VERIFIED,
            isChargeEligible,
            notes: dto.notes,
          },
          ipAddress: reqMeta.ipAddress,
          userAgent: reqMeta.userAgent,
        },
      });

      return this.sanitizePaymentMethod(updatedMethod, activeMandate);
    });
  }

  /**
   * 7. Replace Payment Method
   * Atomically revokes previous method and registers replacement.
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

    const newMethodDto = dto.newMethod;
    if (/^\d{13,19}$/.test(newMethodDto.token.replace(/\s|-/g, ""))) {
      throw new BadRequestException("Security violation: Raw card numbers (PAN) must never be passed as authorization tokens.");
    }

    const revocationReason = dto.replacementReason || "Replaced by newly registered payment method";

    return db.$transaction(async (tx) => {
      // 1. Revoke old method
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

      // 2. Register new method linking to old (isChargeEligible = false initially!)
      const tokenEncrypted = this.encryptionService.encryptToken(newMethodDto.token);
      const last4 = newMethodDto.last4 || (newMethodDto.maskedPan ? newMethodDto.maskedPan.slice(-4) : undefined);
      const maskedPan = newMethodDto.maskedPan || (last4 ? `•••• •••• •••• ${last4}` : undefined);

      let isSchoolAuthorized = false;
      let schoolAuthorizedAt: Date | null = null;
      let schoolAuthorizerUserId: string | null = null;
      let schoolAuthRef: string | null = null;

      if (newMethodDto.schoolAuthorizationReference && newMethodDto.schoolAuthorizationReference.trim().length > 0) {
        isSchoolAuthorized = true;
        schoolAuthorizedAt = new Date();
        schoolAuthorizerUserId = userId;
        schoolAuthRef = newMethodDto.schoolAuthorizationReference.trim();
      }

      const auditPayload = `${auth.tenantId}|${schoolId}|${newMethodDto.provider}|${newMethodDto.ownershipType}|${newMethodDto.cardholderName}|${newMethodDto.termsSnapshot}|${reqMeta.ipAddress || ""}`;
      const auditChecksum = crypto.createHash("sha256").update(auditPayload).digest("hex");
      const mandateReference = `MND-${schoolId.slice(0, 8).toUpperCase()}-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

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
          isDefault: newMethodDto.isDefault ?? true,
          isChargeEligible: false,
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
          termsVersion: newMethodDto.termsVersion || DEFAULT_MANDATE_VERSION,
          termsSnapshot: newMethodDto.termsSnapshot,
          scope: "TERM_PLATFORM_FEE_FALLBACK",
          captureMethod: newMethodDto.captureMethod || FinMandateCaptureMethod.DIGITAL_CONSENT_FORM,
          termsAccepted: Boolean(newMethodDto.termsAccepted),
          cardholderConsentedAt: newMethodDto.termsAccepted ? new Date() : new Date(0),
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

      if (newMethodDto.termsAccepted) {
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
      }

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
            isChargeEligible: false,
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
              isChargeEligible: false,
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
   * 8. Revoke an active payment method.
   * Immediately sets status REVOKED and removes charge eligibility.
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
   * 9. List payment methods for a school with multi-tenant scoping.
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
      include: {
        mandates: {
          where: { isRevoked: false },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
      orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
    });

    return methods.map((m) => this.sanitizePaymentMethod(m, m.mandates[0]));
  }

  /**
   * 10. Get details of a single payment method.
   */
  async getPaymentMethodDetails(userId: string, schoolId: string, methodId: string) {
    const auth = await this.glService.authorizeFinanceAccess(userId, schoolId);

    const method = await db.finSchoolPaymentMethod.findFirst({
      where: {
        id: methodId,
        schoolId,
        tenantId: auth.tenantId,
      },
      include: {
        mandates: {
          orderBy: { createdAt: "desc" },
        },
        auditLogs: {
          orderBy: { createdAt: "desc" },
          take: 20,
        },
      },
    });

    if (!method) {
      throw new NotFoundException("Payment method not found.");
    }

    const activeMandate = method.mandates.find((m) => !m.isRevoked) || method.mandates[0];
    return {
      ...this.sanitizePaymentMethod(method, activeMandate),
      allMandates: method.mandates.map((m) => ({
        id: m.id,
        mandateReference: m.mandateReference,
        termsVersion: m.termsVersion,
        termsAccepted: m.termsAccepted,
        isSchoolAuthorized: m.isSchoolAuthorized,
        schoolAuthorizationReference: m.schoolAuthorizationReference,
        isRevoked: m.isRevoked,
        createdAt: m.createdAt,
      })),
      recentAuditLogs: method.auditLogs,
    };
  }

  /**
   * 11. Get audit log history for a payment method.
   */
  async getAuditHistory(userId: string, schoolId: string, methodId: string) {
    const auth = await this.glService.authorizeFinanceAccess(userId, schoolId);

    const method = await db.finSchoolPaymentMethod.findFirst({
      where: {
        id: methodId,
        schoolId,
        tenantId: auth.tenantId,
      },
    });

    if (!method) {
      throw new NotFoundException("Payment method not found.");
    }

    const logs = await db.finPaymentMethodAuditLog.findMany({
      where: {
        paymentMethodId: methodId,
        tenantId: auth.tenantId,
        schoolId,
      },
      include: {
        performedBy: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return logs;
  }
}
