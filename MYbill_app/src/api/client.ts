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

const REQUEST_TIMEOUT_MS = 35_000;
const GET_RETRY_DELAY_MS = 1_500;
const RETRYABLE_STATUSES = new Set([502, 503, 504]);

function delayMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const externalSignal = init.signal;
  const onAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onAbort, { once: true });
    }
  }

  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onAbort);
  }
}

export function wakeServerInBackground(serverUrl?: string): void {
  const target = serverUrl || useAuthStore.getState().serverUrl;
  const clean = normalizeServerUrl(target);
  if (!clean) return;
  void fetchWithTimeout(`${clean}/api/health`, { method: 'GET' }, 45_000).catch(() => {
    // Ignore background wake errors; real API requests surface actionable messages.
  });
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

  const method = (options.method ?? 'GET').toUpperCase();
  const canRetry = method === 'GET' || method === 'HEAD';
  const maxAttempts = canRetry ? 2 : 1;

  let res: Response | null = null;
  let lastErr: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      res = await fetchWithTimeout(url, { ...options, headers });
      if (canRetry && attempt < maxAttempts && RETRYABLE_STATUSES.has(res.status)) {
        await delayMs(GET_RETRY_DELAY_MS);
        continue;
      }
      break;
    } catch (err) {
      lastErr = err;
      if (canRetry && attempt < maxAttempts && !options.signal?.aborted) {
        await delayMs(GET_RETRY_DELAY_MS);
        continue;
      }
    }
  }

  if (!res) {
    const timedOut = lastErr instanceof Error && lastErr.name === 'AbortError';
    throw new ApiError(
      0,
      timedOut
        ? `Request timed out waiting for ${base}. Check your connection or wake the server and try again.`
        : `Cannot connect to API server (${base}). Check internet/Wi-Fi and Server URL (free cloud servers may take ~30-50s to wake up).`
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
