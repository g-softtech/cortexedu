/**
 * SchoolOS v2 — Storage Provider Interface Abstraction
 *
 * Provider-independent contract decoupling Website Builder from cloud storage backends.
 */

export interface PresignedUploadOptions {
  storageKey: string;
  mimeType: string;
  fileSizeBytes: number;
  ttlSeconds?: number;
}

export interface PresignedUploadResult {
  uploadUrl: string;
  storageKey: string;
  storageDriver: string;
  expiresInSeconds: number;
  headers?: Record<string, string>;
}

export interface StorageObjectMetadata {
  contentLength: number;
  contentType: string;
  eTag?: string;
  lastModified?: Date;
}

export interface IStorageProvider {
  readonly driver: string;

  /**
   * Generates a signed direct upload URL with strict expiration.
   */
  generatePresignedUploadUrl(
    options: PresignedUploadOptions
  ): Promise<PresignedUploadResult>;

  /**
   * Retrieves object metadata without downloading full contents.
   */
  headObject(storageKey: string): Promise<StorageObjectMetadata | null>;

  /**
   * Reads a slice of bytes (e.g. initial 16 bytes for magic-byte validation).
   */
  getByteRange(
    storageKey: string,
    start: number,
    end: number
  ): Promise<Buffer>;

  /**
   * Deletes an object from storage.
   */
  deleteObject(storageKey: string): Promise<void>;

  /**
   * Resolves the public CDN/access URL for an asset key.
   */
  getPublicUrl(storageKey: string): string;
}
