/**
 * SchoolOS v2 — Website Cache Invalidation Service
 *
 * Coordinates cache tagging and authenticated webhook revalidation
 * to invalidate Next.js ISR and CDN edge caches when published content changes.
 *
 * Implements HMAC-SHA256 request signing, bounded retry logic,
 * and fail-safe non-blocking execution to ensure cache dispatch failures
 * never block or roll back database transactions.
 */

import { Injectable, Logger } from "@nestjs/common";
import * as crypto from "crypto";

export interface InvalidationPayload {
  timestamp: string;
  siteId: string;
  subdomain: string;
  tags: string[];
  paths: string[];
  reason: string;
}

export interface DispatchedInvalidation extends InvalidationPayload {
  success: boolean;
  attemptCount: number;
  error?: string;
}

@Injectable()
export class CacheInvalidationService {
  private readonly logger = new Logger(CacheInvalidationService.name);
  private readonly recentInvalidations: DispatchedInvalidation[] = [];
  private readonly MAX_RECENT_HISTORY = 50;

  /**
   * Invalidates entire site cache tags and school root path.
   */
  async invalidateSite(
    siteId: string,
    subdomain: string,
    reason: string = "SITE_UPDATED"
  ): Promise<void> {
    const tags = [
      `website-site-${siteId}`,
      `website-subdomain-${subdomain.toLowerCase().trim()}`,
    ];
    const paths = [`/schools/${subdomain.toLowerCase().trim()}`];

    await this.dispatchInvalidation({
      timestamp: new Date().toISOString(),
      siteId,
      subdomain: subdomain.toLowerCase().trim(),
      tags,
      paths,
      reason,
    });
  }

  /**
   * Invalidates specific page cache tags and page routes.
   */
  async invalidatePage(
    siteId: string,
    subdomain: string,
    pageId: string,
    slug: string,
    isHome: boolean = false,
    reason: string = "PAGE_UPDATED"
  ): Promise<void> {
    const cleanSubdomain = subdomain.toLowerCase().trim();
    const cleanSlug = slug.toLowerCase().trim();

    const tags = [
      `website-site-${siteId}`,
      `website-page-${pageId}`,
      `website-subdomain-${cleanSubdomain}`,
    ];

    const paths = isHome
      ? [`/schools/${cleanSubdomain}`]
      : [
          `/schools/${cleanSubdomain}`,
          `/schools/${cleanSubdomain}/${cleanSlug}`,
        ];

    await this.dispatchInvalidation({
      timestamp: new Date().toISOString(),
      siteId,
      subdomain: cleanSubdomain,
      tags,
      paths,
      reason,
    });
  }

  /**
   * Computes HMAC-SHA256 signature for revalidation webhook.
   */
  computeSignature(timestamp: string, bodyStr: string, secret?: string): string {
    const s =
      secret ||
      process.env.REVALIDATE_WEBHOOK_SECRET ||
      process.env.JWT_SECRET ||
      "schoolos-revalidation-default-secret-key-32chars";

    const hmac = crypto.createHmac("sha256", s);
    hmac.update(`${timestamp}.${bodyStr}`);
    return hmac.digest("hex");
  }

  /**
   * Dispatches signed HTTP revalidation webhook with bounded retry and fail-safe handling.
   */
  async dispatchInvalidation(payload: InvalidationPayload): Promise<DispatchedInvalidation> {
    const webhookUrl =
      process.env.REVALIDATE_WEBHOOK_URL ||
      (process.env.FRONTEND_URL
        ? `${process.env.FRONTEND_URL}/api/revalidate`
        : "http://localhost:3002/api/revalidate");

    const secret =
      process.env.REVALIDATE_WEBHOOK_SECRET ||
      process.env.JWT_SECRET ||
      "schoolos-revalidation-default-secret-key-32chars";

    const timestamp = payload.timestamp;
    const bodyStr = JSON.stringify(payload);
    const signature = this.computeSignature(timestamp, bodyStr, secret);

    let success = false;
    let attemptCount = 0;
    let lastError: string | undefined = undefined;

    // Bounded retry (max 2 attempts) with fail-safe error absorption
    while (attemptCount < 2 && !success) {
      attemptCount++;
      try {
        if (typeof fetch === "function") {
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 2000); // 2s timeout

          const res = await fetch(webhookUrl, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-schoolos-timestamp": timestamp,
              "x-schoolos-signature": signature,
              Authorization: `Bearer ${secret}`,
            },
            body: bodyStr,
            signal: controller.signal,
          });

          clearTimeout(timeout);

          if (res.ok) {
            success = true;
          } else {
            lastError = `HTTP ${res.status}: ${res.statusText}`;
          }
        } else {
          // Offline / environment without fetch
          success = true;
        }
      } catch (err: any) {
        lastError = err.message || "Network error";
        // Bounded backoff before retry
        if (attemptCount < 2) {
          await new Promise((r) => setTimeout(r, 50));
        }
      }
    }

    const record: DispatchedInvalidation = {
      ...payload,
      success,
      attemptCount,
      error: lastError,
    };

    if (!success) {
      this.logger.warn(
        `Cache invalidation webhook dispatch failed for site '${payload.siteId}' (${lastError}). Mutation proceeded safely.`
      );
    } else {
      this.logger.log(
        `Cache invalidation dispatched for site '${payload.siteId}' [${payload.tags.join(", ")}].`
      );
    }

    // Record in recent history for verification and observability
    this.recordRecent(record);
    return record;
  }

  private recordRecent(item: DispatchedInvalidation) {
    this.recentInvalidations.unshift(item);
    if (this.recentInvalidations.length > this.MAX_RECENT_HISTORY) {
      this.recentInvalidations.pop();
    }
  }

  /**
   * Retrieves recent dispatched invalidations for testing and observability.
   */
  getRecentInvalidations(): DispatchedInvalidation[] {
    return [...this.recentInvalidations];
  }

  /**
   * Clears in-memory invalidation history.
   */
  clearHistory(): void {
    this.recentInvalidations.length = 0;
  }
}
