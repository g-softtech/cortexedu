import { Injectable } from "@nestjs/common";
import * as crypto from "crypto";
import * as argon2 from "argon2";
import { SlipStatus } from "../dto/student-access-governance.dto.js";
import { AccessSlipSnapshot, evaluatePinAttempt } from "../domain/student-access-governance.evaluator.js";

@Injectable()
export class StudentAccessCryptoService {
  private readonly defaultPepper: string = process.env.PIN_PEPPER || "schoolos-student-slip-pepper-default-32chars";

  /**
   * Generates a cryptographically secure 6-character alphanumeric PIN.
   * Excludes ambiguous characters (0, O, 1, I) for readability on slips.
   */
  generateSecurePin(length = 6): string {
    const charset = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
    const bytes = crypto.randomBytes(length);
    let result = "";
    for (let i = 0; i < length; i++) {
      result += charset[bytes[i] % charset.length];
    }
    return result;
  }

  /**
   * Cryptographically hashes a user login password using Argon2id (compatible with AuthService.login).
   */
  async hashPassword(password: string): Promise<string> {
    return await argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: 19456, // 19 MiB
      timeCost: 2,
      parallelism: 1,
    });
  }

  /**
   * Cryptographically hashes a PIN using Argon2id with per-PIN salt and application pepper.
   */
  async hashPin(pin: string, pepper?: string): Promise<string> {
    const effectivePepper = pepper || this.defaultPepper;
    return await argon2.hash(pin + effectivePepper, {
      type: argon2.argon2id,
      memoryCost: 19456, // 19 MiB
      timeCost: 2,
      parallelism: 1,
    });
  }

  /**
   * Verifies a candidate PIN against an Argon2id hash using constant-time comparison.
   */
  async verifyPin(pin: string, hash: string, pepper?: string): Promise<boolean> {
    try {
      const effectivePepper = pepper || this.defaultPepper;
      return await argon2.verify(hash, pin + effectivePepper);
    } catch {
      return false;
    }
  }

  /**
   * Evaluates PIN entry against slip state and Argon2id hash.
   * Returns attempt evaluation with updated counter and lockout status.
   */
  async verifySlipPinAttempt(
    slip: AccessSlipSnapshot,
    enteredPin: string,
    pinHash: string,
    currentTime: Date = new Date(),
    pepper?: string
  ): Promise<{
    isSuccess: boolean;
    isLocked: boolean;
    isExpired: boolean;
    nextStatus: SlipStatus;
    newAttemptsCount: number;
    lockoutUntil?: Date | null;
    error?: string;
  }> {
    // 1. Check if slip is already locked or expired before running Argon2id computation
    if (currentTime > slip.expiresAt || slip.status === SlipStatus.EXPIRED) {
      return evaluatePinAttempt(slip, false, currentTime);
    }
    if (slip.status === SlipStatus.LOCKED || (slip.lockoutUntil && currentTime < slip.lockoutUntil)) {
      return evaluatePinAttempt(slip, false, currentTime);
    }

    // 2. Perform Argon2id cryptographic verification
    const isValidPin = await this.verifyPin(enteredPin, pinHash, pepper);

    // 3. Evaluate state transitions and counter increments
    return evaluatePinAttempt(slip, isValidPin, currentTime);
  }
}
