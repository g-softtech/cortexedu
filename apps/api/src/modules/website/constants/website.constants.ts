/**
 * SchoolOS v2 — Website Builder Constants & Limits
 */

export const STORAGE_PROVIDER_TOKEN = "STORAGE_PROVIDER";

export const ALLOWED_IMAGE_MIMES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export const ALLOWED_DOCUMENT_MIMES = [
  "application/pdf",
] as const;

export const ALL_ALLOWED_MIMES = [
  ...ALLOWED_IMAGE_MIMES,
  ...ALLOWED_DOCUMENT_MIMES,
] as const;

export type AllowedMimeType = (typeof ALL_ALLOWED_MIMES)[number];

export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_DOCUMENT_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB

export const PRESIGNED_URL_TTL_SECONDS = 900; // 15 minutes

export const CANONICAL_SECTION_TYPES = [
  "HERO",
  "FEATURES",
  "TEXT_MEDIA",
  "IMAGE_GALLERY",
  "CTA_BANNER",
  "FAQ",
  "TESTIMONIALS",
  "CONTACT_INFO",
  "STATS_COUNTER",
  "STAFF_TEAM",
  "FEE_TABLE",
  "NEWS_FEED",
] as const;

export type CanonicalSectionType = (typeof CANONICAL_SECTION_TYPES)[number];

export const SUBDOMAIN_REGEX = /^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/;

export const RESERVED_SUBDOMAINS = new Set([
  "admin",
  "api",
  "app",
  "auth",
  "billing",
  "cdn",
  "dashboard",
  "dev",
  "docs",
  "localhost",
  "login",
  "mail",
  "media",
  "portal",
  "root",
  "schoolos",
  "staging",
  "static",
  "status",
  "superadmin",
  "support",
  "test",
  "www",
]);
