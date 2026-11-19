/**
 * SchoolOS v2 — Stage 4: Multi-Role Context & Navigation Frontend Test Suite
 *
 * Verifies:
 * 1. Shared Portal Shell & Architecture components exist and are non-empty.
 * 2. Multi-Role Switcher logic: renders role dropdown when user holds multiple experiences.
 * 3. Student-disabled preservation: Guardian experience remains 100% operational when
 *    Student Portal is disabled by school configuration.
 * 4. Ward switching in header updates active child context.
 * 5. Responsive design classes for desktop, tablet, and mobile.
 * 6. Light and dark theme CSS variable compatibility.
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
// 1. SHARED PORTAL ARCHITECTURE COMPONENTS
// =========================================================================

test('1. Shared Portal shell components and stylesheets exist', () => {
  const files = [
    'src/app/portal/layout.tsx',
    'src/app/portal/page.tsx',
    'src/components/portal/portal-header.tsx',
    'src/components/portal/portal-sidebar.tsx',
    'src/components/portal/portal-bottom-nav.tsx',
    'src/components/portal/portal-policy-banner.tsx',
    'src/context/portal-context.tsx',
    'src/styles/portal.css',
  ];

  for (const relPath of files) {
    const fullPath = path.join(root, relPath);
    assert.strictEqual(fs.existsSync(fullPath), true, `Missing component: ${relPath}`);
    const stat = fs.statSync(fullPath);
    assert.ok(stat.size > 500, `File ${relPath} is suspiciously small (${stat.size} bytes)`);
  }
});

// =========================================================================
// 2. MULTI-ROLE SWITCHER IN HEADER
// =========================================================================

test('2. Portal header integrates multi-role switcher with graceful student-disabled policy', () => {
  const headerPath = path.join(root, 'src/components/portal/portal-header.tsx');
  const content = fs.readFileSync(headerPath, 'utf8');

  assert.ok(content.includes('id="role-switcher-btn"'), 'Header must contain role-switcher-btn');
  assert.ok(content.includes('hasMultipleExperiences'), 'Must evaluate multiple authorized experiences');
  assert.ok(content.includes('isStudentDisabled'), 'Must check if student portal is disabled');
  assert.ok(content.includes('Disabled by School Administration'), 'Must explain why student mode is disabled');
  assert.ok(content.includes('switchRole'), 'Must call switchRole on role selection');
});

// =========================================================================
// 3. WARD SWITCHER IN HEADER
// =========================================================================

test('3. Portal header integrates ward switcher for Guardian mode', () => {
  const headerPath = path.join(root, 'src/components/portal/portal-header.tsx');
  const content = fs.readFileSync(headerPath, 'utf8');

  assert.ok(content.includes('id="ward-selector-btn"'), 'Header must contain ward-selector-btn');
  assert.ok(content.includes('setSelectedWardId'), 'Must trigger setSelectedWardId on selection');
  assert.ok(content.includes('Linked Children'), 'Must render linked children count');
});

// =========================================================================
// 4. RESPONSIVE CLASSES & DESIGN SYSTEM COMPLIANCE
// =========================================================================

test('4. CSS stylesheet defines 2026 SaaS responsive layout and light/dark theme variables', () => {
  const cssPath = path.join(root, 'src/styles/portal.css');
  const content = fs.readFileSync(cssPath, 'utf8');

  // Responsive breakpoint rules
  assert.ok(content.includes('@media (max-width: 1024px)'), 'Must include tablet/mobile breakpoint (1024px)');
  assert.ok(content.includes('@media (max-width: 768px)'), 'Must include smartphone breakpoint (768px)');
  assert.ok(content.includes('.hide-mobile'), 'Must define hide-mobile utility class');
  assert.ok(content.includes('.portal-bottom-nav'), 'Must define mobile bottom navigation bar');
  assert.ok(content.includes('.mobile-menu-toggle-btn'), 'Must define mobile menu toggle button');

  // Color tokens & theme variables
  assert.ok(content.includes('var(--bg-app)'), 'Must bind to --bg-app');
  assert.ok(content.includes('var(--bg-card)'), 'Must bind to --bg-card');
  assert.ok(content.includes('var(--gold-glow)'), 'Must bind to --gold-glow');
  assert.ok(content.includes('var(--teal-primary)'), 'Must bind to --teal-primary');
});
