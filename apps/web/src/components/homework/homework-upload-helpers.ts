export const ALLOWED_HOMEWORK_EXTENSIONS = [
  '.pdf',
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.txt',
] as const;

export const HOMEWORK_FILE_ACCEPT = ALLOWED_HOMEWORK_EXTENSIONS.join(',');

export const MAX_HOMEWORK_FILE_BYTES = 15 * 1024 * 1024; // 15 MB

export interface HomeworkFileValidationResult {
  valid: boolean;
  error?: string;
}

export function validateHomeworkFile(file: {
  name: string;
  size: number;
  type?: string;
}): HomeworkFileValidationResult {
  if (!file || !file.name) {
    return { valid: false, error: 'Please select a valid file.' };
  }

  if (file.size <= 0) {
    return { valid: false, error: 'Selected file is empty.' };
  }

  if (file.size > MAX_HOMEWORK_FILE_BYTES) {
    return {
      valid: false,
      error: `File "${file.name}" exceeds the 15 MB limit.`,
    };
  }

  const dotIdx = file.name.lastIndexOf('.');
  const ext = dotIdx >= 0 ? file.name.slice(dotIdx).toLowerCase() : '';
  if (!ALLOWED_HOMEWORK_EXTENSIONS.includes(ext as (typeof ALLOWED_HOMEWORK_EXTENSIONS)[number])) {
    return {
      valid: false,
      error: `File type "${ext || 'unknown'}" is not allowed. Supported: PDF, JPG/JPEG, PNG, WEBP, DOC/DOCX, XLS/XLSX, TXT.`,
    };
  }

  return { valid: true };
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error(`Failed to read file "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

export function isProtectedHomeworkDownloadUrl(fileUrl: string): boolean {
  return /\/homework\/attachments\/[^/]+\/download/i.test(fileUrl);
}

export async function downloadHomeworkAttachment(
  fileUrl: string,
  fileName?: string,
  context?: { userId?: string; schoolId?: string }
): Promise<void> {
  if (!isProtectedHomeworkDownloadUrl(fileUrl)) {
    window.open(fileUrl, '_blank', 'noopener,noreferrer');
    return;
  }

  const apiBase = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3005').replace(/\/$/, '');
  const normalizedPath = fileUrl.startsWith('/') ? fileUrl : `/${fileUrl}`;
  const targetUrl = `${apiBase}${normalizedPath}`;

  const token =
    typeof window !== 'undefined'
      ? window.sessionStorage.getItem('schoolos_session_token') ||
        window.localStorage.getItem('schoolos_session_token')
      : null;

  const headers: Record<string, string> = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;

  let resolvedUserId = context?.userId;
  let resolvedSchoolId = context?.schoolId;
  if (typeof window !== 'undefined') {
    if (!resolvedUserId) {
      const rawUser =
        window.sessionStorage.getItem('schoolos_session_user') ||
        window.localStorage.getItem('schoolos_session_user');
      if (rawUser) {
        try {
          resolvedUserId = JSON.parse(rawUser)?.id;
        } catch {
          // ignore
        }
      }
    }
    if (!resolvedSchoolId) {
      resolvedSchoolId =
        window.sessionStorage.getItem('schoolos_active_school_id') ||
        window.localStorage.getItem('schoolos_active_school_id') ||
        undefined;
    }
  }

  if (resolvedUserId) headers['x-user-id'] = resolvedUserId;
  if (resolvedSchoolId) headers['x-school-id'] = resolvedSchoolId;

  const res = await fetch(targetUrl, { headers });
  if (!res.ok) {
    let detail = '';
    try {
      const errBody = await res.json();
      if (errBody?.message) detail = `: ${errBody.message}`;
    } catch {
      // ignore non-JSON error body
    }
    throw new Error(`Failed to download attachment (HTTP ${res.status})${detail}`);
  }

  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = fileName || 'homework-attachment';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
}
