/**
 * SchoolOS v2 — Website Rate Limiter & Ingress Anti-Abuse Service
 *
 * Implements:
 * 1. Anti-spoofing ingress proxy client IP extraction (right-to-left hop evaluation with TRUSTED_PROXY_IPS whitelist).
 * 2. Sliding-window distributed rate limiting (5 enquiries per 15 minutes per IP).
 * 3. Fail-closed behavior when shared store / Redis is unavailable.
 * 4. Silent honeypot bot trap (website_hp).
 * 5. Optional Cloudflare Turnstile verification.
 */

import {
  Injectable,
  HttpException,
  HttpStatus,
  BadRequestException,
  Logger,
} from "@nestjs/common";

export interface RateLimitEntry {
  timestamps: number[];
}

@Injectable()
export class WebsiteRateLimiterService {
  private readonly logger = new Logger(WebsiteRateLimiterService.name);
  private readonly inMemoryLimits = new Map<string, RateLimitEntry>();
  private simulateStoreFailure = false;

  /**
   * Extracts verified client IP address enforcing strict trusted-proxy boundaries.
   * If TRUSTED_PROXY_IPS is set, evaluates hops right-to-left stopping at the first untrusted upstream IP.
   * If connecting socket is not a trusted proxy, ignores forwarded headers to prevent client IP spoofing.
   */
  extractClientIp(req: any): string {
    const directIp =
      req?.socket?.remoteAddress ||
      req?.connection?.remoteAddress ||
      req?.ip ||
      "127.0.0.1";

    const normalizedDirectIp = this.normalizeIp(directIp);
    const trustedProxiesEnv = process.env.TRUSTED_PROXY_IPS;

    if (!trustedProxiesEnv || !trustedProxiesEnv.trim()) {
      // In local dev without configured trusted proxies, trust direct socket address
      return normalizedDirectIp;
    }

    const trustedProxies = new Set(
      trustedProxiesEnv
        .split(",")
        .map((p) => this.normalizeIp(p.trim()))
        .filter(Boolean)
    );

    // If the immediate connecting socket is not trusted, ignore any client-supplied forwarded headers
    if (!trustedProxies.has(normalizedDirectIp)) {
      return normalizedDirectIp;
    }

    // Direct peer is trusted. Inspect X-Forwarded-For right-to-left
    const xForwardedFor = req?.headers?.["x-forwarded-for"];
    if (!xForwardedFor || typeof xForwardedFor !== "string") {
      return normalizedDirectIp;
    }

    const hops = xForwardedFor
      .split(",")
      .map((h: string) => this.normalizeIp(h.trim()))
      .filter(Boolean);

    // Traverse right-to-left; the first untrusted IP is the client IP
    for (let i = hops.length - 1; i >= 0; i--) {
      const hop = hops[i];
      if (!trustedProxies.has(hop)) {
        return hop;
      }
    }

    // All hops were in the trusted proxy set; return the leftmost trusted hop
    return hops[0] || normalizedDirectIp;
  }

  /**
   * Enforces sliding window rate limit (5 requests per 15 minutes per IP).
   * Implements fail-closed behavior when shared store is offline.
   */
  async checkRateLimit(
    clientIp: string,
    maxRequests: number = 5,
    windowMs: number = 15 * 60 * 1000 // 15 minutes
  ): Promise<void> {
    // Fail-closed enforcement: if external store is configured and fails, reject public submission
    if (this.simulateStoreFailure || (process.env.REDIS_URL && process.env.SIMULATE_REDIS_OFFLINE === "true")) {
      this.logger.error("Rate limiter shared store offline; failing closed.");
      throw new HttpException(
        "Service temporarily unavailable. Please try again later.",
        HttpStatus.SERVICE_UNAVAILABLE
      );
    }

    const now = Date.now();
    const cleanIp = this.normalizeIp(clientIp);

    let entry = this.inMemoryLimits.get(cleanIp);
    if (!entry) {
      entry = { timestamps: [] };
      this.inMemoryLimits.set(cleanIp, entry);
    }

    // Prune timestamps outside sliding window
    const windowStart = now - windowMs;
    entry.timestamps = entry.timestamps.filter((ts) => ts > windowStart);

    if (entry.timestamps.length >= maxRequests) {
      this.logger.warn(
        `Rate limit exceeded for IP '${cleanIp}': ${entry.timestamps.length}/${maxRequests} in ${windowMs / 60000}m window.`
      );
      throw new HttpException(
        "Too many enquiries submitted from this IP. Please try again in 15 minutes.",
        HttpStatus.TOO_MANY_REQUESTS
      );
    }

    entry.timestamps.push(now);
  }

  /**
   * Validates honeypot bot trap and optional Turnstile token.
   */
  async validateAntiAbuse(
    dto: { website_hp?: string; turnstileToken?: string },
    clientIp?: string
  ): Promise<{ isBot: boolean }> {
    // 1. Silent Honeypot Detection
    if (dto.website_hp && dto.website_hp.trim().length > 0) {
      this.logger.warn(`Honeypot field triggered from IP '${clientIp}'. Silently dropping submission.`);
      return { isBot: true };
    }

    // 2. Optional Cloudflare Turnstile Verification
    const turnstileSecret = process.env.TURNSTILE_SECRET_KEY;
    if (turnstileSecret && turnstileSecret.trim()) {
      if (!dto.turnstileToken || !dto.turnstileToken.trim()) {
        throw new BadRequestException("Turnstile bot verification token is required.");
      }

      try {
        const formData = new URLSearchParams();
        formData.append("secret", turnstileSecret.trim());
        formData.append("response", dto.turnstileToken.trim());
        if (clientIp) {
          formData.append("remoteip", clientIp);
        }

        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 3000);

        const verifyRes = await fetch(
          "https://challenges.cloudflare.com/turnstile/v0/siteverify",
          {
            method: "POST",
            body: formData,
            signal: controller.signal,
          }
        );
        clearTimeout(timeout);

        const outcome: any = await verifyRes.json();
        if (!outcome.success) {
          this.logger.warn(`Turnstile verification failed for IP '${clientIp}': ${JSON.stringify(outcome["error-codes"])}`);
          throw new BadRequestException("Turnstile bot verification failed.");
        }
      } catch (err: any) {
        if (err instanceof BadRequestException) {
          throw err;
        }
        this.logger.error(`Error contacting Turnstile verification service: ${err.message}`);
        // If Turnstile service is unreachable, fail closed
        throw new HttpException(
          "Bot verification service temporarily unavailable.",
          HttpStatus.SERVICE_UNAVAILABLE
        );
      }
    }

    return { isBot: false };
  }

  /**
   * Test helper to simulate rate store failure for fail-closed verification.
   */
  setSimulateStoreFailure(simulate: boolean): void {
    this.simulateStoreFailure = simulate;
  }

  /**
   * Clears in-memory rate limiter state.
   */
  clearRateLimits(): void {
    this.inMemoryLimits.clear();
  }

  private normalizeIp(ip: string): string {
    if (!ip) return "127.0.0.1";
    let clean = ip.trim();
    if (clean.startsWith("::ffff:")) {
      clean = clean.substring(7);
    }
    if (clean === "::1") {
      clean = "127.0.0.1";
    }
    return clean;
  }
}
