/**
 * SchoolOS v2 — Website Media Service
 *
 * Implements the secure media library lifecycle, presigned upload generation,
 * server-side binary validation (actual HeadObject inspection + initial 16 byte signature check),
 * size enforcement, usability gating, authoritative asset referencing,
 * and referential deletion protection with row-level concurrency safety.
 */

import {
  Injectable,
  Inject,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from "@nestjs/common";
import { randomUUID } from "crypto";
import * as path from "path";
import { WebsiteMediaAsset } from "@schoolos/database";
import { WebsiteRepository } from "../repositories/website.repository.js";
import { WebsiteAuditService } from "./website-audit.service.js";
import { IStorageProvider } from "../interfaces/storage.provider.interface.js";
import {
  STORAGE_PROVIDER_TOKEN,
  MAX_IMAGE_SIZE_BYTES,
  MAX_DOCUMENT_SIZE_BYTES,
  ALL_ALLOWED_MIMES,
} from "../constants/website.constants.js";
import { StorageKeyBuilder } from "../utils/storage-key.builder.js";
import { MagicByteValidator } from "../utils/magic-byte.validator.js";
import {
  PresignMediaUploadDto,
  ConfirmMediaUploadDto,
  UpdateMediaAssetDto,
  ListMediaAssetsQueryDto,
} from "../dto/media.dto.js";

export interface MediaAssetWithUrl extends WebsiteMediaAsset {
  url: string;
}

@Injectable()
export class WebsiteMediaService {
  constructor(
    private readonly repo: WebsiteRepository,
    private readonly auditService: WebsiteAuditService,
    @Inject(STORAGE_PROVIDER_TOKEN)
    private readonly storageProvider: IStorageProvider
  ) {}

  /**
   * Generates a direct presigned upload URL for cloud storage (15-minute TTL).
   * Note: The asset remains unpersisted and unusable until upload is confirmed.
   */
  async presignUpload(
    tenantId: string,
    schoolId: string,
    siteId: string,
    dto: PresignMediaUploadDto,
    userId: string,
    reqMeta?: { ip?: string; userAgent?: string }
  ) {
    const site = await this.repo.findSiteById(tenantId, schoolId, siteId);
    if (!site) {
      throw new NotFoundException(`Website site with ID '${siteId}' not found.`);
    }

    if (!ALL_ALLOWED_MIMES.includes(dto.mimeType as any)) {
      throw new BadRequestException(
        `Invalid MIME type '${dto.mimeType}'. Whitelisted: JPEG, PNG, WebP, PDF. SVG is strictly forbidden.`
      );
    }

    // Size limit enforcement upfront
    if (dto.mimeType.startsWith("image/") && dto.fileSizeBytes > MAX_IMAGE_SIZE_BYTES) {
      throw new BadRequestException("Image file size exceeds maximum 5 MB limit.");
    }
    if (dto.fileSizeBytes > MAX_DOCUMENT_SIZE_BYTES) {
      throw new BadRequestException("Document file size exceeds maximum 15 MB limit.");
    }

    const assetId = randomUUID();
    const storageKey = StorageKeyBuilder.build(
      tenantId,
      schoolId,
      dto.originalFileName,
      assetId
    );

    const presigned = await this.storageProvider.generatePresignedUploadUrl({
      storageKey,
      mimeType: dto.mimeType,
      fileSizeBytes: dto.fileSizeBytes,
      ttlSeconds: 900, // 15 minutes
    });

    return {
      assetId,
      uploadUrl: presigned.uploadUrl,
      storageKey: presigned.storageKey,
      storageDriver: presigned.storageDriver,
      expiresInSeconds: presigned.expiresInSeconds,
      headers: presigned.headers,
    };
  }

  /**
   * Server-side verification and persistence of uploaded objects.
   * Performs actual HeadObject inspection, initial 16 byte-range magic-byte validation,
   * size enforcement, SVG rejection with immediate storage purge, and atomic audit logging.
   */
  async confirmUpload(
    tenantId: string,
    schoolId: string,
    siteId: string,
    dto: ConfirmMediaUploadDto,
    userId: string,
    reqMeta?: { ip?: string; userAgent?: string }
  ): Promise<MediaAssetWithUrl> {
    const site = await this.repo.findSiteById(tenantId, schoolId, siteId);
    if (!site) {
      throw new NotFoundException(`Website site with ID '${siteId}' not found.`);
    }

    // 1. Validate storage key ownership and containment
    const isOwner = StorageKeyBuilder.validateOwnership(
      dto.storageKey,
      tenantId,
      schoolId
    );
    if (!isOwner) {
      throw new ForbiddenException(
        "Storage key ownership violation: key does not belong to authorized tenant and school path."
      );
    }

    // 2. Check if already confirmed
    const existing = await this.repo.findMediaAssetByStorageKey(
      tenantId,
      schoolId,
      dto.storageKey
    );
    if (existing) {
      throw new ConflictException(
        "Media asset with this storage key has already been confirmed."
      );
    }

    // 3. Inspect object in storage (HeadObject)
    const head = await this.storageProvider.headObject(dto.storageKey);
    if (!head) {
      throw new NotFoundException(
        "Uploaded object not found in storage. Ensure direct upload succeeded before confirming."
      );
    }

    // 4. Verify size boundaries
    if (head.contentLength <= 0) {
      await this.storageProvider.deleteObject(dto.storageKey);
      throw new BadRequestException("Uploaded object is empty (0 bytes).");
    }

    if (head.contentLength > MAX_DOCUMENT_SIZE_BYTES) {
      await this.storageProvider.deleteObject(dto.storageKey);
      throw new BadRequestException("Uploaded object exceeds 15 MB limit.");
    }

    if (dto.mimeType.startsWith("image/") && head.contentLength > MAX_IMAGE_SIZE_BYTES) {
      await this.storageProvider.deleteObject(dto.storageKey);
      throw new BadRequestException("Uploaded image exceeds 5 MB limit.");
    }

    // 5. Read initial 16 bytes for magic-byte signature validation
    let first16Bytes: Buffer;
    try {
      first16Bytes = await this.storageProvider.getByteRange(dto.storageKey, 0, 15);
    } catch (err: any) {
      await this.storageProvider.deleteObject(dto.storageKey);
      throw new BadRequestException(
        `Failed to retrieve byte range for binary verification: ${err.message}`
      );
    }

    // 6. Magic-byte verification (Strictly rejects disguised executables and SVGs)
    const validation = MagicByteValidator.validate(
      first16Bytes,
      dto.mimeType,
      head.contentLength
    );
    if (!validation.valid) {
      // Purge mismatched or dangerous object immediately from storage
      await this.storageProvider.deleteObject(dto.storageKey);
      throw new BadRequestException(
        `Binary content signature validation failed: ${validation.error || "MIME mismatch"}. Storage object purged.`
      );
    }

    // 7. Persist asset registry record in transaction
    const extractedAssetId =
      StorageKeyBuilder.extractAssetId(dto.storageKey) || randomUUID();
    const storedFileName = path.basename(dto.storageKey);

    return this.repo.transaction(async (txRepo) => {
      const asset = await txRepo.createMediaAsset(tenantId, schoolId, siteId, {
        id: extractedAssetId,
        originalFileName: dto.originalFileName.trim(),
        storedFileName,
        storageKey: dto.storageKey,
        storageDriver: this.storageProvider.driver,
        mimeType: dto.mimeType,
        fileSizeBytes: head.contentLength,
        width: dto.width,
        height: dto.height,
        altText: dto.altText?.trim(),
        caption: dto.caption?.trim(),
      });

      await this.auditService.log(
        {
          tenantId,
          schoolId,
          siteId,
          actorUserId: userId,
          action: "MEDIA_CONFIRMED",
          resourceType: "MEDIA",
          resourceId: asset.id,
          newState: asset,
          ipAddress: reqMeta?.ip,
          userAgent: reqMeta?.userAgent,
        },
        txRepo.prismaClient
      );

      const publicUrl = await this.storageProvider.getPublicUrl(asset.storageKey);
      return {
        ...asset,
        url: publicUrl,
      };
    });
  }

  /**
   * Lists media assets for a site with resolved public URLs.
   */
  async listAssets(
    tenantId: string,
    schoolId: string,
    siteId: string,
    query: ListMediaAssetsQueryDto
  ): Promise<{ items: MediaAssetWithUrl[]; total: number; limit: number; offset: number }> {
    const { assets, total } = await this.repo.findMediaAssetsBySite(
      tenantId,
      schoolId,
      siteId,
      {
        mimeType: query.mimeType,
        search: query.search,
        limit: query.limit ?? 50,
        offset: query.offset ?? 0,
      }
    );

    const items: MediaAssetWithUrl[] = await Promise.all(
      assets.map(async (asset) => ({
        ...asset,
        url: await this.storageProvider.getPublicUrl(asset.storageKey),
      }))
    );

    return {
      items,
      total,
      limit: query.limit ?? 50,
      offset: query.offset ?? 0,
    };
  }

  /**
   * Retrieves a single media asset by ID with resolved public URL.
   */
  async getAssetById(
    tenantId: string,
    schoolId: string,
    assetId: string
  ): Promise<MediaAssetWithUrl> {
    const asset = await this.repo.findMediaAssetById(tenantId, schoolId, assetId);
    if (!asset) {
      throw new NotFoundException(`Media asset with ID '${assetId}' not found.`);
    }

    const publicUrl = await this.storageProvider.getPublicUrl(asset.storageKey);
    return {
      ...asset,
      url: publicUrl,
    };
  }

  /**
   * Updates metadata for an existing media asset (altText, caption).
   */
  async updateAsset(
    tenantId: string,
    schoolId: string,
    assetId: string,
    dto: UpdateMediaAssetDto,
    userId: string,
    reqMeta?: { ip?: string; userAgent?: string }
  ): Promise<MediaAssetWithUrl> {
    const existing = await this.getAssetById(tenantId, schoolId, assetId);

    return this.repo.transaction(async (txRepo) => {
      const updated = await txRepo.updateMediaAsset(tenantId, schoolId, assetId, {
        altText: dto.altText !== undefined ? dto.altText.trim() : undefined,
        caption: dto.caption !== undefined ? dto.caption.trim() : undefined,
      });

      await this.auditService.log(
        {
          tenantId,
          schoolId,
          siteId: existing.siteId,
          actorUserId: userId,
          action: "MEDIA_UPDATED",
          resourceType: "MEDIA",
          resourceId: assetId,
          previousState: existing,
          newState: updated,
          ipAddress: reqMeta?.ip,
          userAgent: reqMeta?.userAgent,
        },
        txRepo.prismaClient
      );

      return {
        ...updated,
        url: existing.url,
      };
    });
  }

  /**
   * Deletes a media asset with referential safety and concurrency row locking.
   * Acquires FOR UPDATE lock on the media asset, evaluates active section references,
   * and aborts with HTTP 409 Conflict if actively referenced by any section.
   */
  async deleteAsset(
    tenantId: string,
    schoolId: string,
    assetId: string,
    userId: string,
    reqMeta?: { ip?: string; userAgent?: string }
  ): Promise<void> {
    const existing = await this.repo.findMediaAssetById(tenantId, schoolId, assetId);
    if (!existing) {
      throw new NotFoundException(`Media asset with ID '${assetId}' not found.`);
    }

    return this.repo.transaction(async (txRepo) => {
      // 1. Acquire exclusive row lock FOR UPDATE on target media asset
      await txRepo.lockMediaAssetForUpdate(tenantId, schoolId, assetId);

      // 2. Query website sections for active references
      const referencingSections = await txRepo.findSectionsReferencingAsset(
        tenantId,
        schoolId,
        assetId
      );

      if (referencingSections && referencingSections.length > 0) {
        throw new ConflictException(
          `Cannot delete media asset: it is actively referenced by ${referencingSections.length} website section(s). Remove the reference from sections before deleting.`
        );
      }

      // 3. Delete from database
      await txRepo.deleteMediaAsset(tenantId, schoolId, assetId);

      // 4. Delete physical file from storage
      try {
        await this.storageProvider.deleteObject(existing.storageKey);
      } catch (err) {
        // Storage deletion warning: logged but not blocking if already purged
      }

      // 5. Append immutable audit log
      await this.auditService.log(
        {
          tenantId,
          schoolId,
          siteId: existing.siteId,
          actorUserId: userId,
          action: "MEDIA_DELETED",
          resourceType: "MEDIA",
          resourceId: assetId,
          previousState: existing,
          ipAddress: reqMeta?.ip,
          userAgent: reqMeta?.userAgent,
        },
        txRepo.prismaClient
      );
    });
  }

  /**
   * Resolves public URL for a given storageKey using the injected storage driver.
   */
  async resolveMediaUrl(storageKey: string): Promise<string> {
    return this.storageProvider.getPublicUrl(storageKey);
  }
}
