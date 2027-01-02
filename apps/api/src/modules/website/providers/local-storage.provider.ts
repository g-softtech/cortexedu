/**
 * SchoolOS v2 — Local Storage Provider (Development / Testing Only)
 *
 * Implements IStorageProvider backed by local filesystem.
 * Strictly prohibited in staging and production environments.
 * Hardened against path traversal, prefix collisions, and symlink escapes.
 */

import { Injectable, Logger } from "@nestjs/common";
import * as fs from "fs";
import * as path from "path";
import * as crypto from "crypto";
import {
  IStorageProvider,
  PresignedUploadOptions,
  PresignedUploadResult,
  StorageObjectMetadata,
} from "../interfaces/storage.provider.interface.js";
import {
  PRESIGNED_URL_TTL_SECONDS,
  ALL_ALLOWED_MIMES,
  MAX_IMAGE_SIZE_BYTES,
  MAX_DOCUMENT_SIZE_BYTES,
} from "../constants/website.constants.js";

@Injectable()
export class LocalStorageProvider implements IStorageProvider {
  readonly driver = "LOCAL_DISK";
  private readonly logger = new Logger(LocalStorageProvider.name);
  private readonly baseDir: string;
  private readonly canonicalBase: string;
  private readonly canonicalBaseWithSep: string;
  private readonly realBaseDir: string;
  private readonly realBaseDirWithSep: string;
  private readonly signingSecret: string;

  constructor(options?: { baseDir?: string; signingSecret?: string }) {
    const env = process.env.NODE_ENV?.toLowerCase() || "development";
    if (env === "production" || env === "staging") {
      throw new Error(
        `FATAL SECURITY VIOLATION: LocalStorageProvider is strictly prohibited in ${env} environment. Production must use Cloudflare R2 / S3.`
      );
    }

    this.baseDir = path.resolve(
      options?.baseDir ||
      process.env.STORAGE_LOCAL_DIR ||
      path.resolve(process.cwd(), "uploads", "website_media")
    );

    this.signingSecret =
      options?.signingSecret ||
      process.env.JWT_SECRET ||
      "schoolos-local-storage-dev-secret-key-32chars";

    this.ensureDirectory(this.baseDir);

    this.canonicalBase = path.resolve(this.baseDir);
    this.canonicalBaseWithSep = this.canonicalBase.endsWith(path.sep)
      ? this.canonicalBase
      : this.canonicalBase + path.sep;

    this.realBaseDir = fs.realpathSync.native
      ? fs.realpathSync.native(this.canonicalBase)
      : fs.realpathSync(this.canonicalBase);
    this.realBaseDirWithSep = this.realBaseDir.endsWith(path.sep)
      ? this.realBaseDir
      : this.realBaseDir + path.sep;

    this.logger.log(`LocalStorageProvider initialized with root: ${this.baseDir}`);
  }

  private ensureDirectory(dirPath: string): void {
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
    }
  }

  /**
   * Resolves storageKey to an absolute filesystem path and rigorously verifies containment:
   * 1. Rejects null bytes and empty keys.
   * 2. Canonical path containment with explicit path.sep boundary to prevent prefix-collision bypasses.
   * 3. Symlink escape check for existing file.
   * 4. When destination file does not yet exist, verifies the nearest existing parent directory
   *    and ensures that no symlinked parent directory escapes the canonical storage root.
   */
  public resolvePath(storageKey: string): string {
    if (!storageKey || typeof storageKey !== "string" || storageKey.includes("\0")) {
      throw new Error("Invalid storage key: key cannot be empty or contain null bytes.");
    }

    // Resolve key against base directory
    const resolvedPath = path.resolve(this.canonicalBase, storageKey);

    // 1. Boundary containment check with path-separator enforcement (prevents prefix collisions)
    if (
      !resolvedPath.startsWith(this.canonicalBaseWithSep) &&
      resolvedPath !== this.canonicalBase
    ) {
      throw new Error(`Invalid storage key: directory traversal detected for key "${storageKey}".`);
    }

    // 2. Symlink escape check if target file already exists
    if (fs.existsSync(resolvedPath)) {
      const realFilePath = fs.realpathSync.native
        ? fs.realpathSync.native(resolvedPath)
        : fs.realpathSync(resolvedPath);

      if (
        !realFilePath.startsWith(this.realBaseDirWithSep) &&
        realFilePath !== this.realBaseDir
      ) {
        throw new Error(`Security violation: symlink escape detected for key "${storageKey}".`);
      }
      return resolvedPath;
    }

    // 3. Nearest existing parent directory check when destination file does not yet exist
    let currentDir = path.dirname(resolvedPath);
    while (!fs.existsSync(currentDir)) {
      const parentDir = path.dirname(currentDir);
      if (parentDir === currentDir) {
        break; // reached root
      }
      currentDir = parentDir;
    }

    if (fs.existsSync(currentDir)) {
      const realParentDir = fs.realpathSync.native
        ? fs.realpathSync.native(currentDir)
        : fs.realpathSync(currentDir);

      if (
        !realParentDir.startsWith(this.realBaseDirWithSep) &&
        realParentDir !== this.realBaseDir
      ) {
        throw new Error(
          `Security violation: parent directory symlink escape detected for key "${storageKey}".`
        );
      }
    }

    return resolvedPath;
  }

  async generatePresignedUploadUrl(
    options: PresignedUploadOptions
  ): Promise<PresignedUploadResult> {
    const ttl = options.ttlSeconds || PRESIGNED_URL_TTL_SECONDS;
    const expiresAt = Math.floor(Date.now() / 1000) + ttl;

    const signaturePayload = `${options.storageKey}:${options.mimeType}:${options.fileSizeBytes}:${expiresAt}`;
    const token = crypto
      .createHmac("sha256", this.signingSecret)
      .update(signaturePayload)
      .digest("hex");

    // Pre-create the directory structure so file can be written cleanly
    const filePath = this.resolvePath(options.storageKey);
    this.ensureDirectory(path.dirname(filePath));

    const uploadUrl = `/api/v1/website/media/local-upload?key=${encodeURIComponent(
      options.storageKey
    )}&expires=${expiresAt}&mime=${encodeURIComponent(
      options.mimeType
    )}&size=${options.fileSizeBytes}&token=${token}`;

    return {
      uploadUrl,
      storageKey: options.storageKey,
      storageDriver: this.driver,
      expiresInSeconds: ttl,
      headers: {
        "content-type": options.mimeType,
        "x-schoolos-storage-driver": this.driver,
      },
    };
  }

  async headObject(storageKey: string): Promise<StorageObjectMetadata | null> {
    try {
      const filePath = this.resolvePath(storageKey);
      const stat = await fs.promises.stat(filePath);

      return {
        contentLength: stat.size,
        contentType: "application/octet-stream",
        lastModified: stat.mtime,
      };
    } catch (err: any) {
      if (err.code === "ENOENT") {
        return null;
      }
      throw err;
    }
  }

  async getByteRange(
    storageKey: string,
    start: number,
    end: number
  ): Promise<Buffer> {
    const filePath = this.resolvePath(storageKey);
    const fd = await fs.promises.open(filePath, "r");
    try {
      const length = end - start + 1;
      const buffer = Buffer.alloc(length);
      const { bytesRead } = await fd.read(buffer, 0, length, start);
      return buffer.subarray(0, bytesRead);
    } finally {
      await fd.close();
    }
  }

  async deleteObject(storageKey: string): Promise<void> {
    try {
      const filePath = this.resolvePath(storageKey);
      await fs.promises.unlink(filePath);
    } catch (err: any) {
      if (err.code !== "ENOENT") {
        throw err;
      }
    }
  }

  async generatePresignedDownloadUrl(
    storageKey: string,
    ttlSeconds = 60,
    downloadFilename?: string
  ): Promise<string> {
    const safeName = (downloadFilename || "document").replace(/["\r\n]/g, "_");
    const secret = process.env.JWT_SECRET || "local-dev-storage-secret";
    const payload = Buffer.from(
      JSON.stringify({
        key: storageKey,
        filename: safeName,
        exp: Date.now() + ttlSeconds * 1000,
      }),
      "utf8"
    ).toString("base64url");
    const sig = crypto.createHmac("sha256", secret).update(payload).digest("base64url");
    const baseUrl = (process.env.API_PUBLIC_URL || `http://localhost:${process.env.PORT || 3005}`).replace(/\/+$/, "");
    return `${baseUrl}/api/v1/public/admissions/local-download?token=${payload}.${sig}`;
  }

  getPublicUrl(storageKey: string): string {
    const apiBase = (process.env.API_PUBLIC_URL || "http://localhost:3005").replace(/\/$/, "");
    return `${apiBase}/api/v1/website/media/local-file?key=${encodeURIComponent(storageKey)}`;
  }

  /**
   * Verifies HMAC-SHA256 presigned upload parameters and writes binary buffer safely.
   */
  async verifyAndWriteSignedUpload(params: {
    storageKey: string;
    mimeType: string;
    fileSizeBytes: number;
    expiresAt: number;
    token: string;
    buffer: Buffer;
  }): Promise<void> {
    const { storageKey, mimeType, fileSizeBytes, expiresAt, token, buffer } = params;

    if (!storageKey || !mimeType || !token || !Number.isInteger(expiresAt) || !Number.isInteger(fileSizeBytes)) {
      throw new Error("Invalid signed upload parameters.");
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (expiresAt < nowSec) {
      throw new Error("Presigned upload URL has expired.");
    }

    if (!ALL_ALLOWED_MIMES.includes(mimeType as any)) {
      throw new Error(`Disallowed MIME type '${mimeType}'.`);
    }

    const maxBytes = mimeType.startsWith("image/") ? MAX_IMAGE_SIZE_BYTES : MAX_DOCUMENT_SIZE_BYTES;
    if (fileSizeBytes < 1 || fileSizeBytes > maxBytes) {
      throw new Error(`File size (${fileSizeBytes}) outside allowed limit.`);
    }

    const expectedPayload = `${storageKey}:${mimeType}:${fileSizeBytes}:${expiresAt}`;
    const expectedToken = crypto
      .createHmac("sha256", this.signingSecret)
      .update(expectedPayload)
      .digest("hex");

    const actualBuf = Buffer.from(token, "utf8");
    const expectedBuf = Buffer.from(expectedToken, "utf8");
    if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
      throw new Error("Invalid presigned upload signature.");
    }

    if (!buffer || buffer.length !== fileSizeBytes) {
      throw new Error(`Uploaded payload size (${buffer?.length ?? 0}) does not match signed size (${fileSizeBytes}).`);
    }

    const filePath = this.resolvePath(storageKey);
    this.ensureDirectory(path.dirname(filePath));
    await fs.promises.writeFile(filePath, buffer);
  }

  /**
   * Safely reads a stored local file for public serving.
   */
  async readPublicObject(storageKey: string): Promise<{ buffer: Buffer; mimeType: string }> {
    const filePath = this.resolvePath(storageKey);
    const buffer = await fs.promises.readFile(filePath);
    const ext = path.extname(filePath).toLowerCase();
    const mimeByExt: Record<string, string> = {
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".png": "image/png",
      ".webp": "image/webp",
      ".pdf": "application/pdf",
    };
    return {
      buffer,
      mimeType: mimeByExt[ext] || "application/octet-stream",
    };
  }
}
