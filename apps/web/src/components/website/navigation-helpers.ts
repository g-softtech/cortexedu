export interface NavMenuItemLike {
  label?: string | null;
  url?: string | null;
}

/**
 * Returns true when the built-in Home link should be rendered, i.e. when
 * the configured HEADER navigation does not already include a Home item.
 */
export function shouldShowBuiltInHomeLink(
  headerMenu: NavMenuItemLike[],
  slug: string,
  normalizeUrl: (url: string) => string
): boolean {
  if (!Array.isArray(headerMenu) || headerMenu.length === 0) {
    return true;
  }

  const homePath = `/schools/${slug}`.toLowerCase();
  const hasConfiguredHome = headerMenu.some((item) => {
    const label = (item?.label || '').trim().toLowerCase();
    const rawUrl = (item?.url || '').trim();
    const normalized = rawUrl ? normalizeUrl(rawUrl).replace(/\/+$/, '').toLowerCase() : '';
    return (
      label === 'home' ||
      normalized === homePath ||
      normalized === `${homePath}/home` ||
      rawUrl === '/'
    );
  });

  return !hasConfiguredHome;
}

export interface SubPageHeaderConfig {
  showPageHeaderBanner: boolean;
  pillText: string | null;
}

/**
 * Determines whether the default sub-page header banner and metaTitle pill
 * should be displayed.
 * Redundant default page-title banners are disabled globally for interior pages
 * because active navigation already identifies the current page and sections
 * begin directly below the header.
 */
export function getSubPageHeaderConfig(
  page: { title?: string | null; metaTitle?: string | null },
  _sections: Array<{ type?: string | null }>
): SubPageHeaderConfig {
  const title = (page?.title || '').trim();
  const metaTitle = (page?.metaTitle || '').trim();
  const showPill =
    metaTitle.length > 0 && metaTitle.toLowerCase() !== title.toLowerCase();

  return {
    showPageHeaderBanner: false,
    pillText: showPill ? metaTitle : null,
  };
}
