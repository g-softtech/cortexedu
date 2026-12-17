/**
 * SchoolOS v2 — Magic-Byte File Signature Validator
 *
 * Inspects binary headers to prevent disguised executables, scripts, or forged MIME types.
 * Strictly excludes SVG format to eliminate script execution and XXE attack vectors.
 */

import {
  ALLOWED_IMAGE_MIMES,
  ALLOWED_DOCUMENT_MIMES,
  MAX_IMAGE_SIZE_BYTES,
  MAX_DOCUMENT_SIZE_BYTES,
} from "../constants/website.constants.js";

export interface MagicByteValidationResult {
  valid: boolean;
  detectedMime: string;
  error?: string;
}

export class MagicByteValidator {
  /**
   * Validates binary buffer headers against the declared MIME type.
   * Inspects the initial 16 bytes for magic-byte file signatures.
   */
  static validate(
    buffer: Buffer,
    declaredMime: string,
    fileSizeBytes?: number
  ): MagicByteValidationResult {
    if (!buffer || buffer.length === 0) {
      return {
        valid: false,
        detectedMime: "",
        error: "File content is empty or unreadable.",
      };
    }

    const normalizedDeclaredMime = declaredMime.toLowerCase().trim();

    // 1. Strict SVG and XML Disallowance
    if (
      normalizedDeclaredMime === "image/svg+xml" ||
      normalizedDeclaredMime.includes("svg")
    ) {
      return {
        valid: false,
        detectedMime: "image/svg+xml",
        error: "SVG format is strictly prohibited due to embedded script execution risks.",
      };
    }

    // Inspect initial bytes as UTF-8 to detect SVG disguised with incorrect MIME
    const initialText = buffer
      .subarray(0, Math.min(buffer.length, 512))
      .toString("utf-8")
      .toLowerCase();

    if (
      initialText.includes("<svg") ||
      initialText.includes("<?xml") ||
      initialText.includes("<!doctype svg") ||
      initialText.includes('xmlns="http://www.w3.org/2000/svg"') ||
      initialText.includes("<script")
    ) {
      return {
        valid: false,
        detectedMime: "image/svg+xml",
        error: "SVG/XML content detected. Vector graphics and scriptable XML formats are strictly prohibited.",
      };
    }

    // 2. Size Cap Enforcement
    const size = fileSizeBytes ?? buffer.length;
    if (ALLOWED_IMAGE_MIMES.includes(normalizedDeclaredMime as any)) {
      if (size > MAX_IMAGE_SIZE_BYTES) {
        return {
          valid: false,
          detectedMime: "",
          error: `Image size (${size} bytes) exceeds maximum limit of 5 MB (${MAX_IMAGE_SIZE_BYTES} bytes).`,
        };
      }
    } else if (ALLOWED_DOCUMENT_MIMES.includes(normalizedDeclaredMime as any)) {
      if (size > MAX_DOCUMENT_SIZE_BYTES) {
        return {
          valid: false,
          detectedMime: "",
          error: `Document size (${size} bytes) exceeds maximum limit of 15 MB (${MAX_DOCUMENT_SIZE_BYTES} bytes).`,
        };
      }
    } else {
      return {
        valid: false,
        detectedMime: "",
        error: `MIME type '${declaredMime}' is not permitted. Whitelisted: JPEG, PNG, WebP, PDF.`,
      };
    }

    // 3. Binary Magic-Byte Inspection
    // PDF: %PDF- (0x25 0x50 0x44 0x46)
    if (
      buffer.length >= 4 &&
      buffer[0] === 0x25 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x44 &&
      buffer[3] === 0x46
    ) {
      if (normalizedDeclaredMime !== "application/pdf") {
        return {
          valid: false,
          detectedMime: "application/pdf",
          error: `MIME mismatch: file is PDF but declared as '${declaredMime}'.`,
        };
      }
      return { valid: true, detectedMime: "application/pdf" };
    }

    // PNG: \x89PNG\r\n\x1a\n (0x89 0x50 0x4E 0x47 0x0D 0x0A 0x1A 0x0A)
    if (
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    ) {
      if (normalizedDeclaredMime !== "image/png") {
        return {
          valid: false,
          detectedMime: "image/png",
          error: `MIME mismatch: file is PNG but declared as '${declaredMime}'.`,
        };
      }
      return { valid: true, detectedMime: "image/png" };
    }

    // JPEG: \xFF\xD8\xFF
    if (
      buffer.length >= 3 &&
      buffer[0] === 0xff &&
      buffer[1] === 0xd8 &&
      buffer[2] === 0xff
    ) {
      if (normalizedDeclaredMime !== "image/jpeg") {
        return {
          valid: false,
          detectedMime: "image/jpeg",
          error: `MIME mismatch: file is JPEG but declared as '${declaredMime}'.`,
        };
      }
      return { valid: true, detectedMime: "image/jpeg" };
    }

    // WebP: RIFF....WEBP (0x52 0x49 0x46 0x46 ... 0x57 0x45 0x42 0x50)
    if (
      buffer.length >= 12 &&
      buffer[0] === 0x52 &&
      buffer[1] === 0x49 &&
      buffer[2] === 0x46 &&
      buffer[3] === 0x46 &&
      buffer[8] === 0x57 &&
      buffer[9] === 0x45 &&
      buffer[10] === 0x42 &&
      buffer[11] === 0x50
    ) {
      if (normalizedDeclaredMime !== "image/webp") {
        return {
          valid: false,
          detectedMime: "image/webp",
          error: `MIME mismatch: file is WebP but declared as '${declaredMime}'.`,
        };
      }
      return { valid: true, detectedMime: "image/webp" };
    }

    // If no signature matched
    return {
      valid: false,
      detectedMime: "application/octet-stream",
      error: `File binary signature does not match any approved MIME type (JPEG, PNG, WebP, PDF).`,
    };
  }
}
