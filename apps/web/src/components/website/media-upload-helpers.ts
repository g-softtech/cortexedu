export const ALLOWED_WEBSITE_IMAGE_MIMES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const ALLOWED_WEBSITE_DOCUMENT_MIMES = ['application/pdf'] as const;

export const MAX_WEBSITE_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_WEBSITE_DOCUMENT_BYTES = 15 * 1024 * 1024; // 15 MB

export function resolveWebsiteUploadUrl(
  uploadUrl: string,
  apiBaseUrl: string = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3005'
): string {
  if (!uploadUrl) return uploadUrl;
  if (/^https?:\/\//i.test(uploadUrl)) {
    return uploadUrl;
  }
  const cleanBase = apiBaseUrl.replace(/\/$/, '');
  const cleanPath = uploadUrl.startsWith('/') ? uploadUrl : `/${uploadUrl}`;
  return `${cleanBase}${cleanPath}`;
}

export function validateWebsiteMediaFile(
  file: { name: string; size: number; type?: string },
  options?: { imageOnly?: boolean }
): { valid: boolean; error?: string } {
  if (!file || !file.name) {
    return { valid: false, error: 'Please select a valid file.' };
  }
  if (file.size <= 0) {
    return { valid: false, error: 'Selected file is empty.' };
  }

  const mime = (file.type || '').toLowerCase();
  const dotIdx = file.name.lastIndexOf('.');
  const ext = dotIdx >= 0 ? file.name.slice(dotIdx).toLowerCase() : '';
  const isImageExt = ['.jpg', '.jpeg', '.png', '.webp'].includes(ext);
  const isImageMime = ALLOWED_WEBSITE_IMAGE_MIMES.includes(mime as any);
  const isPdf = mime === 'application/pdf' || ext === '.pdf';

  if (options?.imageOnly) {
    if (!isImageMime && !(mime === '' && isImageExt)) {
      return {
        valid: false,
        error: `Unsupported file type for image upload ("${file.name}"). Only PNG, JPG/JPEG, and WEBP images are allowed.`,
      };
    }
    if (file.size > MAX_WEBSITE_IMAGE_BYTES) {
      return { valid: false, error: 'Image file size exceeds the 5 MB limit.' };
    }
    return { valid: true };
  }

  if (!isImageMime && !isPdf && !(mime === '' && (isImageExt || ext === '.pdf'))) {
    return {
      valid: false,
      error: `Unsupported file type ("${file.name}"). Allowed: PNG, JPG/JPEG, WEBP, or PDF.`,
    };
  }

  const maxBytes = isPdf ? MAX_WEBSITE_DOCUMENT_BYTES : MAX_WEBSITE_IMAGE_BYTES;
  if (file.size > maxBytes) {
    return {
      valid: false,
      error: isPdf
        ? 'PDF file size exceeds the 15 MB limit.'
        : 'Image file size exceeds the 5 MB limit.',
    };
  }

  return { valid: true };
}

export function getRecommendedImageDimensionsHint(
  context?: string,
  filterPurpose?: string
): string {
  const label = (context || '').toLowerCase();
  if (label.includes('favicon')) {
    return 'Recommended: 64 × 64 px or 128 × 128 px (1:1 square)';
  }
  if (label.includes('logo')) {
    return 'Recommended: 400 × 400 px (1:1 square, PNG/WEBP)';
  }
  if (label.includes('hero') || label.includes('banner')) {
    return 'Recommended: 1920 × 900 px (wide landscape, 16:9 or 2:1)';
  }
  if (label.includes('editorial') || label.includes('about') || label.includes('media')) {
    return 'Recommended: 1200 × 800 px (3:2 landscape, max 420 px display height)';
  }
  if (filterPurpose === 'IMAGE' || label.includes('gallery') || label.includes('photo')) {
    return 'Recommended: 1200 × 800 px (3:2 landscape)';
  }
  return 'Recommended: 1200 × 800 px for images (or PDF ≤ 15 MB)';
}
