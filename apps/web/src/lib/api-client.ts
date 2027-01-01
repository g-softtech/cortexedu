const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3005";

// Secure Tab-Scoped Session Storage
// Avoids indefinite persistence of localStorage while enabling seamless tab reloads.
// Token is destroyed automatically when the browser tab is closed.
const SESSION_TOKEN_KEY = "schoolos_session_token";
let inMemoryAccessToken: string | null = null;
let isRedirectingToLogin = false;

export function sanitizeReturnTo(rawPath?: string | null): string | null {
  if (!rawPath) return null;
  const trimmed = rawPath.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return null;
  }
  const pathOnly = trimmed.split("?")[0].split("#")[0];
  if (
    pathOnly === "/login" ||
    pathOnly.startsWith("/activate/") ||
    pathOnly.startsWith("/cbt/") ||
    pathOnly.startsWith("/admissions/")
  ) {
    return null;
  }
  return trimmed;
}

export function shouldHandleUnauthorizedRedirect(
  endpoint: string,
  currentPathname?: string | null,
  hadToken?: boolean
): boolean {
  if (!hadToken) return false;

  const cleanEndpoint = endpoint.replace(/^\//, "").split("?")[0].toLowerCase();
  if (
    cleanEndpoint.startsWith("api/v1/auth/login") ||
    cleanEndpoint.startsWith("api/v1/auth/logout") ||
    cleanEndpoint.startsWith("api/v1/auth/activate") ||
    cleanEndpoint.startsWith("api/v1/cbt/access") ||
    cleanEndpoint.startsWith("api/v1/cbt/student") ||
    cleanEndpoint.startsWith("api/v1/public/admissions/")
  ) {
    return false;
  }

  if (currentPathname) {
    if (
      currentPathname === "/login" ||
      currentPathname.startsWith("/activate/") ||
      currentPathname.startsWith("/cbt/") ||
      currentPathname.startsWith("/admissions/")
    ) {
      return false;
    }
  }

  return true;
}

export function buildLoginRedirectUrl(currentFullPath?: string | null): string {
  const safeReturnTo = sanitizeReturnTo(currentFullPath);
  return safeReturnTo
    ? `/login?expired=1&returnTo=${encodeURIComponent(safeReturnTo)}`
    : "/login?expired=1";
}

export function handleUnauthorizedResponse(
  endpoint: string,
  hadToken: boolean,
  deps?: {
    pathname?: string | null;
    fullPath?: string | null;
    clearToken?: () => void;
    redirect?: (url: string) => void;
  }
): boolean {
  const pathname =
    deps?.pathname ??
    (typeof window !== "undefined" ? window.location.pathname : null);
  const fullPath =
    deps?.fullPath ??
    (typeof window !== "undefined"
      ? `${window.location.pathname}${window.location.search}`
      : null);

  if (!shouldHandleUnauthorizedRedirect(endpoint, pathname, hadToken)) {
    return false;
  }

  if (deps?.clearToken) {
    deps.clearToken();
  } else {
    setAccessToken(null);
    if (typeof window !== "undefined") {
      try {
        sessionStorage.removeItem("schoolos_user");
      } catch {
        // Ignore storage errors
      }
    }
  }

  const targetUrl = buildLoginRedirectUrl(fullPath);
  if (deps?.redirect) {
    deps.redirect(targetUrl);
  } else if (typeof window !== "undefined" && !isRedirectingToLogin) {
    isRedirectingToLogin = true;
    window.location.assign(targetUrl);
  }
  return true;
}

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
    if (res.status === 401) {
      handleUnauthorizedResponse(endpoint, !!token);
    }
    const errorMsg = body?.message || `Request failed with status ${res.status}`;
    const err: any = new Error(Array.isArray(errorMsg) ? errorMsg.join(", ") : errorMsg);
    err.statusCode = res.status;
    err.response = body;
    throw err;
  }

  return body;
}

export function buildInvoicePdfEndpoint(invoiceId: string, schoolId?: string | null): string {
  const cleanId = invoiceId?.trim();
  const cleanSchoolId = schoolId?.trim();
  if (!cleanId) {
    throw new Error("Invoice ID is required to download PDF.");
  }
  if (!cleanSchoolId) {
    throw new Error("School context is required to download invoice PDF.");
  }
  return `api/v1/finance/invoices/${cleanId}/pdf?schoolId=${encodeURIComponent(cleanSchoolId)}`;
}

export async function fetchAuthenticatedPdfBlob(
  endpoint: string,
  deps?: {
    getToken?: () => string | null;
    fetchImpl?: typeof fetch;
    apiBaseUrl?: string;
    pathname?: string | null;
    fullPath?: string | null;
    clearToken?: () => void;
    redirect?: (url: string) => void;
  }
): Promise<Blob> {
  const token = (deps?.getToken ?? getAccessToken)();
  if (!token) {
    throw new Error("Authentication session not found. Please sign in again.");
  }

  const baseUrl = (deps?.apiBaseUrl ?? API_BASE_URL).replace(/\/$/, "");
  const cleanEndpoint = endpoint.replace(/^\//, "");
  const url = `${baseUrl}/${cleanEndpoint}`;

  const fetchImpl = deps?.fetchImpl ?? fetch;
  const res = await fetchImpl(url, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!res.ok) {
    if (res.status === 401) {
      handleUnauthorizedResponse(endpoint, !!token, {
        pathname: deps?.pathname,
        fullPath: deps?.fullPath,
        clearToken: deps?.clearToken,
        redirect: deps?.redirect,
      });
    }
    const body = await res.json().catch(() => null);
    const rawMsg = body?.message;
    const safeMsg = Array.isArray(rawMsg)
      ? rawMsg.join(", ")
      : typeof rawMsg === "string" && rawMsg.trim()
        ? rawMsg.trim()
        : `Failed to generate PDF (HTTP ${res.status}).`;
    throw new Error(safeMsg);
  }

  return res.blob();
}

export async function downloadAuthenticatedPdf(endpoint: string, filename: string): Promise<void> {
  const blob = await fetchAuthenticatedPdfBlob(endpoint);
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  window.URL.revokeObjectURL(url);
  document.body.removeChild(a);
}
