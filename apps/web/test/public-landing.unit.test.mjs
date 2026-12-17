import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const webRoot = path.resolve(import.meta.dirname, '..');

test('CortexEdu public landing page renders required sections, CTAs, and omits SchoolOS & platform pricing', () => {
  const src = fs.readFileSync(path.join(webRoot, 'src/app/page.tsx'), 'utf8');
  assert.ok(src.includes('CortexEdu'));
  assert.ok(!src.includes('SchoolOS'), 'Landing page must not display SchoolOS branding');
  assert.ok(src.includes('School Management, Simplified.'));
  assert.ok(src.includes('Everything Your School Needs. All in One Place.'));
  assert.ok(src.includes('Less Administrative Stress. More Control Over Your School.'));
  assert.ok(src.includes('See How Everything Works Together.'));
  assert.ok(src.includes('Get Your School Started with CortexEdu.'));
  assert.ok(src.includes('Your School Deserves Better Tools.'));
  assert.ok(src.includes('Request a Demo'));
  assert.ok(src.includes('Apply for CortexEdu'));
  assert.ok(src.includes('/apply'));
  assert.ok(src.includes('/login'));
  assert.ok(src.includes('/images/hero-schoolgirl.jpg'));
  assert.ok(!src.includes('1,000'), 'Must not disclose platform per-child fee publicly');
});
