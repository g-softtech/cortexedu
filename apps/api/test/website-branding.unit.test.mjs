import test from 'node:test';
import assert from 'node:assert/strict';
import { WebsiteSitesService } from '../dist/modules/website/services/website-sites.service.js';

const SITE_ID = '11111111-1111-4111-8111-111111111111';

function createServiceMocks({ assetsById = {}, existingBranding = null } = {}) {
  const calls = {
    updateSite: [],
    upsertSchoolBranding: [],
    auditLog: [],
  };

  const existingSite = {
    id: SITE_ID,
    tenantId: 't-1',
    schoolId: 's-1',
    subdomain: 'demo-academy',
    title: 'Demo Academy',
    templateTheme: 'ACADEMY_CLASSIC',
    faviconUrl: 'https://old.example.com/favicon.png',
  };

  const repo = {
    findSiteById: async () => existingSite,
    transaction: async (cb) => cb(repo),
    findMediaAssetById: async (_t, _s, assetId) => assetsById[assetId] || null,
    updateSite: async (_t, _s, _id, data) => {
      calls.updateSite.push(data);
      return { ...existingSite, ...data };
    },
    upsertSchoolBranding: async (_t, _s, data) => {
      calls.upsertSchoolBranding.push(data);
      return { ...(existingBranding || {}), ...data };
    },
  };

  const auditService = {
    log: async (entry) => {
      calls.auditLog.push(entry);
    },
  };

  const storageProvider = {
    getPublicUrl: (key) => `http://localhost:3005/api/v1/website/media/local-file?key=${encodeURIComponent(key)}`,
  };

  const service = new WebsiteSitesService(repo, auditService, undefined, storageProvider);
  return { service, calls, siteId: existingSite.id };
}

test('WebsiteSitesService.updateSite persists logoAssetId, faviconAssetId, and colors via SchoolBranding and WebsiteSite', async () => {
  const logoId = '22222222-2222-4222-8222-222222222222';
  const faviconId = '33333333-3333-4333-8333-333333333333';
  const { service, calls, siteId } = createServiceMocks({
    assetsById: {
      [logoId]: { id: logoId, siteId: SITE_ID, storageKey: 't-1/s-1/logo.png', mimeType: 'image/png', isUsable: true },
      [faviconId]: { id: faviconId, siteId: SITE_ID, storageKey: 't-1/s-1/fav.webp', mimeType: 'image/webp', isUsable: true },
    },
  });

  await service.updateSite(
    't-1',
    's-1',
    siteId,
    {
      title: 'Updated Title',
      branding: {
        logoAssetId: logoId,
        faviconAssetId: faviconId,
        primaryColor: '#1E3A8A',
        secondaryColor: '#D97706',
        accentColor: '#0D9488',
      },
    },
    'user-1'
  );

  assert.equal(
    calls.updateSite[0].faviconUrl,
    'http://localhost:3005/api/v1/website/media/local-file?key=t-1%2Fs-1%2Ffav.webp'
  );
  assert.deepEqual(calls.upsertSchoolBranding[0], {
    logoUrl: 'http://localhost:3005/api/v1/website/media/local-file?key=t-1%2Fs-1%2Flogo.png',
    primaryColor: '#1E3A8A',
    secondaryColor: '#D97706',
    accentColor: '#0D9488',
  });
});

test('WebsiteSitesService.updateSite preserves existing branding when omitted and clears assets when null/empty', async () => {
  const { service, calls, siteId } = createServiceMocks();

  // Omitted branding: upsertSchoolBranding should not be called, faviconUrl remains undefined
  await service.updateSite('t-1', 's-1', siteId, { title: 'Only Title' }, 'user-1');
  assert.equal(calls.upsertSchoolBranding.length, 0);
  assert.equal(calls.updateSite[0].faviconUrl, undefined);

  // Explicit clear with null / ""
  await service.updateSite(
    't-1',
    's-1',
    siteId,
    { branding: { logoAssetId: null, faviconAssetId: '' } },
    'user-1'
  );
  assert.equal(calls.updateSite[1].faviconUrl, null);
  assert.equal(calls.upsertSchoolBranding[0].logoUrl, null);
});

test('WebsiteSitesService.updateSite rejects invalid UUID, missing/cross-site asset, and non-image asset', async () => {
  const otherSiteAsset = '44444444-4444-4444-8444-444444444444';
  const pdfAsset = '55555555-5555-4555-8555-555555555555';
  const { service, siteId } = createServiceMocks({
    assetsById: {
      [otherSiteAsset]: { id: otherSiteAsset, siteId: 'other-site', storageKey: 'k', mimeType: 'image/png', isUsable: true },
      [pdfAsset]: { id: pdfAsset, siteId: SITE_ID, storageKey: 'k.pdf', mimeType: 'application/pdf', isUsable: true },
    },
  });

  await assert.rejects(
    () => service.updateSite('t-1', 's-1', siteId, { branding: { logoAssetId: 'not-a-uuid' } }, 'user-1'),
    /valid UUID/i
  );

  await assert.rejects(
    () =>
      service.updateSite(
        't-1',
        's-1',
        siteId,
        { branding: { logoAssetId: '66666666-6666-4666-8666-666666666666' } },
        'user-1'
      ),
    /not found or belongs to a different/i
  );

  await assert.rejects(
    () => service.updateSite('t-1', 's-1', siteId, { branding: { logoAssetId: otherSiteAsset } }, 'user-1'),
    /different school\/site/i
  );

  await assert.rejects(
    () => service.updateSite('t-1', 's-1', siteId, { branding: { logoAssetId: pdfAsset } }, 'user-1'),
    /eligible image/i
  );
});
