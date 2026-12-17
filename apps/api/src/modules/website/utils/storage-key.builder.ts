/**
 * SchoolOS v2 — Storage Key Builder & Tenant Isolation Guard
 *
 * Enforces strict tenant and school scoping on every storage key:
 * `tenants/{tenantId}/schools/{schoolId}/website/{assetId}-{sanitizedFilename}`
 *
 * Prevents directory traversal, cross-tenant leakage, and invalid character injection.
 */

import * as path from "path";
import * as crypto from "crypto";

export class StorageKeyBuilder {
  /**
   * Sanitizes a user-declared filename to alphanumeric characters, dashes, dots, and underscores.
   * Strips all directory separators and path traversal attempts.
   */
  static sanitizeFilename(rawFilename: string): string {
    if (!rawFilename) {
      return "unnamed-file";
    }

    // Strip any path traversal sequences and separators
    const base = path.basename(rawFilename);
    const sanitized = base
      .replace(/[^a-zA-Z0-9._-]/g, "_")
      .replace(/\.{2,}/g, "."); // replace multiple dots

    return sanitized.length > 0 ? sanitized : "unnamed-file";
  }

  /**
   * Builds an immutable, tenant-scoped storage key.
   */
  static build(
    tenantId: string,
    schoolId: string,
    originalFileName: string,
    assetId?: string
  ): string {
    if (!tenantId || typeof tenantId !== "string" || !tenantId.trim()) {
      throw new Error("Invalid tenantId provided for storage key generation.");
    }
    if (!schoolId || typeof schoolId !== "string" || !schoolId.trim()) {
      throw new Error("Invalid schoolId provided for storage key generation.");
    }

    const cleanTenant = tenantId.trim().replace(/[^a-zA-Z0-9-]/g, "");
    const cleanSchool = schoolId.trim().replace(/[^a-zA-Z0-9-]/g, "");
    const cleanAssetId = assetId
      ? assetId.trim().replace(/[^a-zA-Z0-9-]/g, "")
      : crypto.randomUUID();
    const sanitizedFile = this.sanitizeFilename(originalFileName);

    return `tenants/${cleanTenant}/schools/${cleanSchool}/website/${cleanAssetId}-${sanitizedFile}`;
  }

  /**
   * Validates whether a given storage key strictly belongs to the specified tenant and school.
   * Rejects path traversal and cross-tenant access attempts.
   */
  static validateOwnership(
    storageKey: string,
    tenantId: string,
    schoolId: string
  ): boolean {
    if (!storageKey || !tenantId || !schoolId) {
      return false;
    }

    // Must not contain directory traversal sequences
    if (storageKey.includes("..") || storageKey.includes("//") || storageKey.includes("\\")) {
      return false;
    }

    const cleanTenant = tenantId.trim().replace(/[^a-zA-Z0-9-]/g, "");
    const cleanSchool = schoolId.trim().replace(/[^a-zA-Z0-9-]/g, "");
    const expectedPrefix = `tenants/${cleanTenant}/schools/${cleanSchool}/website/`;

    if (!storageKey.startsWith(expectedPrefix)) {
      return false;
    }

    // Ensure remainder has at least assetId and filename
    const remainder = storageKey.slice(expectedPrefix.length);
    return remainder.length > 0 && !remainder.includes("/");
  }

  /**
   * Safely extracts tenant and school identifiers from a valid storage key.
   */
  static parse(storageKey: string): {
    tenantId: string;
    schoolId: string;
    fileName: string;
  } | null {
    if (!storageKey || typeof storageKey !== "string") {
      return null;
    }

    const parts = storageKey.split("/");
    if (
      parts.length === 6 &&
      parts[0] === "tenants" &&
      parts[2] === "schools" &&
      parts[4] === "website"
    ) {
      return {
        tenantId: parts[1],
        schoolId: parts[3],
        fileName: parts[5],
      };
    }

    return null;
  }

  /**
   * Safely extracts the assetId UUID prefix from a storage key or filename.
   */
  static extractAssetId(storageKey: string): string | null {
    if (!storageKey) return null;
    const base = path.basename(storageKey);
    const match = base.match(
      /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i
    );
    return match ? match[1] : null;
  }
}
