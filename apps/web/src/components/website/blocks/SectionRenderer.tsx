'use client';

import React from 'react';
import { CanonicalSectionType } from '@/lib/website/website-types';
import { HeroBlock } from './HeroBlock';
import { FeaturesBlock } from './FeaturesBlock';
import { TextMediaBlock } from './TextMediaBlock';
import { ImageGalleryBlock } from './ImageGalleryBlock';
import { CtaBannerBlock } from './CtaBannerBlock';
import { FaqBlock } from './FaqBlock';
import { TestimonialsBlock } from './TestimonialsBlock';
import { ContactInfoBlock } from './ContactInfoBlock';
import { StatsCounterBlock } from './StatsCounterBlock';
import { StaffTeamBlock } from './StaffTeamBlock';
import { FeeTableBlock } from './FeeTableBlock';
import { NewsFeedBlock } from './NewsFeedBlock';
import { resolveSectionCssVariables } from '../branding-helpers';
import { useWebsiteBranding } from '../branding-context';

interface SectionRendererProps {
  section: {
    id: string;
    type: CanonicalSectionType | string;
    title?: string | null;
    displayOrder: number;
    content: any;
    styles?: any;
  };
  schoolSlug?: string;
}

export function SectionRenderer({ section, schoolSlug }: SectionRendererProps) {
  const { type, content } = section;
  useWebsiteBranding();

  let block: React.ReactNode = null;
  switch (type) {
    case 'HERO':
    case 'HERO_BANNER':
      block = <HeroBlock content={content} schoolSlug={schoolSlug} />;
      break;
    case 'FEATURES':
    case 'FEATURES_GRID':
    case 'ACADEMICS_SHOWCASE':
      block = <FeaturesBlock content={content} />;
      break;
    case 'TEXT_MEDIA':
    case 'ABOUT_INTRO':
    case 'RICH_TEXT':
      block = <TextMediaBlock content={content} />;
      break;
    case 'IMAGE_GALLERY':
    case 'PHOTO_GALLERY':
      block = <ImageGalleryBlock content={content} />;
      break;
    case 'CTA_BANNER':
    case 'ADMISSIONS_CTA':
      block = <CtaBannerBlock content={content} schoolSlug={schoolSlug} />;
      break;
    case 'FAQ':
    case 'FAQ_ACCORDION':
      block = <FaqBlock content={content} />;
      break;
    case 'TESTIMONIALS':
      block = <TestimonialsBlock content={content} />;
      break;
    case 'CONTACT_INFO':
    case 'CONTACT_LOCATION':
      block = <ContactInfoBlock content={content} />;
      break;
    case 'STATS_COUNTER':
      block = <StatsCounterBlock content={content} />;
      break;
    case 'STAFF_TEAM':
    case 'STAFF_GRID':
      block = <StaffTeamBlock content={content} />;
      break;
    case 'FEE_TABLE':
      block = <FeeTableBlock content={content} />;
      break;
    case 'NEWS_FEED':
      block = <NewsFeedBlock content={content} schoolSlug={schoolSlug} />;
      break;
    default:
      console.warn(`Unknown section type: ${type}`);
      return null;
  }

  return <>{block}</>;
}
