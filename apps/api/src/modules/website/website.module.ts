/**
 * SchoolOS v2 — Website Builder Domain Module
 *
 * Configures storage provider abstraction, administrative controllers,
 * services, repositories, and audit loggers for the website vertical.
 */

import { Module } from "@nestjs/common";
import { IdentityModule } from "../identity/identity.module.js";
import { STORAGE_PROVIDER_TOKEN } from "./constants/website.constants.js";
import { createStorageProvider } from "./providers/storage.provider.factory.js";
import { R2StorageProvider } from "./providers/r2-storage.provider.js";
import { LocalStorageProvider } from "./providers/local-storage.provider.js";

// Stage 3B Repositories & Services
import { WebsiteRepository } from "./repositories/website.repository.js";
import { WebsiteAuthService } from "./services/website-auth.service.js";
import { WebsiteAuditService } from "./services/website-audit.service.js";
import { WebsiteSitesService } from "./services/website-sites.service.js";
import { WebsitePagesService } from "./services/website-pages.service.js";
import { WebsiteSectionsService } from "./services/website-sections.service.js";
import { WebsiteNavigationService } from "./services/website-navigation.service.js";
import { WebsiteMediaService } from "./services/website-media.service.js";

// Stage 3B & 3C Controllers
import { WebsiteAdminController } from "./controllers/website-admin.controller.js";
import { WebsitePagesController } from "./controllers/website-pages.controller.js";
import { WebsiteNavigationController } from "./controllers/website-navigation.controller.js";
import { WebsiteMediaController } from "./controllers/website-media.controller.js";
import { WebsiteLocalMediaController } from "./controllers/website-local-media.controller.js";

// Stage 3D Public Delivery & Cache Invalidation
import { WebsitePublicService } from "./services/website-public.service.js";
import { CacheInvalidationService } from "./services/cache-invalidation.service.js";
import { WebsitePublicController } from "./controllers/website-public.controller.js";

// Stage 3E Public Enquiries, Anti-Abuse & Admissions Conversion
import { WebsiteEnquiriesService } from "./services/website-enquiries.service.js";
import { WebsiteRateLimiterService } from "./services/website-rate-limiter.service.js";
import { WebsiteEnquiriesController } from "./controllers/website-enquiries.controller.js";

@Module({
  imports: [IdentityModule],
  controllers: [
    WebsiteAdminController,
    WebsitePagesController,
    WebsiteNavigationController,
    WebsiteLocalMediaController,
    WebsiteMediaController,
    WebsitePublicController,
    WebsiteEnquiriesController,
  ],
  providers: [
    {
      provide: STORAGE_PROVIDER_TOKEN,
      useFactory: () => createStorageProvider(),
    },
    {
      provide: LocalStorageProvider,
      useFactory: () => new LocalStorageProvider(),
    },
    {
      provide: R2StorageProvider,
      useFactory: () => new R2StorageProvider(),
    },
    WebsiteRepository,
    WebsiteAuthService,
    WebsiteAuditService,
    WebsiteSitesService,
    WebsitePagesService,
    WebsiteSectionsService,
    WebsiteNavigationService,
    WebsiteMediaService,
    WebsitePublicService,
    CacheInvalidationService,
    WebsiteEnquiriesService,
    WebsiteRateLimiterService,
  ],
  exports: [
    STORAGE_PROVIDER_TOKEN,
    R2StorageProvider,
    LocalStorageProvider,
    WebsiteRepository,
    WebsiteAuthService,
    WebsiteAuditService,
    WebsiteSitesService,
    WebsitePagesService,
    WebsiteSectionsService,
    WebsiteNavigationService,
    WebsiteMediaService,
    WebsitePublicService,
    CacheInvalidationService,
    WebsiteEnquiriesService,
    WebsiteRateLimiterService,
  ],
})
export class WebsiteModule {}
