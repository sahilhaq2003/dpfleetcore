import { useAuthStore, type AuthUser } from '../../stores/authStore.ts';

export const API_BASE =
  (import.meta.env.VITE_API_BASE_URL as string | undefined) ||
  (import.meta.env.VITE_API_URL as string | undefined) ||
  '';

export interface ApiErrorPayload {
  error: {
    code: string;
    messageKey: string;
    details: unknown;
    correlationId: string;
  };
}

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly messageKey: string;
  readonly details: unknown;

  constructor(status: number, code: string, messageKey: string, details: unknown = null) {
    super(messageKey);
    this.status = status;
    this.code = code;
    this.messageKey = messageKey;
    this.details = details;
  }
}

let inflightRefresh: Promise<string | null> | null = null;
let activeRequests = 0;
const loadingListeners = new Set<(loading: boolean) => void>();

function notifyLoading() {
  const isLoading = activeRequests > 0;
  for (const listener of loadingListeners) listener(isLoading);
}

export function subscribeApiLoading(listener: (loading: boolean) => void): () => void {
  loadingListeners.add(listener);
  listener(activeRequests > 0);
  return () => {
    loadingListeners.delete(listener);
  };
}

async function tryRefreshAccessToken(): Promise<string | null> {
  if (!inflightRefresh) {
    inflightRefresh = (async () => {
      try {
        const storedRefresh = useAuthStore.getState().refreshToken;
        const res = await fetch(`${API_BASE}/api/v1/auth/refresh`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(storedRefresh ? { refreshToken: storedRefresh } : {}),
        });
        if (!res.ok) return null;
        const data = (await res.json()) as { accessToken: string; refreshToken?: string; user: AuthUser };
        if (!data?.accessToken || !data?.user) return null;
        useAuthStore.getState().setSession(data.accessToken, data.user, data.refreshToken);
        return data.accessToken;
      } catch {
        return null;
      } finally {
        inflightRefresh = null;
      }
    })();
  }
  return inflightRefresh;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { token?: string | null } = {},
): Promise<T> {
  const { token, headers, ...rest } = options;
  const doRequest = (authToken?: string | null) =>
    fetch(`${API_BASE}${path}`, {
      ...rest,
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        ...headers,
      },
    });

  activeRequests += 1;
  notifyLoading();
  try {
    let res = await doRequest(token);

    // If access token expired (401), automatically refresh once using cookie or persisted driver refreshToken
    const isAuthEndpoint = path.startsWith('/api/v1/auth/login') || path.startsWith('/api/v1/auth/refresh');
    if (res.status === 401 && token && !isAuthEndpoint) {
      const freshToken = await tryRefreshAccessToken();
      if (freshToken) {
        res = await doRequest(freshToken);
      } else if (useAuthStore.getState().user?.role !== 'driver') {
        // Never auto-logout a driver on mobile; drivers only log out via explicit Sign Out button
        useAuthStore.getState().clearSession();
      }
    }

    if (res.status === 204) return undefined as T;

    const data = (await res.json().catch(() => null)) as T | ApiErrorPayload | null;
    if (!res.ok) {
      const err = (data as ApiErrorPayload | null)?.error;
      throw new ApiClientError(res.status, err?.code ?? 'HTTP_ERROR', err?.messageKey ?? `HTTP ${res.status}`, err?.details ?? null);
    }
    return data as T;
  } finally {
    activeRequests = Math.max(0, activeRequests - 1);
    notifyLoading();
  }
}
