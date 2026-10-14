const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3005";

// In-memory token storage (prevents XSS credential extraction and avoids persistent long-lived tokens in localStorage)
let inMemoryAccessToken: string | null = null;

export function setAccessToken(token: string | null) {
  inMemoryAccessToken = token;
  if (token) {
    sessionStorage.setItem("schoolos_session_active", "1");
  } else {
    sessionStorage.removeItem("schoolos_session_active");
  }
}

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export function hasActiveSessionIndicator(): boolean {
  if (typeof window === "undefined") return false;
  return sessionStorage.getItem("schoolos_session_active") === "1";
}

export async function apiFetch<T = any>(
  endpoint: string,
  options: RequestInit = {}
): Promise<{ success: boolean; data?: T; message?: string; statusCode?: number }> {
  const url = `${API_BASE_URL.replace(/\/$/, "")}/${endpoint.replace(/^\//, "")}`;

  const headers = new Headers(options.headers || {});
  headers.set("Content-Type", "application/json");

  if (inMemoryAccessToken) {
    headers.set("Authorization", `Bearer ${inMemoryAccessToken}`);
  }

  const res = await fetch(url, {
    ...options,
    headers,
  });

  const body = await res.json().catch(() => null);

  if (!res.ok) {
    const errorMsg = body?.message || `Request failed with status ${res.status}`;
    const err: any = new Error(Array.isArray(errorMsg) ? errorMsg.join(", ") : errorMsg);
    err.statusCode = res.status;
    err.response = body;
    throw err;
  }

  return body;
}
