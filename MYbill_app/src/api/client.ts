import { QueryClient } from '@tanstack/react-query';
import { normalizeServerUrl, useAuthStore } from '../store/authStore';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 2 * 60_000,
      gcTime: 15 * 60_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const { serverUrl, token, logout } = useAuthStore.getState();
  const base = serverUrl.replace(/\/+$/, '');
  const url = path.startsWith('http') ? path : `${base}${path}`;

  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  let res: Response;
  try {
    res = await fetch(url, { ...options, headers });
  } catch (err) {
    throw new ApiError(
      0,
      `Cannot connect to API server (${base}). Check internet/Wi-Fi and Server URL (free cloud servers may take ~30-50s to wake up).`
    );
  }

  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!res.ok) {
    if (res.status === 401 && !path.includes('/api/auth/login')) {
      void logout();
    }
    const errMsg =
      typeof data === 'object' && data !== null && 'error' in data
        ? String((data as { error: unknown }).error)
        : `Request failed (${res.status})`;
    throw new ApiError(res.status, errMsg);
  }

  return data as T;
}

export async function testServerHealth(urlInput: string): Promise<{ ok: boolean; message: string }> {
  const clean = normalizeServerUrl(urlInput);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60000);
  try {
    const res = await fetch(`${clean}/api/health`, { signal: controller.signal });
    const data = (await res.json()) as { ok?: boolean; service?: string };
    if (res.ok && data.ok) {
      return { ok: true, message: `Connected to ${data.service ?? 'MyBill API'}` };
    }
    return { ok: false, message: `Server returned HTTP ${res.status}` };
  } catch (err) {
    const timedOut = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      message: timedOut
        ? `Timed out waiting for ${clean}/api/health`
        : `Unreachable: ${clean}/api/health`,
    };
  } finally {
    clearTimeout(timer);
  }
}
