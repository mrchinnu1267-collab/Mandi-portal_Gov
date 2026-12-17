const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");

const TOKEN_KEY = "bmc_access_token";
const CACHE_PREFIX = "bmc_offline_cache:";
const RECENT_PRICES_KEY = "bmc_recent_prices";
const RECENT_COMMODITIES_KEY = "bmc_recent_commodities";

export class ApiError extends Error {
  status: number;
  detail: string;
  constructor(status: number, detail: string) {
    super(detail);
    this.status = status;
    this.detail = detail;
  }
}

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (typeof window === "undefined") return;
  if (token) {
    window.localStorage.setItem(TOKEN_KEY, token);
  } else {
    window.localStorage.removeItem(TOKEN_KEY);
  }
}

export function getApiBase(): string {
  return API_BASE;
}

export interface ApiFetchOptions extends RequestInit {
  cacheable?: boolean;
}

export async function apiFetch<T>(path: string, options: ApiFetchOptions = {}): Promise<T> {
  const { cacheable = false, headers: customHeaders, ...rest } = options;
  const headers = new Headers(customHeaders);
  if (!headers.has("Content-Type") && rest.body && typeof rest.body === "string") {
    headers.set("Content-Type", "application/json");
  }
  const token = getStoredToken();
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const url = `${API_BASE}${path.startsWith("/") ? path : `/${path}`}`;
  try {
    const response = await fetch(url, { ...rest, headers });
    if (!response.ok) {
      let detail = `Request failed (${response.status})`;
      try {
        const errBody = await response.json();
        if (typeof errBody?.detail === "string") {
          detail = errBody.detail;
        } else if (typeof errBody?.error?.message === "string") {
          detail = errBody.error.message;
        } else if (Array.isArray(errBody?.detail) && errBody.detail[0]?.msg) {
          detail = errBody.detail[0].msg;
        }
      } catch {
        // ignore JSON parse error
      }
      throw new ApiError(response.status, detail);
    }
    const data = (await response.json()) as T;
    if (cacheable && typeof window !== "undefined" && (!rest.method || rest.method === "GET")) {
      try {
        window.localStorage.setItem(
          `${CACHE_PREFIX}${path}`,
          JSON.stringify({ cachedAt: new Date().toISOString(), data })
        );
      } catch {
        // ignore storage quota errors
      }
    }
    return data;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (cacheable && typeof window !== "undefined") {
      const raw = window.localStorage.getItem(`${CACHE_PREFIX}${path}`);
      if (raw) {
        try {
          const parsed = JSON.parse(raw) as { cachedAt: string; data: T };
          if (parsed?.data && typeof parsed.data === "object") {
            return { ...(parsed.data as object), _cachedAt: parsed.cachedAt } as T;
          }
          return parsed.data;
        } catch {
          // ignore
        }
      }
    }
    throw new ApiError(0, "Network error: unable to reach Bharat Mandi Connect API.");
  }
}

export interface RecentCommodityEntry {
  id: number;
  name: string;
  viewedAt: string;
}

export function recordRecentCommodity(id: number, name: string): void {
  if (typeof window === "undefined") return;
  try {
    const existing = getRecentCommodities().filter((item) => item.id !== id);
    const updated = [{ id, name, viewedAt: new Date().toISOString() }, ...existing].slice(0, 6);
    window.localStorage.setItem(RECENT_COMMODITIES_KEY, JSON.stringify(updated));
  } catch {
    // ignore
  }
}

export function getRecentCommodities(): RecentCommodityEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_COMMODITIES_KEY);
    return raw ? (JSON.parse(raw) as RecentCommodityEntry[]) : [];
  } catch {
    return [];
  }
}

export function recordRecentPrices(items: unknown[]): void {
  if (typeof window === "undefined" || !items.length) return;
  try {
    window.localStorage.setItem(
      RECENT_PRICES_KEY,
      JSON.stringify({ cachedAt: new Date().toISOString(), items: items.slice(0, 12) })
    );
  } catch {
    // ignore
  }
}

export function getRecentPrices<T>(): { cachedAt: string; items: T[] } | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(RECENT_PRICES_KEY);
    return raw ? (JSON.parse(raw) as { cachedAt: string; items: T[] }) : null;
  } catch {
    return null;
  }
}
