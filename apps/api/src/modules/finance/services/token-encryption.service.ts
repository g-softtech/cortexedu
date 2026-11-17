import { Injectable, InternalServerErrorException, BadRequestException } from "@nestjs/common";
import * as crypto from "crypto";

export interface EncryptedTokenEnvelope {
  format: "v1";
  keyId: string;
  ivHex: string;
  authTagHex: string;
  cipherHex: string;
}

@Injectable()
export class TokenEncryptionService {
  private readonly defaultKeyId = "primary";
  private readonly encryptionKeyMap: Map<string, Buffer> = new Map();

  constructor() {
    this.initKeys();
  }

  private initKeys(): void {
    // Priority: PAYMENT_TOKEN_ENCRYPTION_KEY -> JWT_SECRET -> development fallback
    const configuredKey =
      process.env.PAYMENT_TOKEN_ENCRYPTION_KEY ||
      process.env.JWT_SECRET ||
      "schoolos-v2-local-dev-secret-key-32charsmin!";

    const derivedKey = crypto.createHash("sha256").update(configuredKey).digest();
    this.encryptionKeyMap.set(this.defaultKeyId, derivedKey);
  }

  /**
   * Encrypts a raw provider token using AES-256-GCM authenticated encryption.
   * Format: v1:{keyId}:{ivHex}:{authTagHex}:{cipherHex}
   */
  encryptToken(rawToken: string, keyId: string = this.defaultKeyId): string {
    if (!rawToken || typeof rawToken !== "string" || rawToken.trim().length === 0) {
      throw new BadRequestException("Cannot encrypt empty or invalid provider token.");
    }

    const key = this.encryptionKeyMap.get(keyId);
    if (!key) {
      throw new InternalServerErrorException(`Encryption keyId '${keyId}' not found.`);
    }

    // 12-byte IV standard for AES-GCM
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);

    let ciphertext = cipher.update(rawToken, "utf8", "hex");
    ciphertext += cipher.final("hex");

    // 16-byte authentication tag
    const authTag = cipher.getAuthTag();

    return `v1:${keyId}:${iv.toString("hex")}:${authTag.toString("hex")}:${ciphertext}`;
  }

  /**
   * Decrypts an encrypted token envelope using AES-256-GCM.
   * Verifies the cryptographic authentication tag before returning plaintext.
   */
  decryptToken(serializedEnvelope: string): string {
    if (!serializedEnvelope || typeof serializedEnvelope !== "string") {
      throw new BadRequestException("Invalid encrypted token string.");
    }

    const parts = serializedEnvelope.split(":");
    if (parts.length !== 5 || parts[0] !== "v1") {
      throw new BadRequestException("Unrecognized or corrupted token encryption format.");
    }

    const [, keyId, ivHex, authTagHex, cipherHex] = parts;

    const key = this.encryptionKeyMap.get(keyId);
    if (!key) {
      throw new InternalServerErrorException(`Decryption failed: Key identifier '${keyId}' is unknown or retired.`);
    }

    try {
      const iv = Buffer.from(ivHex, "hex");
      const authTag = Buffer.from(authTagHex, "hex");
      const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);

      decipher.setAuthTag(authTag);

      let plaintext = decipher.update(cipherHex, "hex", "utf8");
      plaintext += decipher.final("utf8");

      return plaintext;
    } catch (err: any) {
      // Never expose cryptographic key material or internal details
      throw new BadRequestException("Decryption integrity check failed. The token data may have been tampered with or corrupted.");
    }
  }

  /**
   * Re-encrypts a token under a new keyId for cryptographic key rotation.
   */
  rotateKey(serializedEnvelope: string, newKeyId: string): string {
    const raw = this.decryptToken(serializedEnvelope);
    return this.encryptToken(raw, newKeyId);
  }

  /**
   * Helper to format a masked PAN string.
   * e.g. "5399********1234"
   */
  formatMaskedPan(bin: string, last4: string): string {
    const cleanBin = (bin || "").replace(/\D/g, "").slice(0, 6);
    const cleanLast4 = (last4 || "").replace(/\D/g, "").slice(-4);
    if (cleanBin.length >= 6 && cleanLast4.length === 4) {
      return `${cleanBin}******${cleanLast4}`;
    }
    return `•••• •••• •••• ${cleanLast4 || "••••"}`;
  }

  /**
   * Helper to mask a provider token in logs or audit records.
   * e.g. "AUTH_w9...8921"
   */
  redactToken(token: string): string {
    if (!token || token.length < 8) return "[REDACTED]";
    return `${token.slice(0, 5)}...${token.slice(-4)}`;
  }
}
