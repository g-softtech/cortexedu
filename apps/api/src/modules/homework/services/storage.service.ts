import {
  Injectable,
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  Logger,
  Optional,
} from "@nestjs/common";
import * as fs from "fs";
import * as path from "path";
import * as crypto from "crypto";
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";

export interface FileValidationResult {
  valid: boolean;
  detectedMime: string;
  error?: string;
}

export interface StoredFileMetadata {
  storageKey: string;
  fileName: string;
  originalFileName: string;
  fileSize: number;
  mimeType: string;
  fileUrl: string;
}

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly storageRoot: string;
  private readonly useR2: boolean;
  private readonly bucketName: string;
  private readonly s3Client: S3Client | null;

  constructor(@Optional() s3ClientOverride?: S3Client) {
    const env = (process.env.NODE_ENV || "development").toLowerCase();
    this.useR2 =
      env === "production" ||
      env === "staging" ||
      process.env.VERCEL === "1" ||
      Boolean(s3ClientOverride);

    this.storageRoot =
      process.env.STORAGE_LOCAL_DIR ||
      path.resolve(process.cwd(), "uploads", "homework_secure_storage");

    if (this.useR2) {
      const accountId = (process.env.R2_ACCOUNT_ID || "").trim();
      const accessKeyId = (process.env.R2_ACCESS_KEY_ID || "").trim();
      const secretAccessKey = (process.env.R2_SECRET_ACCESS_KEY || "").trim();
      this.bucketName = (process.env.R2_BUCKET_NAME || "").trim();

      if (!s3ClientOverride && (!accountId || !accessKeyId || !secretAccessKey || !this.bucketName)) {
        throw new Error(
          "FATAL STARTUP ERROR: Cloudflare R2 configuration incomplete for Homework StorageService."
        );
      }

      this.s3Client =
        s3ClientOverride ||
        new S3Client({
          region: "auto",
          endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
          credentials: { accessKeyId, secretAccessKey },
          forcePathStyle: true,
        });
      this.logger.log(`Homework StorageService initialized in private R2 mode (bucket: ${this.bucketName || "mock"})`);
    } else {
      this.bucketName = "";
      this.s3Client = null;
      this.ensureDirectory(this.storageRoot);
    }
  }

  private ensureDirectory(dirPath: string) {
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
    }
  }

  /**
   * Validate binary buffer using magic byte file signatures and whitelisted extensions.
   * Prevents disguised executable scripts or forged MIME headers.
   */
  validateFileSignature(
    buffer: Buffer,
    declaredMime: string,
    originalFileName: string,
    maxSizeBytes: number = 15 * 1024 * 1024
  ): FileValidationResult {
    if (!buffer || buffer.length === 0) {
      return { valid: false, detectedMime: "", error: "File content is empty." };
    }

    if (buffer.length > maxSizeBytes) {
      return {
        valid: false,
        detectedMime: "",
        error: `File size (${buffer.length} bytes) exceeds maximum limit (${maxSizeBytes} bytes).`,
      };
    }

    const ext = path.extname(originalFileName).toLowerCase();
    const allowedExtensions = [
      ".pdf",
      ".jpg",
      ".jpeg",
      ".png",
      ".webp",
      ".doc",
      ".docx",
      ".xls",
      ".xlsx",
      ".txt",
    ];

    if (!allowedExtensions.includes(ext)) {
      return {
        valid: false,
        detectedMime: "",
        error: `File extension '${ext}' is not permitted. Allowed: ${allowedExtensions.join(", ")}`,
      };
    }

    // 1. PDF Signature: %PDF- (0x25 0x50 0x44 0x46)
    if (
      buffer.length >= 4 &&
      buffer[0] === 0x25 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x44 &&
      buffer[3] === 0x46
    ) {
      return { valid: true, detectedMime: "application/pdf" };
    }

    // 2. PNG Signature: \x89PNG\r\n\x1a\n (0x89 0x50 0x4E 0x47 0x0D 0x0A 0x1A 0x0A)
    if (
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4E &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    ) {
      return { valid: true, detectedMime: "image/png" };
    }

    // 3. JPEG Signature: \xFF\xD8\xFF
    if (
      buffer.length >= 3 &&
      buffer[0] === 0xff &&
      buffer[1] === 0xd8 &&
      buffer[2] === 0xff
    ) {
      return { valid: true, detectedMime: "image/jpeg" };
    }

    // 4. WebP Signature: RIFF....WEBP (0x52 0x49 0x46 0x46 ... 0x57 0x45 0x42 0x50)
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
      return { valid: true, detectedMime: "image/webp" };
    }

    // 5. ZIP-based Office Documents (DOCX, XLSX): PK\x03\x04
    if (
      buffer.length >= 4 &&
      buffer[0] === 0x50 &&
      buffer[1] === 0x4b &&
      buffer[2] === 0x03 &&
      buffer[3] === 0x04
    ) {
      if (ext === ".docx") {
        return {
          valid: true,
          detectedMime:
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        };
      }
      if (ext === ".xlsx") {
        return {
          valid: true,
          detectedMime:
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        };
      }
      return { valid: true, detectedMime: declaredMime };
    }

    // 6. OLE Compound Document (Legacy DOC, XLS): 0xD0 0xCF 0x11 0xE0 0xA1 0xB1 0x1A 0xE1
    if (
      buffer.length >= 8 &&
      buffer[0] === 0xd0 &&
      buffer[1] === 0xcf &&
      buffer[2] === 0x11 &&
      buffer[3] === 0xe0 &&
      buffer[4] === 0xa1 &&
      buffer[5] === 0xb1 &&
      buffer[6] === 0x1a &&
      buffer[7] === 0xe1
    ) {
      if (ext === ".doc") return { valid: true, detectedMime: "application/msword" };
      if (ext === ".xls") return { valid: true, detectedMime: "application/vnd.ms-excel" };
      return { valid: true, detectedMime: declaredMime };
    }

    // 7. Plain Text (.txt): ASCII/UTF-8 content validation without null bytes
    if (ext === ".txt") {
      const checkLen = Math.min(buffer.length, 1024);
      for (let i = 0; i < checkLen; i++) {
        const b = buffer[i];
        if (b === 0x00 || (b < 0x08 && b !== 0x09) || (b > 0x0d && b < 0x1f && b !== 0x1b)) {
          return {
            valid: false,
            detectedMime: "",
            error: "Plain text file contains illegal binary control characters.",
          };
        }
      }
      return { valid: true, detectedMime: "text/plain" };
    }

    return {
      valid: false,
      detectedMime: "",
      error: `File signature mismatch: Content does not match extension '${ext}' or declared type '${declaredMime}'.`,
    };
  }

  /**
   * Sanitize filename to prevent directory traversal or control characters.
   */
  sanitizeFileName(fileName: string): string {
    const base = path.basename(fileName);
    let sanitized = base.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/^\.+/, "");
    if (!sanitized || sanitized.trim() === "" || sanitized === "_") {
      sanitized = "attachment.bin";
    }
    return sanitized;
  }

  /**
   * Validates and normalizes storage key preventing traversal or symlink escape.
   */
  public validateStoragePath(storageKey: string): string {
    if (!storageKey || typeof storageKey !== "string") {
      throw new ForbiddenException("Invalid storage key format.");
    }

    if (storageKey.includes("..") || path.isAbsolute(storageKey)) {
      throw new ForbiddenException("Access denied: Path traversal attempted.");
    }

    const normalizedKey = path.normalize(storageKey);
    const absolutePath = path.resolve(this.storageRoot, normalizedKey);

    const resolvedRoot = path.resolve(this.storageRoot);
    const rootPrefix = resolvedRoot.endsWith(path.sep) ? resolvedRoot : resolvedRoot + path.sep;

    if (!absolutePath.startsWith(rootPrefix) && absolutePath !== resolvedRoot) {
      throw new ForbiddenException("Access denied: Path traversal attempted.");
    }

    return absolutePath;
  }

  /**
   * Save binary buffer into private server-controlled storage.
   * Generates private server storageKey and returns metadata.
   */
  async saveBinaryFile(params: {
    tenantId: string;
    schoolId: string;
    contextType: string;
    originalFileName: string;
    declaredMimeType: string;
    buffer: Buffer;
  }): Promise<StoredFileMetadata> {
    const { tenantId, schoolId, contextType, originalFileName, declaredMimeType, buffer } =
      params;

    // Validate magic bytes
    const validation = this.validateFileSignature(buffer, declaredMimeType, originalFileName);
    if (!validation.valid) {
      throw new BadRequestException(validation.error);
    }

    const cleanName = this.sanitizeFileName(originalFileName);
    const uniquePrefix = crypto.randomUUID();
    const safeStorageFileName = `${uniquePrefix}_${cleanName}`;

    const storageKey = path.posix.join(
      "tenants",
      tenantId,
      "schools",
      schoolId,
      contextType.toLowerCase(),
      safeStorageFileName
    );

    if (this.useR2 && this.s3Client) {
      await this.s3Client.send(
        new PutObjectCommand({
          Bucket: this.bucketName,
          Key: storageKey,
          Body: buffer,
          ContentType: validation.detectedMime,
        })
      );
    } else {
      // Tenant and school isolated storage directory
      const relativeDir = path.join("tenants", tenantId, "schools", schoolId, contextType.toLowerCase());
      const absoluteDir = path.resolve(this.storageRoot, relativeDir);

      const resolvedRoot = path.resolve(this.storageRoot);
      const rootPrefix = resolvedRoot.endsWith(path.sep) ? resolvedRoot : resolvedRoot + path.sep;
      if (!absoluteDir.startsWith(rootPrefix) && absoluteDir !== resolvedRoot) {
        throw new ForbiddenException("Invalid storage path: Path traversal detected.");
      }

      this.ensureDirectory(absoluteDir);

      const absoluteFilePath = path.resolve(absoluteDir, safeStorageFileName);
      fs.writeFileSync(absoluteFilePath, buffer);
    }

    return {
      storageKey,
      fileName: cleanName,
      originalFileName,
      fileSize: buffer.length,
      mimeType: validation.detectedMime,
      fileUrl: `/api/v1/homework/attachments/download?key=${encodeURIComponent(storageKey)}`,
    };
  }

  /**
   * Retrieve file buffer safely by storageKey with path traversal and symlink protection.
   */
  async getBinaryFile(storageKey: string): Promise<{ buffer: Buffer; exists: boolean }> {
    if (!storageKey || storageKey.includes("..") || storageKey.startsWith("/")) {
      throw new ForbiddenException("Invalid storage key: Path traversal detected.");
    }

    if (this.useR2 && this.s3Client) {
      try {
        const res = await this.s3Client.send(
          new GetObjectCommand({
            Bucket: this.bucketName,
            Key: storageKey,
          })
        );
        if (!res.Body) {
          return { buffer: Buffer.alloc(0), exists: false };
        }
        const bytes = await res.Body.transformToByteArray();
        return { buffer: Buffer.from(bytes), exists: true };
      } catch (err: any) {
        if (
          err?.name === "NoSuchKey" ||
          err?.name === "NotFound" ||
          err?.$metadata?.httpStatusCode === 404
        ) {
          return { buffer: Buffer.alloc(0), exists: false };
        }
        throw err;
      }
    }

    const absolutePath = this.validateStoragePath(storageKey);

    if (!fs.existsSync(absolutePath)) {
      return { buffer: Buffer.alloc(0), exists: false };
    }

    // Symbolic link check: verify realpath does not escape storageRoot
    const realPath = fs.realpathSync(absolutePath);
    const realRoot = fs.realpathSync(path.resolve(this.storageRoot));
    const realRootPrefix = realRoot.endsWith(path.sep) ? realRoot : realRoot + path.sep;
    if (!realPath.startsWith(realRootPrefix) && realPath !== realRoot) {
      throw new ForbiddenException("Invalid storage key: Symlink traversal attempt.");
    }

    const buffer = fs.readFileSync(absolutePath);
    return { buffer, exists: true };
  }

  /**
   * Safely delete file from storage with path traversal and symlink protection.
   */
  async deleteBinaryFile(storageKey: string): Promise<boolean> {
    if (!storageKey || storageKey.includes("..") || storageKey.startsWith("/")) {
      return false;
    }

    if (this.useR2 && this.s3Client) {
      try {
        await this.s3Client.send(
          new DeleteObjectCommand({
            Bucket: this.bucketName,
            Key: storageKey,
          })
        );
        return true;
      } catch (err: any) {
        this.logger.warn(`Failed to delete R2 storage file ${storageKey}: ${err.message}`);
        return false;
      }
    }

    try {
      const absolutePath = this.validateStoragePath(storageKey);

      if (fs.existsSync(absolutePath)) {
        const realPath = fs.realpathSync(absolutePath);
        const realRoot = fs.realpathSync(path.resolve(this.storageRoot));
        const realRootPrefix = realRoot.endsWith(path.sep) ? realRoot : realRoot + path.sep;
        if (!realPath.startsWith(realRootPrefix) && realPath !== realRoot) {
          return false;
        }
        fs.unlinkSync(absolutePath);
        return true;
      }
    } catch (err: any) {
      this.logger.warn(`Failed to delete storage file ${storageKey}: ${err.message}`);
    }
    return false;
  }

  /**
   * Scan storage directory and safely clean up unreferenced/orphaned files on disk.
   */
  async cleanupOrphanedFiles(knownStorageKeys: Set<string>): Promise<{ scanned: number; removed: number }> {
    let scanned = 0;
    let removed = 0;

    const walk = (dir: string) => {
      if (!fs.existsSync(dir)) return;
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(fullPath);
        } else if (entry.isFile()) {
          scanned++;
          const relativeKey = path.posix.join(...path.relative(this.storageRoot, fullPath).split(path.sep));
          if (!knownStorageKeys.has(relativeKey)) {
            try {
              fs.unlinkSync(fullPath);
              removed++;
            } catch (err: any) {
              this.logger.warn(`Failed to remove orphaned file ${fullPath}: ${err.message}`);
            }
          }
        }
      }
    };

    walk(this.storageRoot);
    return { scanned, removed };
  }
}
