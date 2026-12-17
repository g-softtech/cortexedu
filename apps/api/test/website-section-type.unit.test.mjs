import test from 'node:test';
import assert from 'node:assert/strict';
import { WebsiteRepository } from '../dist/modules/website/repositories/website.repository.js';

test('WebsiteRepository.createSection maps all 12 canonical section types to valid Prisma WebsiteSectionType values', async () => {
  const expected = {
    HERO: 'HERO_BANNER',
    FEATURES: 'FEATURES_GRID',
    TEXT_MEDIA: 'ABOUT_INTRO',
    IMAGE_GALLERY: 'PHOTO_GALLERY',
    CTA_BANNER: 'ADMISSIONS_CTA',
    FAQ: 'FAQ_ACCORDION',
    TESTIMONIALS: 'TESTIMONIALS',
    CONTACT_INFO: 'CONTACT_LOCATION',
    STATS_COUNTER: 'STATS_COUNTER',
    STAFF_TEAM: 'STAFF_GRID',
    FEE_TABLE: 'ACADEMICS_SHOWCASE',
    NEWS_FEED: 'RICH_TEXT',
  };

  for (const [canonical, prismaType] of Object.entries(expected)) {
    let capturedData = null;
    const repo = new WebsiteRepository({
      websiteSection: {
        create: async ({ data }) => {
          capturedData = data;
          return { id: 'sec-1', ...data };
        },
      },
    });
    await repo.createSection('t-1', 's-1', 'p-1', {
      type: canonical,
      title: canonical,
      content: { sample: true },
    });
    assert.equal(capturedData.type, prismaType, `Expected ${canonical} -> ${prismaType}`);
  }
});

test('WebsiteRepository.createSection passes through existing supported section types unchanged', async () => {
  let capturedData = null;
  const fakePrisma = {
    websiteSection: {
      create: async ({ data }) => {
        capturedData = data;
        return { id: 'sec-2', ...data };
      },
    },
  };

  const repo = new WebsiteRepository(fakePrisma);
  await repo.createSection('t-1', 's-1', 'p-1', {
    type: 'HERO_BANNER',
    title: 'Hero',
    content: { heading: 'Hello' },
  });

  assert.equal(capturedData.type, 'HERO_BANNER');
});
