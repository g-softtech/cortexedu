/**
 * SchoolOS v2 — Canonical Section Block Content Interfaces
 *
 * Media references are strictly restricted to authoritative assetId.
 * Never trust client-supplied URLs or storageKeys in block contents.
 */

export interface AuthoritativeMediaRef {
  assetId: string;
  altText?: string;
  caption?: string;
}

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
  authorRole?: string; // e.g. "Parent of Grade 5 Student"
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
