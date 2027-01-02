/**
 * SchoolOS v2 — Cloudflare R2 Storage Provider (S3-Compatible)
 *
 * Implements IStorageProvider for production Cloudflare R2 storage using
 * the official AWS SDK (@aws-sdk/client-s3 and @aws-sdk/s3-request-presigner).
 * Enforces configuration validation, presigned PUT URL generation with bound ContentType,
 * byte-range inspection, and secure deletion without credential disclosure.
 */

import { Injectable, Logger, Optional } from "@nestjs/common";
import {
  S3Client,
  PutObjectCommand,
  HeadObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import {
  IStorageProvider,
  PresignedUploadOptions,
  PresignedUploadResult,
  StorageObjectMetadata,
} from "../interfaces/storage.provider.interface.js";
import { PRESIGNED_URL_TTL_SECONDS } from "../constants/website.constants.js";

export interface R2Config {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  publicDomain?: string;
  region?: string;
}

@Injectable()
export class R2StorageProvider implements IStorageProvider {
  readonly driver = "R2";
  private readonly logger = new Logger(R2StorageProvider.name);
  private readonly accountId: string;
  private readonly accessKeyId: string;
  private readonly secretAccessKey: string;
  private readonly bucketName: string;
  private readonly publicDomain: string;
  private readonly region: string;
  private readonly endpoint: string;
  private readonly s3Client: S3Client;

  constructor(@Optional() config?: Partial<R2Config>) {
    this.accountId = config?.accountId || process.env.R2_ACCOUNT_ID || "";
    this.accessKeyId = config?.accessKeyId || process.env.R2_ACCESS_KEY_ID || "";
    this.secretAccessKey = config?.secretAccessKey || process.env.R2_SECRET_ACCESS_KEY || "";
    this.bucketName = config?.bucketName || process.env.R2_BUCKET_NAME || "";
    this.publicDomain =
      config?.publicDomain ||
      process.env.R2_PUBLIC_DOMAIN ||
      `https://${this.bucketName}.${this.accountId}.r2.cloudflarestorage.com`;
    this.region = config?.region || "auto";

    this.validateConfiguration();

    this.endpoint = `https://${this.accountId}.r2.cloudflarestorage.com`;
    this.s3Client = new S3Client({
      region: this.region,
      endpoint: this.endpoint,
      credentials: {
        accessKeyId: this.accessKeyId,
        secretAccessKey: this.secretAccessKey,
      },
      forcePathStyle: true,
    });

    this.logger.log(`R2StorageProvider initialized for bucket: ${this.bucketName}`);
  }

  /**
   * Validates required R2 credentials and environment variables.
   * Throws fatal errors in production/staging if configuration is missing.
   */
  private validateConfiguration(): void {
    const missing: string[] = [];
    if (!this.accountId) missing.push("R2_ACCOUNT_ID");
    if (!this.accessKeyId) missing.push("R2_ACCESS_KEY_ID");
    if (!this.secretAccessKey) missing.push("R2_SECRET_ACCESS_KEY");
    if (!this.bucketName) missing.push("R2_BUCKET_NAME");

    const env = process.env.NODE_ENV?.toLowerCase() || "development";
    const isProductionOrStaging = env === "production" || env === "staging";

    if (missing.length > 0) {
      const errorMsg = `Cloudflare R2 configuration incomplete. Missing required keys: ${missing.join(", ")}`;
      if (isProductionOrStaging) {
        throw new Error(`FATAL STARTUP ERROR: ${errorMsg}`);
      } else {
        this.logger.warn(`[DEV WARNING] ${errorMsg}`);
      }
    }
  }

  /**
   * Generates an S3 SigV4 Presigned Upload URL for direct client PUT upload using official AWS SDK.
   * Content-Type is bound to the PutObjectCommand so it is included in signed headers.
   */
  async generatePresignedUploadUrl(
    options: PresignedUploadOptions
  ): Promise<PresignedUploadResult> {
    if (!this.accessKeyId || !this.secretAccessKey) {
      throw new Error("Cannot generate presigned upload URL: R2 credentials not configured.");
    }

    const ttl = options.ttlSeconds || PRESIGNED_URL_TTL_SECONDS;
    const command = new PutObjectCommand({
      Bucket: this.bucketName,
      Key: options.storageKey,
      ContentType: options.mimeType,
    });

    const uploadUrl = await getSignedUrl(this.s3Client, command, {
      expiresIn: ttl,
      signableHeaders: new Set(["content-type", "host"]),
    });

    return {
      uploadUrl,
      storageKey: options.storageKey,
      storageDriver: this.driver,
      expiresInSeconds: ttl,
      headers: {
        "content-type": options.mimeType,
      },
    };
  }

  /**
   * S3 HEAD Object
   */
  async headObject(storageKey: string): Promise<StorageObjectMetadata | null> {
    try {
      const command = new HeadObjectCommand({
        Bucket: this.bucketName,
        Key: storageKey,
      });
      const res = await this.s3Client.send(command);

      return {
        contentLength: res.ContentLength || 0,
        contentType: res.ContentType || "application/octet-stream",
        eTag: res.ETag,
        lastModified: res.LastModified,
      };
    } catch (err: any) {
      if (
        err.name === "NotFound" ||
        err.name === "NoSuchKey" ||
        err.$metadata?.httpStatusCode === 404 ||
        err.message?.includes("404")
      ) {
        return null;
      }
      throw err;
    }
  }

  /**
   * S3 GET Object with Byte Range (e.g. for magic bytes inspection)
   */
  async getByteRange(
    storageKey: string,
    start: number,
    end: number
  ): Promise<Buffer> {
    const command = new GetObjectCommand({
      Bucket: this.bucketName,
      Key: storageKey,
      Range: `bytes=${start}-${end}`,
    });

    const res = await this.s3Client.send(command);
    if (!res.Body) {
      throw new Error(`R2 GetByteRange returned empty body for key: ${storageKey}`);
    }

    const byteArray = await res.Body.transformToByteArray();
    return Buffer.from(byteArray);
  }

  /**
   * S3 DELETE Object
   */
  async deleteObject(storageKey: string): Promise<void> {
    try {
      const command = new DeleteObjectCommand({
        Bucket: this.bucketName,
        Key: storageKey,
      });
      await this.s3Client.send(command);
    } catch (err: any) {
      if (
        err.name === "NotFound" ||
        err.name === "NoSuchKey" ||
        err.$metadata?.httpStatusCode === 404 ||
        err.message?.includes("404")
      ) {
        return;
      }
      throw err;
    }
  }

  async generatePresignedDownloadUrl(
    storageKey: string,
    ttlSeconds = 60,
    downloadFilename?: string
  ): Promise<string> {
    const safeName = (downloadFilename || "document").replace(/["\r\n]/g, "_");
    const command = new GetObjectCommand({
      Bucket: this.bucketName,
      Key: storageKey,
      ResponseContentDisposition: `attachment; filename="${safeName}"`,
    });
    return getSignedUrl(this.s3Client, command, { expiresIn: ttlSeconds });
  }

  getPublicUrl(storageKey: string): string {
    const domain = this.publicDomain.replace(/\/$/, "");
    return `${domain}/${storageKey}`;
  }
}
