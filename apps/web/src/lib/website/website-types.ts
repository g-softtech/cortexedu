/**
 * SchoolOS v2 — Website Builder Shared Types
 *
 * Defines TypeScript interfaces for Admin Website Studio, Section Blocks,
 * Media Assets, Navigation, Enquiries, and Public Delivery Payloads.
 */

export type WebsiteSiteStatus = "DRAFT" | "PUBLISHED" | "MAINTENANCE" | "ARCHIVED";

export type WebsitePageStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";

export type WebsiteTemplateTheme = "ACADEMY_CLASSIC" | "INNOVATION_MODERN" | "MONTESSORI_VIBRANT";
export type WebsitePageBackgroundMode = "DEFAULT_THEME" | "PRIMARY" | "SECONDARY" | "CUSTOM";
export type WebsiteThemeMode = "LIGHT" | "DARK";

export interface WebsiteThemeConfig {
  websiteThemeMode?: WebsiteThemeMode;
  pageBackgroundMode?: WebsitePageBackgroundMode;
  pageBackgroundColor?: string | null;
}

export type WebsiteNavigationTarget = "_self" | "_blank";

export type WebsiteNavigationLocation = "HEADER" | "FOOTER" | "MOBILE";

export type WebsiteEnquiryStatus = "NEW" | "CONTACTED" | "SCHEDULED_TOUR" | "CONVERTED" | "ARCHIVED";

export type CanonicalSectionType =
  | "HERO"
  | "FEATURES"
  | "TEXT_MEDIA"
  | "IMAGE_GALLERY"
  | "CTA_BANNER"
  | "FAQ"
  | "TESTIMONIALS"
  | "CONTACT_INFO"
  | "STATS_COUNTER"
  | "STAFF_TEAM"
  | "FEE_TABLE"
  | "NEWS_FEED";

export interface AuthoritativeMediaRef {
  assetId: string;
  url?: string;
  altText?: string;
  caption?: string;
}

export interface WebsiteSiteBranding {
  primaryColor?: string;
  secondaryColor?: string;
  accentColor?: string;
  fontFamily?: string;
  logoAssetId?: string;
  logoUrl?: string;
  faviconAssetId?: string;
  faviconUrl?: string;
}

export interface WebsiteSiteCustomScripts {
  headerScripts?: string;
  footerScripts?: string;
}

export interface WebsiteSiteSocialLinks {
  facebook?: string;
  twitter?: string;
  instagram?: string;
  linkedin?: string;
  youtube?: string;
}

export interface WebsiteSite {
  id: string;
  tenantId: string;
  schoolId: string;
  title: string;
  subdomain: string;
  customDomain?: string | null;
  status: WebsiteSiteStatus;
  templateTheme: WebsiteTemplateTheme;
  themeConfig?: WebsiteThemeConfig | null;
  tagline?: string | null;
  description?: string | null;
  branding?: WebsiteSiteBranding | null;
  customCss?: string | null;
  scripts?: WebsiteSiteCustomScripts | null;
  socialLinks?: WebsiteSiteSocialLinks | null;
  analyticsId?: string | null;
  publishedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WebsitePage {
  id: string;
  tenantId: string;
  schoolId: string;
  siteId: string;
  title: string;
  slug: string;
  isHome: boolean;
  status: WebsitePageStatus;
  metaTitle?: string | null;
  metaDescription?: string | null;
  ogImageUrl?: string | null;
  ogImageAssetId?: string | null;
  displayOrder: number;
  parentPageId?: string | null;
  publishedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  sections?: WebsiteSection[];
}

export interface WebsiteSection {
  id: string;
  tenantId: string;
  schoolId: string;
  pageId: string;
  type: CanonicalSectionType;
  title?: string | null;
  displayOrder: number;
  isVisible: boolean;
  content: Record<string, any>;
  styles?: Record<string, any> | null;
  createdAt: string;
  updatedAt: string;
}

export interface WebsiteNavigationItem {
  id: string;
  tenantId: string;
  schoolId: string;
  siteId: string;
  label: string;
  url: string;
  location: WebsiteNavigationLocation;
  pageId?: string | null;
  parentId?: string | null;
  target: WebsiteNavigationTarget;
  displayOrder: number;
  isVisible: boolean;
  createdAt: string;
  updatedAt: string;
  children?: WebsiteNavigationItem[];
}

export interface WebsiteMediaAsset {
  id: string;
  tenantId: string;
  schoolId: string;
  siteId: string;
  storageKey: string;
  originalName: string;
  mimeType: string;
  byteSize: number;
  publicUrl: string;
  altText?: string | null;
  caption?: string | null;
  purpose?: string | null;
  isConfirmed: boolean;
  createdAt: string;
  updatedAt: string;
  activeReferencesCount?: number;
}

export interface WebsiteEnquiry {
  id: string;
  tenantId: string;
  schoolId: string;
  siteId: string;
  senderName?: string;
  parentName?: string;
  senderEmail?: string;
  email?: string;
  senderPhone?: string | null;
  phone?: string | null;
  childName?: string | null;
  studentName?: string | null;
  targetGrade?: string | null;
  prospectiveGrade?: string | null;
  message?: string | null;
  enquiryType?: string;
  academicYearId?: string | null;
  source?: string | null;
  status: WebsiteEnquiryStatus;
  adminNotes?: string | null;
  triageNotes?: string | null;
  convertedStudentId?: string | null;
  convertedAdmissionId?: string | null;
  convertedEnrollmentId?: string | null;
  convertedAt?: string | null;
  submittedAt?: string;
  createdAt: string;
  updatedAt: string;
}

// -------------------------------------------------------------
// Section Block Content Interfaces
// -------------------------------------------------------------

export interface HeroBlockContent {
  headline: string;
  subheadline?: string;
  primaryCtaText?: string;
  primaryCtaUrl?: string;
  secondaryCtaText?: string;
  secondaryCtaUrl?: string;
  backgroundImage?: AuthoritativeMediaRef;
  alignment?: "LEFT" | "CENTER" | "RIGHT";
}

export interface FeatureItem {
  title: string;
  description: string;
  iconName?: string;
  iconImage?: AuthoritativeMediaRef;
}

export interface FeaturesBlockContent {
  sectionTitle?: string;
  sectionSubtitle?: string;
  features: FeatureItem[];
  columns?: 2 | 3 | 4;
}

export interface TextMediaBlockContent {
  title: string;
  bodyHtml: string;
  mediaPlacement: "LEFT" | "RIGHT" | "TOP" | "BOTTOM";
  media?: AuthoritativeMediaRef;
}

export interface GalleryItem {
  media: AuthoritativeMediaRef;
  caption?: string;
  tag?: string;
}

export interface ImageGalleryBlockContent {
  title?: string;
  description?: string;
  layout: "GRID" | "MASONRY" | "CAROUSEL";
  items: GalleryItem[];
}

export interface CtaBannerBlockContent {
  title: string;
  subtitle?: string;
  ctaText: string;
  ctaUrl: string;
  styleVariant?: "PRIMARY" | "DARK" | "ACCENT";
  backgroundImage?: AuthoritativeMediaRef;
}

export interface FaqItem {
  question: string;
  answer: string;
  category?: string;
}

export interface FaqBlockContent {
  title?: string;
  subtitle?: string;
  items: FaqItem[];
}

export interface TestimonialItem {
  quote: string;
  authorName: string;
  authorRole?: string;
  avatarImage?: AuthoritativeMediaRef;
}

export interface TestimonialsBlockContent {
  title?: string;
  items: TestimonialItem[];
}

export interface ContactInfoBlockContent {
  title?: string;
  addressLines?: string[];
  phoneNumbers?: string[];
  emails?: string[];
  officeHours?: string;
  mapEmbedUrl?: string;
}

export interface StatItem {
  label: string;
  value: string;
  prefix?: string;
  suffix?: string;
}

export interface StatsCounterBlockContent {
  title?: string;
  stats: StatItem[];
}

export interface StaffItem {
  name: string;
  role: string;
  bio?: string;
  photo?: AuthoritativeMediaRef;
}

export interface StaffTeamBlockContent {
  title?: string;
  subtitle?: string;
  members: StaffItem[];
}

export interface FeeRow {
  gradeLevel: string;
  tuition: string;
  mandatoryFees?: string;
  notes?: string;
}

export interface FeeTableBlockContent {
  title?: string;
  academicSession?: string;
  currencySymbol: string;
  rows: FeeRow[];
}

export interface NewsItem {
  headline: string;
  date: string;
  summary: string;
  linkUrl?: string;
  featuredImage?: AuthoritativeMediaRef;
}

export interface NewsFeedBlockContent {
  title?: string;
  items: NewsItem[];
}

// -------------------------------------------------------------
// Public Payload Interfaces
// -------------------------------------------------------------

export interface PublicSiteResolved {
  site: {
    id: string;
    subdomain: string;
    title: string;
    tagline?: string | null;
    description?: string | null;
    templateTheme: WebsiteTemplateTheme;
    themeConfig?: WebsiteThemeConfig | null;
    faviconUrl?: string | null;
    branding?: WebsiteSiteBranding | null;
    socialLinks?: WebsiteSiteSocialLinks | null;
    analyticsId?: string | null;
    publishedAt?: string | null;
    school?: {
      name: string;
      logoUrl?: string;
      settings?: any;
    } | null;
  };
  homePage: {
    id: string;
    title: string;
    slug: string;
    metaTitle?: string | null;
    metaDescription?: string | null;
    ogImageUrl?: string | null;
    publishedAt?: string | null;
    sections: Array<{
      id: string;
      type: CanonicalSectionType;
      title?: string | null;
      displayOrder: number;
      content: any;
      styles?: any;
    }>;
  };
  navigation: {
    header: WebsiteNavigationItem[];
    footer: WebsiteNavigationItem[];
  };
}

export interface PublicPageResolved {
  siteId: string;
  subdomain: string;
  page: {
    id: string;
    title: string;
    slug: string;
    isHome: boolean;
    metaTitle?: string | null;
    metaDescription?: string | null;
    ogImageUrl?: string | null;
    publishedAt?: string | null;
    sections: Array<{
      id: string;
      type: CanonicalSectionType;
      title?: string | null;
      displayOrder: number;
      content: any;
      styles?: any;
    }>;
  };
}
