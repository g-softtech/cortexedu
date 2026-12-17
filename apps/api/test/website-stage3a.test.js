/**
 * SchoolOS v2 — Website Builder Stage 3A Verification Test Suite
 *
 * Automated verification of:
 * 1. WebsiteModule Registration & NestJS DI Container Integration
 * 2. Storage Provider Abstraction & Factory Selection
 * 3. LocalStorageProvider Security Restrictions & Path Traversal/Prefix Collision Hardening
 * 4. R2StorageProvider Configuration Validation & AWS SDK Presigned URL Generation (with bound Content-Type)
 * 5. Tenant/School-Scoped Storage Key Building & Path Traversal Prevention
 * 6. Binary Magic-Byte File Signature Verification (JPEG, PNG, WebP, PDF)
 * 7. Strict SVG & XML Script Execution Rejection
 * 8. File Size Limit Enforcement (5 MB Image, 15 MB PDF)
 * 9. Section Block Schema Deep Validation (Canonical 12 Types)
 * 10. Authoritative assetId Enforcement & Explicit Rejection of Client URLs/StorageKeys
 * 11. Subdomain Validation & Blacklist Checks
 */

const assert = require("assert");
const path = require("path");
const fs = require("fs");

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
  }
}

async function runTestSuite() {
  console.log("================================================================");
  console.log("  WEBSITE BUILDER STAGE 3A VERIFICATION SUITE (POST-AUDIT)");
  console.log("================================================================\n");

  // Load compiled modules from dist
  const distWebsitePath = path.resolve(__dirname, "../dist/modules/website");
  const { WebsiteModule } = require(`${distWebsitePath}/website.module.js`);
  const { STORAGE_PROVIDER_TOKEN, MAX_IMAGE_SIZE_BYTES, MAX_DOCUMENT_SIZE_BYTES } = require(`${distWebsitePath}/constants/website.constants.js`);
  const { createStorageProvider } = require(`${distWebsitePath}/providers/storage.provider.factory.js`);
  const { LocalStorageProvider } = require(`${distWebsitePath}/providers/local-storage.provider.js`);
  const { R2StorageProvider } = require(`${distWebsitePath}/providers/r2-storage.provider.js`);
  const { MagicByteValidator } = require(`${distWebsitePath}/utils/magic-byte.validator.js`);
  const { StorageKeyBuilder } = require(`${distWebsitePath}/utils/storage-key.builder.js`);
  const { SectionSchemaValidator } = require(`${distWebsitePath}/validators/section-schema.validator.js`);
  const { CheckSubdomainDto } = require(`${distWebsitePath}/dto/site.dto.js`);
  const { AppModule } = require(path.resolve(__dirname, "../dist/app.module.js"));

  // --- 1. Module Registration & Architecture ---
  console.log("--- 1. Module Registration & Architecture ---");

  await test("WebsiteModule is defined and decorated as a NestJS Module", async () => {
    assert(WebsiteModule, "WebsiteModule must be defined");
    const moduleMetadata = Reflect.getMetadata("providers", WebsiteModule);
    assert(Array.isArray(moduleMetadata), "WebsiteModule must declare providers array");
    const hasStorageToken = moduleMetadata.some(
      (p) => p && (p.provide === STORAGE_PROVIDER_TOKEN || p === STORAGE_PROVIDER_TOKEN)
    );
    assert(hasStorageToken, "WebsiteModule must provide STORAGE_PROVIDER_TOKEN");
  });

  await test("AppModule imports and registers WebsiteModule", async () => {
    const appImports = Reflect.getMetadata("imports", AppModule);
    assert(Array.isArray(appImports), "AppModule must declare imports");
    const hasWebsiteModule = appImports.includes(WebsiteModule);
    assert(hasWebsiteModule, "AppModule must import WebsiteModule");
  });

  // --- 2. Storage Provider Selection & Factory ---
  console.log("\n--- 2. Storage Provider Selection & Security Boundaries ---");

  await test("Factory creates LocalStorageProvider in development environment", async () => {
    const origEnv = process.env.NODE_ENV;
    const origDriver = process.env.STORAGE_DRIVER;
    try {
      process.env.NODE_ENV = "development";
      process.env.STORAGE_DRIVER = "LOCAL_DISK";
      const provider = createStorageProvider();
      assert.strictEqual(provider.driver, "LOCAL_DISK");
      assert(provider instanceof LocalStorageProvider);
    } finally {
      process.env.NODE_ENV = origEnv;
      process.env.STORAGE_DRIVER = origDriver;
    }
  });

  await test("Factory strictly blocks LOCAL_DISK in production environment (Throws Fatal Error)", async () => {
    const origEnv = process.env.NODE_ENV;
    const origDriver = process.env.STORAGE_DRIVER;
    try {
      process.env.NODE_ENV = "production";
      process.env.STORAGE_DRIVER = "LOCAL_DISK";
      assert.throws(() => {
        createStorageProvider();
      }, /FATAL ARCHITECTURAL VIOLATION.*LOCAL_DISK/);
    } finally {
      process.env.NODE_ENV = origEnv;
      process.env.STORAGE_DRIVER = origDriver;
    }
  });

  await test("LocalStorageProvider constructor throws if initialized in production or staging", async () => {
    const origEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = "production";
      assert.throws(() => {
        new LocalStorageProvider();
      }, /FATAL SECURITY VIOLATION.*strictly prohibited in production/);

      process.env.NODE_ENV = "staging";
      assert.throws(() => {
        new LocalStorageProvider();
      }, /FATAL SECURITY VIOLATION.*strictly prohibited in staging/);
    } finally {
      process.env.NODE_ENV = origEnv;
    }
  });

  await test("R2StorageProvider validates required configuration and throws in production if missing", async () => {
    const origEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = "production";
      assert.throws(() => {
        new R2StorageProvider({
          accountId: "",
          accessKeyId: "",
          secretAccessKey: "",
          bucketName: "",
        });
      }, /FATAL STARTUP ERROR: Cloudflare R2 configuration incomplete/);
    } finally {
      process.env.NODE_ENV = origEnv;
    }
  });

  // --- 3. Presigned URL Generation & AWS SDK Integration ---
  console.log("\n--- 3. Presigned URL Generation & AWS SDK Integration ---");

  await test("R2StorageProvider generates official AWS SDK presigned PUT URL with bound Content-Type", async () => {
    const r2 = new R2StorageProvider({
      accountId: "test-acc-12345",
      accessKeyId: "test-access-key-xyz",
      secretAccessKey: "test-secret-key-abc-long-enough-32ch",
      bucketName: "schoolos-test-bucket",
      publicDomain: "https://media.schoolos.site",
    });

    const presigned = await r2.generatePresignedUploadUrl({
      storageKey: "tenants/tenant-1/schools/school-1/website/asset-1-campus.webp",
      mimeType: "image/webp",
      fileSizeBytes: 2048,
      ttlSeconds: 900,
    });

    assert.strictEqual(presigned.storageDriver, "R2");
    assert.strictEqual(presigned.expiresInSeconds, 900);
    assert.strictEqual(presigned.headers["content-type"], "image/webp");

    // Endpoint URL check
    assert(
      presigned.uploadUrl.startsWith("https://test-acc-12345.r2.cloudflarestorage.com/schoolos-test-bucket/"),
      `Expected uploadUrl to target R2 endpoint, got: ${presigned.uploadUrl}`
    );

    // SigV4 Query parameter checks generated by official AWS SDK presigner
    assert(presigned.uploadUrl.includes("X-Amz-Algorithm=AWS4-HMAC-SHA256"));
    assert(presigned.uploadUrl.includes("X-Amz-Credential=test-access-key-xyz"));
    assert(presigned.uploadUrl.includes("X-Amz-Signature="));
    assert(presigned.uploadUrl.includes("X-Amz-Expires=900"));

    // SignedHeaders MUST include content-type because ContentType was bound to PutObjectCommand
    const signedHeadersMatch = presigned.uploadUrl.match(/X-Amz-SignedHeaders=([^&]+)/);
    assert(signedHeadersMatch, "Upload URL must contain X-Amz-SignedHeaders");
    const signedHeaders = decodeURIComponent(signedHeadersMatch[1]).toLowerCase();
    assert(signedHeaders.includes("content-type"), `Signed headers must include content-type, got: ${signedHeaders}`);
    assert(signedHeaders.includes("host"), `Signed headers must include host, got: ${signedHeaders}`);

    // Verify secret key is never leaked
    assert(!presigned.uploadUrl.includes("test-secret-key-abc-long-enough-32ch"), "Secret key must not leak into presigned URL");
  });

  await test("R2StorageProvider resolves public URL through configured CDN domain", async () => {
    const r2 = new R2StorageProvider({
      accountId: "acc-1",
      accessKeyId: "key-1",
      secretAccessKey: "sec-1",
      bucketName: "bucket-1",
      publicDomain: "https://media.schoolos.site",
    });

    const publicUrl = r2.getPublicUrl("tenants/t1/schools/s1/website/asset-1.png");
    assert.strictEqual(publicUrl, "https://media.schoolos.site/tenants/t1/schools/s1/website/asset-1.png");
  });

  await test("LocalStorageProvider prevents directory traversal and prefix collisions", async () => {
    const origEnv = process.env.NODE_ENV;
    const testTempDir = path.resolve(__dirname, "../test-temp-storage");
    try {
      process.env.NODE_ENV = "development";
      const local = new LocalStorageProvider({
        baseDir: testTempDir,
        signingSecret: "test-secret-dev-key-32charsmin",
      });

      const presigned = await local.generatePresignedUploadUrl({
        storageKey: "tenants/t1/schools/s1/website/doc-1.pdf",
        mimeType: "application/pdf",
        fileSizeBytes: 1024,
      });

      assert.strictEqual(presigned.storageDriver, "LOCAL_DISK");
      assert(presigned.uploadUrl.includes("/api/v1/website/media/local-upload"));
      assert(presigned.uploadUrl.includes("token="));
      assert(presigned.uploadUrl.includes("expires="));

      // Test 1: Standard directory traversal attempt
      assert.throws(() => {
        local.resolvePath("../../etc/passwd");
      }, /directory traversal detected/);

      // Test 2: Prefix-collision attack (e.g. attempting to escape into sibling directory matching base prefix)
      assert.throws(() => {
        local.resolvePath("../test-temp-storage-leak/file.png");
      }, /directory traversal detected/);

      // Test 3: Null byte injection
      assert.throws(() => {
        local.resolvePath("tenants/t1/website/file\0.png");
      }, /null bytes/);

      // Clean up test temp dir
      if (fs.existsSync(testTempDir)) {
        fs.rmSync(testTempDir, { recursive: true, force: true });
      }
    } finally {
      process.env.NODE_ENV = origEnv;
    }
  });

  // --- 4. Storage Key Scoping & Tenant Isolation ---
  console.log("\n--- 4. Storage Key Scoping & Tenant Isolation ---");

  await test("StorageKeyBuilder builds valid deterministic tenant-scoped storage key", async () => {
    const key = StorageKeyBuilder.build("tenant-abc", "school-xyz", "Main Campus Photo.jpeg", "fixed-uuid-1234");
    assert.strictEqual(key, "tenants/tenant-abc/schools/school-xyz/website/fixed-uuid-1234-Main_Campus_Photo.jpeg");
  });

  await test("StorageKeyBuilder sanitizes filenames stripping path traversal and dangerous characters", async () => {
    const sanitized = StorageKeyBuilder.sanitizeFilename("../../../etc/passwd\0malicious.sh");
    assert(!sanitized.includes("/"));
    assert(!sanitized.includes("\\"));
    assert(!sanitized.includes(".."));
    assert(sanitized.endsWith("malicious.sh") || sanitized === "passwd_malicious.sh");
  });

  await test("StorageKeyBuilder.validateOwnership enforces exact tenant and school boundaries", async () => {
    const validKey = "tenants/tenant-1/schools/school-1/website/uuid-1-logo.png";
    assert.strictEqual(StorageKeyBuilder.validateOwnership(validKey, "tenant-1", "school-1"), true);

    // Cross-tenant attempt
    assert.strictEqual(StorageKeyBuilder.validateOwnership(validKey, "tenant-2", "school-1"), false);

    // Cross-school attempt
    assert.strictEqual(StorageKeyBuilder.validateOwnership(validKey, "tenant-1", "school-2"), false);

    // Traversal attempts
    assert.strictEqual(StorageKeyBuilder.validateOwnership("tenants/tenant-1/schools/school-1/website/../secret", "tenant-1", "school-1"), false);
    assert.strictEqual(StorageKeyBuilder.validateOwnership("tenants/tenant-1/schools/school-1/website//double-slash", "tenant-1", "school-1"), false);
  });

  // --- 5. Magic-Byte File Signature & SVG Exclusion ---
  console.log("\n--- 5. Magic-Byte Verification & Strict SVG Exclusion ---");

  await test("MagicByteValidator validates legitimate JPEG buffer", async () => {
    const jpegBuffer = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
    const res = MagicByteValidator.validate(jpegBuffer, "image/jpeg", jpegBuffer.length);
    assert.strictEqual(res.valid, true);
    assert.strictEqual(res.detectedMime, "image/jpeg");
  });

  await test("MagicByteValidator validates legitimate PNG buffer", async () => {
    const pngBuffer = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
    const res = MagicByteValidator.validate(pngBuffer, "image/png", pngBuffer.length);
    assert.strictEqual(res.valid, true);
    assert.strictEqual(res.detectedMime, "image/png");
  });

  await test("MagicByteValidator validates legitimate WebP buffer", async () => {
    const webpBuffer = Buffer.from([
      0x52, 0x49, 0x46, 0x46, // RIFF
      0x24, 0x00, 0x00, 0x00, // length
      0x57, 0x45, 0x42, 0x50, // WEBP
      0x56, 0x50, 0x38, 0x20  // VP8
    ]);
    const res = MagicByteValidator.validate(webpBuffer, "image/webp", webpBuffer.length);
    assert.strictEqual(res.valid, true);
    assert.strictEqual(res.detectedMime, "image/webp");
  });

  await test("MagicByteValidator validates legitimate PDF buffer", async () => {
    const pdfBuffer = Buffer.from("%PDF-1.7 header content here", "utf-8");
    const res = MagicByteValidator.validate(pdfBuffer, "application/pdf", pdfBuffer.length);
    assert.strictEqual(res.valid, true);
    assert.strictEqual(res.detectedMime, "application/pdf");
  });

  await test("MagicByteValidator rejects MIME mismatch (declared JPEG, actual PNG)", async () => {
    const pngBuffer = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    const res = MagicByteValidator.validate(pngBuffer, "image/jpeg", pngBuffer.length);
    assert.strictEqual(res.valid, false);
    assert(res.error.includes("MIME mismatch"));
  });

  await test("MagicByteValidator strictly rejects declared SVG format", async () => {
    const dummySvg = Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><circle/></svg>");
    const res = MagicByteValidator.validate(dummySvg, "image/svg+xml", dummySvg.length);
    assert.strictEqual(res.valid, false);
    assert(res.error.includes("SVG format is strictly prohibited"));
  });

  await test("MagicByteValidator detects and rejects SVG disguised as PNG/JPEG", async () => {
    const disguisedSvg = Buffer.from("<?xml version='1.0'?><svg onload='alert(1)'></svg>", "utf-8");
    const res = MagicByteValidator.validate(disguisedSvg, "image/png", disguisedSvg.length);
    assert.strictEqual(res.valid, false);
    assert(res.error.includes("SVG/XML content detected"));
  });

  await test("MagicByteValidator rejects files exceeding size caps", async () => {
    const validPngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    // Image > 5MB
    const oversizedImageRes = MagicByteValidator.validate(validPngHeader, "image/png", MAX_IMAGE_SIZE_BYTES + 1);
    assert.strictEqual(oversizedImageRes.valid, false);
    assert(oversizedImageRes.error.includes("exceeds maximum limit of 5 MB"));

    // Document > 15MB
    const validPdfHeader = Buffer.from("%PDF-1.4");
    const oversizedPdfRes = MagicByteValidator.validate(validPdfHeader, "application/pdf", MAX_DOCUMENT_SIZE_BYTES + 1);
    assert.strictEqual(oversizedPdfRes.valid, false);
    assert(oversizedPdfRes.error.includes("exceeds maximum limit of 15 MB"));
  });

  // --- 6. Section Schema Validator & Explicit URL/Key Rejection ---
  console.log("\n--- 6. Section Schema Validator & Authoritative assetId Enforcement ---");

  await test("SectionSchemaValidator accepts valid HERO block with authoritative assetId", async () => {
    const rawHero = {
      headline: "Welcome to Divine Heights Academy",
      subheadline: "Excellence in character and learning",
      primaryCtaText: "Apply Now",
      primaryCtaUrl: "/admissions",
      backgroundImage: {
        assetId: "3fa85f64-5717-4562-b3fc-2c963f66afa6",
        altText: "Campus Front Gate",
        caption: "Main entrance view",
      },
      alignment: "CENTER",
    };

    const sanitized = SectionSchemaValidator.validate("HERO", rawHero);
    assert.strictEqual(sanitized.headline, "Welcome to Divine Heights Academy");
    assert.strictEqual(sanitized.backgroundImage.assetId, "3fa85f64-5717-4562-b3fc-2c963f66afa6");
    assert.strictEqual(sanitized.backgroundImage.altText, "Campus Front Gate");
    assert.strictEqual(sanitized.backgroundImage.caption, "Main entrance view");
  });

  await test("SectionSchemaValidator explicitly rejects client-supplied url in media reference", async () => {
    const invalidHero = {
      headline: "Test Academy",
      backgroundImage: {
        assetId: "3fa85f64-5717-4562-b3fc-2c963f66afa6",
        url: "https://evil.com/hack.jpg",
      },
    };

    assert.throws(() => {
      SectionSchemaValidator.validate("HERO", invalidHero);
    }, /Client-supplied media 'url' or 'storageKey' is strictly forbidden/);
  });

  await test("SectionSchemaValidator explicitly rejects client-supplied storageKey in media reference", async () => {
    const invalidHero = {
      headline: "Test Academy",
      backgroundImage: {
        assetId: "3fa85f64-5717-4562-b3fc-2c963f66afa6",
        storageKey: "tenants/other-tenant/schools/other/secret.png",
      },
    };

    assert.throws(() => {
      SectionSchemaValidator.validate("HERO", invalidHero);
    }, /Client-supplied media 'url' or 'storageKey' is strictly forbidden/);
  });

  await test("SectionSchemaValidator explicitly rejects root-level url or storageKey on section content", async () => {
    const invalidTextMedia = {
      title: "About Us",
      bodyHtml: "<p>Welcome</p>",
      url: "https://evil.com/direct-inject.jpg",
    };

    assert.throws(() => {
      SectionSchemaValidator.validate("TEXT_MEDIA", invalidTextMedia);
    }, /cannot contain client-supplied 'url' or 'storageKey'/);
  });

  await test("SectionSchemaValidator rejects media reference with invalid assetId UUID", async () => {
    const invalidHero = {
      headline: "Test Academy",
      backgroundImage: {
        assetId: "not-a-uuid-string",
      },
    };

    assert.throws(() => {
      SectionSchemaValidator.validate("HERO", invalidHero);
    }, /must be a valid UUID/);
  });

  await test("SectionSchemaValidator validates all canonical 12 block types with nested media checks", async () => {
    const validUuid = "3fa85f64-5717-4562-b3fc-2c963f66afa6";

    // 1. HERO
    const hero = SectionSchemaValidator.validate("HERO", {
      headline: "Excellence Ahead",
      backgroundImage: { assetId: validUuid },
    });
    assert.strictEqual(hero.headline, "Excellence Ahead");

    // 2. FEATURES
    const features = SectionSchemaValidator.validate("FEATURES", {
      features: [{
        title: "STEM Labs",
        description: "Robotics and computing",
        iconImage: { assetId: validUuid, altText: "Lab Icon" },
      }],
    });
    assert.strictEqual(features.features.length, 1);
    assert.strictEqual(features.features[0].iconImage.assetId, validUuid);

    // FEATURES: nested url rejection
    assert.throws(() => {
      SectionSchemaValidator.validate("FEATURES", {
        features: [{
          title: "Lab",
          iconImage: { assetId: validUuid, url: "https://evil.com/icon.png" },
        }],
      });
    }, /Client-supplied media 'url' or 'storageKey' is strictly forbidden/);

    // 3. TEXT_MEDIA
    const textMedia = SectionSchemaValidator.validate("TEXT_MEDIA", {
      title: "Our History",
      bodyHtml: "<p>Founded in 1998...</p>",
      mediaPlacement: "RIGHT",
      media: { assetId: validUuid },
    });
    assert.strictEqual(textMedia.title, "Our History");
    assert.strictEqual(textMedia.media.assetId, validUuid);

    // 4. IMAGE_GALLERY
    const gallery = SectionSchemaValidator.validate("IMAGE_GALLERY", {
      layout: "GRID",
      items: [{ media: { assetId: validUuid, altText: "Photo 1" }, caption: "Sports Day" }],
    });
    assert.strictEqual(gallery.items.length, 1);
    assert.strictEqual(gallery.items[0].media.assetId, validUuid);

    // IMAGE_GALLERY: nested item url rejection
    assert.throws(() => {
      SectionSchemaValidator.validate("IMAGE_GALLERY", {
        items: [{ media: { assetId: validUuid }, url: "https://evil.com/item.jpg" }],
      });
    }, /Client-supplied 'url' or 'storageKey' is strictly forbidden/);

    // 5. CTA_BANNER
    const cta = SectionSchemaValidator.validate("CTA_BANNER", {
      title: "Join Us Today",
      ctaText: "Enroll",
      ctaUrl: "/apply",
      backgroundImage: { assetId: validUuid },
    });
    assert.strictEqual(cta.ctaText, "Enroll");
    assert.strictEqual(cta.backgroundImage.assetId, validUuid);

    // 6. FAQ
    const faq = SectionSchemaValidator.validate("FAQ", {
      items: [{ question: "What are the school hours?", answer: "7:30 AM to 3:30 PM" }],
    });
    assert.strictEqual(faq.items.length, 1);

    // 7. TESTIMONIALS
    const testimonials = SectionSchemaValidator.validate("TESTIMONIALS", {
      items: [{
        quote: "Outstanding academics!",
        authorName: "Mrs. Okon",
        avatarImage: { assetId: validUuid },
      }],
    });
    assert.strictEqual(testimonials.items.length, 1);
    assert.strictEqual(testimonials.items[0].avatarImage.assetId, validUuid);

    // TESTIMONIALS: nested avatar url rejection
    assert.throws(() => {
      SectionSchemaValidator.validate("TESTIMONIALS", {
        items: [{
          quote: "Great!",
          authorName: "Parent",
          avatarImage: { assetId: validUuid, storageKey: "other/secret.png" },
        }],
      });
    }, /Client-supplied media 'url' or 'storageKey' is strictly forbidden/);

    // 8. CONTACT_INFO
    const contact = SectionSchemaValidator.validate("CONTACT_INFO", {
      addressLines: ["123 Academy Way, Victoria Island"],
      phoneNumbers: ["+234 1 234 5678"],
    });
    assert.strictEqual(contact.addressLines.length, 1);

    // 9. STATS_COUNTER
    const stats = SectionSchemaValidator.validate("STATS_COUNTER", {
      stats: [{ label: "Students", value: "1,200", prefix: "", suffix: "+" }],
    });
    assert.strictEqual(stats.stats.length, 1);

    // 10. STAFF_TEAM
    const staff = SectionSchemaValidator.validate("STAFF_TEAM", {
      members: [{
        name: "Dr. Adebayo",
        role: "Principal",
        photo: { assetId: validUuid, altText: "Dr. Adebayo portrait" },
      }],
    });
    assert.strictEqual(staff.members.length, 1);
    assert.strictEqual(staff.members[0].photo.assetId, validUuid);

    // STAFF_TEAM: nested photo url rejection
    assert.throws(() => {
      SectionSchemaValidator.validate("STAFF_TEAM", {
        members: [{
          name: "Teacher",
          role: "Head of Science",
          photo: { assetId: validUuid, url: "https://evil.com/photo.jpg" },
        }],
      });
    }, /Client-supplied media 'url' or 'storageKey' is strictly forbidden/);

    // 11. FEE_TABLE
    const fees = SectionSchemaValidator.validate("FEE_TABLE", {
      currencySymbol: "₦",
      rows: [{ gradeLevel: "JSS 1", tuition: "250,000" }],
    });
    assert.strictEqual(fees.rows.length, 1);

    // 12. NEWS_FEED
    const news = SectionSchemaValidator.validate("NEWS_FEED", {
      items: [{
        headline: "Inter-House Sports 2026",
        date: "2026-11-20",
        summary: "Annual sports festival",
        linkUrl: "/news/sports-2026",
        featuredImage: { assetId: validUuid },
      }],
    });
    assert.strictEqual(news.items.length, 1);
    assert.strictEqual(news.items[0].featuredImage.assetId, validUuid);

    // NEWS_FEED: nested featuredImage url rejection
    assert.throws(() => {
      SectionSchemaValidator.validate("NEWS_FEED", {
        items: [{
          headline: "Notice",
          date: "2026-11-20",
          featuredImage: { assetId: validUuid, url: "https://evil.com/banner.jpg" },
        }],
      });
    }, /Client-supplied media 'url' or 'storageKey' is strictly forbidden/);
  });

  // --- 7. Subdomain Validation & Blacklist ---
  console.log("\n--- 7. Subdomain Validation & Blacklist ---");

  await test("CheckSubdomainDto enforces regex format and rejects reserved names", async () => {
    const validDto = new CheckSubdomainDto();
    validDto.subdomain = "divine-heights";
    assert.strictEqual(validDto.isValidSubdomain(), true);

    const reservedDto = new CheckSubdomainDto();
    reservedDto.subdomain = "admin";
    assert.strictEqual(reservedDto.isValidSubdomain(), false);

    const hyphenStartDto = new CheckSubdomainDto();
    hyphenStartDto.subdomain = "-invalid";
    assert.strictEqual(hyphenStartDto.isValidSubdomain(), false);

    const uppercaseDto = new CheckSubdomainDto();
    uppercaseDto.subdomain = "DivineHeights";
    assert.strictEqual(uppercaseDto.isValidSubdomain(), false);
  });

  console.log("\n================================================================");
  console.log(`  TEST RESULTS: ${passedTests} / ${totalTests} PASSED (Failed: ${failedTests})`);
  console.log("================================================================\n");

  if (failedTests > 0) {
    process.exit(1);
  }
}

runTestSuite().catch((err) => {
  console.error("Test execution aborted with unhandled error:", err);
  process.exit(1);
});
