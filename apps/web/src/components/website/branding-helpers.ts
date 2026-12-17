export type PageBackgroundMode =
  | 'DEFAULT_THEME'
  | 'PRIMARY'
  | 'SECONDARY'
  | 'CUSTOM';

export type WebsiteThemeMode = 'LIGHT' | 'DARK';

export interface SiteThemeConfig {
  websiteThemeMode?: WebsiteThemeMode;
  pageBackgroundMode?: PageBackgroundMode;
  pageBackgroundColor?: string | null;
}

export type SectionBackgroundMode =
  | 'INHERIT'
  | 'PRIMARY'
  | 'SECONDARY'
  | 'ACCENT'
  | 'CUSTOM';

export interface SectionStylesConfig {
  backgroundMode?: SectionBackgroundMode;
  customBackgroundColor?: string;
}

export interface SchoolBrandPalette {
  primaryColor?: string;
  secondaryColor?: string;
  accentColor?: string;
}

const HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export function isValidHexColor(hex?: string | null): hex is string {
  return typeof hex === 'string' && HEX_COLOR_RE.test(hex.trim());
}

export function normalizeHexColor(hex: string): string {
  const clean = hex.trim();
  if (clean.length === 4) {
    const [, r, g, b] = clean;
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return clean.toUpperCase();
}

export function parseHexColor(hex: string): { r: number; g: number; b: number } | null {
  if (!isValidHexColor(hex)) return null;
  const full = normalizeHexColor(hex).slice(1);
  return {
    r: parseInt(full.slice(0, 2), 16),
    g: parseInt(full.slice(2, 4), 16),
    b: parseInt(full.slice(4, 6), 16),
  };
}

export function hexToRgba(hex: string, alpha: number, fallback = 'rgba(30, 58, 138, 0.16)'): string {
  const rgb = parseHexColor(hex);
  if (!rgb) return fallback;
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})`;
}

function mixHexColors(hexA: string, hexB: string, weightB: number): string {
  const a = parseHexColor(hexA);
  const b = parseHexColor(hexB);
  if (!a || !b) return hexA;
  const w = Math.max(0, Math.min(1, weightB));
  const r = Math.round(a.r * (1 - w) + b.r * w);
  const g = Math.round(a.g * (1 - w) + b.g * w);
  const bl = Math.round(a.b * (1 - w) + b.b * w);
  const toHex = (n: number) => n.toString(16).padStart(2, '0').toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(bl)}`;
}

/**
 * Derives a complementary tonal surface shade from a chosen page background
 * so banner/CTA cards harmonize with any brand background color while keeping WCAG >= 4.5:1 text.
 */
export function deriveComplementaryBannerColors(bgHex: string): {
  bannerBg: string;
  bannerBgEnd: string;
  bannerFg: string;
  bannerMuted: string;
  bannerBorder: string;
} {
  const lum = relativeLuminance(bgHex);
  // For very dark backgrounds, lift slightly toward a rich tonal tint; for bright/medium backgrounds, deepen into a rich shade of the same hue.
  const bannerBg =
    lum < 0.06
      ? mixHexColors(bgHex, '#FFFFFF', 0.14)
      : mixHexColors(bgHex, '#020617', lum > 0.35 ? 0.58 : 0.42);
  const bannerBgEnd =
    lum < 0.06
      ? mixHexColors(bgHex, '#020617', 0.35)
      : mixHexColors(bgHex, '#020617', lum > 0.35 ? 0.74 : 0.62);

  const contrast = pickAccessibleForeground(bannerBg);
  return {
    bannerBg,
    bannerBgEnd,
    bannerFg: contrast.foreground,
    bannerMuted: contrast.muted,
    bannerBorder: mixHexColors(bgHex, contrast.foreground, 0.28),
  };
}

/**
 * Computes WCAG 2.1 relative luminance for an sRGB color.
 */
export function relativeLuminance(hex: string): number {
  const rgb = parseHexColor(hex);
  if (!rgb) return 0;
  const toLinear = (channel: number) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  const r = toLinear(rgb.r);
  const g = toLinear(rgb.g);
  const b = toLinear(rgb.b);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Computes WCAG 2.1 contrast ratio between two hex colors (1:1 to 21:1).
 */
export function contrastRatio(hexA: string, hexB: string): number {
  const lA = relativeLuminance(hexA);
  const lB = relativeLuminance(hexB);
  const lighter = Math.max(lA, lB);
  const darker = Math.min(lA, lB);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Selects the highest-contrast accessible foreground (#0F172A or #F8FAFC)
 * for a given background hex color (targeting >= 4.5:1 normal, >= 3:1 large).
 */
export function pickAccessibleForeground(
  bgHex: string,
  darkCandidate = '#0F172A',
  lightCandidate = '#F8FAFC'
): {
  foreground: string;
  muted: string;
  surface: string;
  border: string;
  ratio: number;
  meetsNormalText: boolean;
  meetsLargeText: boolean;
} {
  const darkRatio = contrastRatio(bgHex, darkCandidate);
  const lightRatio = contrastRatio(bgHex, lightCandidate);
  let useDarkText = darkRatio >= lightRatio;
  let foreground = useDarkText ? darkCandidate : lightCandidate;
  let ratio = Math.max(darkRatio, lightRatio);

  if (ratio < 4.5) {
    const pureDarkRatio = contrastRatio(bgHex, '#000000');
    const pureLightRatio = contrastRatio(bgHex, '#FFFFFF');
    useDarkText = pureDarkRatio >= pureLightRatio;
    foreground = useDarkText ? '#000000' : '#FFFFFF';
    ratio = Math.max(pureDarkRatio, pureLightRatio);
  }

  // Pick a muted secondary text color that still meets >= 4.5:1 when possible
  const mutedCandidate = useDarkText ? '#334155' : '#CBD5E1';
  const mutedRatio = contrastRatio(bgHex, mutedCandidate);
  const muted = mutedRatio >= 4.5 ? mutedCandidate : foreground;

  const surface = useDarkText
    ? 'rgba(255, 255, 255, 0.86)'
    : 'rgba(15, 23, 42, 0.78)';
  const border = useDarkText
    ? 'rgba(15, 23, 42, 0.18)'
    : 'rgba(255, 255, 255, 0.18)';

  return {
    foreground,
    muted,
    surface,
    border,
    ratio,
    meetsNormalText: ratio >= 4.5,
    meetsLargeText: ratio >= 3.0,
  };
}

export function buildPublicPaletteCssVars(palette: SchoolBrandPalette): Record<string, string> {
  const primary = isValidHexColor(palette.primaryColor) ? palette.primaryColor : '#1E3A8A';
  const secondary = isValidHexColor(palette.secondaryColor) ? palette.secondaryColor : '#0D9488';
  const accent = isValidHexColor(palette.accentColor) ? palette.accentColor : '#F59E0B';

  return {
    '--school-primary': primary,
    '--school-secondary': secondary,
    '--school-accent': accent,
    '--school-primary-fg': pickAccessibleForeground(primary).foreground,
    '--school-secondary-fg': pickAccessibleForeground(secondary).foreground,
    '--school-accent-fg': pickAccessibleForeground(accent).foreground,
    '--school-primary-soft': hexToRgba(primary, 0.18),
    '--school-secondary-soft': hexToRgba(secondary, 0.18),
    '--school-accent-soft': hexToRgba(accent, 0.18),
  };
}

export function resolveSectionBackgroundHex(
  styles: SectionStylesConfig | null | undefined,
  palette: SchoolBrandPalette
): string | null {
  const mode = styles?.backgroundMode;
  if (!mode || mode === 'INHERIT') return null;
  if (mode === 'PRIMARY') {
    return isValidHexColor(palette.primaryColor) ? palette.primaryColor : '#1E3A8A';
  }
  if (mode === 'SECONDARY') {
    return isValidHexColor(palette.secondaryColor) ? palette.secondaryColor : '#0D9488';
  }
  if (mode === 'ACCENT') {
    return isValidHexColor(palette.accentColor) ? palette.accentColor : '#F59E0B';
  }
  if (mode === 'CUSTOM' && isValidHexColor(styles?.customBackgroundColor)) {
    return styles.customBackgroundColor;
  }
  return null;
}

export function resolveSectionCssVariables(
  styles: SectionStylesConfig | null | undefined,
  palette: SchoolBrandPalette
): Record<string, string> {
  const bgHex = resolveSectionBackgroundHex(styles, palette);
  if (!bgHex) return {};

  const contrast = pickAccessibleForeground(bgHex);
  return {
    '--section-bg': bgHex,
    '--section-fg': contrast.foreground,
    '--section-muted': contrast.muted,
    '--section-surface': contrast.surface,
    '--section-border': contrast.border,
  };
}

/**
 * Resolves the active global page background hex color for non-default modes.
 * Returns null for omitted or DEFAULT_THEME so existing Light/Dark canvases stay unchanged.
 */
export function resolvePageBackgroundHex(
  themeConfig: SiteThemeConfig | null | undefined,
  palette: SchoolBrandPalette
): string | null {
  const mode = themeConfig?.pageBackgroundMode;
  if (!mode || mode === 'DEFAULT_THEME') return null;
  if (mode === 'PRIMARY') {
    return isValidHexColor(palette.primaryColor)
      ? normalizeHexColor(palette.primaryColor)
      : '#1E3A8A';
  }
  if (mode === 'SECONDARY') {
    return isValidHexColor(palette.secondaryColor)
      ? normalizeHexColor(palette.secondaryColor)
      : '#0D9488';
  }
  if (mode === 'CUSTOM' && isValidHexColor(themeConfig?.pageBackgroundColor)) {
    return normalizeHexColor(themeConfig.pageBackgroundColor);
  }
  return null;
}

/**
 * Computes contrast-aware CSS variables for the global page shell.
 * Returns {} for DEFAULT_THEME / absent themeConfig to preserve backward compatibility.
 */
export function resolvePageBackgroundCssVars(
  themeConfig: SiteThemeConfig | null | undefined,
  palette: SchoolBrandPalette
): Record<string, string> {
  const bgHex = resolvePageBackgroundHex(themeConfig, palette);
  if (!bgHex) return {};

  const contrast = pickAccessibleForeground(bgHex);
  const banner = deriveComplementaryBannerColors(bgHex);
  return {
    '--site-bg': bgHex,
    '--site-fg': contrast.foreground,
    '--site-muted': contrast.muted,
    '--site-surface': contrast.surface,
    '--site-border': contrast.border,
    '--site-banner-bg': banner.bannerBg,
    '--site-banner-bg-end': banner.bannerBgEnd,
    '--site-banner-fg': banner.bannerFg,
    '--site-banner-muted': banner.bannerMuted,
    '--site-banner-border': banner.bannerBorder,
  };
}

function ensureAccessibleBoundary(
  baseBorderHex: string,
  againstBgHex: string,
  targetHex: string,
  minRatio = 3.0
): string {
  if (contrastRatio(baseBorderHex, againstBgHex) >= minRatio) {
    return baseBorderHex;
  }
  for (let step = 1; step <= 10; step++) {
    const candidate = mixHexColors(baseBorderHex, targetHex, step * 0.1);
    if (contrastRatio(candidate, againstBgHex) >= minRatio) {
      return candidate;
    }
  }
  return targetHex;
}

function ensureButtonSeparation(btnBg: string, pageBg: string, surfaceBg: string): string {
  if (
    contrastRatio(btnBg, pageBg) >= 2.2 &&
    contrastRatio(btnBg, surfaceBg) >= 1.8
  ) {
    return btnBg;
  }
  const lumPage = relativeLuminance(pageBg);
  const target = lumPage > 0.35 ? '#0F172A' : '#F8FAFC';
  for (let step = 1; step <= 8; step++) {
    const candidate = mixHexColors(btnBg, target, step * 0.12);
    if (contrastRatio(candidate, pageBg) >= 2.4) {
      return candidate;
    }
  }
  return target;
}

export function getPublicThemeStorageKey(schoolSlug: string): string {
  return `schoolos_public_theme_${schoolSlug}`;
}

/**
 * Authoritative public theme resolver:
 * Uses the visitor's local school-scoped override if present; otherwise falls back
 * to the school's saved Website Studio theme (defaulting to DARK if unset).
 */
export function resolveEffectivePublicTheme(
  schoolDefaultTheme: WebsiteThemeMode | null | undefined,
  visitorOverride: WebsiteThemeMode | null | undefined
): WebsiteThemeMode {
  if (visitorOverride === 'LIGHT' || visitorOverride === 'DARK') {
    return visitorOverride;
  }
  return schoolDefaultTheme === 'LIGHT' ? 'LIGHT' : 'DARK';
}

/**
 * Simplified 3-Colour Automatic Website Branding System.
 * - PRIMARY: Dominant canvas, header, and footer.
 * - SECONDARY: Buttons, CTA banners, cards, forms, and inputs (5 distinct tonal tiers).
 * - ACCENT: Icons, active navigation, labels, focus rings, and decorative highlights.
 * - LIGHT / DARK: Adjusts tonal depth, surfaces, borders, and WCAG >= 4.5:1 text without changing brand colours.
 */
export function buildSimplifiedSiteThemeVars(
  palette: SchoolBrandPalette,
  themeMode: WebsiteThemeMode = 'DARK'
): Record<string, string> {
  const primary = isValidHexColor(palette.primaryColor)
    ? normalizeHexColor(palette.primaryColor)
    : '#1E3A8A';
  const secondary = isValidHexColor(palette.secondaryColor)
    ? normalizeHexColor(palette.secondaryColor)
    : '#0D9488';
  const accent = isValidHexColor(palette.accentColor)
    ? normalizeHexColor(palette.accentColor)
    : '#F59E0B';

  const isLight = themeMode === 'LIGHT';

  // 1. PRIMARY: Dominant canvas, header, footer
  const siteBg = isLight
    ? mixHexColors(primary, '#FFFFFF', 0.14)
    : mixHexColors(primary, '#020617', 0.48);
  const siteBgAlt = isLight
    ? mixHexColors(primary, '#FFFFFF', 0.24)
    : mixHexColors(primary, '#020617', 0.36);
  const headerBg = isLight
    ? primary
    : mixHexColors(primary, '#020617', 0.25);
  const footerBg = isLight
    ? mixHexColors(primary, '#020617', 0.18)
    : mixHexColors(primary, '#020617', 0.38);

  // 2. SECONDARY: Distinct tonal treatments for cards, forms, inputs, banners, buttons
  const surfaceBg = isLight
    ? mixHexColors(secondary, '#FFFFFF', 0.78)
    : mixHexColors(secondary, '#0B1220', 0.72);
  const surfaceHover = isLight
    ? mixHexColors(secondary, '#FFFFFF', 0.68)
    : mixHexColors(secondary, '#0B1220', 0.62);
  const formBg = isLight
    ? mixHexColors(secondary, '#FFFFFF', 0.85)
    : mixHexColors(secondary, '#0B1220', 0.65);
  const inputBg = isLight
    ? mixHexColors(secondary, '#FFFFFF', 0.96)
    : mixHexColors(secondary, '#020617', 0.84);

  const bannerBg = isLight
    ? secondary
    : mixHexColors(secondary, '#020617', 0.22);
  const bannerBgEnd = isLight
    ? mixHexColors(secondary, '#0F172A', 0.18)
    : mixHexColors(secondary, '#020617', 0.45);

  const btnBg = ensureButtonSeparation(secondary, siteBg, surfaceBg);
  const btnSecBg = isLight
    ? mixHexColors(secondary, '#FFFFFF', 0.82)
    : mixHexColors(secondary, '#0B1220', 0.65);

  // 3. WCAG 2.1 contrast calculation on every surface
  const bgContrast = pickAccessibleForeground(siteBg);
  const bgAltContrast = pickAccessibleForeground(siteBgAlt);
  const headerContrast = pickAccessibleForeground(headerBg);
  const footerContrast = pickAccessibleForeground(footerBg);
  const surfaceContrast = pickAccessibleForeground(surfaceBg);
  const formContrast = pickAccessibleForeground(formBg);
  const inputContrast = pickAccessibleForeground(inputBg);
  const bannerContrast = pickAccessibleForeground(bannerBg);
  const btnContrast = pickAccessibleForeground(btnBg);
  const btnSecContrast = pickAccessibleForeground(btnSecBg);
  const accentContrast = pickAccessibleForeground(accent);

  const btnHover = mixHexColors(btnBg, btnContrast.foreground, 0.14);
  const btnBorder = ensureAccessibleBoundary(
    mixHexColors(btnBg, btnContrast.foreground, 0.22),
    siteBg,
    bgContrast.foreground,
    2.4
  );
  const inputBorder = ensureAccessibleBoundary(
    secondary,
    inputBg,
    inputContrast.foreground,
    3.0
  );
  const surfaceBorder = ensureAccessibleBoundary(
    mixHexColors(secondary, surfaceContrast.foreground, 0.28),
    surfaceBg,
    surfaceContrast.foreground,
    2.0
  );

  return {
    '--school-primary': primary,
    '--school-secondary': secondary,
    '--school-accent': accent,
    '--school-primary-fg': pickAccessibleForeground(primary).foreground,
    '--school-secondary-fg': pickAccessibleForeground(secondary).foreground,
    '--school-accent-fg': accentContrast.foreground,
    '--school-primary-soft': hexToRgba(primary, 0.18),
    '--school-secondary-soft': hexToRgba(secondary, 0.18),
    '--school-accent-soft': hexToRgba(accent, 0.18),

    '--site-bg': siteBg,
    '--site-bg-alt': siteBgAlt,
    '--site-fg': bgContrast.foreground,
    '--site-muted': bgContrast.muted,
    '--site-alt-fg': bgAltContrast.foreground,
    '--site-alt-muted': bgAltContrast.muted,
    '--site-border': hexToRgba(bgContrast.foreground, 0.2),

    '--site-header-bg': hexToRgba(headerBg, 0.95),
    '--site-header-fg': headerContrast.foreground,
    '--site-header-muted': headerContrast.muted,
    '--site-footer-bg': footerBg,
    '--site-footer-fg': footerContrast.foreground,
    '--site-footer-muted': footerContrast.muted,

    '--site-surface': surfaceBg,
    '--site-surface-hover': surfaceHover,
    '--site-surface-fg': surfaceContrast.foreground,
    '--site-surface-muted': surfaceContrast.muted,
    '--site-surface-border': surfaceBorder,

    '--site-form-bg': formBg,
    '--site-form-fg': formContrast.foreground,
    '--site-form-muted': formContrast.muted,

    '--site-input-bg': inputBg,
    '--site-input-fg': inputContrast.foreground,
    '--site-input-muted': inputContrast.muted,
    '--site-input-border': inputBorder,

    '--site-banner-bg': bannerBg,
    '--site-banner-bg-end': bannerBgEnd,
    '--site-banner-fg': bannerContrast.foreground,
    '--site-banner-muted': bannerContrast.muted,
    '--site-banner-border': ensureAccessibleBoundary(
      mixHexColors(bannerBg, bannerContrast.foreground, 0.25),
      siteBg,
      bgContrast.foreground,
      2.2
    ),

    '--site-btn-bg': btnBg,
    '--site-btn-fg': btnContrast.foreground,
    '--site-btn-hover': btnHover,
    '--site-btn-border': btnBorder,
    '--site-btn-sec-bg': btnSecBg,
    '--site-btn-sec-fg': btnSecContrast.foreground,
    '--site-btn-sec-border': ensureAccessibleBoundary(
      secondary,
      btnSecBg,
      btnSecContrast.foreground,
      2.5
    ),

    '--site-accent': accent,
    '--site-accent-fg': accentContrast.foreground,
    '--site-accent-soft': hexToRgba(accent, 0.18),
  };
}
