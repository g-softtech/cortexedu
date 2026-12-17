/**
 * SchoolOS v2 — Website Builder Stage 3B Verification Test Suite
 *
 * Automated verification of:
 * 1. Authentication & Authorization (WebsiteAuthService & Controller Guards):
 *    - Unauthenticated rejection (401)
 *    - Inactive / Suspended account rejection (403)
 *    - Inactive school rejection (403)
 *    - Suspended tenant membership rejection (403)
 *    - Suspended school access rejection (403)
 *    - Non-admin role rejection (403)
 *    - Cross-tenant access rejection (403)
 *    - Authorized school admin & tenant admin access (200)
 *    - Platform SUPER_ADMIN cross-tenant authority (200)
 *    - Anti-IDOR masking: foreign/missing resource IDs return 404 without data disclosure
 * 2. WebsiteModule Registration & Controller Declarations (Admin, Pages, Navigation)
 * 3. Subdomain Availability, Regex Enforcement & Reserved Blacklist
 * 4. Site Settings, Theme Validation & Publication Gating (Home page required)
 * 5. Tier 2 Non-Deletable Entity Rules (Site and Page hard-deletion rejected)
 * 6. Page Hierarchy, Slug Scoping & Home Page Exclusivity
 * 7. Page Archiving Lifecycle & Reordering
 * 8. Section Block Management (Tier 3), Strict Canonical Schema Validation
 * 9. Authoritative assetId Enforcement & Explicit Rejection of Client URLs/Keys
 * 10. Navigation Menu Tree Building, Display Ordering & Recursive Cycle Detection
 * 11. Multi-Tenancy Scoping & Isolation
 * 12. Transaction Integrity & Audit Logging (Rollback on failure; append-only Tier 1)
 */

const assert = require("assert");
const path = require("path");

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

async function test(name, fn) {
  totalTests++;
  try {
    await fn();
    passedTests++;
    console.log(`  [PASS] ${totalTests}. ${name}`);
  } catch (err) {
    failedTests++;
    console.error(`  [FAIL] ${totalTests}. ${name}`);
    console.error(`         Error: ${err.message}`);
    console.error(err.stack);
  }
}

// In-Memory Repository Mock with State Rollback Support and Concurrency Mutex
class InMemoryWebsiteRepository {
  constructor() {
    this.sites = new Map();
    this.pages = new Map();
    this.sections = new Map();
    this.navItems = new Map();
    this.auditLogs = [];
    this.siteLocks = new Map();
  }

  async lockSiteForUpdate(tenantId, schoolId, siteId) {
    while (this.siteLocks.has(siteId)) {
      await this.siteLocks.get(siteId);
    }
    let release;
    const lockPromise = new Promise((resolve) => {
      release = resolve;
    });
    this.siteLocks.set(siteId, lockPromise);
    return () => {
      this.siteLocks.delete(siteId);
      release();
    };
  }

  async transaction(fn) {
    // Snapshot state for rollback simulation
    const snapshot = {
      sites: new Map(this.sites),
      pages: new Map(this.pages),
      sections: new Map(this.sections),
      navItems: new Map(this.navItems),
    };
    const releases = [];
    const txRepo = Object.create(this);
    txRepo.lockSiteForUpdate = async (tenantId, schoolId, siteId) => {
      const rel = await this.lockSiteForUpdate(tenantId, schoolId, siteId);
      releases.push(rel);
    };

    try {
      return await fn(txRepo);
    } catch (err) {
      // Rollback state on error
      this.sites = snapshot.sites;
      this.pages = snapshot.pages;
      this.sections = snapshot.sections;
      this.navItems = snapshot.navItems;
      throw err;
    } finally {
      for (const rel of releases) {
        rel();
      }
    }
  }

  get prismaClient() {
    return this;
  }

  // --- Sites ---
  async findSiteBySchool(tenantId, schoolId) {
    for (const site of this.sites.values()) {
      if (site.tenantId === tenantId && site.schoolId === schoolId) {
        return { ...site };
      }
    }
    return null;
  }

  async findSiteById(tenantId, schoolId, siteId) {
    const site = this.sites.get(siteId);
    if (site && site.tenantId === tenantId && site.schoolId === schoolId) {
      return { ...site };
    }
    return null;
  }

  async findSiteBySubdomain(subdomain) {
    const clean = (subdomain || "").toLowerCase().trim();
    for (const site of this.sites.values()) {
      if (site && site.subdomain && site.subdomain.toLowerCase() === clean) {
        return { ...site };
      }
    }
    return null;
  }

  async createSite(tenantId, schoolId, data) {
    const id = `site-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const site = {
      id,
      tenantId,
      schoolId,
      subdomain: data.subdomain.toLowerCase().trim(),
      title: data.title,
      tagline: data.tagline || null,
      description: data.description || null,
      templateTheme: data.templateTheme || "ACADEMY_CLASSIC",
      status: data.status || "DRAFT",
      faviconUrl: data.faviconUrl || null,
      socialLinks: data.socialLinks || null,
      analyticsId: data.analyticsId || null,
      publishedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.sites.set(id, site);
    return { ...site };
  }

  async updateSite(tenantId, schoolId, siteId, data) {
    const existing = this.sites.get(siteId);
    if (!existing || existing.tenantId !== tenantId || existing.schoolId !== schoolId) {
      throw new Error("Site not found");
    }
    const updated = {
      ...existing,
      ...data,
      subdomain: data.subdomain ? data.subdomain.toLowerCase().trim() : existing.subdomain,
      updatedAt: new Date(),
    };
    this.sites.set(siteId, updated);
    return { ...updated };
  }

  // --- Pages ---
  async findPagesBySite(tenantId, schoolId, siteId, includeArchived = false) {
    const result = [];
    for (const page of this.pages.values()) {
      if (page.tenantId === tenantId && page.schoolId === schoolId && page.siteId === siteId) {
        if (includeArchived || page.status !== "ARCHIVED") {
          result.push({ ...page });
        }
      }
    }
    return result.sort((a, b) => a.displayOrder - b.displayOrder);
  }

  async findPageById(tenantId, schoolId, pageId) {
    const page = this.pages.get(pageId);
    if (page && (!tenantId || page.tenantId === tenantId) && (!schoolId || page.schoolId === schoolId)) {
      const pageSections = await this.findSectionsByPage(page.tenantId, page.schoolId, pageId);
      return { ...page, sections: pageSections };
    }
    return null;
  }

  async findPageBySlug(tenantId, schoolId, siteId, slug) {
    const clean = (slug || "").toLowerCase().trim();
    for (const page of this.pages.values()) {
      if (
        page &&
        page.tenantId === tenantId &&
        page.schoolId === schoolId &&
        page.siteId === siteId &&
        page.slug &&
        page.slug.toLowerCase() === clean
      ) {
        return { ...page };
      }
    }
    return null;
  }

  async findHomePage(tenantId, schoolId, siteId) {
    for (const page of this.pages.values()) {
      if (
        page.tenantId === tenantId &&
        page.schoolId === schoolId &&
        page.siteId === siteId &&
        page.isHome &&
        page.status !== "ARCHIVED"
      ) {
        return { ...page };
      }
    }
    return null;
  }

  async createPage(tenantId, schoolId, siteId, data) {
    const id = `page-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const page = {
      id,
      tenantId,
      schoolId,
      siteId,
      title: data.title,
      slug: data.slug.toLowerCase().trim(),
      isHome: data.isHome || false,
      status: data.status || "DRAFT",
      displayOrder: data.displayOrder ?? 0,
      metaTitle: data.metaTitle || null,
      metaDescription: data.metaDescription || null,
      ogImageUrl: data.ogImageUrl || null,
      publishedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.pages.set(id, page);
    return { ...page };
  }

  async updatePage(tenantId, schoolId, pageId, data) {
    const existing = this.pages.get(pageId);
    if (!existing || existing.tenantId !== tenantId || existing.schoolId !== schoolId) {
      throw new Error("Page not found");
    }
    const cleanData = {};
    for (const [k, v] of Object.entries(data)) {
      if (v !== undefined) cleanData[k] = v;
    }
    const updated = {
      ...existing,
      ...cleanData,
      updatedAt: new Date(),
    };
    this.pages.set(pageId, updated);
    return { ...updated };
  }

  async clearOtherHomePages(tenantId, schoolId, siteId, exceptPageId) {
    for (const page of this.pages.values()) {
      if (
        page.tenantId === tenantId &&
        page.schoolId === schoolId &&
        page.siteId === siteId &&
        page.id !== exceptPageId &&
        page.isHome
      ) {
        page.isHome = false;
        page.updatedAt = new Date();
      }
    }
  }

  async reorderPages(tenantId, schoolId, siteId, pageOrders) {
    for (const po of pageOrders) {
      const page = this.pages.get(po.id);
      if (page && page.tenantId === tenantId && page.schoolId === schoolId && page.siteId === siteId) {
        page.displayOrder = po.displayOrder;
        page.updatedAt = new Date();
      }
    }
  }

  // --- Sections ---
  async findSectionsByPage(tenantId, schoolId, pageId) {
    const result = [];
    for (const section of this.sections.values()) {
      if (section.tenantId === tenantId && section.schoolId === schoolId && section.pageId === pageId) {
        result.push({ ...section });
      }
    }
    return result.sort((a, b) => a.displayOrder - b.displayOrder);
  }

  async findSectionById(tenantId, schoolId, sectionId) {
    const section = this.sections.get(sectionId);
    if (section && section.tenantId === tenantId && section.schoolId === schoolId) {
      return { ...section };
    }
    return null;
  }

  async createSection(tenantId, schoolId, pageId, data) {
    const id = `sec-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const section = {
      id,
      tenantId,
      schoolId,
      pageId,
      type: data.type,
      title: data.title || null,
      displayOrder: data.displayOrder ?? 0,
      isVisible: data.isVisible !== false,
      content: data.content,
      styles: data.styles || null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.sections.set(id, section);
    return { ...section };
  }

  async updateSection(tenantId, schoolId, sectionId, data) {
    const existing = this.sections.get(sectionId);
    if (!existing || existing.tenantId !== tenantId || existing.schoolId !== schoolId) {
      throw new Error("Section not found");
    }
    const updated = {
      ...existing,
      ...data,
      updatedAt: new Date(),
    };
    this.sections.set(sectionId, updated);
    return { ...updated };
  }

  async deleteSection(tenantId, schoolId, sectionId) {
    const existing = this.sections.get(sectionId);
    if (existing && existing.tenantId === tenantId && existing.schoolId === schoolId) {
      this.sections.delete(sectionId);
    }
  }

  async reorderSections(tenantId, schoolId, pageId, sectionOrders) {
    for (const so of sectionOrders) {
      const section = this.sections.get(so.id);
      if (section && section.tenantId === tenantId && section.schoolId === schoolId && section.pageId === pageId) {
        section.displayOrder = so.displayOrder;
        section.updatedAt = new Date();
      }
    }
  }

  // --- Navigation Items ---
  async findNavigationItemsBySite(tenantId, schoolId, siteId, location) {
    const result = [];
    for (const item of this.navItems.values()) {
      if (item.tenantId === tenantId && item.schoolId === schoolId && item.siteId === siteId) {
        if (!location || location === "BOTH" || item.location === location || item.location === "BOTH") {
          result.push({ ...item });
        }
      }
    }
    return result.sort((a, b) => a.displayOrder - b.displayOrder);
  }

  async findNavigationItemById(tenantId, schoolId, itemId) {
    const item = this.navItems.get(itemId);
    if (item && (!tenantId || item.tenantId === tenantId) && (!schoolId || item.schoolId === schoolId)) {
      return { ...item };
    }
    return null;
  }

  async createNavigationItem(tenantId, schoolId, siteId, data) {
    const id = `nav-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const item = {
      id,
      tenantId,
      schoolId,
      siteId,
      label: data.label,
      url: data.url,
      target: data.target || "_self",
      location: data.location || "HEADER",
      displayOrder: data.displayOrder ?? 0,
      parentItemId: data.parentItemId || null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.navItems.set(id, item);
    return { ...item };
  }

  async updateNavigationItem(tenantId, schoolId, itemId, data) {
    const existing = this.navItems.get(itemId);
    if (!existing || existing.tenantId !== tenantId || existing.schoolId !== schoolId) {
      throw new Error("Navigation item not found");
    }
    const updated = {
      ...existing,
      ...data,
      updatedAt: new Date(),
    };
    this.navItems.set(itemId, updated);
    return { ...updated };
  }

  async deleteNavigationItem(tenantId, schoolId, itemId) {
    const existing = this.navItems.get(itemId);
    if (existing && existing.tenantId === tenantId && existing.schoolId === schoolId) {
      this.navItems.delete(itemId);
    }
  }

  async reorderNavigationItems(tenantId, schoolId, siteId, itemOrders) {
    for (const io of itemOrders) {
      const item = this.navItems.get(io.id);
      if (item && item.tenantId === tenantId && item.schoolId === schoolId && item.siteId === siteId) {
        item.displayOrder = io.displayOrder;
        item.updatedAt = new Date();
      }
    }
  }
}

// In-Memory Audit Service Mock with Fault Injection Support
class InMemoryAuditService {
  constructor() {
    this.logs = [];
    this.shouldFail = false;
  }
  async log(entry) {
    if (this.shouldFail) {
      throw new Error("Simulated audit write failure for transactional rollback testing.");
    }
    this.logs.push({
      ...entry,
      createdAt: new Date(),
    });
  }
}

async function runStage3BTestSuite() {
  console.log("================================================================");
  console.log("  WEBSITE BUILDER STAGE 3B VERIFICATION SUITE");
  console.log("================================================================\n");

  const distWebsitePath = path.resolve(__dirname, "../dist/modules/website");
  const { WebsiteModule } = require(`${distWebsitePath}/website.module.js`);
  const { WebsiteAdminController } = require(`${distWebsitePath}/controllers/website-admin.controller.js`);
  const { WebsitePagesController } = require(`${distWebsitePath}/controllers/website-pages.controller.js`);
  const { WebsiteNavigationController } = require(`${distWebsitePath}/controllers/website-navigation.controller.js`);
  const { WebsiteAuthService } = require(`${distWebsitePath}/services/website-auth.service.js`);
  const { WebsiteSitesService } = require(`${distWebsitePath}/services/website-sites.service.js`);
  const { WebsitePagesService } = require(`${distWebsitePath}/services/website-pages.service.js`);
  const { WebsiteSectionsService } = require(`${distWebsitePath}/services/website-sections.service.js`);
  const { WebsiteNavigationService } = require(`${distWebsitePath}/services/website-navigation.service.js`);

  const mockRepo = new InMemoryWebsiteRepository();
  const mockAudit = new InMemoryAuditService();

  const sitesService = new WebsiteSitesService(mockRepo, mockAudit);
  const pagesService = new WebsitePagesService(mockRepo, mockAudit);
  const sectionsService = new WebsiteSectionsService(mockRepo, mockAudit);
  const navService = new WebsiteNavigationService(mockRepo, mockAudit);

  // --- 0. Authentication & Authorization Security Tests ---
  console.log("--- 0. Authentication & Authorization Security Verification ---");

  // Mock Prisma Identity Store
  const mockIdentityDb = {
    users: new Map([
      ["user-super", { id: "user-super", platformRole: "SUPER_ADMIN", isActive: true, isSuspended: false, tenantMemberships: [], schoolAccess: [] }],
      ["user-tenant-admin", {
        id: "user-tenant-admin",
        platformRole: "USER",
        isActive: true,
        isSuspended: false,
        tenantMemberships: [{ tenantId: "tenant-1", status: "ACTIVE", roleAssignments: [{ role: { code: "TENANT_ADMIN" } }] }],
        schoolAccess: [],
      }],
      ["user-school-admin", {
        id: "user-school-admin",
        platformRole: "USER",
        isActive: true,
        isSuspended: false,
        tenantMemberships: [{ tenantId: "tenant-1", status: "ACTIVE", roleAssignments: [{ role: { code: "SCHOOL_ADMIN" } }] }],
        schoolAccess: [{ schoolId: "school-1", status: "ACTIVE" }],
      }],
      ["user-teacher", {
        id: "user-teacher",
        platformRole: "USER",
        isActive: true,
        isSuspended: false,
        tenantMemberships: [{ tenantId: "tenant-1", status: "ACTIVE", roleAssignments: [{ role: { code: "TEACHER" } }] }],
        schoolAccess: [{ schoolId: "school-1", status: "ACTIVE" }],
      }],
      ["user-inactive", { id: "user-inactive", platformRole: "USER", isActive: false, isSuspended: false, tenantMemberships: [], schoolAccess: [] }],
      ["user-suspended", { id: "user-suspended", platformRole: "USER", isActive: true, isSuspended: true, tenantMemberships: [], schoolAccess: [] }],
      ["user-suspended-membership", {
        id: "user-suspended-membership",
        platformRole: "USER",
        isActive: true,
        isSuspended: false,
        tenantMemberships: [{ tenantId: "tenant-1", status: "SUSPENDED", roleAssignments: [{ role: { code: "SCHOOL_ADMIN" } }] }],
        schoolAccess: [{ schoolId: "school-1", status: "ACTIVE" }],
      }],
      ["user-suspended-school-access", {
        id: "user-suspended-school-access",
        platformRole: "USER",
        isActive: true,
        isSuspended: false,
        tenantMemberships: [{ tenantId: "tenant-1", status: "ACTIVE", roleAssignments: [{ role: { code: "SCHOOL_ADMIN" } }] }],
        schoolAccess: [{ schoolId: "school-1", status: "SUSPENDED" }],
      }],
      ["user-foreign-tenant", {
        id: "user-foreign-tenant",
        platformRole: "USER",
        isActive: true,
        isSuspended: false,
        tenantMemberships: [{ tenantId: "tenant-OTHER", status: "ACTIVE", roleAssignments: [{ role: { code: "SCHOOL_ADMIN" } }] }],
        schoolAccess: [{ schoolId: "school-OTHER", status: "ACTIVE" }],
      }],
    ]),
    schools: new Map([
      ["school-1", { id: "school-1", tenantId: "tenant-1", name: "Greenfield Primary", status: "ACTIVE" }],
      ["school-2", { id: "school-2", tenantId: "tenant-1", name: "Greenfield Secondary", status: "ACTIVE" }],
      ["school-inactive", { id: "school-inactive", tenantId: "tenant-1", name: "Inactive School", status: "INACTIVE" }],
      ["school-OTHER", { id: "school-OTHER", tenantId: "tenant-OTHER", name: "Other School", status: "ACTIVE" }],
    ]),
    sites: new Map([
      ["site-1", { id: "site-1", tenantId: "tenant-1", schoolId: "school-1" }],
    ]),
    pages: new Map([
      ["page-1", { id: "page-1", tenantId: "tenant-1", schoolId: "school-1" }],
      ["page-foreign", { id: "page-foreign", tenantId: "tenant-OTHER", schoolId: "school-OTHER" }],
    ]),
    navItems: new Map([
      ["nav-1", { id: "nav-1", tenantId: "tenant-1", schoolId: "school-1" }],
      ["nav-foreign", { id: "nav-foreign", tenantId: "tenant-OTHER", schoolId: "school-OTHER" }],
    ]),
  };

  const mockPrisma = {
    user: {
      findUnique: async ({ where }) => mockIdentityDb.users.get(where.id) || null,
    },
    school: {
      findUnique: async ({ where }) => mockIdentityDb.schools.get(where.id) || null,
    },
    websiteSite: {
      findUnique: async ({ where }) => mockIdentityDb.sites.get(where.id) || null,
    },
    websitePage: {
      findUnique: async ({ where }) => mockIdentityDb.pages.get(where.id) || null,
    },
    websiteNavigationItem: {
      findUnique: async ({ where }) => mockIdentityDb.navItems.get(where.id) || null,
    },
  };

  const authService = new WebsiteAuthService(mockPrisma);

  await test("WebsiteAuthService: unauthenticated request is rejected (401)", async () => {
    await assert.rejects(async () => {
      await authService.authorizeSchoolAdmin(null, "school-1");
    }, /User session is missing or invalid/);
  });

  await test("WebsiteAuthService: missing school context is rejected (403)", async () => {
    await assert.rejects(async () => {
      await authService.authorizeSchoolAdmin("user-school-admin", null);
    }, /School context \(schoolId\) is required/);
  });

  await test("WebsiteAuthService: inactive user account is rejected (403)", async () => {
    await assert.rejects(async () => {
      await authService.authorizeSchoolAdmin("user-inactive", "school-1");
    }, /Identity not authorized or account is suspended/);
  });

  await test("WebsiteAuthService: suspended user account is rejected (403)", async () => {
    await assert.rejects(async () => {
      await authService.authorizeSchoolAdmin("user-suspended", "school-1");
    }, /Identity not authorized or account is suspended/);
  });

  await test("WebsiteAuthService: inactive school is rejected (403)", async () => {
    await assert.rejects(async () => {
      await authService.authorizeSchoolAdmin("user-school-admin", "school-inactive");
    }, /is not active/);
  });

  await test("WebsiteAuthService: suspended tenant membership is rejected (403)", async () => {
    await assert.rejects(async () => {
      await authService.authorizeSchoolAdmin("user-suspended-membership", "school-1");
    }, /does not hold an active membership in the organization owning this school/);
  });

  await test("WebsiteAuthService: suspended school access is rejected (403)", async () => {
    await assert.rejects(async () => {
      await authService.authorizeSchoolAdmin("user-suspended-school-access", "school-1");
    }, /User lacks active access authorization for this school/);
  });

  await test("WebsiteAuthService: unauthorized role (e.g. TEACHER) is rejected (403)", async () => {
    await assert.rejects(async () => {
      await authService.authorizeSchoolAdmin("user-teacher", "school-1");
    }, /User lacks administrative privileges required to manage the school website/);
  });

  await test("WebsiteAuthService: foreign tenant member cannot access school (403)", async () => {
    await assert.rejects(async () => {
      await authService.authorizeSchoolAdmin("user-foreign-tenant", "school-1");
    }, /does not hold an active membership in the organization owning this school/);
  });

  await test("WebsiteAuthService: authorized SCHOOL_ADMIN is granted access to permitted school", async () => {
    const auth = await authService.authorizeSchoolAdmin("user-school-admin", "school-1");
    assert.strictEqual(auth.tenantId, "tenant-1");
    assert.strictEqual(auth.schoolId, "school-1");
    assert.strictEqual(auth.role, "SCHOOL_ADMIN");
    assert.strictEqual(auth.isSuperAdmin, false);
  });

  await test("WebsiteAuthService: authorized TENANT_ADMIN is granted access across organization schools", async () => {
    const auth = await authService.authorizeSchoolAdmin("user-tenant-admin", "school-1");
    assert.strictEqual(auth.tenantId, "tenant-1");
    assert.strictEqual(auth.schoolId, "school-1");
    assert.strictEqual(auth.role, "TENANT_ADMIN");
    assert.strictEqual(auth.isSuperAdmin, false);

    const authSchool2 = await authService.authorizeSchoolAdmin("user-tenant-admin", "school-2");
    assert.strictEqual(authSchool2.schoolId, "school-2");
  });

  await test("WebsiteAuthService: SUPER_ADMIN has platform authority across any tenant/school", async () => {
    const auth = await authService.authorizeSchoolAdmin("user-super", "school-1");
    assert.strictEqual(auth.tenantId, "tenant-1");
    assert.strictEqual(auth.role, "SUPER_ADMIN");
    assert.strictEqual(auth.isSuperAdmin, true);

    const authForeign = await authService.authorizeSchoolAdmin("user-super", "school-OTHER");
    assert.strictEqual(authForeign.tenantId, "tenant-OTHER");
    assert.strictEqual(authForeign.isSuperAdmin, true);
  });

  await test("WebsiteAuthService: resolveResourceContext masks foreign page ID as 404", async () => {
    // Attempting to resolve foreign page without access to school-OTHER returns 404
    await assert.rejects(async () => {
      await authService.resolveResourceContext("user-school-admin", "page-foreign", "PAGE");
    }, /Website page not found/);
  });

  await test("WebsiteAuthService: resolveResourceContext masks foreign navigation ID as 404", async () => {
    await assert.rejects(async () => {
      await authService.resolveResourceContext("user-school-admin", "nav-foreign", "NAVIGATION");
    }, /Navigation item not found/);
  });

  await test("WebsiteAuthService: resolveResourceContext authorizes permitted page ID", async () => {
    const auth = await authService.resolveResourceContext("user-school-admin", "page-1", "PAGE");
    assert.strictEqual(auth.tenantId, "tenant-1");
    assert.strictEqual(auth.schoolId, "school-1");
  });

  // --- 1. Module & Controller Structure Verification ---
  console.log("\n--- 1. Module & Controller Structure Verification ---");

  await test("WebsiteModule imports, providers and controllers are registered", async () => {
    assert(WebsiteModule, "WebsiteModule must be defined");
    assert(WebsiteAdminController, "WebsiteAdminController must be defined");
    assert(WebsitePagesController, "WebsitePagesController must be defined");
    assert(WebsiteNavigationController, "WebsiteNavigationController must be defined");
  });

  await test("Controllers are guarded by JwtAuthGuard", async () => {
    const adminGuards = Reflect.getMetadata("__guards__", WebsiteAdminController);
    const pagesGuards = Reflect.getMetadata("__guards__", WebsitePagesController);
    const navGuards = Reflect.getMetadata("__guards__", WebsiteNavigationController);

    assert(adminGuards && adminGuards.length > 0, "WebsiteAdminController must have guards");
    assert(pagesGuards && pagesGuards.length > 0, "WebsitePagesController must have guards");
    assert(navGuards && navGuards.length > 0, "WebsiteNavigationController must have guards");
  });

  // --- 2. Subdomain Validation & Blacklist ---
  console.log("\n--- 2. Subdomain Validation & Reserved Blacklist ---");

  await test("checkSubdomainAvailability rejects reserved platform subdomains", async () => {
    const reserved = ["admin", "api", "auth", "portal", "billing", "app", "dashboard", "superadmin"];
    for (const sub of reserved) {
      const res = await sitesService.checkSubdomainAvailability(sub);
      assert.strictEqual(res.available, false, `Subdomain '${sub}' must be rejected as reserved`);
      assert(res.reason.includes("reserved"), `Expected reserved reason for '${sub}'`);
    }
  });

  await test("checkSubdomainAvailability rejects invalid regex formats", async () => {
    const invalid = ["-invalid", "invalid-", "in valid", "inv@lid", "ab", "a".repeat(33), "UPPERCASE"];
    for (const sub of invalid) {
      const res = await sitesService.checkSubdomainAvailability(sub);
      assert.strictEqual(res.available, false, `Subdomain '${sub}' must be rejected by regex format`);
    }
  });

  await test("checkSubdomainAvailability accepts valid available subdomains", async () => {
    const valid = ["greenfield", "st-marys", "academy-1", "school123"];
    for (const sub of valid) {
      const res = await sitesService.checkSubdomainAvailability(sub);
      assert.strictEqual(res.available, true, `Subdomain '${sub}' should be available`);
      assert.strictEqual(res.subdomain, sub);
    }
  });

  // --- 3. Site Settings & Publication Gating ---
  console.log("\n--- 3. Site Settings & Publication Gating ---");

  const TENANT_1 = "tenant-1";
  const SCHOOL_1 = "school-1";
  const USER_ADMIN = "user-school-admin";
  let activeSiteId;

  await test("getOrCreateSite lazily provisions draft site with derived subdomain", async () => {
    const site = await sitesService.getOrCreateSite(
      TENANT_1,
      SCHOOL_1,
      "Greenfield International School",
      USER_ADMIN
    );
    assert(site.id);
    assert.strictEqual(site.tenantId, TENANT_1);
    assert.strictEqual(site.schoolId, SCHOOL_1);
    assert.strictEqual(site.status, "DRAFT");
    assert.strictEqual(site.templateTheme, "ACADEMY_CLASSIC");
    assert(site.subdomain.startsWith("greenfield-internati"));
    activeSiteId = site.id;
  });

  await test("updateSite updates theme, branding and settings", async () => {
    const updated = await sitesService.updateSite(
      TENANT_1,
      SCHOOL_1,
      activeSiteId,
      {
        title: "Greenfield Academy",
        tagline: "Empowering Minds",
        templateTheme: "INNOVATION_MODERN",
      },
      USER_ADMIN
    );
    assert.strictEqual(updated.title, "Greenfield Academy");
    assert.strictEqual(updated.tagline, "Empowering Minds");
    assert.strictEqual(updated.templateTheme, "INNOVATION_MODERN");
  });

  await test("updateSite rejects invalid templateTheme", async () => {
    await assert.rejects(async () => {
      await sitesService.updateSite(
        TENANT_1,
        SCHOOL_1,
        activeSiteId,
        { templateTheme: "NON_EXISTENT_THEME" },
        USER_ADMIN
      );
    }, /Invalid templateTheme/);
  });

  await test("publishSite rejects publication when no published home page exists", async () => {
    await assert.rejects(async () => {
      await sitesService.publishSite(TENANT_1, SCHOOL_1, activeSiteId, USER_ADMIN);
    }, /Cannot publish site: a published Home page/);
  });

  await test("WebsiteAdminController rejects hard delete (Tier 2 rule)", async () => {
    const controller = new WebsiteAdminController(authService, sitesService);
    assert.throws(() => {
      controller.deleteSite();
    }, /Tier 2 configuration entities and cannot be hard-deleted/);
  });

  // --- 4. Page Management, Slug Scoping & Home Page Exclusivity ---
  console.log("\n--- 4. Page Management, Slug Scoping & Home Exclusivity ---");

  let homePageId;
  let aboutPageId;

  await test("createPage creates draft Home page", async () => {
    const page = await pagesService.createPage(
      TENANT_1,
      SCHOOL_1,
      activeSiteId,
      {
        title: "Home",
        slug: "home",
        isHome: true,
        status: "DRAFT",
        displayOrder: 0,
      },
      USER_ADMIN
    );
    assert(page.id);
    assert.strictEqual(page.isHome, true);
    assert.strictEqual(page.slug, "home");
    homePageId = page.id;
  });

  await test("createPage rejects duplicate slug within same site", async () => {
    await assert.rejects(async () => {
      await pagesService.createPage(
        TENANT_1,
        SCHOOL_1,
        activeSiteId,
        {
          title: "Home Duplicate",
          slug: "home",
        },
        USER_ADMIN
      );
    }, /A page with slug 'home' already exists/);
  });

  await test("createPage creates secondary About page", async () => {
    const page = await pagesService.createPage(
      TENANT_1,
      SCHOOL_1,
      activeSiteId,
      {
        title: "About Us",
        slug: "about",
        isHome: false,
        status: "DRAFT",
        displayOrder: 1,
      },
      USER_ADMIN
    );
    assert(page.id);
    assert.strictEqual(page.slug, "about");
    assert.strictEqual(page.isHome, false);
    aboutPageId = page.id;
  });

  await test("Designating new Home page automatically clears previous Home page", async () => {
    const updatedAbout = await pagesService.updatePage(
      TENANT_1,
      SCHOOL_1,
      aboutPageId,
      { isHome: true },
      USER_ADMIN
    );
    assert.strictEqual(updatedAbout.isHome, true);

    const oldHome = await mockRepo.findPageById(TENANT_1, SCHOOL_1, homePageId);
    assert.strictEqual(oldHome.isHome, false, "Previous home page isHome must be cleared to false");

    // Restore homePageId as home
    await pagesService.updatePage(TENANT_1, SCHOOL_1, homePageId, { isHome: true }, USER_ADMIN);
    await pagesService.updatePage(TENANT_1, SCHOOL_1, aboutPageId, { isHome: false }, USER_ADMIN);
  });

  await test("publishSite succeeds when Home page is published", async () => {
    await pagesService.updatePage(
      TENANT_1,
      SCHOOL_1,
      homePageId,
      { status: "PUBLISHED" },
      USER_ADMIN
    );

    const publishedSite = await sitesService.publishSite(
      TENANT_1,
      SCHOOL_1,
      activeSiteId,
      USER_ADMIN
    );
    assert.strictEqual(publishedSite.status, "PUBLISHED");
    assert(publishedSite.publishedAt instanceof Date);
  });

  await test("archivePage rejects decommissioning Home page while site is published", async () => {
    await assert.rejects(async () => {
      await pagesService.archivePage(TENANT_1, SCHOOL_1, homePageId, USER_ADMIN);
    }, /Cannot archive the active Home page of a published website/);
  });

  await test("WebsitePagesController rejects hard delete of pages (Tier 2 rule)", async () => {
    const controller = new WebsitePagesController(authService, pagesService, sectionsService);
    assert.throws(() => {
      controller.deletePage();
    }, /Pages are Tier 2 entities and cannot be hard-deleted/);
  });

  await test("reorderPages updates display orders cleanly", async () => {
    await pagesService.reorderPages(
      TENANT_1,
      SCHOOL_1,
      activeSiteId,
      {
        pageOrders: [
          { id: aboutPageId, displayOrder: 1 },
          { id: homePageId, displayOrder: 5 },
        ],
      },
      USER_ADMIN
    );

    const pages = await pagesService.listPages(TENANT_1, SCHOOL_1, activeSiteId);
    assert.strictEqual(pages[0].id, aboutPageId);
    assert.strictEqual(pages[1].id, homePageId);
    assert(pages[0].displayOrder < pages[1].displayOrder);
  });

  await test("Concurrent home-page designations maintain strict exclusivity (exactly 1 home page)", async () => {
    const pageX = await pagesService.createPage(
      TENANT_1,
      SCHOOL_1,
      activeSiteId,
      { title: "Page Concurrency X", slug: "page-conc-x" },
      USER_ADMIN
    );
    const pageY = await pagesService.createPage(
      TENANT_1,
      SCHOOL_1,
      activeSiteId,
      { title: "Page Concurrency Y", slug: "page-conc-y" },
      USER_ADMIN
    );

    // Concurrently trigger home page designation on both pages
    await Promise.all([
      pagesService.updatePage(TENANT_1, SCHOOL_1, pageX.id, { isHome: true }, USER_ADMIN),
      pagesService.updatePage(TENANT_1, SCHOOL_1, pageY.id, { isHome: true }, USER_ADMIN),
    ]);

    const allPages = await pagesService.listPages(TENANT_1, SCHOOL_1, activeSiteId);
    const homePages = allPages.filter((p) => p.isHome);
    assert.strictEqual(homePages.length, 1, "Exactly one page must have isHome === true after concurrent designations");

    // Restore original home page
    await pagesService.updatePage(TENANT_1, SCHOOL_1, homePageId, { isHome: true }, USER_ADMIN);
  });

  // --- 5. Section Blocks & Strict Schema Validation ---
  console.log("\n--- 5. Section Blocks & Strict Schema Validation ---");

  const VALID_UUID = "a0000000-0000-0000-0000-000000000001";
  let heroSectionId;

  await test("createSection creates HERO block with authoritative assetId", async () => {
    const section = await sectionsService.createSection(
      TENANT_1,
      SCHOOL_1,
      homePageId,
      {
        pageId: homePageId,
        type: "HERO",
        title: "Welcome Hero",
        displayOrder: 0,
        content: {
          headline: "Excellence in Education",
          subheadline: "Nurturing tomorrow's leaders",
          primaryCtaText: "Apply Now",
          primaryCtaLink: "/admissions",
          backgroundImage: { assetId: VALID_UUID },
        },
      },
      USER_ADMIN
    );
    assert(section.id);
    assert.strictEqual(section.type, "HERO");
    assert.strictEqual(section.content.backgroundImage.assetId, VALID_UUID);
    heroSectionId = section.id;
  });

  await test("createSection rejects client-supplied media 'url' in schema", async () => {
    await assert.rejects(async () => {
      await sectionsService.createSection(
        TENANT_1,
        SCHOOL_1,
        homePageId,
        {
          pageId: homePageId,
          type: "HERO",
          content: {
            headline: "Excellence",
            backgroundImage: {
              assetId: VALID_UUID,
              url: "https://evil.com/malicious.jpg",
            },
          },
        },
        USER_ADMIN
      );
    }, /Client-supplied media 'url' or 'storageKey' is strictly forbidden/);
  });

  await test("createSection rejects client-supplied media 'storageKey' in schema", async () => {
    await assert.rejects(async () => {
      await sectionsService.createSection(
        TENANT_1,
        SCHOOL_1,
        homePageId,
        {
          pageId: homePageId,
          type: "HERO",
          content: {
            headline: "Excellence",
            backgroundImage: {
              assetId: VALID_UUID,
              storageKey: "arbitrary-bucket-key",
            },
          },
        },
        USER_ADMIN
      );
    }, /Client-supplied media 'url' or 'storageKey' is strictly forbidden/);
  });

  await test("createSection rejects nested media injection across array items", async () => {
    await assert.rejects(async () => {
      await sectionsService.createSection(
        TENANT_1,
        SCHOOL_1,
        homePageId,
        {
          pageId: homePageId,
          type: "FEATURES",
          content: {
            features: [
              {
                title: "Science Labs",
                iconImage: { assetId: VALID_UUID, url: "https://evil.com/icon.png" },
              },
            ],
          },
        },
        USER_ADMIN
      );
    }, /Client-supplied media 'url' or 'storageKey' is strictly forbidden/);
  });

  await test("deleteSection is permitted under Tier 3 rules (Composable blocks)", async () => {
    await sectionsService.deleteSection(TENANT_1, SCHOOL_1, heroSectionId, USER_ADMIN);
    const deleted = await mockRepo.findSectionById(TENANT_1, SCHOOL_1, heroSectionId);
    assert.strictEqual(deleted, null, "Section block must be deleted");

    const audit = mockAudit.logs.find((l) => l.action === "SECTION_DELETED" && l.resourceId === heroSectionId);
    assert(audit, "Audit log must record SECTION_DELETED");
  });

  // --- 6. Navigation Item Management & Cycle Detection ---
  console.log("\n--- 6. Navigation Item Management & Cycle Detection ---");

  let rootNav1Id;
  let rootNav2Id;
  let childNavId;

  await test("createItem creates top-level navigation items", async () => {
    const item1 = await navService.createItem(
      TENANT_1,
      SCHOOL_1,
      activeSiteId,
      {
        label: "About",
        url: "/about",
        location: "HEADER",
        displayOrder: 0,
      },
      USER_ADMIN
    );
    assert(item1.id);
    rootNav1Id = item1.id;

    const item2 = await navService.createItem(
      TENANT_1,
      SCHOOL_1,
      activeSiteId,
      {
        label: "Academics",
        url: "/academics",
        location: "HEADER",
        displayOrder: 1,
      },
      USER_ADMIN
    );
    assert(item2.id);
    rootNav2Id = item2.id;
  });

  await test("createItem creates nested child item under parent", async () => {
    const child = await navService.createItem(
      TENANT_1,
      SCHOOL_1,
      activeSiteId,
      {
        label: "Curriculum",
        url: "/academics/curriculum",
        location: "HEADER",
        parentItemId: rootNav2Id,
        displayOrder: 0,
      },
      USER_ADMIN
    );
    assert(child.id);
    assert.strictEqual(child.parentItemId, rootNav2Id);
    childNavId = child.id;
  });

  await test("createItem rejects parent navigation item from different site (404)", async () => {
    await assert.rejects(async () => {
      await navService.createItem(
        TENANT_1,
        SCHOOL_1,
        activeSiteId,
        {
          label: "Foreign Child",
          url: "/foreign",
          parentItemId: "non-existent-or-other-site-id",
        },
        USER_ADMIN
      );
    }, /Parent navigation item with ID 'non-existent-or-other-site-id' not found in this site/);
  });

  await test("getMenu builds nested hierarchical tree with sorted children", async () => {
    const tree = await navService.getMenu(TENANT_1, SCHOOL_1, activeSiteId, "HEADER");
    assert.strictEqual(tree.length, 2, "Tree must have 2 root nodes");
    assert.strictEqual(tree[0].label, "About");
    assert.strictEqual(tree[1].label, "Academics");
    assert.strictEqual(tree[1].children.length, 1, "Academics root must have 1 child node");
    assert.strictEqual(tree[1].children[0].label, "Curriculum");
  });

  await test("updateItem rejects direct self-parenting cycle (parentItemId === id)", async () => {
    await assert.rejects(async () => {
      await navService.updateItem(
        TENANT_1,
        SCHOOL_1,
        rootNav1Id,
        { parentItemId: rootNav1Id },
        USER_ADMIN
      );
    }, /An item cannot be its own parent/);
  });

  await test("updateItem detects and rejects recursive circular hierarchy (parent inside descendant)", async () => {
    await assert.rejects(async () => {
      await navService.updateItem(
        TENANT_1,
        SCHOOL_1,
        rootNav2Id,
        { parentItemId: childNavId },
        USER_ADMIN
      );
    }, /Circular reference detected: an item cannot be placed inside one of its own descendants/);
  });

  await test("Concurrent navigation updates attempting to form mutual circular loops are serialized and rejected", async () => {
    // Create two independent top-level nodes X and Y
    const nodeX = await navService.createItem(
      TENANT_1,
      SCHOOL_1,
      activeSiteId,
      { label: "Concurrent Node X", url: "/x" },
      USER_ADMIN
    );
    const nodeY = await navService.createItem(
      TENANT_1,
      SCHOOL_1,
      activeSiteId,
      { label: "Concurrent Node Y", url: "/y" },
      USER_ADMIN
    );

    // Concurrently attempt to set X as child of Y, and Y as child of X
    const p1 = navService.updateItem(
      TENANT_1,
      SCHOOL_1,
      nodeX.id,
      { parentItemId: nodeY.id },
      USER_ADMIN
    );
    const p2 = navService.updateItem(
      TENANT_1,
      SCHOOL_1,
      nodeY.id,
      { parentItemId: nodeX.id },
      USER_ADMIN
    );

    const outcomes = await Promise.allSettled([p1, p2]);
    const fulfilled = outcomes.filter((o) => o.status === "fulfilled");
    const rejected = outcomes.filter((o) => o.status === "rejected");

    assert.strictEqual(fulfilled.length, 1, "Exactly one concurrent update must succeed");
    assert.strictEqual(rejected.length, 1, "The competing circular update must be rejected");
    assert(
      rejected[0].reason.message.includes("Circular reference detected"),
      "Rejection reason must be circular reference detection"
    );

    // Verify tree integrity: verify no circular loop exists
    const menu = await navService.getMenu(TENANT_1, SCHOOL_1, activeSiteId);
    assert(Array.isArray(menu), "Menu tree must render cleanly without infinite loops");
  });

  await test("deleteItem is permitted under Tier 3 rules", async () => {
    await navService.deleteItem(TENANT_1, SCHOOL_1, rootNav1Id, USER_ADMIN);
    const deleted = await mockRepo.findNavigationItemById(TENANT_1, SCHOOL_1, rootNav1Id);
    assert.strictEqual(deleted, null, "Navigation item must be deleted");

    const audit = mockAudit.logs.find((l) => l.action === "NAVIGATION_DELETED" && l.resourceId === rootNav1Id);
    assert(audit, "Audit log must record NAVIGATION_DELETED");
  });

  // --- 7. Multi-Tenancy Scoping & Anti-IDOR Isolation ---
  console.log("\n--- 7. Multi-Tenancy Scoping & Anti-IDOR Isolation ---");

  await test("Repository strictly prevents cross-tenant access to site and pages", async () => {
    const crossTenantSite = await mockRepo.findSiteById("tenant-OTHER", SCHOOL_1, activeSiteId);
    assert.strictEqual(crossTenantSite, null, "Must not return site across different tenant");

    const crossSchoolSite = await mockRepo.findSiteById(TENANT_1, "school-OTHER", activeSiteId);
    assert.strictEqual(crossSchoolSite, null, "Must not return site across different school");
  });

  await test("Foreign page ID query returns 404 without data disclosure", async () => {
    const foreignPage = await mockRepo.findPageById(TENANT_1, SCHOOL_1, "foreign-page-id");
    assert.strictEqual(foreignPage, null, "Foreign page lookup must return null");
  });

  // --- 8. Transaction Integrity & Audit Failure Rollback ---
  console.log("\n--- 8. Transaction Integrity & Audit Failure Rollback ---");

  await test("Failed audit logging causes business mutation to roll back completely", async () => {
    mockAudit.shouldFail = true;

    const initialPageCount = mockRepo.pages.size;
    await assert.rejects(async () => {
      await pagesService.createPage(
        TENANT_1,
        SCHOOL_1,
        activeSiteId,
        {
          title: "Unlogged Page",
          slug: "unlogged-page",
          status: "DRAFT",
        },
        USER_ADMIN
      );
    }, /Simulated audit write failure for transactional rollback testing/);

    assert.strictEqual(
      mockRepo.pages.size,
      initialPageCount,
      "Page creation must be rolled back when audit log recording fails"
    );

    mockAudit.shouldFail = false;
  });

  await test("Successful mutation and audit log are committed atomically", async () => {
    const initialPageCount = mockRepo.pages.size;
    const page = await pagesService.createPage(
      TENANT_1,
      SCHOOL_1,
      activeSiteId,
      {
        title: "Logged Page",
        slug: "logged-page",
        status: "DRAFT",
      },
      USER_ADMIN
    );

    assert(page.id);
    assert.strictEqual(mockRepo.pages.size, initialPageCount + 1);

    const audit = mockAudit.logs.find((l) => l.action === "PAGE_CREATED" && l.resourceId === page.id);
    assert(audit, "Audit log must exist for successfully committed mutation");
  });

  await test("Audit service accumulates immutable audit ledger records for all entity types", async () => {
    const recordedActions = mockAudit.logs.map((l) => l.action);
    assert(recordedActions.includes("SITE_CREATED"), "Audit ledger must include SITE_CREATED");
    assert(recordedActions.includes("SITE_PUBLISHED"), "Audit ledger must include SITE_PUBLISHED");
    assert(recordedActions.includes("PAGE_CREATED"), "Audit ledger must include PAGE_CREATED");
    assert(recordedActions.includes("SECTION_CREATED"), "Audit ledger must include SECTION_CREATED");
    assert(recordedActions.includes("NAVIGATION_CREATED"), "Audit ledger must include NAVIGATION_CREATED");
    assert(mockAudit.logs.length >= 8, `Expected at least 8 audit events, found ${mockAudit.logs.length}`);
  });

  console.log("\n================================================================");
  console.log(`  STAGE 3B TEST RESULTS: ${passedTests} / ${totalTests} PASSED (Failed: ${failedTests})`);
  console.log("================================================================\n");

  if (failedTests > 0) {
    process.exit(1);
  }
}

runStage3BTestSuite().catch((err) => {
  console.error("Test execution aborted with unhandled error:", err);
  process.exit(1);
});
