import test from 'node:test';
import assert from 'node:assert/strict';
import {
  contrastRatio,
  pickAccessibleForeground,
  buildPublicPaletteCssVars,
  resolveSectionCssVariables,
  resolvePageBackgroundCssVars,
  buildSimplifiedSiteThemeVars,
  resolveEffectivePublicTheme,
  getPublicThemeStorageKey,
} from '../src/components/website/branding-helpers.ts';

test('contrastRatio computes accurate WCAG 2.1 ratios and pickAccessibleForeground meets 4.5:1', () => {
  const bw = contrastRatio('#000000', '#FFFFFF');
  assert.ok(Math.abs(bw - 21) < 0.01, `Expected 21:1, got ${bw}`);

  // Dark navy background -> light foreground (#F8FAFC)
  const darkRes = pickAccessibleForeground('#1E3A8A');
  assert.equal(darkRes.foreground, '#F8FAFC');
  assert.ok(darkRes.ratio >= 4.5, `Expected >= 4.5:1 on #1E3A8A, got ${darkRes.ratio}`);
  assert.equal(darkRes.meetsNormalText, true);

  // Bright lime/yellow background -> dark foreground (#0F172A)
  const brightRes = pickAccessibleForeground('#0FFF2B');
  assert.equal(brightRes.foreground, '#0F172A');
  assert.ok(brightRes.ratio >= 4.5, `Expected >= 4.5:1 on #0FFF2B, got ${brightRes.ratio}`);
  assert.equal(brightRes.meetsNormalText, true);
});

test('resolveSectionCssVariables preserves existing sections when styles are omitted or INHERIT', () => {
  const palette = { primaryColor: '#1E8A5B', secondaryColor: '#8D960D', accentColor: '#F59E0B' };
  assert.deepEqual(resolveSectionCssVariables(undefined, palette), {});
  assert.deepEqual(resolveSectionCssVariables(null, palette), {});
  assert.deepEqual(resolveSectionCssVariables({ backgroundMode: 'INHERIT' }, palette), {});
});

test('resolveSectionCssVariables resolves PRIMARY, SECONDARY, ACCENT, and CUSTOM with accessible contrast', () => {
  const palette = { primaryColor: '#1E8A5B', secondaryColor: '#8D960D', accentColor: '#F59E0B' };

  const primaryVars = resolveSectionCssVariables({ backgroundMode: 'PRIMARY' }, palette);
  assert.equal(primaryVars['--section-bg'], '#1E8A5B');
  assert.ok(primaryVars['--section-fg']);
  assert.ok(primaryVars['--section-surface']);

  const secondaryVars = resolveSectionCssVariables({ backgroundMode: 'SECONDARY' }, palette);
  assert.equal(secondaryVars['--section-bg'], '#8D960D');

  const accentVars = resolveSectionCssVariables({ backgroundMode: 'ACCENT' }, palette);
  assert.equal(accentVars['--section-bg'], '#F59E0B');
  assert.equal(accentVars['--section-fg'], '#0F172A');

  const customVars = resolveSectionCssVariables(
    { backgroundMode: 'CUSTOM', customBackgroundColor: '#112233' },
    palette
  );
  assert.equal(customVars['--section-bg'], '#112233');
  assert.equal(customVars['--section-fg'], '#F8FAFC');
});

test('buildPublicPaletteCssVars emits primary, secondary, accent, soft tints, and accessible fg tokens', () => {
  const vars = buildPublicPaletteCssVars({
    primaryColor: '#1E8A5B',
    secondaryColor: '#8D960D',
    accentColor: '#F59E0B',
  });
  assert.equal(vars['--school-primary'], '#1E8A5B');
  assert.equal(vars['--school-secondary'], '#8D960D');
  assert.equal(vars['--school-accent'], '#F59E0B');
  assert.ok(vars['--school-primary-fg']);
  assert.ok(vars['--school-secondary-soft'].startsWith('rgba('));
});

test('resolvePageBackgroundCssVars preserves default Light/Dark canvas when omitted or DEFAULT_THEME', () => {
  const palette = { primaryColor: '#1E8A5B', secondaryColor: '#8D960D', accentColor: '#F59E0B' };
  assert.deepEqual(resolvePageBackgroundCssVars(undefined, palette), {});
  assert.deepEqual(resolvePageBackgroundCssVars(null, palette), {});
  assert.deepEqual(
    resolvePageBackgroundCssVars({ pageBackgroundMode: 'DEFAULT_THEME' }, palette),
    {}
  );
  assert.deepEqual(
    resolvePageBackgroundCssVars({ pageBackgroundMode: 'CUSTOM', pageBackgroundColor: 'bad' }, palette),
    {}
  );
});

test('resolvePageBackgroundCssVars resolves PRIMARY, SECONDARY, and CUSTOM with WCAG accessible foreground & surfaces', () => {
  const palette = { primaryColor: '#1E3A8A', secondaryColor: '#EAB308', accentColor: '#F59E0B' };

  const primaryVars = resolvePageBackgroundCssVars({ pageBackgroundMode: 'PRIMARY' }, palette);
  assert.equal(primaryVars['--site-bg'], '#1E3A8A');
  assert.equal(primaryVars['--site-fg'], '#F8FAFC');
  assert.ok(contrastRatio(primaryVars['--site-bg'], primaryVars['--site-fg']) >= 4.5);
  assert.ok(primaryVars['--site-surface']);
  assert.ok(primaryVars['--site-border']);
  assert.ok(primaryVars['--site-banner-bg']);
  assert.ok(contrastRatio(primaryVars['--site-banner-bg'], primaryVars['--site-banner-fg']) >= 4.5);

  const secondaryVars = resolvePageBackgroundCssVars({ pageBackgroundMode: 'SECONDARY' }, palette);
  assert.equal(secondaryVars['--site-bg'], '#EAB308');
  assert.equal(secondaryVars['--site-fg'], '#0F172A');
  assert.ok(contrastRatio(secondaryVars['--site-bg'], secondaryVars['--site-fg']) >= 4.5);

  const customVars = resolvePageBackgroundCssVars(
    { pageBackgroundMode: 'CUSTOM', pageBackgroundColor: '#0f172a' },
    palette
  );
  assert.equal(customVars['--site-bg'], '#0F172A');
  assert.equal(customVars['--site-fg'], '#F8FAFC');
  assert.ok(contrastRatio(customVars['--site-bg'], customVars['--site-fg']) >= 4.5);

  // Section override still produces independent --section-* tokens
  const sectionVars = resolveSectionCssVariables({ backgroundMode: 'ACCENT' }, palette);
  assert.equal(sectionVars['--section-bg'], '#F59E0B');
  assert.equal(sectionVars['--section-fg'], '#0F172A');
});

test('buildSimplifiedSiteThemeVars applies Royal Blue, Gold, Teal roles with WCAG >= 4.5:1 contrast in Light and Dark modes', () => {
  const palette = {
    primaryColor: '#1D4ED8',
    secondaryColor: '#EAB308',
    accentColor: '#0F766E',
  };

  for (const mode of ['LIGHT', 'DARK']) {
    const vars = buildSimplifiedSiteThemeVars(palette, mode);

    // Brand tokens stay intact across Light and Dark
    assert.equal(vars['--school-primary'], '#1D4ED8');
    assert.equal(vars['--school-secondary'], '#EAB308');
    assert.equal(vars['--school-accent'], '#0F766E');
    assert.equal(vars['--site-accent'], '#0F766E');

    // Distinct Secondary treatments (cards vs forms vs inputs vs banners vs buttons)
    assert.notEqual(vars['--site-surface'], vars['--site-btn-bg']);
    assert.notEqual(vars['--site-input-bg'], vars['--site-form-bg']);
    assert.notEqual(vars['--site-banner-bg'], vars['--site-bg']);

    // WCAG >= 4.5:1 text contrast on every surface
    const pairs = [
      ['--site-bg', '--site-fg'],
      ['--site-bg', '--site-muted'],
      ['--site-bg-alt', '--site-alt-fg'],
      ['--site-footer-bg', '--site-footer-fg'],
      ['--site-surface', '--site-surface-fg'],
      ['--site-surface', '--site-surface-muted'],
      ['--site-form-bg', '--site-form-fg'],
      ['--site-input-bg', '--site-input-fg'],
      ['--site-banner-bg', '--site-banner-fg'],
      ['--site-btn-bg', '--site-btn-fg'],
      ['--site-btn-sec-bg', '--site-btn-sec-fg'],
    ];
    for (const [bgKey, fgKey] of pairs) {
      const ratio = contrastRatio(vars[bgKey], vars[fgKey]);
      assert.ok(ratio >= 4.5, `${mode} ${bgKey}/${fgKey} contrast ${ratio.toFixed(2)} < 4.5`);
    }

    // Input boundary >= 3.0:1
    const inputBorderRatio = contrastRatio(vars['--site-input-bg'], vars['--site-input-border']);
    assert.ok(inputBorderRatio >= 3.0, `${mode} input border contrast ${inputBorderRatio.toFixed(2)} < 3.0`);
  }
});

test('buildSimplifiedSiteThemeVars handles edge palettes (neon primary, identical primary & secondary) with button separation', () => {
  const sameColors = buildSimplifiedSiteThemeVars(
    { primaryColor: '#1D4ED8', secondaryColor: '#1D4ED8', accentColor: '#F59E0B' },
    'LIGHT'
  );
  assert.ok(
    contrastRatio(sameColors['--site-bg'], sameColors['--site-btn-bg']) >= 2.2,
    'Button must separate from page background even when Primary === Secondary'
  );
  assert.ok(contrastRatio(sameColors['--site-btn-bg'], sameColors['--site-btn-fg']) >= 4.5);

  const neonPrimary = buildSimplifiedSiteThemeVars(
    { primaryColor: '#C5F80D', secondaryColor: '#0D9488', accentColor: '#F59E0B' },
    'LIGHT'
  );
  assert.ok(contrastRatio(neonPrimary['--site-bg'], neonPrimary['--site-fg']) >= 4.5);
  assert.ok(contrastRatio(neonPrimary['--site-input-bg'], neonPrimary['--site-input-fg']) >= 4.5);
});

test('resolveEffectivePublicTheme follows Studio default and scopes visitor override per school', () => {
  // First visit (no visitor override): uses school Studio default
  assert.equal(resolveEffectivePublicTheme('LIGHT', null), 'LIGHT');
  assert.equal(resolveEffectivePublicTheme('DARK', null), 'DARK');
  assert.equal(resolveEffectivePublicTheme(undefined, null), 'DARK');

  // Visitor override wins locally without changing Studio default
  assert.equal(resolveEffectivePublicTheme('LIGHT', 'DARK'), 'DARK');
  assert.equal(resolveEffectivePublicTheme('DARK', 'LIGHT'), 'LIGHT');

  // Changing Studio default updates visitors without an override
  assert.equal(resolveEffectivePublicTheme('LIGHT', undefined), 'LIGHT');

  // Visitor storage key is scoped to school slug
  assert.equal(getPublicThemeStorageKey('academy-a'), 'schoolos_public_theme_academy-a');
  assert.notEqual(getPublicThemeStorageKey('academy-a'), getPublicThemeStorageKey('academy-b'));
});
