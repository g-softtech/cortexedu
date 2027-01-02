import { createCipheriv, createDecipheriv, randomBytes } from "crypto";

const ALGORITHM = "aes-256-gcm";
const KEY_BYTES = 32;
const IV_BYTES = 12;

function getEncryptionKey(): Buffer {
  const raw = process.env.ADMISSIONS_TOKEN_ENCRYPTION_KEY;
  if (!raw) {
    throw new Error("ADMISSIONS_TOKEN_ENCRYPTION_KEY is not configured.");
  }
  const key = Buffer.from(raw.trim(), "base64");
  if (key.length !== KEY_BYTES) {
    throw new Error("ADMISSIONS_TOKEN_ENCRYPTION_KEY must decode to exactly 32 bytes.");
  }
  return key;
}

export function encryptTrackingToken(rawToken: string): string {
  const key = getEncryptionKey();
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([cipher.update(rawToken, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return JSON.stringify({
    v: 1,
    iv: iv.toString("base64"),
    tag: authTag.toString("base64"),
    ct: ciphertext.toString("base64"),
  });
}

export function decryptTrackingToken(encryptedPayload: string): string {
  const key = getEncryptionKey();
  let parsed: { v?: number; iv?: string; tag?: string; ct?: string };
  try {
    parsed = JSON.parse(encryptedPayload);
  } catch {
    throw new Error("Malformed encrypted tracking token payload.");
  }
  if (!parsed || parsed.v !== 1 || !parsed.iv || !parsed.tag || !parsed.ct) {
    throw new Error("Invalid encrypted tracking token payload.");
  }
  const iv = Buffer.from(parsed.iv, "base64");
  const authTag = Buffer.from(parsed.tag, "base64");
  const ciphertext = Buffer.from(parsed.ct, "base64");
  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return plaintext.toString("utf8");
}
