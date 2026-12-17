/**
 * SchoolOS v2 — Website Builder API Client
 *
 * Typed client methods for communicating with SchoolOS v2 website endpoints:
 * Admin Studio (site settings, pages, sections, media, navigation, enquiries)
 * and Public Website Delivery.
 */

import { apiFetch } from "@/lib/api-client";
import {
  WebsiteSite,
  WebsitePage,
  WebsiteSection,
  WebsiteNavigationItem,
  WebsiteMediaAsset,
  WebsiteEnquiry,
  WebsiteEnquiryStatus,
  PublicSiteResolved,
  PublicPageResolved,
  CanonicalSectionType,
} from "./website-types";

// ============================================================================
// ADMIN: SITE SETTINGS & PUBLICATION
// ============================================================================

export async function getWebsiteSite(schoolId: string): Promise<WebsiteSite> {
  const res = await apiFetch<{ success: boolean; data: WebsiteSite }>(
    `api/v1/website/site?schoolId=${encodeURIComponent(schoolId)}`
  );
  return (res as any).data;
}

export async function updateWebsiteSite(
  schoolId: string,
  payload: Partial<WebsiteSite> & { subdomain?: string }
): Promise<WebsiteSite> {
  const res = await apiFetch<{ success: boolean; data: WebsiteSite }>(
    `api/v1/website/site?schoolId=${encodeURIComponent(schoolId)}`,
    {
      method: "PUT",
      body: JSON.stringify({ ...payload, schoolId }),
    }
  );
  return (res as any).data;
}

export async function publishWebsiteSite(schoolId: string, siteId: string): Promise<WebsiteSite> {
  const res = await apiFetch<{ success: boolean; data: WebsiteSite }>(
    `api/v1/website/site/publish?schoolId=${encodeURIComponent(schoolId)}`,
    {
      method: "POST",
      body: JSON.stringify({ schoolId, siteId }),
    }
  );
  return (res as any).data;
}

export async function unpublishWebsiteSite(schoolId: string, siteId: string): Promise<WebsiteSite> {
  const res = await apiFetch<{ success: boolean; data: WebsiteSite }>(
    `api/v1/website/site/unpublish?schoolId=${encodeURIComponent(schoolId)}`,
    {
      method: "POST",
      body: JSON.stringify({ schoolId, siteId }),
    }
  );
  return (res as any).data;
}

export async function checkSubdomainAvailability(
  subdomain: string,
  siteId?: string
): Promise<{ available: boolean; subdomain: string; reason?: string }> {
  const url = `api/v1/website/site/check-subdomain?subdomain=${encodeURIComponent(subdomain)}${siteId ? `&siteId=${encodeURIComponent(siteId)}` : ""
    }`;
  const res = await apiFetch<{ success: boolean; data: { available: boolean; subdomain: string; reason?: string } }>(
    url
  );
  return (res as any).data;
}

// ============================================================================
// ADMIN: PAGES
// ============================================================================

export async function listWebsitePages(
  schoolId: string,
  siteId: string,
  includeArchived = false
): Promise<WebsitePage[]> {
  const res = await apiFetch<{ success: boolean; data: WebsitePage[] }>(
    `api/v1/website/pages?siteId=${encodeURIComponent(siteId)}&schoolId=${encodeURIComponent(
      schoolId
    )}&includeArchived=${includeArchived}`
  );
  return (res as any).data || [];
}

export async function createWebsitePage(
  schoolId: string,
  siteId: string,
  payload: {
    title: string;
    slug: string;
    isHome?: boolean;
    metaTitle?: string;
    metaDescription?: string;
    parentPageId?: string | null;
    displayOrder?: number;
  }
): Promise<WebsitePage> {
  const res = await apiFetch<{ success: boolean; data: WebsitePage }>(
    `api/v1/website/pages?siteId=${encodeURIComponent(siteId)}&schoolId=${encodeURIComponent(schoolId)}`,
    {
      method: "POST",
      body: JSON.stringify({ ...payload, siteId }),
    }
  );
  return (res as any).data;
}

export async function getWebsitePage(
  schoolId: string,
  pageId: string,
  siteId?: string
): Promise<WebsitePage> {
  const url = `api/v1/website/pages/${encodeURIComponent(pageId)}?schoolId=${encodeURIComponent(schoolId)}${siteId ? `&siteId=${encodeURIComponent(siteId)}` : ""
    }`;
  const res = await apiFetch<{ success: boolean; data: WebsitePage }>(url);
  return (res as any).data;
}

export async function updateWebsitePage(
  schoolId: string,
  pageId: string,
  siteId: string,
  payload: {
    title?: string;
    slug?: string;
    isHome?: boolean;
    status?: "DRAFT" | "PUBLISHED";
    metaTitle?: string;
    metaDescription?: string;
    parentPageId?: string | null;
    displayOrder?: number;
  }
): Promise<WebsitePage> {
  const res = await apiFetch<{ success: boolean; data: WebsitePage }>(
    `api/v1/website/pages/${encodeURIComponent(pageId)}?schoolId=${encodeURIComponent(
      schoolId
    )}&siteId=${encodeURIComponent(siteId)}`,
    {
      method: "PUT",
      body: JSON.stringify(payload),
    }
  );
  return (res as any).data;
}

export async function archiveWebsitePage(
  schoolId: string,
  pageId: string,
  siteId: string
): Promise<WebsitePage> {
  const res = await apiFetch<{ success: boolean; data: WebsitePage }>(
    `api/v1/website/pages/${encodeURIComponent(pageId)}/archive?schoolId=${encodeURIComponent(
      schoolId
    )}&siteId=${encodeURIComponent(siteId)}`,
    {
      method: "POST",
    }
  );
  return (res as any).data;
}

export async function reorderWebsitePages(
  schoolId: string,
  siteId: string,
  orderedPageIds: string[]
): Promise<void> {
  await apiFetch(`api/v1/website/pages/reorder?schoolId=${encodeURIComponent(schoolId)}`, {
    method: "POST",
    body: JSON.stringify({
      siteId,
      pageOrders: orderedPageIds.map((id, displayOrder) => ({ id, displayOrder })),
    }),
  });
}

// ============================================================================
// ADMIN: SECTION BLOCKS
// ============================================================================

export async function listWebsiteSections(
  schoolId: string,
  pageId: string,
  siteId: string
): Promise<WebsiteSection[]> {
  const res = await apiFetch<{ success: boolean; data: WebsiteSection[] }>(
    `api/v1/website/pages/${encodeURIComponent(pageId)}/sections?schoolId=${encodeURIComponent(
      schoolId
    )}&siteId=${encodeURIComponent(siteId)}`
  );
  return (res as any).data || [];
}

export async function createWebsiteSection(
  schoolId: string,
  pageId: string,
  siteId: string,
  payload: {
    type: CanonicalSectionType;
    title?: string;
    displayOrder?: number;
    isVisible?: boolean;
    content: Record<string, any>;
    settings?: Record<string, any>;
  }
): Promise<WebsiteSection> {
  const res = await apiFetch<{ success: boolean; data: WebsiteSection }>(
    `api/v1/website/pages/${encodeURIComponent(pageId)}/sections?schoolId=${encodeURIComponent(
      schoolId
    )}&siteId=${encodeURIComponent(siteId)}`,
    {
      method: "POST",
      body: JSON.stringify({ ...payload, pageId }),
    }
  );
  return (res as any).data;
}

export async function getWebsiteSection(
  schoolId: string,
  pageId: string,
  sectionId: string,
  siteId: string
): Promise<WebsiteSection> {
  const res = await apiFetch<{ success: boolean; data: WebsiteSection }>(
    `api/v1/website/pages/${encodeURIComponent(pageId)}/sections/${encodeURIComponent(
      sectionId
    )}?schoolId=${encodeURIComponent(schoolId)}&siteId=${encodeURIComponent(siteId)}`
  );
  return (res as any).data;
}

export async function updateWebsiteSection(
  schoolId: string,
  pageId: string,
  sectionId: string,
  siteId: string,
  payload: {
    title?: string;
    isVisible?: boolean;
    displayOrder?: number;
    content?: Record<string, any>;
    styles?: Record<string, any>;
    settings?: Record<string, any>;
  }
): Promise<WebsiteSection> {
  const res = await apiFetch<{ success: boolean; data: WebsiteSection }>(
    `api/v1/website/pages/${encodeURIComponent(pageId)}/sections/${encodeURIComponent(
      sectionId
    )}?schoolId=${encodeURIComponent(schoolId)}&siteId=${encodeURIComponent(siteId)}`,
    {
      method: "PUT",
      body: JSON.stringify(payload),
    }
  );
  return (res as any).data;
}

export async function deleteWebsiteSection(
  schoolId: string,
  pageId: string,
  sectionId: string,
  siteId: string
): Promise<void> {
  await apiFetch(
    `api/v1/website/pages/${encodeURIComponent(pageId)}/sections/${encodeURIComponent(
      sectionId
    )}?schoolId=${encodeURIComponent(schoolId)}&siteId=${encodeURIComponent(siteId)}`,
    {
      method: "DELETE",
    }
  );
}

export async function reorderWebsiteSections(
  schoolId: string,
  pageId: string,
  siteId: string,
  orderedSectionIds: string[]
): Promise<void> {
  await apiFetch(
    `api/v1/website/pages/${encodeURIComponent(pageId)}/sections/reorder?schoolId=${encodeURIComponent(
      schoolId
    )}&siteId=${encodeURIComponent(siteId)}`,
    {
      method: "POST",
      body: JSON.stringify({
        sectionOrders: orderedSectionIds.map((id, displayOrder) => ({ id, displayOrder })),
      }),
    }
  );
}

// ============================================================================
// ADMIN: NAVIGATION
// ============================================================================

export async function getWebsiteNavigation(
  schoolId: string,
  siteId: string,
  location?: "HEADER" | "FOOTER" | "MOBILE"
): Promise<WebsiteNavigationItem[]> {
  const url = `api/v1/website/navigation?siteId=${encodeURIComponent(siteId)}&schoolId=${encodeURIComponent(
    schoolId
  )}${location ? `&location=${encodeURIComponent(location)}` : ""}`;
  const res = await apiFetch<{ success: boolean; data: WebsiteNavigationItem[] }>(url);
  return (res as any).data || [];
}

export async function createWebsiteNavigationItem(
  schoolId: string,
  siteId: string,
  payload: {
    label: string;
    url: string;
    location?: "HEADER" | "FOOTER" | "MOBILE";
    pageId?: string | null;
    target?: "_self" | "_blank";
    parentId?: string | null;
    displayOrder?: number;
  }
): Promise<WebsiteNavigationItem> {
  const res = await apiFetch<{ success: boolean; data: WebsiteNavigationItem }>(
    `api/v1/website/navigation?siteId=${encodeURIComponent(siteId)}&schoolId=${encodeURIComponent(schoolId)}`,
    {
      method: "POST",
      body: JSON.stringify({ ...payload, siteId }),
    }
  );
  return (res as any).data;
}

export async function updateWebsiteNavigationItem(
  schoolId: string,
  siteId: string,
  itemId: string,
  payload: {
    label?: string;
    url?: string;
    location?: "HEADER" | "FOOTER" | "MOBILE";
    pageId?: string | null;
    target?: "_self" | "_blank";
    parentId?: string | null;
    displayOrder?: number;
    isVisible?: boolean;
  }
): Promise<WebsiteNavigationItem> {
  const res = await apiFetch<{ success: boolean; data: WebsiteNavigationItem }>(
    `api/v1/website/navigation/${encodeURIComponent(itemId)}?schoolId=${encodeURIComponent(
      schoolId
    )}&siteId=${encodeURIComponent(siteId)}`,
    {
      method: "PUT",
      body: JSON.stringify(payload),
    }
  );
  return (res as any).data;
}

export async function deleteWebsiteNavigationItem(
  schoolId: string,
  siteId: string,
  itemId: string
): Promise<void> {
  await apiFetch(
    `api/v1/website/navigation/${encodeURIComponent(itemId)}?schoolId=${encodeURIComponent(
      schoolId
    )}&siteId=${encodeURIComponent(siteId)}`,
    {
      method: "DELETE",
    }
  );
}

export async function reorderWebsiteNavigation(
  schoolId: string,
  siteId: string,
  items: Array<{ id: string; parentId: string | null; displayOrder: number }>
): Promise<void> {
  await apiFetch(
    `api/v1/website/navigation/reorder?schoolId=${encodeURIComponent(schoolId)}&siteId=${encodeURIComponent(
      siteId
    )}`,
    {
      method: "POST",
      body: JSON.stringify({
        siteId,
        itemOrders: items.map((item) => ({
          id: item.id,
          parentItemId: item.parentId ?? null,
          displayOrder: item.displayOrder,
        })),
      }),
    }
  );
}

// ============================================================================
// ADMIN: MEDIA LIBRARY
// ============================================================================

export async function presignMediaUpload(
  schoolId: string,
  siteId: string,
  payload: {
    fileName: string;
    mimeType: string;
    byteSize: number;
    purpose?: string;
  }
): Promise<{ uploadUrl: string; storageKey: string; expiresAt: string }> {
  const res = await apiFetch<{
    success: boolean;
    data: { uploadUrl: string; storageKey: string; expiresAt: string };
  }>(`api/v1/website/media/presign?schoolId=${encodeURIComponent(schoolId)}`, {
    method: "POST",
    body: JSON.stringify({ ...payload, siteId }),
  });
  return (res as any).data;
}

export async function confirmMediaUpload(
  schoolId: string,
  siteId: string,
  payload: {
    storageKey: string;
    originalName: string;
    mimeType: string;
    byteSize: number;
    altText?: string;
    caption?: string;
  }
): Promise<WebsiteMediaAsset> {
  const res = await apiFetch<{ success: boolean; data: WebsiteMediaAsset }>(
    `api/v1/website/media/confirm?schoolId=${encodeURIComponent(schoolId)}`,
    {
      method: "POST",
      body: JSON.stringify({ ...payload, siteId }),
    }
  );
  return (res as any).data;
}

export async function listWebsiteMedia(
  schoolId: string,
  siteId: string,
  params?: {
    purpose?: string;
    limit?: number;
    offset?: number;
  }
): Promise<{ items: WebsiteMediaAsset[]; total: number }> {
  const query = new URLSearchParams({
    siteId,
    schoolId,
    ...(params?.purpose ? { purpose: params.purpose } : {}),
    ...(params?.limit ? { limit: String(params.limit) } : {}),
    ...(params?.offset ? { offset: String(params.offset) } : {}),
  });
  const res = await apiFetch<{
    success: boolean;
    data: WebsiteMediaAsset[];
    pagination?: { total: number };
  }>(`api/v1/website/media?${query.toString()}`);
  return {
    items: (res as any).data || [],
    total: (res as any).pagination?.total ?? (res as any).data?.length ?? 0,
  };
}

export async function updateWebsiteMedia(
  schoolId: string,
  siteId: string,
  assetId: string,
  payload: { altText?: string; caption?: string }
): Promise<WebsiteMediaAsset> {
  const res = await apiFetch<{ success: boolean; data: WebsiteMediaAsset }>(
    `api/v1/website/media/${encodeURIComponent(assetId)}?schoolId=${encodeURIComponent(
      schoolId
    )}&siteId=${encodeURIComponent(siteId)}`,
    {
      method: "PUT",
      body: JSON.stringify(payload),
    }
  );
  return (res as any).data;
}

export async function deleteWebsiteMedia(
  schoolId: string,
  siteId: string,
  assetId: string
): Promise<void> {
  await apiFetch(
    `api/v1/website/media/${encodeURIComponent(assetId)}?schoolId=${encodeURIComponent(
      schoolId
    )}&siteId=${encodeURIComponent(siteId)}`,
    {
      method: "DELETE",
    }
  );
}

// ============================================================================
// ADMIN: ENQUIRIES & ADMISSIONS TRIAGE
// ============================================================================

export async function listWebsiteEnquiries(
  schoolId: string,
  siteId: string,
  params?: { status?: WebsiteEnquiryStatus; page?: number; limit?: number }
): Promise<{ items: WebsiteEnquiry[]; total: number; page: number; totalPages: number }> {
  const query = new URLSearchParams({
    siteId,
    schoolId,
    ...(params?.status ? { status: params.status } : {}),
    ...(params?.page ? { page: String(params.page) } : {}),
    ...(params?.limit ? { limit: String(params.limit) } : {}),
  });
  const res = await apiFetch<{ success: boolean; data: any }>(
    `api/v1/website/enquiries?${query.toString()}`
  );
  return (res as any).data;
}

export async function getWebsiteEnquiry(
  schoolId: string,
  enquiryId: string
): Promise<WebsiteEnquiry> {
  const res = await apiFetch<{ success: boolean; data: WebsiteEnquiry }>(
    `api/v1/website/enquiries/${encodeURIComponent(enquiryId)}?schoolId=${encodeURIComponent(schoolId)}`
  );
  return (res as any).data;
}

export async function triageWebsiteEnquiry(
  schoolId: string,
  enquiryId: string,
  payload: { status: WebsiteEnquiryStatus; triageNotes?: string; adminNotes?: string }
): Promise<WebsiteEnquiry> {
  const body: Record<string, any> = {
    status: payload.status,
  };
  const notes = payload.adminNotes ?? payload.triageNotes;
  if (notes && notes.trim()) {
    body.adminNotes = notes.trim();
  }

  const res = await apiFetch<{ success: boolean; data: WebsiteEnquiry }>(
    `api/v1/website/enquiries/${encodeURIComponent(enquiryId)}/status?schoolId=${encodeURIComponent(
      schoolId
    )}`,
    {
      method: "PATCH",
      body: JSON.stringify(body),
    }
  );
  return (res as any).data;
}

export async function convertWebsiteEnquiryLinkExisting(
  schoolId: string,
  enquiryId: string,
  payload: { studentId: string; academicYearId?: string; gradeLevelId?: string; notes?: string }
): Promise<WebsiteEnquiry> {
  const res = await apiFetch<{ success: boolean; data: WebsiteEnquiry }>(
    `api/v1/website/enquiries/${encodeURIComponent(enquiryId)}/convert/link-existing?schoolId=${encodeURIComponent(
      schoolId
    )}`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
  return (res as any).data;
}

// ============================================================================
// PUBLIC: SITE, PAGES & ENQUIRY SUBMISSION
// ============================================================================

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3005";

export async function resolvePublicSite(
  schoolSlug: string,
  subdomain?: string
): Promise<PublicSiteResolved | null> {
  try {
    const query = new URLSearchParams({
      schoolSlug,
      ...(subdomain ? { subdomain } : {}),
    });
    const res = await fetch(`${API_BASE_URL}/api/v1/public/website/resolve?${query.toString()}`, {
      cache: "no-store",
    });
    if (!res.ok) return null;
    const body = await res.json();
    return body.data;
  } catch {
    return null;
  }
}

export async function resolvePublicPage(
  schoolSlug: string,
  slug?: string
): Promise<PublicPageResolved | null> {
  try {
    const query = new URLSearchParams({
      schoolSlug,
      ...(slug ? { slug } : {}),
    });
    const res = await fetch(`${API_BASE_URL}/api/v1/public/website/page?${query.toString()}`, {
      cache: "no-store",
    });
    if (!res.ok) return null;
    const body = await res.json();
    return body.data;
  } catch {
    return null;
  }
}

export async function resolvePublicMenu(
  schoolSlug: string,
  location?: "HEADER" | "FOOTER"
): Promise<WebsiteNavigationItem[]> {
  try {
    const query = new URLSearchParams({
      schoolSlug,
      ...(location ? { location } : {}),
    });
    const res = await fetch(`${API_BASE_URL}/api/v1/public/website/menu?${query.toString()}`, {
      cache: "no-store",
    });
    if (!res.ok) return [];
    const body = await res.json();
    return body.data || [];
  } catch {
    return [];
  }
}

export async function submitPublicEnquiry(payload: {
  schoolSlug?: string;
  siteId?: string;
  parentName: string;
  email: string;
  phone: string;
  studentName?: string;
  prospectiveGrade?: string;
  message?: string;
  website_hp?: string;
}): Promise<{ success: boolean; id?: string; message?: string }> {
  let siteId = payload.siteId;
  if (!siteId && payload.schoolSlug) {
    const siteData = await resolvePublicSite(payload.schoolSlug);
    siteId = siteData?.site?.id;
  }
  if (!siteId) {
    throw new Error("Unable to submit enquiry: missing required site identifier (siteId).");
  }

  const body: Record<string, any> = {
    siteId,
    senderName: payload.parentName,
    senderEmail: payload.email,
    message: payload.message?.trim() || "Prospective student admission enquiry.",
  };

  if (payload.phone && payload.phone.trim()) {
    body.senderPhone = payload.phone.trim();
  }
  if (payload.studentName && payload.studentName.trim()) {
    body.childName = payload.studentName.trim();
  }
  if (payload.prospectiveGrade && payload.prospectiveGrade.trim()) {
    body.targetGrade = payload.prospectiveGrade.trim();
  }
  if (payload.website_hp !== undefined && payload.website_hp !== null) {
    body.website_hp = payload.website_hp;
  }

  const res = await fetch(`${API_BASE_URL}/api/v1/public/website/enquiries`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const resBody = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = resBody?.message || "Failed to submit enquiry.";
    throw new Error(Array.isArray(msg) ? msg.join(", ") : msg);
  }
  return resBody;
}
