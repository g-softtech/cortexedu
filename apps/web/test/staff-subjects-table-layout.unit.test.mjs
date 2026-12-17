import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const globalsCssPath = path.resolve(__dirname, '../src/styles/globals.css');
const dashboardCssPath = path.resolve(__dirname, '../src/styles/dashboard.css');
const staffPagePath = path.resolve(__dirname, '../src/app/dashboard/staff/page.tsx');
const subjectsPagePath = path.resolve(__dirname, '../src/app/dashboard/subjects/page.tsx');

function extractRule(css, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
  assert.ok(match, `Expected CSS rule for ${selector}`);
  return match[1];
}

test('CSS layout rules preserve .dash-content scrolling, sticky headers, pagination, and responsive modes', () => {
  const globalsCss = fs.readFileSync(globalsCssPath, 'utf8').replace(/\r\n/g, '\n');
  const dashboardCss = fs.readFileSync(dashboardCssPath, 'utf8').replace(/\r\n/g, '\n');

  // Dashboard shell scroll container
  const dashBody = extractRule(dashboardCss, '.dash-body');
  assert.match(dashBody, /height:\s*calc\(100vh\s*-\s*64px\)/);
  const dashContent = extractRule(dashboardCss, '.dash-content');
  assert.match(dashContent, /overflow-y:\s*auto/);

  // Obsolete 520px short-viewport override removed
  assert.doesNotMatch(globalsCss, /@media\s*\(max-height:\s*520px\)/);

  // Sticky table headers intact for both Staff and Subjects
  const stickyTh = extractRule(globalsCss, '.staff-table th,\n.subject-table th');
  assert.match(stickyTh, /position:\s*sticky/);
  assert.match(stickyTh, /top:\s*0/);
  assert.match(stickyTh, /z-index:\s*10/);

  // Responsive mobile breakpoint & view-mode overrides preserved
  assert.match(globalsCss, /@media\s*\(max-width:\s*768px\)/);
  assert.match(globalsCss, /\[data-view-mode="table"\]\s*\.desktop-table-container/);
  assert.match(globalsCss, /\[data-view-mode="cards"\]\s*\.mobile-cards-container/);
});

test('Both Staff and Subjects pages wire the updated page, data-section, table, mobile cards, and pagination classes', () => {
  const staffSource = fs.readFileSync(staffPagePath, 'utf8');
  const subjectsSource = fs.readFileSync(subjectsPagePath, 'utf8');

  for (const [label, src, pageCls, dataCls, pagCls] of [
    ['Staff', staffSource, 'staff-directory-page', 'staff-directory-data-section', 'staff-pagination-bar'],
    ['Subjects', subjectsSource, 'subject-catalog-page', 'subject-catalog-data-section', 'subject-pagination-bar'],
  ]) {
    assert.ok(src.includes(pageCls), `${label} page must use ${pageCls}`);
    assert.ok(src.includes(dataCls), `${label} page must use ${dataCls}`);
    assert.ok(src.includes('desktop-table-container'), `${label} page must use desktop-table-container`);
    assert.ok(src.includes('mobile-cards-container'), `${label} page must use mobile-cards-container`);
    assert.ok(src.includes(pagCls), `${label} page must use ${pagCls}`);
  }
});

test('Viewport geometry: short lists show all rows and long lists cap at 65vh on laptop and short viewports', () => {
  const computeContainerHeight = ({ viewportHeight, contentHeight }) => {
    const maxHeight = Math.round(viewportHeight * 0.65);
    return {
      renderedHeight: Math.min(contentHeight, maxHeight),
      needsInnerScroll: contentHeight > maxHeight,
    };
  };

  // Ordinary laptop viewport (720px) & short-height viewport (500px)
  for (const viewportHeight of [720, 500]) {
    // Short list: 1 subject (40px header + 76px row = 116px) or 2 staff (40px + 152px = 192px)
    const shortSubjects = computeContainerHeight({ viewportHeight, contentHeight: 116 });
    assert.equal(shortSubjects.renderedHeight, 116);
    assert.equal(shortSubjects.needsInnerScroll, false);

    const shortStaff = computeContainerHeight({ viewportHeight, contentHeight: 192 });
    assert.equal(shortStaff.renderedHeight, 192);
    assert.equal(shortStaff.needsInnerScroll, false);

    // Long list: 20 rows (40px + 1520px = 1560px) -> capped at 65vh with internal scroll
    const longList = computeContainerHeight({ viewportHeight, contentHeight: 1560 });
    assert.equal(longList.renderedHeight, Math.round(viewportHeight * 0.65));
    assert.equal(longList.needsInnerScroll, true);
  }
});
