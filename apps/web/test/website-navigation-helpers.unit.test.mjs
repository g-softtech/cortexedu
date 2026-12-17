import test from 'node:test';
import assert from 'node:assert/strict';
import {
  shouldShowBuiltInHomeLink,
  getSubPageHeaderConfig,
} from '../src/components/website/navigation-helpers.ts';

const normalizeUrl = (slug) => (url) => {
  if (!url || url === '/') return `/schools/${slug}`;
  if (url.startsWith('/schools/')) return url;
  return `/schools/${slug}/${url.replace(/^\/+/, '')}`;
};

test('shouldShowBuiltInHomeLink returns true when headerMenu is empty or has no Home item', () => {
  const norm = normalizeUrl('demo-academy');
  assert.equal(shouldShowBuiltInHomeLink([], 'demo-academy', norm), true);
  assert.equal(
    shouldShowBuiltInHomeLink(
      [
        { label: 'About Us', url: '/about' },
        { label: 'Contact', url: '/contact' },
      ],
      'demo-academy',
      norm
    ),
    true
  );
});

test('shouldShowBuiltInHomeLink returns false when headerMenu already includes a Home item by label or URL', () => {
  const norm = normalizeUrl('demo-academy');
  assert.equal(
    shouldShowBuiltInHomeLink(
      [
        { label: 'Home', url: '/home' },
        { label: 'About Us', url: '/about' },
      ],
      'demo-academy',
      norm
    ),
    false
  );

  assert.equal(
    shouldShowBuiltInHomeLink(
      [
        { label: 'Welcome', url: '/' },
        { label: 'Contact', url: '/contact' },
      ],
      'demo-academy',
      norm
    ),
    false
  );
});

test('getSubPageHeaderConfig hides Page Header Banner when first section is HERO_BANNER or HERO', () => {
  assert.deepEqual(
    getSubPageHeaderConfig(
      { title: 'About Us', metaTitle: 'Our Story' },
      [{ type: 'HERO_BANNER' }, { type: 'ABOUT_INTRO' }]
    ),
    { showPageHeaderBanner: false, pillText: 'Our Story' }
  );

  assert.deepEqual(
    getSubPageHeaderConfig({ title: 'About Us', metaTitle: null }, [{ type: 'HERO' }]),
    { showPageHeaderBanner: false, pillText: null }
  );
});

test('getSubPageHeaderConfig disables default Page Header Banner globally for all interior pages', () => {
  assert.deepEqual(
    getSubPageHeaderConfig(
      { title: 'Contact', metaTitle: 'contact' },
      [{ type: 'CONTACT_LOCATION' }]
    ),
    { showPageHeaderBanner: false, pillText: null }
  );

  assert.deepEqual(
    getSubPageHeaderConfig({ title: 'Contact', metaTitle: null }, []),
    { showPageHeaderBanner: false, pillText: null }
  );

  assert.deepEqual(
    getSubPageHeaderConfig(
      { title: 'Admissions', metaTitle: 'Apply Now' },
      [{ type: 'ABOUT_INTRO' }]
    ),
    { showPageHeaderBanner: false, pillText: 'Apply Now' }
  );
});
