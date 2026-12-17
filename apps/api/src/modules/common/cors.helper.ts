const DEFAULT_LOCAL_ORIGINS = ["http://localhost:3002", "http://127.0.0.1:3002"];

function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, "");
}

/**
 * Resolves allowed CORS origins from CORS_ORIGINS (comma-separated),
 * FRONTEND_URL, WEB_APP_URL, and local development defaults.
 * Wildcard "*" is never permitted because credentials: true is enabled.
 */
export function resolveCorsOrigins(
  env: Record<string, string | undefined> = process.env,
): string[] {
  const candidates: string[] = [];

  if (env.CORS_ORIGINS) {
    for (const entry of env.CORS_ORIGINS.split(",")) {
      const normalized = normalizeOrigin(entry);
      if (normalized && normalized !== "*") {
        candidates.push(normalized);
      }
    }
  }

  for (const fallbackKey of ["FRONTEND_URL", "WEB_APP_URL"] as const) {
    const val = env[fallbackKey];
    if (val) {
      const normalized = normalizeOrigin(val);
      if (normalized && normalized !== "*") {
        candidates.push(normalized);
      }
    }
  }

  for (const localOrigin of DEFAULT_LOCAL_ORIGINS) {
    candidates.push(localOrigin);
  }

  return Array.from(new Set(candidates));
}

export function isCorsOriginAllowed(
  origin: string | undefined,
  allowedOrigins: string[],
): boolean {
  if (!origin) {
    return true;
  }
  const normalized = normalizeOrigin(origin);
  return allowedOrigins.includes(normalized);
}
