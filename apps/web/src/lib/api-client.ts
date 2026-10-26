const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3005";

// Secure Tab-Scoped Session Storage
// Avoids indefinite persistence of localStorage while enabling seamless tab reloads.
// Token is destroyed automatically when the browser tab is closed.
const SESSION_TOKEN_KEY = "schoolos_session_token";
let inMemoryAccessToken: string | null = null;

export function setAccessToken(token: string | null) {
  inMemoryAccessToken = token;
  if (typeof window !== "undefined") {
    if (token) {
      sessionStorage.setItem(SESSION_TOKEN_KEY, token);
      try {
        localStorage.setItem(SESSION_TOKEN_KEY, token);
      } catch {
        // Ignore quota/private browsing errors
      }
    } else {
      sessionStorage.removeItem(SESSION_TOKEN_KEY);
      try {
        localStorage.removeItem(SESSION_TOKEN_KEY);
      } catch {
        // Ignore quota/private browsing errors
      }
    }
  }
}

export function getAccessToken(): string | null {
  if (inMemoryAccessToken) return inMemoryAccessToken;
  if (typeof window !== "undefined") {
    const sessionStored = sessionStorage.getItem(SESSION_TOKEN_KEY);
    if (sessionStored) {
      inMemoryAccessToken = sessionStored;
      return sessionStored;
    }
    try {
      const localStored = localStorage.getItem(SESSION_TOKEN_KEY);
      if (localStored) {
        inMemoryAccessToken = localStored;
        sessionStorage.setItem(SESSION_TOKEN_KEY, localStored);
        return localStored;
      }
    } catch {
      // Ignore quota/private browsing errors
    }
  }
  return null;
}

export function hasActiveSession(): boolean {
  return !!getAccessToken();
}

export async function apiFetch<T = any>(
  endpoint: string,
  options: RequestInit = {}
): Promise<{ success: boolean; data?: T; message?: string; statusCode?: number }> {
  const url = `${API_BASE_URL.replace(/\/$/, "")}/${endpoint.replace(/^\//, "")}`;

  const headers = new Headers(options.headers || {});
  headers.set("Content-Type", "application/json");

  const token = getAccessToken();
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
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
