import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveWebsiteUploadUrl,
  validateWebsiteMediaFile,
  getRecommendedImageDimensionsHint,
  MAX_WEBSITE_IMAGE_BYTES,
} from '../src/components/website/media-upload-helpers.ts';

test('resolveWebsiteUploadUrl resolves relative API URLs against API base and preserves absolute URLs', () => {
  assert.equal(
    resolveWebsiteUploadUrl('/api/v1/website/media/local-upload?key=abc', 'http://localhost:3005'),
    'http://localhost:3005/api/v1/website/media/local-upload?key=abc'
  );
  assert.equal(
    resolveWebsiteUploadUrl('https://r2.example.com/bucket/hero.png?sig=1', 'http://localhost:3005'),
    'https://r2.example.com/bucket/hero.png?sig=1'
  );
});

test('validateWebsiteMediaFile rejects PDFs in imageOnly mode and accepts PNG/JPG/WEBP within 5 MB', () => {
  const pdfRes = validateWebsiteMediaFile(
    { name: 'Receipt.pdf', size: 2048, type: 'application/pdf' },
    { imageOnly: true }
  );
  assert.equal(pdfRes.valid, false);
  assert.match(pdfRes.error || '', /PNG, JPG\/JPEG, and WEBP/i);

  for (const [name, type] of [
    ['hero.png', 'image/png'],
    ['campus.jpg', 'image/jpeg'],
    ['banner.webp', 'image/webp'],
  ]) {
    const ok = validateWebsiteMediaFile({ name, size: 1024, type }, { imageOnly: true });
    assert.equal(ok.valid, true, `Expected ${name} to be valid`);
  }

  const bigImg = validateWebsiteMediaFile(
    { name: 'huge.png', size: MAX_WEBSITE_IMAGE_BYTES + 1, type: 'image/png' },
    { imageOnly: true }
  );
  assert.equal(bigImg.valid, false);
  assert.match(bigImg.error || '', /5 MB/i);
});

test('getRecommendedImageDimensionsHint returns tailored pixel dimensions for logo, favicon, hero, and editorial', () => {
  assert.match(getRecommendedImageDimensionsHint('Select School Logo'), /400 × 400 px/);
  assert.match(getRecommendedImageDimensionsHint('Select Browser Favicon'), /64 × 64 px/);
  assert.match(getRecommendedImageDimensionsHint('Choose Hero Background Image'), /1920 × 900 px/);
  assert.match(getRecommendedImageDimensionsHint('Editorial Image'), /1200 × 800 px/);
});
