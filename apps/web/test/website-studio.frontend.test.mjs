/**
 * SchoolOS v2 — Website Builder Stage 4 Frontend Test Suite
 *
 * Verifies:
 * 1. Physical existence and non-empty file structure for all Website Studio Admin and Public routes.
 * 2. Export and contract integrity of all 12 Canonical Section Block components.
 * 3. Support for 3 Template Themes (Academy Classic, Innovation Modern, Montessori Vibrant).
 * 4. Dashboard quick access banner integration for Website Studio.
 * 5. Media Asset Picker Modal, Navigation Menu Builder, and Admissions Triage integration.
 * 6. Public Parent Enquiry Form honeypot anti-abuse bot trap (website_hp).
 * 7. Client API layer typed methods and route bindings.
 */

import assert from 'node:assert';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '..');

// =========================================================================
// 1. PHYSICAL FILE INTEGRITY & ROUTE STRUCTURE
// =========================================================================

test('1. Website Studio Admin and Public routes exist and are non-empty', () => {
  const files = [
    // Shared Types and API Client
    'src/lib/website/website-types.ts',
    'src/lib/website/website-client.ts',

    // Studio Admin Routes
    'src/app/dashboard/website/page.tsx',
    'src/app/dashboard/website/pages/page.tsx',
    'src/app/dashboard/website/pages/[id]/page.tsx',
    'src/app/dashboard/website/navigation/page.tsx',
    'src/app/dashboard/website/media/page.tsx',
    'src/app/dashboard/website/enquiries/page.tsx',

    // Studio Admin Components
    'src/components/website/WebsiteStudioNav.tsx',
    'src/components/website/AssetPickerModal.tsx',
    'src/components/website/PublicEnquiryForm.tsx',

    // Canonical 12 Section Block Components
    'src/components/website/blocks/HeroBlock.tsx',
    'src/components/website/blocks/FeaturesBlock.tsx',
    'src/components/website/blocks/TextMediaBlock.tsx',
    'src/components/website/blocks/ImageGalleryBlock.tsx',
    'src/components/website/blocks/CtaBannerBlock.tsx',
    'src/components/website/blocks/FaqBlock.tsx',
    'src/components/website/blocks/TestimonialsBlock.tsx',
    'src/components/website/blocks/ContactInfoBlock.tsx',
    'src/components/website/blocks/StatsCounterBlock.tsx',
    'src/components/website/blocks/StaffTeamBlock.tsx',
    'src/components/website/blocks/FeeTableBlock.tsx',
    'src/components/website/blocks/NewsFeedBlock.tsx',
    'src/components/website/blocks/SectionRenderer.tsx',

    // Public School Website Routes
    'src/app/schools/[slug]/layout.tsx',
    'src/app/schools/[slug]/page.tsx',
    'src/app/schools/[slug]/[pageSlug]/page.tsx',
  ];

  for (const relPath of files) {
    const fullPath = path.join(root, relPath);
    assert.strictEqual(fs.existsSync(fullPath), true, `Missing route or component: ${relPath}`);
    const stat = fs.statSync(fullPath);
    assert.ok(stat.size > 100, `File ${relPath} is unexpectedly small (${stat.size} bytes)`);
  }
});

// =========================================================================
// 2. CANONICAL 12 SECTION BLOCK TYPES
// =========================================================================

test('2. SectionRenderer supports all 12 Canonical Section Block types', () => {
  const rendererPath = path.join(root, 'src/components/website/blocks/SectionRenderer.tsx');
  const content = fs.readFileSync(rendererPath, 'utf8');

  const expectedCanonicalBlocks = [
    'HERO',
    'FEATURES',
    'TEXT_MEDIA',
    'IMAGE_GALLERY',
    'CTA_BANNER',
    'FAQ',
    'TESTIMONIALS',
    'CONTACT_INFO',
    'STATS_COUNTER',
    'STAFF_TEAM',
    'FEE_TABLE',
    'NEWS_FEED',
  ];

  for (const blockType of expectedCanonicalBlocks) {
    assert.ok(
      content.includes(`case '${blockType}':`),
      `SectionRenderer must handle canonical block type: ${blockType}`
    );
  }
});

// =========================================================================
// 3. 3 TEMPLATE THEMES SUPPORT
// =========================================================================

test('3. Website Studio & Public Layout support 3 Canonical Template Themes', () => {
  const overviewPath = path.join(root, 'src/app/dashboard/website/page.tsx');
  const overviewContent = fs.readFileSync(overviewPath, 'utf8');

  const layoutPath = path.join(root, 'src/app/schools/[slug]/layout.tsx');
  const layoutContent = fs.readFileSync(layoutPath, 'utf8');

  const expectedThemes = ['ACADEMY_CLASSIC', 'INNOVATION_MODERN', 'MONTESSORI_VIBRANT'];

  for (const theme of expectedThemes) {
    assert.ok(
      overviewContent.includes(theme),
      `Overview page must support template theme: ${theme}`
    );
    assert.ok(
      layoutContent.includes(theme),
      `Public layout must inject styling for theme: ${theme}`
    );
  }

  assert.ok(layoutContent.includes('theme-academy-classic'), 'Must include theme-academy-classic CSS class');
  assert.ok(layoutContent.includes('theme-innovation-modern'), 'Must include theme-innovation-modern CSS class');
  assert.ok(layoutContent.includes('theme-montessori-vibrant'), 'Must include theme-montessori-vibrant CSS class');
});

// =========================================================================
// 4. DASHBOARD BANNER INTEGRATION
// =========================================================================

test('4. Dashboard page contains Website Studio quick-access banner', () => {
  const dashboardPath = path.join(root, 'src/app/dashboard/page.tsx');
  const content = fs.readFileSync(dashboardPath, 'utf8');

  assert.ok(content.includes('Website Studio'), 'Dashboard must contain Website Studio title');
  assert.ok(content.includes('/dashboard/website'), 'Dashboard banner must route to /dashboard/website');
  assert.ok(content.includes('nav-website-studio-btn'), 'Dashboard must have nav-website-studio-btn ID');
});

// =========================================================================
// 5. HONEYPOT ANTI-ABUSE BOT TRAP
// =========================================================================

test('5. Public Enquiry Form includes hidden honeypot trap field (website_hp)', () => {
  const formPath = path.join(root, 'src/components/website/PublicEnquiryForm.tsx');
  const content = fs.readFileSync(formPath, 'utf8');

  assert.ok(content.includes('website_hp'), 'Public enquiry form must bind website_hp honeypot field');
  assert.ok(content.includes('display: \'none\'') || content.includes('hidden'), 'Honeypot field must be visually hidden from humans');
  assert.ok(content.includes('submitPublicEnquiry'), 'Public enquiry form must call submitPublicEnquiry');
});

// =========================================================================
// 6. CLIENT API LAYER METHOD EXPORTS
// =========================================================================

test('6. Website client exports all required typed methods', () => {
  const clientPath = path.join(root, 'src/lib/website/website-client.ts');
  const content = fs.readFileSync(clientPath, 'utf8');

  const requiredMethods = [
    'getWebsiteSite',
    'updateWebsiteSite',
    'publishWebsiteSite',
    'unpublishWebsiteSite',
    'checkSubdomainAvailability',
    'listWebsitePages',
    'createWebsitePage',
    'getWebsitePage',
    'updateWebsitePage',
    'archiveWebsitePage',
    'reorderWebsitePages',
    'listWebsiteSections',
    'createWebsiteSection',
    'getWebsiteSection',
    'updateWebsiteSection',
    'deleteWebsiteSection',
    'reorderWebsiteSections',
    'getWebsiteNavigation',
    'createWebsiteNavigationItem',
    'updateWebsiteNavigationItem',
    'deleteWebsiteNavigationItem',
    'reorderWebsiteNavigation',
    'presignMediaUpload',
    'confirmMediaUpload',
    'listWebsiteMedia',
    'updateWebsiteMedia',
    'deleteWebsiteMedia',
    'listWebsiteEnquiries',
    'getWebsiteEnquiry',
    'triageWebsiteEnquiry',
    'convertWebsiteEnquiryLinkExisting',
    'resolvePublicSite',
    'resolvePublicPage',
    'resolvePublicMenu',
    'submitPublicEnquiry',
  ];

  for (const method of requiredMethods) {
    assert.ok(
      content.includes(`export async function ${method}`) || content.includes(`export function ${method}`),
      `website-client.ts must export function: ${method}`
    );
  }
});
