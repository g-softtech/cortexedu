import { Injectable, BadRequestException } from "@nestjs/common";
import { FinGatewayProvider } from "@schoolos/database";

export interface NormalizedTokenPayload {
  provider: FinGatewayProvider;
  token: string;
  cardBrand?: string;
  maskedPan?: string;
  last4?: string;
  expiryMonth?: number;
  expiryYear?: number;
  customerEmail?: string;
  isReusable: boolean;
  metadata?: Record<string, any>;
}

@Injectable()
export class ProviderTokenizationAdapter {
  /**
   * Normalizes Paystack tokenization payloads from standard authorization structures.
   * Paystack returns an authorization object under `data.authorization` or `eventData.authorization`.
   */
  normalizePaystackAuthorization(payload: any): NormalizedTokenPayload {
    if (!payload || typeof payload !== "object") {
      throw new BadRequestException("Invalid Paystack authorization payload.");
    }

    const auth = payload.authorization || payload;
    const token = auth.authorization_code || auth.token;

    if (!token || typeof token !== "string") {
      throw new BadRequestException("Paystack authorization code is missing from payload.");
    }

    const last4 = auth.last4 ? String(auth.last4) : undefined;
    const bin = auth.bin ? String(auth.bin) : undefined;
    const maskedPan = bin && last4 ? `${bin}******${last4}` : (last4 ? `•••• •••• •••• ${last4}` : undefined);
    const cardBrand = auth.card_type ? String(auth.card_type).toUpperCase() : (auth.brand ? String(auth.brand).toUpperCase() : undefined);
    const expiryMonth = auth.exp_month ? parseInt(String(auth.exp_month), 10) : undefined;
    const expiryYear = auth.exp_year ? parseInt(String(auth.exp_year), 10) : undefined;
    const customerEmail = payload.customer?.email || auth.customer_email || undefined;
    const isReusable = auth.reusable !== undefined ? Boolean(auth.reusable) : true;

    if (!isReusable) {
      throw new BadRequestException("Provider authorization code is non-reusable and cannot be registered for recurring platform billing.");
    }

    return {
      provider: FinGatewayProvider.PAYSTACK,
      token,
      cardBrand,
      maskedPan,
      last4,
      expiryMonth,
      expiryYear,
      customerEmail,
      isReusable,
      metadata: {
        bank: auth.bank,
        channel: auth.channel,
        countryCode: auth.country_code,
        signature: auth.signature,
      },
    };
  }

  /**
   * Normalizes Monnify tokenization payloads.
   * Monnify returns card token details under `cardDetails` or top-level token fields.
   */
  normalizeMonnifyToken(payload: any): NormalizedTokenPayload {
    if (!payload || typeof payload !== "object") {
      throw new BadRequestException("Invalid Monnify tokenization payload.");
    }

    const cardDetails = payload.cardDetails || payload;
    const token = cardDetails.cardToken || payload.cardToken || cardDetails.token;

    if (!token || typeof token !== "string") {
      throw new BadRequestException("Monnify card token is missing from payload.");
    }

    const maskedPan = cardDetails.maskedPan || cardDetails.formattedPan || undefined;
    let last4 = cardDetails.last4;
    if (!last4 && maskedPan) {
      last4 = maskedPan.slice(-4);
    }

    const cardBrand = cardDetails.cardBrand ? String(cardDetails.cardBrand).toUpperCase() : (cardDetails.brand ? String(cardDetails.brand).toUpperCase() : undefined);
    const expiryMonth = cardDetails.expiryMonth ? parseInt(String(cardDetails.expiryMonth), 10) : undefined;
    const expiryYear = cardDetails.expiryYear ? parseInt(String(cardDetails.expiryYear), 10) : undefined;
    const customerEmail = payload.customerEmail || cardDetails.customerEmail || undefined;
    const isReusable = true; // Monnify cardToken is specifically issued for recurring merchant charges

    return {
      provider: FinGatewayProvider.MONNIFY,
      token,
      cardBrand,
      maskedPan,
      last4,
      expiryMonth,
      expiryYear,
      customerEmail,
      isReusable,
      metadata: {
        bankCode: cardDetails.bankCode,
        cardType: cardDetails.cardType,
      },
    };
  }
}
