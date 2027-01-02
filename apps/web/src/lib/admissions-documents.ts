import { apiFetch } from "./api-client";

export interface RequiredDocumentConfig {
  key: string;
  label: string;
  required?: boolean;
  allowedTypes?: string[];
  maxSizeBytes?: number;
}

export async function uploadAdmissionDocument(
  trackingToken: string,
  documentKey: string,
  file: File
) {
  const presign = await apiFetch<{
    uploadUrl: string;
    intentToken: string;
    expiresInSeconds: number;
  }>(
    `api/v1/public/admissions/tracking/${encodeURIComponent(trackingToken)}/documents/presign`,
    {
      method: "POST",
      body: JSON.stringify({
        documentKey,
        originalFilename: file.name,
        mimeType: file.type || "application/octet-stream",
        sizeBytes: file.size,
      }),
    }
  );

  if (!presign.data?.uploadUrl || !presign.data?.intentToken) {
    throw new Error("Failed to create upload intent.");
  }

  const putRes = await fetch(presign.data.uploadUrl, {
    method: "PUT",
    headers: {
      "Content-Type": file.type || "application/octet-stream",
    },
    body: file,
  });
  if (!putRes.ok) {
    throw new Error(`Storage upload failed (${putRes.status}).`);
  }

  const confirmed = await apiFetch<any>(
    `api/v1/public/admissions/tracking/${encodeURIComponent(trackingToken)}/documents/confirm`,
    {
      method: "POST",
      body: JSON.stringify({
        intentToken: presign.data.intentToken,
      }),
    }
  );

  return confirmed.data;
}
