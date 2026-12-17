/**
 * SchoolOS v2 — Storage Provider Factory
 *
 * Resolves the active IStorageProvider implementation:
 * - Production / Staging: Strictly Cloudflare R2 (fails safely on missing config).
 * - Development / Test: LocalStorageProvider (or R2 if explicitly configured).
 */

import { IStorageProvider } from "../interfaces/storage.provider.interface.js";
import { R2StorageProvider } from "./r2-storage.provider.js";
import { LocalStorageProvider } from "./local-storage.provider.js";

export function createStorageProvider(): IStorageProvider {
  const env = process.env.NODE_ENV?.toLowerCase() || "development";
  const driver = (process.env.STORAGE_DRIVER || "R2").toUpperCase();
  const isProdOrStaging = env === "production" || env === "staging";

  if (isProdOrStaging) {
    if (driver === "LOCAL_DISK") {
      throw new Error(
        `FATAL ARCHITECTURAL VIOLATION: STORAGE_DRIVER cannot be 'LOCAL_DISK' in ${env} environment.`
      );
    }
    return new R2StorageProvider();
  }

  // Development / Test
  if (driver === "R2" && process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY) {
    return new R2StorageProvider();
  }

  return new LocalStorageProvider();
}
