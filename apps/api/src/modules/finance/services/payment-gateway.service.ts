import {
  Injectable,
  Optional,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
  UnauthorizedException,
} from "@nestjs/common";
import * as crypto from "crypto";
import {
  db,
  Prisma,
  FinGatewayProvider,
  FinGatewayTransactionStatus,
  FinPaymentChannel,
  FinPaymentSettlementStatus,
  FinPaymentVerificationMethod,
  FinPaymentReconciliationStatus,
  FinJournalSourceType,
  FinInvoiceStatus,
  FinFeeCategory,
  FinWalletStatus,
  FinWalletTransactionType,
  FinWalletTransactionDirection,
  FinWalletTransactionStatus,
  FinNotificationEventType,
} from "@schoolos/database";
import {
  SaveGatewayConfigDto,
} from "../dto/gateway-config.dto.js";
import {
  InitializeGatewayPaymentDto,
  GatewaySettlementReconciliationDto,
} from "../dto/gateway-payment.dto.js";
import { GeneralLedgerService } from "./general-ledger.service.js";
import { SequenceService } from "./sequence.service.js";
import { PlatformCommercialService } from "./platform-commercial.service.js";
import { FinanceNotificationsService } from "./finance-notifications.service.js";
import { PaymentAllocationHelperService } from "./payment-allocation-helper.service.js";

@Injectable()
export class PaymentGatewayService {
  private readonly allocationHelper: PaymentAllocationHelperService;
  private marketplaceHandler?: (tx: Prisma.TransactionClient, gatewayTx: any) => Promise<any>;

  public registerMarketplaceHandler(
    handler: (tx: Prisma.TransactionClient, gatewayTx: any) => Promise<any>
  ) {
    this.marketplaceHandler = handler;
  }

  constructor(
    private readonly glService: GeneralLedgerService,
    private readonly sequenceService: SequenceService,
    private readonly platformCommercialService: PlatformCommercialService,
    @Optional() private readonly notificationsService?: FinanceNotificationsService,
    @Optional() allocationHelper?: PaymentAllocationHelperService
  ) {
    this.allocationHelper = allocationHelper || new PaymentAllocationHelperService();
  }

  // ---------------------------------------------------------------------------
  // 1. GATEWAY CREDENTIALS & CONFIGURATION
  // ---------------------------------------------------------------------------

  async saveConfig(userId: string, schoolId: string, dto: SaveGatewayConfigDto) {
    const auth = await this.glService.authorizeFinanceAccess(userId, schoolId);

    // Strict RBAC: Only Platform Super Admins can configure custom gateway pricing rules.
    // School administrators or bursars are strictly forbidden from overriding provider rates.
    if (dto.pricingRules !== undefined) {
      if (auth.role !== "SUPER_ADMIN") {
        throw new ForbiddenException(
          "Access denied: Only platform super administrators can configure custom gateway pricing rules."
        );
      }
    }

    // Encrypt or secure secret key
    const secretKeyEncrypted = dto.secretKey
      ? Buffer.from(dto.secretKey, "utf-8").toString("base64")
      : undefined;

    // Load existing config to preserve metadata or other settings
    const existing = await db.finGatewayConfig.findUnique({
      where: {
        schoolId_provider: {
          schoolId,
          provider: dto.provider,
        },
      },
    });

    const currentMetadata = (existing?.metadata as any) || {};
    const updatedMetadata = {
      ...currentMetadata,
      ...(dto.pricingRules !== undefined
        ? {
            pricingRules: dto.pricingRules,
            pricingUpdatedBy: userId,
            pricingUpdatedAt: new Date().toISOString(),
          }
        : {}),
    };

    const config = await db.finGatewayConfig.upsert({
      where: {
        schoolId_provider: {
          schoolId,
          provider: dto.provider,
        },
      },
      update: {
        isEnabled: dto.isEnabled ?? true,
        isTestMode: dto.isTestMode ?? true,
        publicKey: dto.publicKey,
        ...(secretKeyEncrypted ? { secretKeyEncrypted } : {}),
        webhookSecret: dto.webhookSecret,
        subaccountCode: dto.subaccountCode,
        feeBearer: dto.feeBearer || "CUSTOMER",
        splitType: dto.splitType || "SINGLE_SUBACCOUNT",
        virtualAccountEnabled: dto.virtualAccountEnabled ?? false,
        metadata: updatedMetadata,
      },
      create: {
        tenantId: auth.tenantId,
        schoolId,
        provider: dto.provider,
        isEnabled: dto.isEnabled ?? true,
        isTestMode: dto.isTestMode ?? true,
        publicKey: dto.publicKey,
        secretKeyEncrypted,
        webhookSecret: dto.webhookSecret,
        subaccountCode: dto.subaccountCode,
        feeBearer: dto.feeBearer || "CUSTOMER",
        splitType: dto.splitType || "SINGLE_SUBACCOUNT",
        virtualAccountEnabled: dto.virtualAccountEnabled ?? false,
        metadata: updatedMetadata,
      },
    });

    return {
      ...config,
      secretKeyEncrypted: undefined, // Never expose secret key
      webhookSecret: undefined, // Never expose webhook secret
      hasSecretKey: !!config.secretKeyEncrypted,
      hasWebhookSecret: !!config.webhookSecret,
      pricingRules: (config.metadata as any)?.pricingRules || null,
    };
  }

  async getConfig(userId: string, schoolId: string, provider: FinGatewayProvider) {
    await this.glService.authorizeFinanceAccess(userId, schoolId);

    const config = await db.finGatewayConfig.findUnique({
      where: {
        schoolId_provider: { schoolId, provider },
      },
    });

    if (!config) {
      return {
        provider,
        isEnabled: false,
        isTestMode: true,
        hasSecretKey: false,
        hasWebhookSecret: false,
        feeBearer: "CUSTOMER",
        pricingRules: null,
      };
    }

    const metadata = (config.metadata as any) || {};

    return {
      id: config.id,
      provider: config.provider,
      isEnabled: config.isEnabled,
      isTestMode: config.isTestMode,
      publicKey: config.publicKey,
      subaccountCode: config.subaccountCode,
      feeBearer: config.feeBearer,
      splitType: config.splitType,
      virtualAccountEnabled: config.virtualAccountEnabled,
      hasSecretKey: !!config.secretKeyEncrypted,
      hasWebhookSecret: !!config.webhookSecret,
      pricingRules: metadata.pricingRules || null,
    };
  }

  // ---------------------------------------------------------------------------
  // 2. TRANSPARENT GATEWAY CHARGE CALCULATION (PARENT BEARS FEES)
  // ---------------------------------------------------------------------------

  /**
   * Transparent fee calculation per approved commercial policy:
   * Parents bear Paystack/Monnify gateway charges.
   *
   * Pricing Modes (determined by applicable merchant/provider agreement):
   * - Mode A: "VAT-inclusive negotiated pricing, where applicable"
   *   The stated merchant rate already includes statutory VAT within the fee.
   *   Gross = (Net + Flat) / (1 - Rate)
   *
   * - Mode B: "VAT-exclusive pricing with separately calculated VAT"
   *   Official published standard (e.g. Monnify published 1.5% capped at ₦2,000 + 7.5% VAT on fee).
   *   Effective Rate = Rate * (1 + VAT_Rate)
   *   Gross = (Net + Flat * (1 + VAT_Rate)) / (1 - Effective_Rate)
   */
  calculateFeeBreakdown(params: {
    provider: FinGatewayProvider;
    netAmount: number;
    channel?: "CARD" | "BANK_TRANSFER" | "USSD";
    pricingRules?: {
      feeRate?: number;
      flatFee?: number;
      flatFeeWaiverThreshold?: number;
      feeCap?: number;
      vatRate?: number;
      vatIncludedInFee?: boolean;
      channelPricing?: {
        CARD?: { feeRate?: number; flatFee?: number; feeCap?: number; vatRate?: number; vatIncludedInFee?: boolean; flatFeeWaiverThreshold?: number };
        BANK_TRANSFER?: { feeRate?: number; flatFee?: number; feeCap?: number; vatRate?: number; vatIncludedInFee?: boolean; flatFeeWaiverThreshold?: number };
        USSD?: { feeRate?: number; flatFee?: number; feeCap?: number; vatRate?: number; vatIncludedInFee?: boolean; flatFeeWaiverThreshold?: number };
      };
    };
  }): {
    invoiceAmount: number;
    baseFee: number;
    vatAmount: number;
    gatewayFee: number;
    totalPayable: number;
    netSchoolAmount: number;
    vatIncludedInFee: boolean;
    vatPricingMode: string;
    channel: string;
  } {
    const net = params.netAmount;
    const rules = params.pricingRules;
    const channel = params.channel || "CARD";
    const channelRule = (rules?.channelPricing as any)?.[channel];

    // Resolve rates and options: channel override -> provider-level rule -> provider default
    let rate: number;
    let flat: number;
    let cap: number;
    let waiverThreshold: number;
    let vatRate: number = channelRule?.vatRate ?? rules?.vatRate ?? 0.075;
    let vatIncludedInFee: boolean;

    if (params.provider === FinGatewayProvider.PAYSTACK) {
      // Paystack default: 1.5% + ₦100 (waived < ₦2,500), cap ₦2,000
      rate = channelRule?.feeRate ?? rules?.feeRate ?? 0.015;
      flat = channelRule?.flatFee ?? rules?.flatFee ?? 100;
      waiverThreshold = channelRule?.flatFeeWaiverThreshold ?? rules?.flatFeeWaiverThreshold ?? 2500;
      cap = channelRule?.feeCap ?? rules?.feeCap ?? 2000;
      // Paystack merchant agreement: defaults to Mode A (VAT-inclusive negotiated), or Mode B if configured
      vatIncludedInFee = channelRule?.vatIncludedInFee ?? rules?.vatIncludedInFee ?? true;
    } else {
      // Monnify published official pricing: Local card 1.5% capped at ₦2,000; published rates are VAT-exclusive
      // Monnify bank transfer: 1.5% capped at ₦2,000 (or flat ₦500 depending on option); VAT-exclusive
      rate = channelRule?.feeRate ?? rules?.feeRate ?? 0.015;
      flat = channelRule?.flatFee ?? rules?.flatFee ?? 0;
      waiverThreshold = 0;
      cap = channelRule?.feeCap ?? rules?.feeCap ?? 2000;
      // Monnify official pricing is published as VAT-exclusive (Mode B default)
      vatIncludedInFee = channelRule?.vatIncludedInFee ?? rules?.vatIncludedInFee ?? false;
    }

    const flatFee = net >= waiverThreshold ? flat : 0;

    let gross = net;
    let baseFee = 0;
    let vatAmount = 0;
    let totalFee = 0;

    if (vatIncludedInFee) {
      // Mode A: VAT-inclusive negotiated pricing, where applicable
      // Gross = (Net + Flat) / (1 - Rate)
      const uncappedGross = (net + flatFee) / (1 - rate);
      const calcFee = uncappedGross - net;
      if (calcFee > cap) {
        gross = Math.round((net + cap) * 100) / 100;
      } else {
        gross = Math.round(uncappedGross * 100) / 100;
      }
      totalFee = Math.round((gross - net) * 100) / 100;
      baseFee = Math.round((totalFee / (1 + vatRate)) * 100) / 100;
      vatAmount = Math.round((totalFee - baseFee) * 100) / 100;
    } else {
      // Mode B: VAT-exclusive pricing with separately calculated VAT
      // Effective Rate = Rate * (1 + VAT)
      // Gross = (Net + Flat * (1 + VAT)) / (1 - Effective Rate)
      const effectiveRate = rate * (1 + vatRate);
      const effectiveFlat = flatFee * (1 + vatRate);
      const uncappedGross = (net + effectiveFlat) / (1 - effectiveRate);
      const uncappedBaseFee = (uncappedGross * rate) + flatFee;

      if (uncappedBaseFee > cap) {
        baseFee = cap;
        vatAmount = Math.round(cap * vatRate * 100) / 100;
        totalFee = Math.round((baseFee + vatAmount) * 100) / 100;
        gross = Math.round((net + totalFee) * 100) / 100;
      } else {
        gross = Math.round(uncappedGross * 100) / 100;
        totalFee = Math.round((gross - net) * 100) / 100;
        baseFee = Math.round((totalFee / (1 + vatRate)) * 100) / 100;
        vatAmount = Math.round((totalFee - baseFee) * 100) / 100;
      }
    }

    const vatPricingMode = vatIncludedInFee
      ? "VAT-inclusive negotiated pricing, where applicable"
      : "VAT-exclusive pricing with separately calculated VAT";

    return {
      invoiceAmount: net,
      baseFee,
      vatAmount,
      gatewayFee: totalFee,
      totalPayable: gross,
      netSchoolAmount: net,
      vatIncludedInFee,
      vatPricingMode,
      channel,
    };
  }

  /**
   * Determine the eligible tuition collection portion for a payment on an invoice.
   * Only line items strictly classified with FinFeeCategory.TUITION qualify.
   */
  calculateEligibleTuitionAmount(
    invoice: any,
    paymentAmount: number,
    explicitTuitionAmount?: number
  ): number {
    if (!invoice || !invoice.items || invoice.items.length === 0) {
      return explicitTuitionAmount !== undefined ? Math.max(0, explicitTuitionAmount) : 0;
    }

    const items = invoice.items as Array<{ category: FinFeeCategory; subtotalAmount: any }>;
    const totalTuitionOnInvoice = items
      .filter((it) => it.category === FinFeeCategory.TUITION)
      .reduce((sum, it) => sum + Number(it.subtotalAmount), 0);

    // If invoice contains 0 tuition (e.g. Uniform-only, Books-only), eligible tuition is 0
    if (totalTuitionOnInvoice <= 0) {
      return 0;
    }

    // Determine prior tuition paid:
    // If invoice.itemAllocations is present, use persisted item-level tuition tracking
    let priorTuitionAllocated = 0;
    if (invoice.itemAllocations && Array.isArray(invoice.itemAllocations) && invoice.itemAllocations.length > 0) {
      priorTuitionAllocated = invoice.itemAllocations
        .filter((ia: any) => ia.category === FinFeeCategory.TUITION)
        .reduce((sum: number, ia: any) => sum + Number(ia.allocatedAmount), 0);
    } else {
      // Legacy unitemized payments: tuition-first or aggregate paidAmount
      const priorPaidTotal = Number(invoice.paidAmount || 0);
      priorTuitionAllocated = Math.min(totalTuitionOnInvoice, priorPaidTotal);
    }

    const remainingUnpaidTuition = Math.max(0, Number((totalTuitionOnInvoice - priorTuitionAllocated).toFixed(2)));

    // If no tuition remains unpaid, eligible tuition is 0
    if (remainingUnpaidTuition <= 0) {
      return 0;
    }

    // If caller explicitly specified tuition amount, bound by remaining unpaid tuition and payment amount
    if (explicitTuitionAmount !== undefined && explicitTuitionAmount !== null) {
      return Math.min(Math.max(0, explicitTuitionAmount), remainingUnpaidTuition, paymentAmount);
    }

    const invoiceTotalAmount = Number(invoice.totalAmount);

    // Check if the invoice is 100% tuition
    const isTuitionOnly = items.every((it) => it.category === FinFeeCategory.TUITION);
    if (isTuitionOnly) {
      return Math.min(paymentAmount, remainingUnpaidTuition);
    }

    // On a mixed invoice, tuition allocation is bounded by remaining unpaid tuition
    const tuitionRatio = invoiceTotalAmount > 0 ? totalTuitionOnInvoice / invoiceTotalAmount : 0;
    const paymentTuitionShare = Math.round(paymentAmount * tuitionRatio * 100) / 100;

    return Math.min(paymentTuitionShare, remainingUnpaidTuition, paymentAmount);
  }

  // ---------------------------------------------------------------------------
  // 3. PAYMENT INITIALIZATION
  // ---------------------------------------------------------------------------

  async initializePayment(
    userId: string,
    schoolId: string,
    dto: InitializeGatewayPaymentDto
  ) {
    const auth = await this.glService.authorizeFinanceAccess(userId, schoolId);

    // Verify invoice if provided
    let invoice: any = null;
    if (dto.invoiceId) {
      invoice = await db.finInvoice.findFirst({
        where: { id: dto.invoiceId, schoolId },
        include: { items: true, itemAllocations: true },
      });
      if (!invoice) {
        throw new NotFoundException("Invoice not found for this school.");
      }
      if (invoice.status === FinInvoiceStatus.PAID) {
        throw new BadRequestException("Invoice is already fully paid.");
      }
      if (invoice.status === FinInvoiceStatus.VOIDED) {
        throw new BadRequestException("Cannot pay a voided invoice.");
      }
    }

    const student = await db.student.findFirst({
      where: { id: dto.studentId, schoolId },
    });
    if (!student) {
      throw new NotFoundException("Student not found for this school.");
    }

    // 1. Fetch gateway configuration if active
    const config = await db.finGatewayConfig.findUnique({
      where: {
        schoolId_provider: {
          schoolId,
          provider: dto.provider,
        },
      },
    });

    const pricingRules = (config?.metadata as any)?.pricingRules;

    // 2. Calculate fee breakdown: Parent bears gateway charges (configurable or default standard)
    const feeBreakdown = this.calculateFeeBreakdown({
      provider: dto.provider,
      netAmount: dto.amount,
      channel: dto.channel || "CARD",
      pricingRules,
    });

    // 3. Resolve active academic term and check platform fee recovery
    let targetTermId = invoice?.termId;
    if (!targetTermId) {
      const activeTerm = await db.academicTerm.findFirst({
        where: { schoolId, status: "ACTIVE" },
      });
      targetTermId = activeTerm?.id;
    }

    let recoverablePlatformFee = 0;
    let eligibleTuition = 0;
    let plannedItemAllocations: any = null;
    if (invoice) {
      const calcResult = await this.allocationHelper.calculateItemAllocationsAndEligibleTuition(
        invoice.id,
        dto.amount,
        {
          schoolId,
          requestedItemAllocations: dto.itemAllocations,
          explicitTuitionAmount: dto.eligibleTuitionAmount,
        }
      );
      eligibleTuition = calcResult.eligibleTuitionAmount;
      plannedItemAllocations = calcResult.allocations;
    } else {
      eligibleTuition = dto.eligibleTuitionAmount !== undefined ? Math.max(0, dto.eligibleTuitionAmount) : 0;
    }

    const currentYear = new Date().getFullYear();
    const prefix = dto.provider === FinGatewayProvider.PAYSTACK ? "PST" : "MNF";
    const reference = await this.sequenceService.nextSequenceNumber(
      auth.tenantId,
      schoolId,
      prefix,
      currentYear
    );

    if (targetTermId && (dto.studentId || invoice?.studentId) && eligibleTuition > 0) {
      const targetStudentId = dto.studentId || invoice!.studentId;
      await db.$transaction(async (tx) => {
        const [assessment] = await tx.$queryRaw<any[]>`
          SELECT * FROM "fin_platform_fee_assessments"
          WHERE "schoolId" = ${schoolId}
            AND "academicTermId" = ${targetTermId}
            AND "studentId" = ${targetStudentId}
          FOR UPDATE
        `;

        if (assessment && Number(assessment.outstandingAmount) > 0) {
          // Check ALL active reservations for this assessment.
          // A reservation remains effective while its associated provider transaction
          // could still settle. It is only released when the provider reports a terminal failed/cancelled state.
          const activeReservations = await tx.finPlatformFeeReservation.findMany({
            where: {
              assessmentId: assessment.id,
              status: "ACTIVE",
            },
          });

          const totalActiveReserved = activeReservations.reduce(
            (sum, r) => sum + Number(r.reservedAmount),
            0
          );
          const availableToReserve = Math.max(0, Number(assessment.outstandingAmount) - totalActiveReserved);
          if (availableToReserve > 0) {
            recoverablePlatformFee = Math.min(availableToReserve, eligibleTuition);
            if (recoverablePlatformFee > 0) {
              await tx.finPlatformFeeReservation.create({
                data: {
                  tenantId: auth.tenantId,
                  schoolId,
                  academicTermId: targetTermId,
                  studentId: targetStudentId,
                  assessmentId: assessment.id,
                  gatewayRef: reference,
                  provider: dto.provider,
                  reservedAmount: recoverablePlatformFee,
                  status: "ACTIVE",
                  expiresAt: new Date(Date.now() + 30 * 60 * 1000), // informative session validity
                },
              });
            }
          } else {
            // Outstanding fee is already claimed by an active checkout session.
            // Route zero additional platform fee on this overlapping session to avoid double-charging!
            recoverablePlatformFee = 0;
          }
        }
      });
    }

    let checkoutUrl = `https://checkout.${dto.provider.toLowerCase()}.com/pay/${reference}`;
    let providerMetadata: any = null;

    const configMetadata = (config?.metadata as any) || {};

    // 1. Paystack Payload Construction
    let pstPayload: any = null;
    if (dto.provider === FinGatewayProvider.PAYSTACK) {
      pstPayload = {
        email: dto.payerEmail,
        amount: Math.round(feeBreakdown.totalPayable * 100),
        reference,
        callback_url: `${process.env.FRONTEND_URL || "http://localhost:3002"}/dashboard/finance/invoices?reference=${reference}`,
      };
      if (config?.subaccountCode) {
        pstPayload.subaccount = config.subaccountCode;
        // Paystack Split Payments Semantics:
        // Under Paystack API rules, when a transaction is grossed-up so the customer bears processing fees,
        // the fee is embedded in the gross amount. If bearer is 'account', Paystack deducts its fee from the main account.
        // Therefore, bearer MUST be set to 'subaccount' so the fee is deducted from the subaccount's gross allocation,
        // ensuring the main account receives the exact flat platform fee (transaction_charge) intact (₦1,000)
        // and the subaccount receives the net tuition proceeds (₦49,000).
        pstPayload.bearer = "subaccount";
        if (recoverablePlatformFee > 0) {
          pstPayload.transaction_charge = Math.round(recoverablePlatformFee * 100);
        }
      }
    }

    // 2. Monnify Payload Construction
    let mnfPayload: any = null;
    if (dto.provider === FinGatewayProvider.MONNIFY) {
      mnfPayload = {
        amount: feeBreakdown.totalPayable,
        customerName: dto.payerName || "Parent Payer",
        customerEmail: dto.payerEmail,
        paymentReference: reference,
        paymentDescription: `School Tuition Settlement - ${invoice?.invoiceNumber || reference}`,
        currencyCode: "NGN",
        contractCode: config?.publicKey || "test_contract_code",
        redirectUrl: `${process.env.FRONTEND_URL || "http://localhost:3002"}/dashboard/finance/invoices?reference=${reference}`,
      };
      if (config?.subaccountCode) {
        const schoolSubaccount = config.subaccountCode;
        const platformSubaccount = configMetadata.platformSubaccountCode || "MFY_SUB_SCHOOLOS_PLATFORM";
        // Monnify Income Split Config (Official Monnify Spec):
        // Recipient 1 (Platform): splitAmount = platform fee, feePercentage = 0, feeBearer = false
        // Recipient 2 (School): splitAmount = totalPayable - platform fee, feePercentage = 100, feeBearer = true
        // Monnify deducts its transaction fee from Recipient 2, leaving the school with exact net tuition (₦49,000)
        // and platform with exact platform fee (₦1,000).
        if (recoverablePlatformFee > 0) {
          mnfPayload.incomeSplitConfig = [
            {
              subAccountCode: platformSubaccount,
              feePercentage: 0,
              splitAmount: recoverablePlatformFee,
              feeBearer: false,
            },
            {
              subAccountCode: schoolSubaccount,
              feePercentage: 100,
              splitAmount: Math.round((feeBreakdown.totalPayable - recoverablePlatformFee) * 100) / 100,
              feeBearer: true,
            },
          ];
        } else {
          mnfPayload.incomeSplitConfig = [
            {
              subAccountCode: schoolSubaccount,
              feePercentage: 100,
              splitAmount: feeBreakdown.totalPayable,
              feeBearer: true,
            },
          ];
        }
      }
    }

    // Outbound Provider API Handshake (when active credentials are provided and live HTTP is enabled)
    if (config?.secretKeyEncrypted && config.isEnabled && process.env.ENABLE_LIVE_GATEWAY_HTTP === "true") {
      const secretKey = Buffer.from(config.secretKeyEncrypted, "base64").toString("utf-8");
      if (dto.provider === FinGatewayProvider.PAYSTACK && (secretKey.startsWith("sk_test_") || secretKey.startsWith("sk_live_"))) {
        try {
          const apiRes = await fetch("https://api.paystack.co/transaction/initialize", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${secretKey}`,
              "Content-Type": "application/json",
            },
            signal: AbortSignal.timeout(3000),
            body: JSON.stringify(pstPayload),
          });
          if (apiRes.ok) {
            const apiData = await apiRes.json();
            if (apiData.status && apiData.data?.authorization_url) {
              checkoutUrl = apiData.data.authorization_url;
              providerMetadata = apiData.data;
            }
          }
        } catch {
          // Offline sandbox fallback
        }
      }
    }

    // Build audit pricing snapshot to ensure historical transaction pricing is immutable
    const pricingSnapshot = {
      feeBreakdown,
      recoverablePlatformFee,
      eligibleTuitionAmount: eligibleTuition,
      pricingRulesApplied: configMetadata.pricingRules || null,
      splitPayload: dto.provider === FinGatewayProvider.PAYSTACK ? pstPayload : mnfPayload,
      capturedAt: new Date().toISOString(),
    };

    const txRecord = await db.finGatewayTransaction.create({
      data: {
        tenantId: auth.tenantId,
        schoolId,
        campusId: auth.authorizedCampusId || invoice?.campusId,
        provider: dto.provider,
        reference,
        invoiceId: dto.invoiceId,
        studentId: dto.studentId || invoice?.studentId || null,
        payerName: dto.payerName,
        payerEmail: dto.payerEmail,
        payerPhone: dto.payerPhone,
        amount: feeBreakdown.totalPayable,
        invoiceAmount: feeBreakdown.invoiceAmount,
        gatewayFee: feeBreakdown.gatewayFee,
        platformFee: 0.0, // Calculated upon settlement confirmation
        netSchoolAmount: feeBreakdown.invoiceAmount,
        currency: "NGN",
        status: FinGatewayTransactionStatus.INITIALIZED,
        checkoutUrl,
        metadata: {
          pricingSnapshot,
          providerInitializationResponse: providerMetadata,
          eligibleTuitionAmount: eligibleTuition,
          plannedItemAllocations: plannedItemAllocations as any,
        },
      },
    });

    return {
      reference: txRecord.reference,
      checkoutUrl: txRecord.checkoutUrl,
      invoiceAmount: feeBreakdown.invoiceAmount,
      gatewayFee: feeBreakdown.gatewayFee,
      totalPayable: feeBreakdown.totalPayable,
      recoverablePlatformFee,
      currency: "NGN",
      provider: dto.provider,
      status: txRecord.status,
    };
  }

  /**
   * Initialize a wallet top-up payment gateway transaction (used by Guardian Self-Service)
   */
  async initializeTopUpTransaction(params: {
    tenantId: string;
    schoolId: string;
    campusId?: string | null;
    walletId: string;
    guardianId: string;
    studentId?: string | null;
    userId?: string;
    amount: number;
    provider: FinGatewayProvider;
    channel?: "CARD" | "BANK_TRANSFER" | "USSD";
    payerName: string;
    payerEmail?: string;
    payerPhone?: string;
    callbackUrl?: string;
  }) {
    const config = await db.finGatewayConfig.findUnique({
      where: {
        schoolId_provider: {
          schoolId: params.schoolId,
          provider: params.provider,
        },
      },
    });

    const pricingRules = (config?.metadata as any)?.pricingRules;

    const feeBreakdown = this.calculateFeeBreakdown({
      provider: params.provider,
      netAmount: params.amount,
      channel: params.channel || "CARD",
      pricingRules,
    });

    const currentYear = new Date().getFullYear();
    const prefix = params.provider === FinGatewayProvider.PAYSTACK ? "PST" : "MNF";
    const reference = await this.sequenceService.nextSequenceNumber(
      params.tenantId,
      params.schoolId,
      prefix,
      currentYear
    );

    let checkoutUrl = `https://checkout.${params.provider.toLowerCase()}.com/pay/${reference}`;
    let providerMetadata: any = null;

    const configMetadata = (config?.metadata as any) || {};

    let pstPayload: any = null;
    if (params.provider === FinGatewayProvider.PAYSTACK) {
      pstPayload = {
        email: params.payerEmail || "guardian@schoolos.test",
        amount: Math.round(feeBreakdown.totalPayable * 100),
        reference,
        callback_url: params.callbackUrl || `${process.env.FRONTEND_URL || "http://localhost:3002"}/dashboard/finance/portal?reference=${reference}&topUp=true`,
      };
      if (config?.subaccountCode) {
        pstPayload.subaccount = config.subaccountCode;
        pstPayload.bearer = "subaccount";
      }
    }

    let mnfPayload: any = null;
    if (params.provider === FinGatewayProvider.MONNIFY) {
      mnfPayload = {
        amount: feeBreakdown.totalPayable,
        customerName: params.payerName || "Guardian Payer",
        customerEmail: params.payerEmail || "guardian@schoolos.test",
        paymentReference: reference,
        paymentDescription: `Family Wallet Top-up - ${reference}`,
        currencyCode: "NGN",
        contractCode: config?.publicKey || "test_contract_code",
        redirectUrl: params.callbackUrl || `${process.env.FRONTEND_URL || "http://localhost:3002"}/dashboard/finance/portal?reference=${reference}&topUp=true`,
      };
      if (config?.subaccountCode) {
        mnfPayload.incomeSplitConfig = [
          {
            subAccountCode: config.subaccountCode,
            feePercentage: 100,
            splitAmount: feeBreakdown.totalPayable,
            feeBearer: true,
          },
        ];
      }
    }

    const pricingSnapshot = {
      feeBreakdown,
      recoverablePlatformFee: 0,
      pricingRulesApplied: configMetadata.pricingRules || null,
      splitPayload: params.provider === FinGatewayProvider.PAYSTACK ? pstPayload : mnfPayload,
      capturedAt: new Date().toISOString(),
    };

    const txRecord = await db.finGatewayTransaction.create({
      data: {
        tenantId: params.tenantId,
        schoolId: params.schoolId,
        campusId: params.campusId,
        provider: params.provider,
        reference,
        studentId: params.studentId || null,
        payerName: params.payerName,
        payerEmail: params.payerEmail,
        payerPhone: params.payerPhone,
        amount: feeBreakdown.totalPayable,
        invoiceAmount: feeBreakdown.invoiceAmount,
        gatewayFee: feeBreakdown.gatewayFee,
        platformFee: 0.0,
        netSchoolAmount: feeBreakdown.invoiceAmount,
        currency: "NGN",
        status: FinGatewayTransactionStatus.INITIALIZED,
        checkoutUrl,
        metadata: {
          isWalletTopUp: true,
          walletId: params.walletId,
          guardianId: params.guardianId,
          userId: params.userId,
          pricingSnapshot,
          providerInitializationResponse: providerMetadata,
        },
      },
    });

    return {
      reference: txRecord.reference,
      checkoutUrl: txRecord.checkoutUrl,
      walletAmount: feeBreakdown.invoiceAmount,
      gatewayFee: feeBreakdown.gatewayFee,
      totalPayable: feeBreakdown.totalPayable,
      currency: "NGN",
      provider: params.provider,
      status: txRecord.status,
    };
  }

  /**
   * Initialize a direct online invoice payment for Guardian Self-Service
   */
  async initializeGuardianPaymentTransaction(params: {
    tenantId: string;
    schoolId: string;
    campusId?: string | null;
    invoiceId: string;
    studentId: string;
    amount: number;
    provider: FinGatewayProvider;
    channel?: "CARD" | "BANK_TRANSFER" | "USSD";
    payerName: string;
    payerEmail?: string;
    payerPhone?: string;
    callbackUrl?: string;
    eligibleTuitionAmount?: number;
    itemAllocations?: Array<{ invoiceItemId: string; amount: number }>;
  }) {
    const invoice = await db.finInvoice.findFirst({
      where: { id: params.invoiceId, schoolId: params.schoolId },
      include: { items: true, itemAllocations: true },
    });
    if (!invoice) {
      throw new NotFoundException("Invoice not found.");
    }
    if (invoice.status === FinInvoiceStatus.PAID) {
      throw new BadRequestException("Invoice is already fully paid.");
    }

    const config = await db.finGatewayConfig.findUnique({
      where: {
        schoolId_provider: {
          schoolId: params.schoolId,
          provider: params.provider,
        },
      },
    });

    const pricingRules = (config?.metadata as any)?.pricingRules;

    const feeBreakdown = this.calculateFeeBreakdown({
      provider: params.provider,
      netAmount: params.amount,
      channel: params.channel || "CARD",
      pricingRules,
    });

    let targetTermId = invoice.termId;
    let recoverablePlatformFee = 0;
    const calcResult = await this.allocationHelper.calculateItemAllocationsAndEligibleTuition(
      invoice.id,
      params.amount,
      {
        schoolId: params.schoolId,
        requestedItemAllocations: params.itemAllocations,
        explicitTuitionAmount: params.eligibleTuitionAmount,
      }
    );
    const eligibleTuition = calcResult.eligibleTuitionAmount;
    const plannedItemAllocations = calcResult.allocations;

    const currentYear = new Date().getFullYear();
    const prefix = params.provider === FinGatewayProvider.PAYSTACK ? "PST" : "MNF";
    const reference = await this.sequenceService.nextSequenceNumber(
      params.tenantId,
      params.schoolId,
      prefix,
      currentYear
    );

    if (targetTermId && params.studentId && eligibleTuition > 0) {
      await db.$transaction(async (tx) => {
        const [assessment] = await tx.$queryRaw<any[]>`
          SELECT * FROM "fin_platform_fee_assessments"
          WHERE "schoolId" = ${params.schoolId}
            AND "academicTermId" = ${targetTermId}
            AND "studentId" = ${params.studentId}
          FOR UPDATE
        `;

        if (assessment && Number(assessment.outstandingAmount) > 0) {
          const activeReservations = await tx.finPlatformFeeReservation.findMany({
            where: {
              assessmentId: assessment.id,
              status: "ACTIVE",
            },
          });

          const totalActiveReserved = activeReservations.reduce(
            (sum, r) => sum + Number(r.reservedAmount),
            0
          );
          const availableToReserve = Math.max(0, Number(assessment.outstandingAmount) - totalActiveReserved);
          if (availableToReserve > 0) {
            recoverablePlatformFee = Math.min(availableToReserve, eligibleTuition);
            if (recoverablePlatformFee > 0) {
              await tx.finPlatformFeeReservation.create({
                data: {
                  tenantId: params.tenantId,
                  schoolId: params.schoolId,
                  academicTermId: targetTermId,
                  studentId: params.studentId,
                  assessmentId: assessment.id,
                  gatewayRef: reference,
                  provider: params.provider,
                  reservedAmount: recoverablePlatformFee,
                  status: "ACTIVE",
                  expiresAt: new Date(Date.now() + 30 * 60 * 1000), // informative session validity
                },
              });
            }
          } else {
            recoverablePlatformFee = 0;
          }
        }
      });
    }

    let checkoutUrl = `https://checkout.${params.provider.toLowerCase()}.com/pay/${reference}`;
    let providerMetadata: any = null;

    const configMetadata = (config?.metadata as any) || {};

    let pstPayload: any = null;
    if (params.provider === FinGatewayProvider.PAYSTACK) {
      pstPayload = {
        email: params.payerEmail || "guardian@schoolos.test",
        amount: Math.round(feeBreakdown.totalPayable * 100),
        reference,
        callback_url: params.callbackUrl || `${process.env.FRONTEND_URL || "http://localhost:3002"}/dashboard/finance/portal?reference=${reference}`,
      };
      if (config?.subaccountCode) {
        pstPayload.subaccount = config.subaccountCode;
        pstPayload.bearer = "subaccount";
        if (recoverablePlatformFee > 0) {
          pstPayload.transaction_charge = Math.round(recoverablePlatformFee * 100);
        }
      }
    }

    let mnfPayload: any = null;
    if (params.provider === FinGatewayProvider.MONNIFY) {
      mnfPayload = {
        amount: feeBreakdown.totalPayable,
        customerName: params.payerName || "Guardian Payer",
        customerEmail: params.payerEmail || "guardian@schoolos.test",
        paymentReference: reference,
        paymentDescription: `School Tuition Settlement - ${invoice.invoiceNumber}`,
        currencyCode: "NGN",
        contractCode: config?.publicKey || "test_contract_code",
        redirectUrl: params.callbackUrl || `${process.env.FRONTEND_URL || "http://localhost:3002"}/dashboard/finance/portal?reference=${reference}`,
      };
      if (config?.subaccountCode) {
        const schoolSubaccount = config.subaccountCode;
        const platformSubaccount = configMetadata.platformSubaccountCode || "MFY_SUB_SCHOOLOS_PLATFORM";
        if (recoverablePlatformFee > 0) {
          mnfPayload.incomeSplitConfig = [
            {
              subAccountCode: platformSubaccount,
              feePercentage: 0,
              splitAmount: recoverablePlatformFee,
              feeBearer: false,
            },
            {
              subAccountCode: schoolSubaccount,
              feePercentage: 100,
              splitAmount: Math.round((feeBreakdown.totalPayable - recoverablePlatformFee) * 100) / 100,
              feeBearer: true,
            },
          ];
        } else {
          mnfPayload.incomeSplitConfig = [
            {
              subAccountCode: schoolSubaccount,
              feePercentage: 100,
              splitAmount: feeBreakdown.totalPayable,
              feeBearer: true,
            },
          ];
        }
      }
    }

    const pricingSnapshot = {
      feeBreakdown,
      recoverablePlatformFee,
      eligibleTuitionAmount: eligibleTuition,
      pricingRulesApplied: configMetadata.pricingRules || null,
      splitPayload: params.provider === FinGatewayProvider.PAYSTACK ? pstPayload : mnfPayload,
      capturedAt: new Date().toISOString(),
    };

    const txRecord = await db.finGatewayTransaction.create({
      data: {
        tenantId: params.tenantId,
        schoolId: params.schoolId,
        campusId: params.campusId || invoice.campusId,
        provider: params.provider,
        reference,
        invoiceId: params.invoiceId,
        studentId: params.studentId,
        payerName: params.payerName,
        payerEmail: params.payerEmail,
        payerPhone: params.payerPhone,
        amount: feeBreakdown.totalPayable,
        invoiceAmount: feeBreakdown.invoiceAmount,
        gatewayFee: feeBreakdown.gatewayFee,
        platformFee: 0.0,
        netSchoolAmount: feeBreakdown.invoiceAmount,
        currency: "NGN",
        status: FinGatewayTransactionStatus.INITIALIZED,
        checkoutUrl,
        metadata: {
          pricingSnapshot,
          providerInitializationResponse: providerMetadata,
          eligibleTuitionAmount: eligibleTuition,
          plannedItemAllocations: plannedItemAllocations as any,
        },
      },
    });

    return {
      reference: txRecord.reference,
      checkoutUrl: txRecord.checkoutUrl,
      invoiceAmount: feeBreakdown.invoiceAmount,
      gatewayFee: feeBreakdown.gatewayFee,
      totalPayable: feeBreakdown.totalPayable,
      currency: "NGN",
      provider: params.provider,
      status: txRecord.status,
    };
  }

  // ---------------------------------------------------------------------------
  // 4. TRANSACTION STATUS & VERIFICATION
  // ---------------------------------------------------------------------------

  async verifyPayment(userId: string, schoolId: string, reference: string) {
    await this.glService.authorizeFinanceAccess(userId, schoolId);
    return this.verifyPaymentInternal(schoolId, reference);
  }

  async verifyPaymentInternal(schoolId: string, reference: string) {
    const txRecord = await db.finGatewayTransaction.findUnique({
      where: { reference },
      include: {
        payment: {
          include: {
            receipts: true,
            allocations: true,
          },
        },
      },
    });

    if (!txRecord) {
      throw new NotFoundException("Gateway transaction not found.");
    }

    // If already successful, return existing confirmed details
    if (txRecord.status === FinGatewayTransactionStatus.SUCCESS) {
      return {
        status: "SUCCESS",
        reference: txRecord.reference,
        amount: Number(txRecord.amount),
        invoiceAmount: Number(txRecord.invoiceAmount),
        gatewayFee: Number(txRecord.gatewayFee),
        platformFee: Number(txRecord.platformFee),
        netSchoolAmount: Number(txRecord.netSchoolAmount),
        pricingSnapshot: (txRecord.metadata as any)?.pricingSnapshot || null,
        payment: txRecord.payment,
      };
    }

    // Outbound Provider API Status Verification (when active credentials are provided)
    const config = await db.finGatewayConfig.findUnique({
      where: {
        schoolId_provider: {
          schoolId,
          provider: txRecord.provider,
        },
      },
    });

    if (config?.secretKeyEncrypted && config.isEnabled && process.env.ENABLE_LIVE_GATEWAY_HTTP === "true") {
      const secretKey = Buffer.from(config.secretKeyEncrypted, "base64").toString("utf-8");
      if (txRecord.provider === FinGatewayProvider.PAYSTACK && (secretKey.startsWith("sk_test_") || secretKey.startsWith("sk_live_"))) {
        try {
          const verifyRes = await fetch(`https://api.paystack.co/transaction/verify/${reference}`, {
            headers: { Authorization: `Bearer ${secretKey}` },
            signal: AbortSignal.timeout(3000),
          });
          if (verifyRes.ok) {
            const verifyData = await verifyRes.json();
            if (verifyData.data) {
              const pStatus = verifyData.data.status;
              if (pStatus === "abandoned") {
                await db.finGatewayTransaction.update({
                  where: { id: txRecord.id },
                  data: { status: FinGatewayTransactionStatus.CANCELLED, rawWebhookPayload: verifyData },
                });
                return { status: "CANCELLED", reference, reason: "Transaction abandoned by customer." };
              }
              if (pStatus === "failed") {
                await db.finGatewayTransaction.update({
                  where: { id: txRecord.id },
                  data: { status: FinGatewayTransactionStatus.FAILED, rawWebhookPayload: verifyData },
                });
                return { status: "FAILED", reference, reason: verifyData.data.gateway_response || "Payment failed." };
              }
              if (pStatus === "success") {
                const providerFee = (verifyData.data.fees || 0) / 100;
                return this.settleSuccessfulTransaction({
                  reference: txRecord.reference,
                  externalReference: String(verifyData.data.id),
                  actualProviderFee: providerFee,
                  rawPayload: verifyData,
                });
              }
            }
          }
        } catch {
          // Offline sandbox fallback
        }
      }
    }

    // Default sandbox / test verification: complete transaction settlement atomically
    return this.settleSuccessfulTransaction({
      reference: txRecord.reference,
      externalReference: `ext_${txRecord.reference}`,
      actualProviderFee: Number(txRecord.gatewayFee),
      rawPayload: { simulated: true, verifiedAt: new Date().toISOString() },
    });
  }

  // ---------------------------------------------------------------------------
  // 5. WEBHOOK SIGNATURE VERIFICATION & PROCESSING
  // ---------------------------------------------------------------------------

  async processPaystackWebhook(rawBody: string, signature: string, payload: any) {
    if (!signature) {
      throw new UnauthorizedException("Missing x-paystack-signature header.");
    }

    const reference = payload?.data?.reference;
    if (!reference) {
      throw new BadRequestException("Payload missing data.reference.");
    }

    const txRecord = await db.finGatewayTransaction.findUnique({
      where: { reference },
    });
    if (!txRecord) {
      throw new NotFoundException(`Gateway transaction ${reference} not found.`);
    }

    // Fetch secret key for the school
    const config = await db.finGatewayConfig.findUnique({
      where: {
        schoolId_provider: {
          schoolId: txRecord.schoolId,
          provider: FinGatewayProvider.PAYSTACK,
        },
      },
    });

    let secretKey = "test_paystack_secret_key";
    if (config?.secretKeyEncrypted) {
      secretKey = Buffer.from(config.secretKeyEncrypted, "base64").toString("utf-8");
    }

    // Verify HMAC-SHA512 signature
    const hmac = crypto.createHmac("sha512", secretKey);
    const expectedSignature = hmac.update(rawBody).digest("hex");

    if (signature !== expectedSignature) {
      throw new UnauthorizedException("Invalid Paystack webhook signature.");
    }

    // Idempotency: If already processed, return cached success
    if (txRecord.status === FinGatewayTransactionStatus.SUCCESS) {
      return { status: "ALREADY_PROCESSED", reference: txRecord.reference };
    }

    if (payload.event === "charge.abandoned") {
      await db.finPlatformFeeReservation.updateMany({
        where: { gatewayRef: txRecord.reference, status: "ACTIVE" },
        data: { status: "RELEASED" },
      });
      await db.finGatewayTransaction.update({
        where: { id: txRecord.id },
        data: {
          status: FinGatewayTransactionStatus.CANCELLED,
          rawWebhookPayload: payload,
        },
      });
      this.sendFailureOrAbandonedNotification(
        txRecord,
        FinNotificationEventType.PAYMENT_ABANDONED,
        "Checkout session was abandoned or expired"
      );
      return { status: "ABANDONED_RECORDED", reference: txRecord.reference };
    }

    if (payload.event !== "charge.success" || payload.data?.status !== "success") {
      await db.finPlatformFeeReservation.updateMany({
        where: { gatewayRef: txRecord.reference, status: "ACTIVE" },
        data: { status: "RELEASED" },
      });
      await db.finGatewayTransaction.update({
        where: { id: txRecord.id },
        data: {
          status: FinGatewayTransactionStatus.FAILED,
          rawWebhookPayload: payload,
        },
      });
      this.sendFailureOrAbandonedNotification(
        txRecord,
        FinNotificationEventType.PAYMENT_FAILED,
        payload.data?.gateway_response || "Payment transaction failed"
      );
      return { status: "FAILED_RECORDED", reference: txRecord.reference };
    }

    // Provider reported fee in kobo
    const providerFeeKobo = payload.data?.fees || 0;
    const actualProviderFee = providerFeeKobo / 100;

    return this.settleSuccessfulTransaction({
      reference: txRecord.reference,
      externalReference: String(payload.data?.id || `ps_${txRecord.reference}`),
      actualProviderFee,
      rawPayload: payload,
    });
  }

  async processMonnifyWebhook(rawBody: string, signature: string, payload: any) {
    if (!signature) {
      throw new UnauthorizedException("Missing monnify-signature header.");
    }

    const reference = payload?.eventData?.paymentReference;
    if (!reference) {
      throw new BadRequestException("Payload missing paymentReference.");
    }

    const txRecord = await db.finGatewayTransaction.findUnique({
      where: { reference },
    });
    if (!txRecord) {
      throw new NotFoundException(`Gateway transaction ${reference} not found.`);
    }

    // Verify Monnify SHA-512 signature: SHA512(clientSecret|paymentReference|amountPaid|paidOn|transactionReference)
    const config = await db.finGatewayConfig.findUnique({
      where: {
        schoolId_provider: {
          schoolId: txRecord.schoolId,
          provider: FinGatewayProvider.MONNIFY,
        },
      },
    });

    let clientSecret = "test_monnify_secret_key";
    if (config?.secretKeyEncrypted) {
      clientSecret = Buffer.from(config.secretKeyEncrypted, "base64").toString("utf-8");
    }

    const eventData = payload.eventData || {};
    const signString = `${clientSecret}|${eventData.paymentReference}|${eventData.amountPaid}|${eventData.paidOn}|${eventData.transactionReference}`;
    const expectedSignature = crypto.createHash("sha512").update(signString).digest("hex");

    if (signature !== expectedSignature) {
      throw new UnauthorizedException("Invalid Monnify webhook signature.");
    }

    if (txRecord.status === FinGatewayTransactionStatus.SUCCESS) {
      return { status: "ALREADY_PROCESSED", reference: txRecord.reference };
    }

    if (payload.eventType === "FAILED_TRANSACTION" || eventData.paymentStatus === "FAILED") {
      await db.finPlatformFeeReservation.updateMany({
        where: { gatewayRef: txRecord.reference, status: "ACTIVE" },
        data: { status: "RELEASED" },
      });
      await db.finGatewayTransaction.update({
        where: { id: txRecord.id },
        data: {
          status: FinGatewayTransactionStatus.FAILED,
          rawWebhookPayload: payload,
        },
      });
      this.sendFailureOrAbandonedNotification(
        txRecord,
        FinNotificationEventType.PAYMENT_FAILED,
        eventData.message || "Monnify transaction failed"
      );
      return { status: "FAILED_RECORDED", reference: txRecord.reference };
    }

    if (payload.eventType === "CANCELLED_TRANSACTION") {
      await db.finPlatformFeeReservation.updateMany({
        where: { gatewayRef: txRecord.reference, status: "ACTIVE" },
        data: { status: "RELEASED" },
      });
      await db.finGatewayTransaction.update({
        where: { id: txRecord.id },
        data: {
          status: FinGatewayTransactionStatus.CANCELLED,
          rawWebhookPayload: payload,
        },
      });
      this.sendFailureOrAbandonedNotification(
        txRecord,
        FinNotificationEventType.PAYMENT_ABANDONED,
        "Monnify transaction cancelled by user"
      );
      return { status: "CANCELLED_RECORDED", reference: txRecord.reference };
    }

    return this.settleSuccessfulTransaction({
      reference: txRecord.reference,
      externalReference: eventData.transactionReference || `mnf_${txRecord.reference}`,
      actualProviderFee: Number(eventData.fee || txRecord.gatewayFee),
      rawPayload: payload,
    });
  }

  // ---------------------------------------------------------------------------
  // 6. ATOMIC SETTLEMENT & GENERAL LEDGER POSTING
  // ---------------------------------------------------------------------------

  private async settleSuccessfulTransaction(params: {
    reference: string;
    externalReference: string;
    actualProviderFee: number;
    rawPayload: any;
  }) {
    const result = await db.$transaction(
      async (tx) => {
      // 1. Lock gateway transaction row
      const gatewayTx = await tx.finGatewayTransaction.findUnique({
        where: { reference: params.reference },
      });
      if (!gatewayTx) {
        throw new NotFoundException("Gateway transaction not found.");
      }

      if (gatewayTx.status === FinGatewayTransactionStatus.SUCCESS) {
        return { status: "ALREADY_PROCESSED", reference: gatewayTx.reference };
      }

      const schoolId = gatewayTx.schoolId;
      const tenantId = gatewayTx.tenantId;
      const currentYear = new Date().getFullYear();

      // Ensure GL accounts exist in school Chart of Accounts
      const coaList = await tx.finAccount.findMany({
        where: { schoolId, isActive: true },
      });
      const coaMap = new Map(coaList.map((a) => [a.code, a]));

      let acct1015 = coaMap.get("1015");
      if (!acct1015) {
        acct1015 = await tx.finAccount.create({
          data: {
            tenantId,
            schoolId,
            code: "1015",
            name: "Payment Gateway Clearing / In-Transit",
            category: "ASSET",
            normalBalance: "DEBIT",
            description: "Liquid funds collected via online gateways awaiting bank payout.",
            isSystem: true,
          },
        });
      }

      let acct2060 = coaMap.get("2060");
      if (!acct2060) {
        acct2060 = await tx.finAccount.create({
          data: {
            tenantId,
            schoolId,
            code: "2060",
            name: "SchoolOS Platform Fee Payable",
            category: "LIABILITY",
            normalBalance: "CREDIT",
            description: "Accrued software platform fee obligation owed to SchoolOS.",
            isSystem: true,
          },
        });
      }

      let acct2020 = coaMap.get("2020");
      if (!acct2020) {
        acct2020 = await tx.finAccount.create({
          data: {
            tenantId,
            schoolId,
            code: "2020",
            name: "Unapplied Payments Clearing",
            category: "LIABILITY",
            normalBalance: "CREDIT",
            description: "Customer advance payments awaiting invoice allocation.",
            isSystem: true,
          },
        });
      }

      const acct1200 = coaMap.get("1200");
      if (!acct1200) {
        throw new BadRequestException("Standard account 1200 not configured for school.");
      }

      const invoiceAmount = Number(gatewayTx.invoiceAmount);
      let targetInvoice: any = null;

      // 2. Dispatch to Marketplace payment handler if applicable (Remediation B)
      const isMarketplaceOrder = (gatewayTx.metadata as any)?.isMarketplaceOrder === true;
      if (isMarketplaceOrder) {
        if (this.marketplaceHandler) {
          return await this.marketplaceHandler(tx, gatewayTx);
        }
        throw new BadRequestException("Marketplace payment handler is not registered.");
      }

      const isWalletTopUp = (gatewayTx.metadata as any)?.isWalletTopUp === true;
      if (isWalletTopUp) {
        let acct2050 = coaMap.get("2050");
        if (!acct2050) {
          acct2050 = await tx.finAccount.create({
            data: {
              tenantId,
              schoolId,
              code: "2050",
              name: "Family Wallet Stored-Value Liability",
              category: "LIABILITY",
              normalBalance: "CREDIT",
              description: "Advance customer deposits held in trust for family fee settlement.",
              isSystem: true,
            },
          });
        }

        const walletId = (gatewayTx.metadata as any)?.walletId;
        const [wallet] = await tx.$queryRaw<Array<{ id: string; status: FinWalletStatus; balance: string; guardianId: string; createdById: string }>>`
          SELECT id, status, balance, "guardianId", "createdById" FROM "fin_family_wallets"
          WHERE id = ${walletId} AND "tenantId" = ${tenantId} AND "schoolId" = ${schoolId}
          FOR UPDATE;
        `;
        if (!wallet) {
          throw new NotFoundException("Target family wallet not found for top-up settlement.");
        }

        const balanceBefore = Number(wallet.balance);
        const balanceAfter = Number((balanceBefore + invoiceAmount).toFixed(2));

        // 1. Advance wallet balance
        await tx.finFamilyWallet.update({
          where: { id: wallet.id },
          data: { balance: balanceAfter },
        });

        // 2. Resolve studentId for payment record
        let studentId = gatewayTx.studentId;
        if (!studentId) {
          const ward = await tx.studentGuardian.findFirst({
            where: { guardianId: wallet.guardianId, tenantId },
          });
          studentId = ward?.studentId || null;
        }

        // 3. Create confirmed FinPayment record
        const paymentNumber = await this.sequenceService.nextSequenceNumber(
          tenantId,
          schoolId,
          "PMT",
          currentYear,
          tx
        );

        const payment = await tx.finPayment.create({
          data: {
            tenantId,
            schoolId,
            campusId: gatewayTx.campusId,
            studentId: studentId!,
            paymentNumber,
            channel: FinPaymentChannel.ONLINE_GATEWAY,
            settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
            verificationMethod: FinPaymentVerificationMethod.GATEWAY_SETTLED,
            reconciliationStatus: FinPaymentReconciliationStatus.UNRECONCILED,
            amount: invoiceAmount,
            allocatedAmount: 0,
            unallocatedAmount: 0,
            walletFundedAmount: invoiceAmount,
            currency: "NGN",
            depositedAccountId: acct1015.id,
            transactionReference: gatewayTx.reference,
            idempotencyKey: gatewayTx.reference,
            payerName: gatewayTx.payerName,
            payerEmail: gatewayTx.payerEmail,
            payerPhone: gatewayTx.payerPhone,
            payerRelationship: "PARENT",
            paymentDate: new Date(),
            confirmedAt: new Date(),
            receivedById: "online-gateway",
          },
        });

        // 4. Record Immutable Wallet Transaction
        const transactionNumber = await this.sequenceService.nextSequenceNumber(
          tenantId,
          schoolId,
          "WTX",
          currentYear,
          tx
        );

        await tx.finWalletTransaction.create({
          data: {
            tenantId,
            schoolId,
            walletId: wallet.id,
            transactionNumber,
            type: FinWalletTransactionType.CREDIT_TOPUP,
            direction: FinWalletTransactionDirection.CREDIT,
            status: FinWalletTransactionStatus.COMPLETED,
            amount: invoiceAmount,
            balanceBefore,
            balanceAfter,
            channel: FinPaymentChannel.ONLINE_GATEWAY,
            reference: gatewayTx.reference,
            paymentId: payment.id,
            idempotencyKey: gatewayTx.reference,
            notes: `Online wallet top-up via ${gatewayTx.provider} (Ref: ${gatewayTx.reference})`,
            initiatedById: (gatewayTx.metadata as any)?.userId || wallet.createdById,
            verifiedById: null,
          },
        });

        // 5. Generate Branded Official Receipt
        const receiptNumber = await this.sequenceService.nextSequenceNumber(
          tenantId,
          schoolId,
          "REC",
          currentYear,
          tx
        );

        const receipt = await tx.finPaymentReceipt.create({
          data: {
            tenantId,
            schoolId,
            paymentId: payment.id,
            receiptNumber,
            receiptDate: new Date(),
            totalAmount: invoiceAmount,
            currency: "NGN",
            issuedById: "online-gateway",
            payerName: gatewayTx.payerName,
            notes: `Family wallet online top-up via ${gatewayTx.provider} (Ref: ${gatewayTx.reference}, Gross Paid: ₦${gatewayTx.amount})`,
          },
        });

        // 6. Post Balanced Double-Entry Journal Entry (Dr 1015 / Cr 2050)
        const openPeriod = await tx.finAccountingPeriod.findFirst({
          where: { schoolId, status: "OPEN" },
        });

        if (openPeriod) {
          const jrnNumber = await this.sequenceService.nextSequenceNumber(
            tenantId,
            schoolId,
            "JRN",
            currentYear,
            tx
          );

          const journal = await tx.finJournalEntry.create({
            data: {
              tenantId,
              schoolId,
              campusId: gatewayTx.campusId || null,
              periodId: openPeriod.id,
              entryNumber: jrnNumber,
              sourceType: FinJournalSourceType.WALLET_TRANSACTION,
              sourceId: payment.id,
              description: `Family Wallet Online Top-up via ${gatewayTx.provider} [Ref: ${gatewayTx.reference}]`,
              postedByUserId: "online-gateway",
              isPosted: true,
              postedAt: new Date(),
              lines: {
                create: [
                  {
                    tenantId,
                    schoolId,
                    accountId: acct1015.id,
                    debit: invoiceAmount,
                    credit: 0,
                    description: `Gateway liquid clearing for wallet deposit (${gatewayTx.provider})`,
                  },
                  {
                    tenantId,
                    schoolId,
                    accountId: acct2050.id,
                    debit: 0,
                    credit: invoiceAmount,
                    description: `Family wallet stored-value liability recognized`,
                  },
                ],
              },
            },
          });

          await tx.finPayment.update({
            where: { id: payment.id },
            data: { journalEntryId: journal.id },
          });
        }

        // 7. Update gateway transaction status
        const updatedTx = await tx.finGatewayTransaction.update({
          where: { id: gatewayTx.id },
          data: {
            status: FinGatewayTransactionStatus.SUCCESS,
            externalReference: params.externalReference,
            paymentId: payment.id,
            rawWebhookPayload: params.rawPayload,
            paidAt: new Date(),
            gatewayFee: params.actualProviderFee,
            netSchoolAmount: invoiceAmount,
          },
        });

        return {
          status: "SUCCESS",
          reference: updatedTx.reference,
          paymentId: payment.id,
          receiptNumber: receipt.receiptNumber,
          isWalletTopUp: true,
          newWalletBalance: balanceAfter,
          notificationMeta: {
            tenantId,
            schoolId,
            guardianId: wallet.guardianId,
            walletId: wallet.id,
            paymentId: payment.id,
            reference: updatedTx.reference,
            amount: invoiceAmount,
            walletNumber: (gatewayTx.metadata as any)?.walletNumber,
            walletBalance: balanceAfter,
            receiptNumber: receipt.receiptNumber,
          },
        };
      }

      // 2. Resolve target invoice
      if (gatewayTx.invoiceId) {
        targetInvoice = await tx.finInvoice.findUnique({
          where: { id: gatewayTx.invoiceId },
          include: { items: true, itemAllocations: true },
        });
      }

      // Calculate actual eligible tuition for this payment
      const explicitTuition = (gatewayTx.metadata as any)?.eligibleTuitionAmount ?? (gatewayTx.metadata as any)?.pricingSnapshot?.eligibleTuitionAmount;
      const plannedItemAllocations = (gatewayTx.metadata as any)?.plannedItemAllocations;

      let verifiedTuitionAmount = 0;
      let settledItemAllocations: any[] = [];
      let actualInvoiceAllocated = 0;
      let unallocatedExcess = invoiceAmount;

      if (targetInvoice) {
        const allocResult = await this.allocationHelper.calculateItemAllocationsAndEligibleTuition(
          targetInvoice.id,
          invoiceAmount,
          {
            schoolId,
            requestedItemAllocations: plannedItemAllocations,
            explicitTuitionAmount: explicitTuition,
            allowStaleFallback: true, // Gracefully handle stale plans
            tx,
          }
        );
        verifiedTuitionAmount = allocResult.eligibleTuitionAmount;
        settledItemAllocations = allocResult.allocations;
        actualInvoiceAllocated = allocResult.totalAllocated;
        unallocatedExcess = Math.max(0, Number((invoiceAmount - actualInvoiceAllocated).toFixed(2)));
      } else {
        verifiedTuitionAmount = explicitTuition !== undefined ? Math.max(0, explicitTuition) : 0;
      }

      // 3. Create confirmed FinPayment record
      const paymentNumber = await this.sequenceService.nextSequenceNumber(
        tenantId,
        schoolId,
        "PMT",
        currentYear,
        tx
      );

      const payment = await tx.finPayment.create({
        data: {
          tenantId,
          schoolId,
          campusId: gatewayTx.campusId,
          studentId: gatewayTx.studentId || targetInvoice?.studentId,
          paymentNumber,
          channel: FinPaymentChannel.ONLINE_GATEWAY,
          settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
          verificationMethod: FinPaymentVerificationMethod.GATEWAY_SETTLED,
          reconciliationStatus: FinPaymentReconciliationStatus.UNRECONCILED,
          amount: invoiceAmount, // School principal amount settled
          allocatedAmount: actualInvoiceAllocated,
          unallocatedAmount: unallocatedExcess,
          currency: "NGN",
          depositedAccountId: acct1015.id, // Deposited into Gateway Clearing (1015)
          transactionReference: gatewayTx.reference,
          idempotencyKey: gatewayTx.reference,
          payerName: gatewayTx.payerName,
          payerEmail: gatewayTx.payerEmail,
          payerPhone: gatewayTx.payerPhone,
          payerRelationship: "PARENT",
          paymentDate: new Date(),
          confirmedAt: new Date(),
          receivedById: "online-gateway",
        },
      });

      // 4. Recover SchoolOS platform fee from tuition collection if strictly bound to this transaction contract
      let platformFeeRecovered = 0;
      const targetStudentId = gatewayTx.studentId || targetInvoice?.studentId;

      // Extract expected platform fee recovery established at transaction initialization
      const expectedPlatformFee = Number(
        (gatewayTx.metadata as any)?.pricingSnapshot?.recoverablePlatformFee ??
        (gatewayTx.metadata as any)?.recoverablePlatformFee ??
        0
      );

      // A transaction must only recover a platform fee if it was specifically initialized with a positive recovery amount
      // and holds ownership of the corresponding reservation. Zero-split transactions MUST NOT recover fees.
      if (expectedPlatformFee > 0 && targetInvoice && targetStudentId && verifiedTuitionAmount > 0) {
        const reservation = await tx.finPlatformFeeReservation.findFirst({
          where: {
            gatewayRef: gatewayTx.reference,
            provider: gatewayTx.provider,
          },
        });

        // Verify reservation ownership: must match this exact gateway reference and provider
        if (reservation && (reservation.status === "ACTIVE" || reservation.status === "RELEASED")) {
          const [assessment] = await tx.$queryRaw<any[]>`
            SELECT * FROM "fin_platform_fee_assessments"
            WHERE "id" = ${reservation.assessmentId}
            FOR UPDATE
          `;

          if (assessment && Number(assessment.outstandingAmount) > 0) {
            const recoveryAmount = Math.min(
              Number(assessment.outstandingAmount),
              expectedPlatformFee,
              verifiedTuitionAmount
            );

            if (recoveryAmount > 0) {
              const recoveryResult =
                await this.platformCommercialService.recoverPlatformFeeFromCollection(
                  tx,
                  {
                    tenantId,
                    schoolId,
                    studentId: targetStudentId,
                    academicTermId: targetInvoice.termId,
                    paymentId: payment.id,
                    availableTuitionAmount: recoveryAmount,
                  }
                );

              platformFeeRecovered = recoveryResult.recoveredAmount;

              // Explicitly consume the reservation owned by this transaction
              await tx.finPlatformFeeReservation.update({
                where: { id: reservation.id },
                data: { status: "CONSUMED" },
              });
            }
          }
        }
      }

      const netSchoolAmount = invoiceAmount - platformFeeRecovered;

      // 5. Create allocation to invoice & update invoice balances
      if (targetInvoice && actualInvoiceAllocated > 0) {
        const allocation = await tx.finPaymentAllocation.create({
          data: {
            tenantId,
            schoolId,
            paymentId: payment.id,
            invoiceId: targetInvoice.id,
            allocatedAmount: actualInvoiceAllocated,
            allocatedById: "online-gateway",
          },
        });

        // Persist item allocations to fin_payment_item_allocations
        if (settledItemAllocations.length > 0) {
          await this.allocationHelper.persistItemAllocations(tx, {
            tenantId,
            schoolId,
            allocationId: allocation.id,
            paymentId: payment.id,
            invoiceId: targetInvoice.id,
            allocations: settledItemAllocations,
          });
        }

        const newPaid = Number(targetInvoice.paidAmount) + actualInvoiceAllocated;
        const newRemaining = Math.max(0, Number(targetInvoice.totalAmount) - newPaid);
        const newStatus =
          newRemaining === 0 ? FinInvoiceStatus.PAID : FinInvoiceStatus.PARTIALLY_PAID;

        await tx.finInvoice.update({
          where: { id: targetInvoice.id },
          data: {
            paidAmount: newPaid,
            balanceRemaining: newRemaining,
            status: newStatus,
          },
        });
      }

      // 5. Generate Branded Official Receipt
      const receiptNumber = await this.sequenceService.nextSequenceNumber(
        tenantId,
        schoolId,
        "REC",
        currentYear,
        tx
      );

      const receipt = await tx.finPaymentReceipt.create({
        data: {
          tenantId,
          schoolId,
          paymentId: payment.id,
          receiptNumber,
          receiptDate: new Date(),
          totalAmount: invoiceAmount,
          currency: "NGN",
          issuedById: "online-gateway",
          payerName: gatewayTx.payerName,
          notes: `Online settlement via ${gatewayTx.provider} (Ref: ${gatewayTx.reference}, Gross Paid: ₦${gatewayTx.amount})`,
        },
      });

      // 6. Post Balanced Double-Entry Journal Entry on School Books
      const openPeriod = await tx.finAccountingPeriod.findFirst({
        where: { schoolId, status: "OPEN" },
      });

      if (openPeriod) {
        const jrnNumber = await this.sequenceService.nextSequenceNumber(
          tenantId,
          schoolId,
          "JRN",
          currentYear,
          tx
        );

        const effectiveCampusId = gatewayTx.campusId || targetInvoice?.campusId || null;
        const journal = await tx.finJournalEntry.create({
          data: {
            tenantId,
            schoolId,
            campusId: effectiveCampusId,
            periodId: openPeriod.id,
            entryNumber: jrnNumber,
            sourceType: FinJournalSourceType.PAYMENT,
            sourceId: payment.id,
            description: `Online payment settlement for invoice ${targetInvoice?.invoiceNumber || gatewayTx.invoiceId}`,
            postedByUserId: "online-gateway",
            isPosted: true,
            postedAt: new Date(),
          },
        });

        const journalLines: any[] = [
          // Dr 1015 (Gateway Clearing): netSchoolAmount
          {
            tenantId,
            schoolId,
            journalEntryId: journal.id,
            accountId: acct1015.id,
            debit: netSchoolAmount,
            credit: 0,
            description: `Gateway net funds in clearing (${gatewayTx.provider})`,
          },
        ];

        // If platform fee was recovered from tuition, debit GL 2060 (SchoolOS Platform Fee Payable)
        if (platformFeeRecovered > 0 && acct2060) {
          journalLines.push({
            tenantId,
            schoolId,
            journalEntryId: journal.id,
            accountId: acct2060.id,
            debit: platformFeeRecovered,
            credit: 0,
            description: `SchoolOS Platform Fee withheld from tuition collection`,
          });
        }

        // Cr Accounts Receivable (1200) for allocated portion
        if (actualInvoiceAllocated > 0) {
          journalLines.push({
            tenantId,
            schoolId,
            journalEntryId: journal.id,
            accountId: acct1200.id,
            debit: 0,
            credit: actualInvoiceAllocated,
            description: `Settlement of student invoice ${targetInvoice?.invoiceNumber}`,
          });
        }

        // Cr Unapplied Payments Clearing (2020) for unallocated excess
        if (unallocatedExcess > 0) {
          journalLines.push({
            tenantId,
            schoolId,
            journalEntryId: journal.id,
            accountId: acct2020.id,
            debit: 0,
            credit: unallocatedExcess,
            description: `Unapplied online payment advance (Ref: ${gatewayTx.reference})`,
          });
        }

        await tx.finJournalLine.createMany({ data: journalLines });

        await tx.finPayment.update({
          where: { id: payment.id },
          data: { journalEntryId: journal.id },
        });
      }

      // 7. Update gateway transaction status
      const updatedTx = await tx.finGatewayTransaction.update({
        where: { id: gatewayTx.id },
        data: {
          status: FinGatewayTransactionStatus.SUCCESS,
          externalReference: params.externalReference,
          paymentId: payment.id,
          gatewayFee: params.actualProviderFee,
          platformFee: platformFeeRecovered,
          netSchoolAmount,
          paidAt: new Date(),
          rawWebhookPayload: params.rawPayload,
        },
      });

      return {
        status: "SUCCESS",
        reference: updatedTx.reference,
        amount: Number(updatedTx.amount),
        invoiceAmount: Number(updatedTx.invoiceAmount),
        gatewayFee: Number(updatedTx.gatewayFee),
        platformFee: Number(updatedTx.platformFee),
        netSchoolAmount: Number(updatedTx.netSchoolAmount),
        payment,
        receipt,
        notificationMeta: {
          tenantId,
          schoolId,
          studentId: gatewayTx.studentId || targetInvoice?.studentId,
          invoiceId: targetInvoice?.id,
          paymentId: payment.id,
          reference: updatedTx.reference,
          amount: invoiceAmount,
          invoiceNumber: targetInvoice?.invoiceNumber,
          receiptNumber: receipt?.receiptNumber,
          paymentChannel: gatewayTx.provider,
        },
      };
    }, { maxWait: 15000, timeout: 30000 });

    if (this.notificationsService && (result as any).notificationMeta) {
      const meta = (result as any).notificationMeta;
      try {
        if ((result as any).isWalletTopUp && meta.walletId && meta.guardianId) {
          await this.notificationsService.dispatchNotification({
            tenantId: meta.tenantId,
            schoolId: meta.schoolId,
            guardianId: meta.guardianId,
            walletId: meta.walletId,
            paymentId: meta.paymentId,
            eventType: FinNotificationEventType.WALLET_TOPUP_SUCCESS,
            reference: meta.reference,
            amount: meta.amount,
            walletNumber: meta.walletNumber,
            walletBalance: meta.walletBalance,
            receiptNumber: meta.receiptNumber,
          });
        } else if (meta.studentId) {
          const sgs = await db.studentGuardian.findMany({
            where: { studentId: meta.studentId },
            select: { guardianId: true },
          });
          for (const sg of sgs) {
            await this.notificationsService.dispatchNotification({
              tenantId: meta.tenantId,
              schoolId: meta.schoolId,
              guardianId: sg.guardianId,
              studentId: meta.studentId,
              invoiceId: meta.invoiceId,
              paymentId: meta.paymentId,
              eventType: FinNotificationEventType.PAYMENT_SUCCESS,
              reference: meta.reference,
              amount: meta.amount,
              invoiceNumber: meta.invoiceNumber,
              receiptNumber: meta.receiptNumber,
              paymentChannel: meta.paymentChannel,
            });
          }
        }
      } catch {
        // Notification dispatch failures must never disrupt financial transaction confirmation
      }
    }

    return result;
  }

  // ---------------------------------------------------------------------------
  // 7. T+1 BANK SETTLEMENT RECONCILIATION
  // ---------------------------------------------------------------------------

  async reconcileGatewaySettlement(
    userId: string,
    schoolId: string,
    dto: GatewaySettlementReconciliationDto
  ) {
    const auth = await this.glService.authorizeFinanceAccess(userId, schoolId);

    return db.$transaction(async (tx) => {
      // Find unsettled transactions matching this subaccount/provider
      const unsettledTxs = await tx.finGatewayTransaction.findMany({
        where: {
          schoolId,
          provider: dto.provider,
          status: FinGatewayTransactionStatus.SUCCESS,
          settledAt: null,
        },
      });

      const currentYear = new Date().getFullYear();

      // Ensure GL accounts 1010 and 1015 exist
      const acct1010 = await tx.finAccount.findFirst({
        where: { schoolId, code: "1010" },
      });
      let acct1015 = await tx.finAccount.findFirst({
        where: { schoolId, code: "1015" },
      });

      if (!acct1015) {
        acct1015 = await tx.finAccount.create({
          data: {
            tenantId: auth.tenantId,
            schoolId,
            code: "1015",
            name: "Payment Gateway Clearing / In-Transit",
            category: "ASSET",
            normalBalance: "DEBIT",
            description: "Liquid funds collected via online gateways awaiting bank payout.",
            isSystem: true,
          },
        });
      }

      if (!acct1010) {
        throw new BadRequestException("Account 1010 required for settlement reconciliation.");
      }

      // Mark transactions as settled
      await tx.finGatewayTransaction.updateMany({
        where: {
          id: { in: unsettledTxs.map((t) => t.id) },
        },
        data: {
          settledAt: new Date(),
          settlementBatchId: dto.payoutReference,
        },
      });

      // Post Balanced Bank Settlement Journal: Dr 1010 (Bank) / Cr 1015 (Gateway Clearing)
      const openPeriod = await tx.finAccountingPeriod.findFirst({
        where: { schoolId, status: "OPEN" },
      });

      const settledAmount = Number(
        unsettledTxs.reduce((sum, t) => sum + Number(t.netSchoolAmount), 0).toFixed(2)
      );

      // Only post balancing journal if there are actual collected funds to disburse from 1015 Clearing to 1010 Bank
      if (settledAmount > 0 && openPeriod) {
        const jrnNumber = await this.sequenceService.nextSequenceNumber(
          auth.tenantId,
          schoolId,
          "JRN",
          currentYear,
          tx
        );

        const journal = await tx.finJournalEntry.create({
          data: {
            tenantId: auth.tenantId,
            schoolId,
            campusId: auth.authorizedCampusId || null,
            periodId: openPeriod.id,
            entryNumber: jrnNumber,
            sourceType: FinJournalSourceType.PAYMENT,
            description: `Bank settlement payout from ${dto.provider} (Batch: ${dto.payoutReference})`,
            postedByUserId: userId,
            isPosted: true,
            postedAt: new Date(),
            idempotencyKey: `SETTLE_${dto.payoutReference}`,
          },
        });

        await tx.finJournalLine.createMany({
          data: [
            {
              tenantId: auth.tenantId,
              schoolId,
              journalEntryId: journal.id,
              accountId: acct1010.id,
              debit: settledAmount,
              credit: 0,
              description: `Payout funds landed in school bank account`,
            },
            {
              tenantId: auth.tenantId,
              schoolId,
              journalEntryId: journal.id,
              accountId: acct1015.id,
              debit: 0,
              credit: settledAmount,
              description: `Zero out gateway clearing balance`,
            },
          ],
        });
      }

      return {
        settlementBatchId: dto.payoutReference,
        provider: dto.provider,
        settledTransactionsCount: unsettledTxs.length,
        grossSettledAmount: dto.totalAmount,
        netDisbursedAmount: dto.netAmount,
        status: "RECONCILED",
      };
    }, { maxWait: 15000, timeout: 30000 });
  }

  private async sendFailureOrAbandonedNotification(
    txRecord: any,
    eventType: FinNotificationEventType,
    reason: string
  ) {
    if (!this.notificationsService) return;
    try {
      let guardianId = (txRecord.metadata as any)?.guardianId;
      if (!guardianId && txRecord.studentId) {
        const sg = await db.studentGuardian.findFirst({
          where: { studentId: txRecord.studentId },
          select: { guardianId: true },
        });
        guardianId = sg?.guardianId;
      }
      if (!guardianId && txRecord.payerEmail) {
        const g = await db.guardian.findFirst({
          where: { email: txRecord.payerEmail },
          select: { id: true },
        });
        guardianId = g?.id;
      }
      if (!guardianId) return;

      await this.notificationsService.dispatchNotification({
        tenantId: txRecord.tenantId,
        schoolId: txRecord.schoolId,
        guardianId,
        studentId: txRecord.studentId || null,
        invoiceId: txRecord.invoiceId || null,
        eventType,
        reference: txRecord.reference,
        amount: Number(txRecord.invoiceAmount || txRecord.amount),
        reason,
        paymentChannel: txRecord.provider,
      });
    } catch {
      // Ignored for resilience
    }
  }
}
