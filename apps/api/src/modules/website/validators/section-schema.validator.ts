/**
 * SchoolOS v2 — Canonical Section Block Schema Validator
 *
 * Validates JSONB content payloads for each of the canonical 12 section block types.
 * Enforces authoritative assetId referencing and explicitly rejects client-supplied
 * URLs or storageKeys across all section schemas and nested media references.
 */

import { BadRequestException } from "@nestjs/common";
import { CanonicalSectionType } from "../constants/website.constants.js";
import { AuthoritativeMediaRef } from "../interfaces/section-content.interface.js";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class SectionSchemaValidator {
  /**
   * Validates and sanitizes a media reference object.
   * Explicitly rejects client-supplied URLs and storageKeys; ensures assetId is a valid UUID.
   */
  static sanitizeMediaRef(raw: any, fieldName: string): AuthoritativeMediaRef | undefined {
    if (!raw) return undefined;
    if (typeof raw !== "object" || Array.isArray(raw)) {
      throw new BadRequestException(`${fieldName} must be an object.`);
    }

    // Explicit rejection of client-supplied URL or storageKey
    if (raw.url !== undefined || raw.storageKey !== undefined) {
      throw new BadRequestException(
        `${fieldName}: Client-supplied media 'url' or 'storageKey' is strictly forbidden. Only authoritative 'assetId' is permitted.`
      );
    }

    if (!raw.assetId || typeof raw.assetId !== "string" || !UUID_REGEX.test(raw.assetId.trim())) {
      throw new BadRequestException(
        `${fieldName}.assetId must be a valid UUID. Client-supplied URLs or keys are not accepted.`
      );
    }

    const sanitized: AuthoritativeMediaRef = {
      assetId: raw.assetId.trim(),
    };

    if (raw.altText && typeof raw.altText === "string") {
      sanitized.altText = raw.altText.trim().slice(0, 200);
    }

    if (raw.caption && typeof raw.caption === "string") {
      sanitized.caption = raw.caption.trim().slice(0, 500);
    }

    return sanitized;
  }

  /**
   * Validates section content according to its canonical block type.
   * Rejects client-supplied url or storageKey at the root level and within nested structures.
   */
  static validate(type: CanonicalSectionType | string, content: any): Record<string, any> {
    const prismaToCanonical: Record<string, CanonicalSectionType> = {
      HERO_BANNER: "HERO",
      FEATURES_GRID: "FEATURES",
      ABOUT_INTRO: "TEXT_MEDIA",
      PHOTO_GALLERY: "IMAGE_GALLERY",
      ADMISSIONS_CTA: "CTA_BANNER",
      FAQ_ACCORDION: "FAQ",
      TESTIMONIALS: "TESTIMONIALS",
      CONTACT_LOCATION: "CONTACT_INFO",
      STATS_COUNTER: "STATS_COUNTER",
      STAFF_GRID: "STAFF_TEAM",
      ACADEMICS_SHOWCASE: "FEE_TABLE",
      RICH_TEXT: "NEWS_FEED",
    };
    const canonicalType = (prismaToCanonical[type] ?? type) as CanonicalSectionType;

    if (!content || typeof content !== "object" || Array.isArray(content)) {
      throw new BadRequestException(`Section content for type '${type}' must be a JSON object.`);
    }

    if (content.url !== undefined || content.storageKey !== undefined) {
      throw new BadRequestException(
        `Section content for type '${type}' cannot contain client-supplied 'url' or 'storageKey'. Media must reference an authoritative 'assetId'.`
      );
    }

    switch (canonicalType) {
      case "HERO":
        return this.validateHero(content);
      case "FEATURES":
        return this.validateFeatures(content);
      case "TEXT_MEDIA":
        return this.validateTextMedia(content);
      case "IMAGE_GALLERY":
        return this.validateImageGallery(content);
      case "CTA_BANNER":
        return this.validateCtaBanner(content);
      case "FAQ":
        return this.validateFaq(content);
      case "TESTIMONIALS":
        return this.validateTestimonials(content);
      case "CONTACT_INFO":
        return this.validateContactInfo(content);
      case "STATS_COUNTER":
        return this.validateStatsCounter(content);
      case "STAFF_TEAM":
        return this.validateStaffTeam(content);
      case "FEE_TABLE":
        return this.validateFeeTable(content);
      case "NEWS_FEED":
        return this.validateNewsFeed(content);
      default:
        throw new BadRequestException(`Unknown section type: '${type}'.`);
    }
  }

  private static validateHero(c: any): Record<string, any> {
    if (!c.headline || typeof c.headline !== "string" || !c.headline.trim()) {
      throw new BadRequestException("HERO section requires a non-empty 'headline'.");
    }

    const alignment = ["LEFT", "CENTER", "RIGHT"].includes(c.alignment) ? c.alignment : "CENTER";

    return {
      headline: c.headline.trim().slice(0, 200),
      subheadline: typeof c.subheadline === "string" ? c.subheadline.trim().slice(0, 500) : undefined,
      primaryCtaText: typeof c.primaryCtaText === "string" ? c.primaryCtaText.trim().slice(0, 50) : undefined,
      primaryCtaUrl: typeof c.primaryCtaUrl === "string" ? c.primaryCtaUrl.trim().slice(0, 255) : undefined,
      secondaryCtaText: typeof c.secondaryCtaText === "string" ? c.secondaryCtaText.trim().slice(0, 50) : undefined,
      secondaryCtaUrl: typeof c.secondaryCtaUrl === "string" ? c.secondaryCtaUrl.trim().slice(0, 255) : undefined,
      backgroundImage: this.sanitizeMediaRef(c.backgroundImage, "HERO.backgroundImage"),
      alignment,
    };
  }

  private static validateFeatures(c: any): Record<string, any> {
    if (!Array.isArray(c.features) || c.features.length === 0) {
      throw new BadRequestException("FEATURES section requires at least 1 feature item.");
    }
    if (c.features.length > 12) {
      throw new BadRequestException("FEATURES section allows at most 12 feature items.");
    }

    const sanitizedFeatures = c.features.map((f: any, idx: number) => {
      if (!f || typeof f !== "object" || Array.isArray(f)) {
        throw new BadRequestException(`FEATURES item #${idx + 1} must be an object.`);
      }
      if (f.url !== undefined || f.storageKey !== undefined) {
        throw new BadRequestException(
          `FEATURES.features[${idx}]: Client-supplied 'url' or 'storageKey' is strictly forbidden. Only authoritative 'assetId' is permitted.`
        );
      }
      if (!f.title || typeof f.title !== "string" || !f.title.trim()) {
        throw new BadRequestException(`FEATURES item #${idx + 1} requires a non-empty 'title'.`);
      }
      return {
        title: f.title.trim().slice(0, 100),
        description: typeof f.description === "string" ? f.description.trim().slice(0, 500) : "",
        iconName: typeof f.iconName === "string" ? f.iconName.trim().slice(0, 50) : undefined,
        iconImage: this.sanitizeMediaRef(f.iconImage, `FEATURES.features[${idx}].iconImage`),
      };
    });

    const columns = [2, 3, 4].includes(c.columns) ? c.columns : 3;

    return {
      sectionTitle: typeof c.sectionTitle === "string" ? c.sectionTitle.trim().slice(0, 150) : undefined,
      sectionSubtitle: typeof c.sectionSubtitle === "string" ? c.sectionSubtitle.trim().slice(0, 300) : undefined,
      features: sanitizedFeatures,
      columns,
    };
  }

  private static validateTextMedia(c: any): Record<string, any> {
    if (!c.title || typeof c.title !== "string" || !c.title.trim()) {
      throw new BadRequestException("TEXT_MEDIA section requires a non-empty 'title'.");
    }
    if (!c.bodyHtml || typeof c.bodyHtml !== "string" || !c.bodyHtml.trim()) {
      throw new BadRequestException("TEXT_MEDIA section requires non-empty 'bodyHtml'.");
    }

    const placement = ["LEFT", "RIGHT", "TOP", "BOTTOM"].includes(c.mediaPlacement)
      ? c.mediaPlacement
      : "RIGHT";

    return {
      title: c.title.trim().slice(0, 150),
      bodyHtml: c.bodyHtml.trim().slice(0, 20000),
      mediaPlacement: placement,
      media: this.sanitizeMediaRef(c.media, "TEXT_MEDIA.media"),
    };
  }

  private static validateImageGallery(c: any): Record<string, any> {
    if (!Array.isArray(c.items) || c.items.length === 0) {
      throw new BadRequestException("IMAGE_GALLERY requires at least 1 image item.");
    }
    if (c.items.length > 30) {
      throw new BadRequestException("IMAGE_GALLERY allows at most 30 image items.");
    }

    const layout = ["GRID", "MASONRY", "CAROUSEL"].includes(c.layout) ? c.layout : "GRID";

    const sanitizedItems = c.items.map((item: any, idx: number) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        throw new BadRequestException(`IMAGE_GALLERY item #${idx + 1} must be an object.`);
      }
      if (item.url !== undefined || item.storageKey !== undefined) {
        throw new BadRequestException(
          `IMAGE_GALLERY.items[${idx}]: Client-supplied 'url' or 'storageKey' is strictly forbidden. Only authoritative 'assetId' is permitted.`
        );
      }
      const media = this.sanitizeMediaRef(item.media, `IMAGE_GALLERY.items[${idx}].media`);
      if (!media) {
        throw new BadRequestException(`IMAGE_GALLERY item #${idx + 1} must include a valid media reference.`);
      }
      return {
        media,
        caption: typeof item.caption === "string" ? item.caption.trim().slice(0, 200) : undefined,
        tag: typeof item.tag === "string" ? item.tag.trim().slice(0, 50) : undefined,
      };
    });

    return {
      title: typeof c.title === "string" ? c.title.trim().slice(0, 150) : undefined,
      description: typeof c.description === "string" ? c.description.trim().slice(0, 300) : undefined,
      layout,
      items: sanitizedItems,
    };
  }

  private static validateCtaBanner(c: any): Record<string, any> {
    if (!c.title || typeof c.title !== "string" || !c.title.trim()) {
      throw new BadRequestException("CTA_BANNER requires a non-empty 'title'.");
    }
    if (!c.ctaText || typeof c.ctaText !== "string" || !c.ctaText.trim()) {
      throw new BadRequestException("CTA_BANNER requires 'ctaText'.");
    }
    if (!c.ctaUrl || typeof c.ctaUrl !== "string" || !c.ctaUrl.trim()) {
      throw new BadRequestException("CTA_BANNER requires 'ctaUrl'.");
    }

    const styleVariant = ["PRIMARY", "DARK", "ACCENT"].includes(c.styleVariant)
      ? c.styleVariant
      : "PRIMARY";

    return {
      title: c.title.trim().slice(0, 150),
      subtitle: typeof c.subtitle === "string" ? c.subtitle.trim().slice(0, 300) : undefined,
      ctaText: c.ctaText.trim().slice(0, 50),
      ctaUrl: c.ctaUrl.trim().slice(0, 255),
      styleVariant,
      backgroundImage: this.sanitizeMediaRef(c.backgroundImage, "CTA_BANNER.backgroundImage"),
    };
  }

  private static validateFaq(c: any): Record<string, any> {
    if (!Array.isArray(c.items) || c.items.length === 0) {
      throw new BadRequestException("FAQ section requires at least 1 FAQ item.");
    }
    if (c.items.length > 30) {
      throw new BadRequestException("FAQ section allows at most 30 FAQ items.");
    }

    const sanitizedItems = c.items.map((item: any, idx: number) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        throw new BadRequestException(`FAQ item #${idx + 1} must be an object.`);
      }
      if (item.url !== undefined || item.storageKey !== undefined) {
        throw new BadRequestException(
          `FAQ.items[${idx}]: Client-supplied 'url' or 'storageKey' is strictly forbidden.`
        );
      }
      if (!item.question || typeof item.question !== "string" || !item.question.trim()) {
        throw new BadRequestException(`FAQ item #${idx + 1} requires a 'question'.`);
      }
      if (!item.answer || typeof item.answer !== "string" || !item.answer.trim()) {
        throw new BadRequestException(`FAQ item #${idx + 1} requires an 'answer'.`);
      }
      return {
        question: item.question.trim().slice(0, 300),
        answer: item.answer.trim().slice(0, 3000),
        category: typeof item.category === "string" ? item.category.trim().slice(0, 50) : undefined,
      };
    });

    return {
      title: typeof c.title === "string" ? c.title.trim().slice(0, 150) : undefined,
      subtitle: typeof c.subtitle === "string" ? c.subtitle.trim().slice(0, 300) : undefined,
      items: sanitizedItems,
    };
  }

  private static validateTestimonials(c: any): Record<string, any> {
    if (!Array.isArray(c.items) || c.items.length === 0) {
      throw new BadRequestException("TESTIMONIALS section requires at least 1 item.");
    }
    if (c.items.length > 20) {
      throw new BadRequestException("TESTIMONIALS section allows at most 20 items.");
    }

    const sanitizedItems = c.items.map((item: any, idx: number) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        throw new BadRequestException(`TESTIMONIALS item #${idx + 1} must be an object.`);
      }
      if (item.url !== undefined || item.storageKey !== undefined) {
        throw new BadRequestException(
          `TESTIMONIALS.items[${idx}]: Client-supplied 'url' or 'storageKey' is strictly forbidden. Only authoritative 'assetId' is permitted.`
        );
      }
      if (!item.quote || typeof item.quote !== "string" || !item.quote.trim()) {
        throw new BadRequestException(`TESTIMONIALS item #${idx + 1} requires a 'quote'.`);
      }
      if (!item.authorName || typeof item.authorName !== "string" || !item.authorName.trim()) {
        throw new BadRequestException(`TESTIMONIALS item #${idx + 1} requires an 'authorName'.`);
      }
      return {
        quote: item.quote.trim().slice(0, 1000),
        authorName: item.authorName.trim().slice(0, 100),
        authorRole: typeof item.authorRole === "string" ? item.authorRole.trim().slice(0, 100) : undefined,
        avatarImage: this.sanitizeMediaRef(item.avatarImage, `TESTIMONIALS.items[${idx}].avatarImage`),
      };
    });

    return {
      title: typeof c.title === "string" ? c.title.trim().slice(0, 150) : undefined,
      items: sanitizedItems,
    };
  }

  private static validateContactInfo(c: any): Record<string, any> {
    const addressLines = Array.isArray(c.addressLines)
      ? c.addressLines.map((s: any) => String(s).trim().slice(0, 150)).filter(Boolean)
      : undefined;
    const phoneNumbers = Array.isArray(c.phoneNumbers)
      ? c.phoneNumbers.map((s: any) => String(s).trim().slice(0, 30)).filter(Boolean)
      : undefined;
    const emails = Array.isArray(c.emails)
      ? c.emails.map((s: any) => String(s).trim().slice(0, 100)).filter(Boolean)
      : undefined;

    return {
      title: typeof c.title === "string" ? c.title.trim().slice(0, 150) : undefined,
      addressLines,
      phoneNumbers,
      emails,
      officeHours: typeof c.officeHours === "string" ? c.officeHours.trim().slice(0, 150) : undefined,
      mapEmbedUrl: typeof c.mapEmbedUrl === "string" ? c.mapEmbedUrl.trim().slice(0, 500) : undefined,
    };
  }

  private static validateStatsCounter(c: any): Record<string, any> {
    if (!Array.isArray(c.stats) || c.stats.length === 0) {
      throw new BadRequestException("STATS_COUNTER requires at least 1 stat item.");
    }
    if (c.stats.length > 12) {
      throw new BadRequestException("STATS_COUNTER allows at most 12 stat items.");
    }

    const sanitizedStats = c.stats.map((item: any, idx: number) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        throw new BadRequestException(`STATS_COUNTER item #${idx + 1} must be an object.`);
      }
      if (item.url !== undefined || item.storageKey !== undefined) {
        throw new BadRequestException(
          `STATS_COUNTER.stats[${idx}]: Client-supplied 'url' or 'storageKey' is strictly forbidden.`
        );
      }
      if (!item.label || typeof item.label !== "string" || !item.label.trim()) {
        throw new BadRequestException(`STATS_COUNTER item #${idx + 1} requires a 'label'.`);
      }
      if (!item.value || typeof item.value !== "string" || !item.value.trim()) {
        throw new BadRequestException(`STATS_COUNTER item #${idx + 1} requires a 'value'.`);
      }
      return {
        label: item.label.trim().slice(0, 100),
        value: item.value.trim().slice(0, 50),
        prefix: typeof item.prefix === "string" ? item.prefix.trim().slice(0, 10) : undefined,
        suffix: typeof item.suffix === "string" ? item.suffix.trim().slice(0, 10) : undefined,
      };
    });

    return {
      title: typeof c.title === "string" ? c.title.trim().slice(0, 150) : undefined,
      stats: sanitizedStats,
    };
  }

  private static validateStaffTeam(c: any): Record<string, any> {
    if (!Array.isArray(c.members) || c.members.length === 0) {
      throw new BadRequestException("STAFF_TEAM requires at least 1 staff member.");
    }
    if (c.members.length > 50) {
      throw new BadRequestException("STAFF_TEAM allows at most 50 staff members.");
    }

    const sanitizedMembers = c.members.map((item: any, idx: number) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        throw new BadRequestException(`STAFF_TEAM member #${idx + 1} must be an object.`);
      }
      if (item.url !== undefined || item.storageKey !== undefined) {
        throw new BadRequestException(
          `STAFF_TEAM.members[${idx}]: Client-supplied 'url' or 'storageKey' is strictly forbidden. Only authoritative 'assetId' is permitted.`
        );
      }
      if (!item.name || typeof item.name !== "string" || !item.name.trim()) {
        throw new BadRequestException(`STAFF_TEAM member #${idx + 1} requires a 'name'.`);
      }
      if (!item.role || typeof item.role !== "string" || !item.role.trim()) {
        throw new BadRequestException(`STAFF_TEAM member #${idx + 1} requires a 'role'.`);
      }
      return {
        name: item.name.trim().slice(0, 100),
        role: item.role.trim().slice(0, 100),
        bio: typeof item.bio === "string" ? item.bio.trim().slice(0, 500) : undefined,
        photo: this.sanitizeMediaRef(item.photo, `STAFF_TEAM.members[${idx}].photo`),
      };
    });

    return {
      title: typeof c.title === "string" ? c.title.trim().slice(0, 150) : undefined,
      subtitle: typeof c.subtitle === "string" ? c.subtitle.trim().slice(0, 300) : undefined,
      members: sanitizedMembers,
    };
  }

  private static validateFeeTable(c: any): Record<string, any> {
    if (!c.currencySymbol || typeof c.currencySymbol !== "string" || !c.currencySymbol.trim()) {
      throw new BadRequestException("FEE_TABLE requires 'currencySymbol' (e.g. '₦' or '$').");
    }
    if (!Array.isArray(c.rows) || c.rows.length === 0) {
      throw new BadRequestException("FEE_TABLE requires at least 1 fee row.");
    }
    if (c.rows.length > 50) {
      throw new BadRequestException("FEE_TABLE allows at most 50 fee rows.");
    }

    const sanitizedRows = c.rows.map((row: any, idx: number) => {
      if (!row || typeof row !== "object" || Array.isArray(row)) {
        throw new BadRequestException(`FEE_TABLE row #${idx + 1} must be an object.`);
      }
      if (row.url !== undefined || row.storageKey !== undefined) {
        throw new BadRequestException(
          `FEE_TABLE.rows[${idx}]: Client-supplied 'url' or 'storageKey' is strictly forbidden.`
        );
      }
      if (!row.gradeLevel || typeof row.gradeLevel !== "string" || !row.gradeLevel.trim()) {
        throw new BadRequestException(`FEE_TABLE row #${idx + 1} requires 'gradeLevel'.`);
      }
      if (!row.tuition || typeof row.tuition !== "string" || !row.tuition.trim()) {
        throw new BadRequestException(`FEE_TABLE row #${idx + 1} requires 'tuition'.`);
      }
      return {
        gradeLevel: row.gradeLevel.trim().slice(0, 100),
        tuition: row.tuition.trim().slice(0, 50),
        mandatoryFees: typeof row.mandatoryFees === "string" ? row.mandatoryFees.trim().slice(0, 50) : undefined,
        notes: typeof row.notes === "string" ? row.notes.trim().slice(0, 200) : undefined,
      };
    });

    return {
      title: typeof c.title === "string" ? c.title.trim().slice(0, 150) : undefined,
      academicSession: typeof c.academicSession === "string" ? c.academicSession.trim().slice(0, 50) : undefined,
      currencySymbol: c.currencySymbol.trim().slice(0, 5),
      rows: sanitizedRows,
    };
  }

  private static validateNewsFeed(c: any): Record<string, any> {
    if (!Array.isArray(c.items) || c.items.length === 0) {
      throw new BadRequestException("NEWS_FEED requires at least 1 news item.");
    }
    if (c.items.length > 20) {
      throw new BadRequestException("NEWS_FEED allows at most 20 news items.");
    }

    const sanitizedItems = c.items.map((item: any, idx: number) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        throw new BadRequestException(`NEWS_FEED item #${idx + 1} must be an object.`);
      }
      if (item.url !== undefined || item.storageKey !== undefined) {
        throw new BadRequestException(
          `NEWS_FEED.items[${idx}]: Client-supplied 'url' or 'storageKey' is strictly forbidden. Only authoritative 'assetId' is permitted.`
        );
      }
      if (!item.headline || typeof item.headline !== "string" || !item.headline.trim()) {
        throw new BadRequestException(`NEWS_FEED item #${idx + 1} requires a 'headline'.`);
      }
      if (!item.date || typeof item.date !== "string" || !item.date.trim()) {
        throw new BadRequestException(`NEWS_FEED item #${idx + 1} requires a 'date'.`);
      }
      return {
        headline: item.headline.trim().slice(0, 150),
        date: item.date.trim().slice(0, 50),
        summary: typeof item.summary === "string" ? item.summary.trim().slice(0, 500) : "",
        linkUrl: typeof item.linkUrl === "string" ? item.linkUrl.trim().slice(0, 255) : undefined,
        featuredImage: this.sanitizeMediaRef(item.featuredImage, `NEWS_FEED.items[${idx}].featuredImage`),
      };
    });

    return {
      title: typeof c.title === "string" ? c.title.trim().slice(0, 150) : undefined,
      items: sanitizedItems,
    };
  }
}
