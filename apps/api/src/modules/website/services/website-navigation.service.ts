/**
 * SchoolOS v2 — Website Navigation Service
 *
 * Implements navigation menu item creation, hierarchical tree generation,
 * display reordering, and recursive circular reference detection.
 */

import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Optional,
} from "@nestjs/common";
import { WebsiteNavigationItem } from "@schoolos/database";
import { WebsiteRepository } from "../repositories/website.repository.js";
import { WebsiteAuditService } from "./website-audit.service.js";
import { CacheInvalidationService } from "./cache-invalidation.service.js";
import {
  CreateNavigationItemDto,
  UpdateNavigationItemDto,
  ReorderNavigationDto,
} from "../dto/navigation.dto.js";

export interface NavTreeNode extends WebsiteNavigationItem {
  children: NavTreeNode[];
}

@Injectable()
export class WebsiteNavigationService {
  constructor(
    private readonly repo: WebsiteRepository,
    private readonly auditService: WebsiteAuditService,
    @Optional() private readonly cacheInvalidationService?: CacheInvalidationService
  ) {}

  /**
   * Retrieves all navigation items for a site, assembled into a hierarchical tree.
   */
  async getMenu(
    tenantId: string,
    schoolId: string,
    siteId: string,
    location?: string
  ): Promise<NavTreeNode[]> {
    const rawItems = await this.repo.findNavigationItemsBySite(
      tenantId,
      schoolId,
      siteId,
      location
    );

    // Build hierarchical tree
    const itemMap = new Map<string, NavTreeNode>();
    const roots: NavTreeNode[] = [];

    // First pass: initialize node map
    for (const item of rawItems) {
      itemMap.set(item.id, {
        ...item,
        children: [],
      });
    }

    // Second pass: attach children to parents
    for (const item of rawItems) {
      const node = itemMap.get(item.id)!;
      if (item.parentItemId && itemMap.has(item.parentItemId)) {
        itemMap.get(item.parentItemId)!.children.push(node);
      } else {
        roots.push(node);
      }
    }

    // Sort roots and child arrays by displayOrder
    roots.sort((a, b) => a.displayOrder - b.displayOrder);
    for (const node of itemMap.values()) {
      node.children.sort((a, b) => a.displayOrder - b.displayOrder);
    }

    return roots;
  }

  /**
   * Retrieves a single navigation item.
   */
  async getItemById(
    tenantId: string,
    schoolId: string,
    itemId: string
  ): Promise<WebsiteNavigationItem> {
    const item = await this.repo.findNavigationItemById(tenantId, schoolId, itemId);
    if (!item) {
      throw new NotFoundException(`Navigation item with ID '${itemId}' not found.`);
    }
    return item;
  }

  /**
   * Creates a new navigation item.
   */
  async createItem(
    tenantId: string,
    schoolId: string,
    siteId: string,
    dto: CreateNavigationItemDto,
    userId: string,
    reqMeta?: { ip?: string; userAgent?: string }
  ): Promise<WebsiteNavigationItem> {
    const item = await this.repo.transaction(async (txRepo) => {
      // If parentItemId is provided, lock parent site to serialize structural mutations
      if (dto.parentItemId) {
        await txRepo.lockSiteForUpdate(tenantId, schoolId, siteId);
        const parent = await txRepo.findNavigationItemById(
          tenantId,
          schoolId,
          dto.parentItemId
        );
        if (!parent || parent.siteId !== siteId) {
          throw new NotFoundException(
            `Parent navigation item with ID '${dto.parentItemId}' not found in this site.`
          );
        }
      }

      const item = await txRepo.createNavigationItem(tenantId, schoolId, siteId, {
        label: dto.label.trim(),
        url: dto.url.trim(),
        target: dto.target || "_self",
        location: dto.location,
        displayOrder: dto.displayOrder ?? 0,
        parentItemId: dto.parentItemId || null,
      });

      await this.auditService.log(
        {
          tenantId,
          schoolId,
          siteId,
          actorUserId: userId,
          action: "NAVIGATION_CREATED",
          resourceType: "NAVIGATION",
          resourceId: item.id,
          newState: item,
          ipAddress: reqMeta?.ip,
          userAgent: reqMeta?.userAgent,
        },
        txRepo.prismaClient
      );

      return item;
    });

    if (this.cacheInvalidationService) {
      const site = await this.repo.findSiteById(tenantId, schoolId, siteId);
      if (site && site.subdomain) {
        await this.cacheInvalidationService.invalidateSite(
          siteId,
          site.subdomain,
          "NAVIGATION_CREATED"
        );
      }
    }

    return item;
  }

  /**
   * Updates an existing navigation item.
   * Performs recursive cycle detection if parentItemId is altered,
   * acquiring an exclusive row-level lock on the parent site to prevent concurrent race conditions.
   */
  async updateItem(
    tenantId: string,
    schoolId: string,
    itemId: string,
    dto: UpdateNavigationItemDto,
    userId: string,
    reqMeta?: { ip?: string; userAgent?: string }
  ): Promise<WebsiteNavigationItem> {
    const existing = await this.getItemById(tenantId, schoolId, itemId);

    const updated = await this.repo.transaction(async (txRepo) => {
      // Recursive cycle check if parent is being modified
      if (dto.parentItemId !== undefined && dto.parentItemId !== null) {
        // 1. Acquire exclusive row-level lock on parent site to serialize concurrent navigation modifications
        await txRepo.lockSiteForUpdate(tenantId, schoolId, existing.siteId);

        if (dto.parentItemId === itemId) {
          throw new BadRequestException("An item cannot be its own parent.");
        }

        // 2. Check existence and site ownership of new parent under locked site state
        const newParent = await txRepo.findNavigationItemById(
          tenantId,
          schoolId,
          dto.parentItemId
        );
        if (!newParent || newParent.siteId !== existing.siteId) {
          throw new NotFoundException(
            `Parent navigation item with ID '${dto.parentItemId}' not found in this site.`
          );
        }

        // 3. Walk up the ancestor tree of newParent under the locked site state
        const allItems = await txRepo.findNavigationItemsBySite(
          tenantId,
          schoolId,
          existing.siteId
        );
        const parentMap = new Map<string, string | null>();
        for (const it of allItems) {
          parentMap.set(it.id, it.parentItemId);
        }

        let currentAncestor: string | null = dto.parentItemId;
        const visited = new Set<string>();

        while (currentAncestor) {
          if (currentAncestor === itemId) {
            throw new BadRequestException(
              "Circular reference detected: an item cannot be placed inside one of its own descendants."
            );
          }
          if (visited.has(currentAncestor)) {
            break; // Avoid infinite loop on existing corruption
          }
          visited.add(currentAncestor);
          currentAncestor = parentMap.get(currentAncestor) || null;
        }
      }

      const updated = await txRepo.updateNavigationItem(tenantId, schoolId, itemId, {
        label: dto.label?.trim(),
        url: dto.url?.trim(),
        target: dto.target,
        location: dto.location,
        displayOrder: dto.displayOrder,
        parentItemId: dto.parentItemId,
      });

      await this.auditService.log(
        {
          tenantId,
          schoolId,
          siteId: existing.siteId,
          actorUserId: userId,
          action: "NAVIGATION_UPDATED",
          resourceType: "NAVIGATION",
          resourceId: itemId,
          previousState: existing,
          newState: updated,
          ipAddress: reqMeta?.ip,
          userAgent: reqMeta?.userAgent,
        },
        txRepo.prismaClient
      );

      return updated;
    });

    if (this.cacheInvalidationService) {
      const site = await this.repo.findSiteById(tenantId, schoolId, existing.siteId);
      if (site && site.subdomain) {
        await this.cacheInvalidationService.invalidateSite(
          existing.siteId,
          site.subdomain,
          "NAVIGATION_UPDATED"
        );
      }
    }

    return updated;
  }

  /**
   * Deletes a navigation item.
   * Permitted under Tier 3 rules (composable configuration items).
   */
  async deleteItem(
    tenantId: string,
    schoolId: string,
    itemId: string,
    userId: string,
    reqMeta?: { ip?: string; userAgent?: string }
  ): Promise<void> {
    const existing = await this.getItemById(tenantId, schoolId, itemId);

    await this.repo.transaction(async (txRepo) => {
      await txRepo.deleteNavigationItem(tenantId, schoolId, itemId);

      await this.auditService.log(
        {
          tenantId,
          schoolId,
          siteId: existing.siteId,
          actorUserId: userId,
          action: "NAVIGATION_DELETED",
          resourceType: "NAVIGATION",
          resourceId: itemId,
          previousState: existing,
          ipAddress: reqMeta?.ip,
          userAgent: reqMeta?.userAgent,
        },
        txRepo.prismaClient
      );
    });

    if (this.cacheInvalidationService) {
      const site = await this.repo.findSiteById(tenantId, schoolId, existing.siteId);
      if (site && site.subdomain) {
        await this.cacheInvalidationService.invalidateSite(
          existing.siteId,
          site.subdomain,
          "NAVIGATION_DELETED"
        );
      }
    }
  }

  /**
   * Reorders navigation items.
   */
  async reorderItems(
    tenantId: string,
    schoolId: string,
    siteId: string,
    dto: ReorderNavigationDto,
    userId: string,
    reqMeta?: { ip?: string; userAgent?: string }
  ): Promise<void> {
    await this.repo.transaction(async (txRepo) => {
      await txRepo.reorderNavigationItems(tenantId, schoolId, siteId, dto.itemOrders);

      await this.auditService.log(
        {
          tenantId,
          schoolId,
          siteId,
          actorUserId: userId,
          action: "NAVIGATION_REORDERED",
          resourceType: "NAVIGATION",
          resourceId: siteId,
          newState: dto.itemOrders,
          ipAddress: reqMeta?.ip,
          userAgent: reqMeta?.userAgent,
        },
        txRepo.prismaClient
      );
    });

    if (this.cacheInvalidationService) {
      const site = await this.repo.findSiteById(tenantId, schoolId, siteId);
      if (site && site.subdomain) {
        await this.cacheInvalidationService.invalidateSite(
          siteId,
          site.subdomain,
          "NAVIGATION_REORDERED"
        );
      }
    }
  }
}
