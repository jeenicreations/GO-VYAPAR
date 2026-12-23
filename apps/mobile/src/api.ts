import { handleLocalApi, handleLocalBinary } from './local-backend';

const API_BASE = import.meta.env.VITE_API_URL || '';

let authToken: string | null = null;
try {
  authToken = localStorage.getItem('gv_token') || localStorage.getItem('gv_mobile_token') || localStorage.getItem('gv_web_token');
} catch {
  authToken = null;
}

export function setToken(token: string | null): void {
  authToken = token;
  try {
    if (token) {
      localStorage.setItem('gv_token', token);
      localStorage.setItem('gv_mobile_token', token);
      localStorage.setItem('gv_web_token', token);
    } else {
      localStorage.removeItem('gv_token');
      localStorage.removeItem('gv_mobile_token');
      localStorage.removeItem('gv_web_token');
    }
  } catch {
    // ignore storage errors
  }
}

export function getToken(): string | null {
  return authToken;
}

let remoteCheckPromise: Promise<boolean> | null = null;

async function hasRemoteApi(): Promise<boolean> {
  if (API_BASE) return true;
  if (!remoteCheckPromise) {
    remoteCheckPromise = (async () => {
      try {
        const res = await fetch('/api/health', { cache: 'no-store' });
        const ct = res.headers.get('content-type') || '';
        if (!res.ok || !ct.includes('application/json')) return false;
        const data = (await res.json()) as { ok?: boolean };
        return Boolean(data && data.ok);
      } catch {
        return false;
      }
    })();
  }
  return remoteCheckPromise;
}

export async function api<T = unknown>(path: string, options: RequestInit = {}): Promise<T> {
  if (!(await hasRemoteApi())) {
    return handleLocalApi<T>(path, options);
  }
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (authToken) headers.Authorization = `Bearer ${authToken}`;

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const data = (await res.json()) as { error?: string };
      if (data.error) msg = data.error;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export async function fetchBinaryBlob(path: string, options: RequestInit = {}): Promise<{ blob: Blob; filename: string }> {
  if (!(await hasRemoteApi())) {
    return handleLocalBinary(path, options);
  }
  const headers: Record<string, string> = {
    ...((options.headers as Record<string, string>) || {}),
  };
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (!res.ok) {
    let msg = `Download failed (${res.status})`;
    try {
      const data = (await res.json()) as { error?: string };
      if (data.error) msg = data.error;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  const cd = res.headers.get('Content-Disposition') || '';
  const match = cd.match(/filename="([^"]+)"/);
  return { blob: await res.blob(), filename: match ? match[1] : 'GoVyapar-Report.pdf' };
}
