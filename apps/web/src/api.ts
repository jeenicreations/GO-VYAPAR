const API_BASE = import.meta.env.VITE_API_URL || '';

let webToken: string | null = null;
try { webToken = localStorage.getItem('gv_token') || localStorage.getItem('gv_web_token') || localStorage.getItem('gv_mobile_token'); } catch { webToken = null; }

export function setWebToken(t: string | null) {
  webToken = t;
  try {
    if (t) {
      localStorage.setItem('gv_token', t);
      localStorage.setItem('gv_web_token', t);
      localStorage.setItem('gv_mobile_token', t);
    } else {
      localStorage.removeItem('gv_token');
      localStorage.removeItem('gv_web_token');
      localStorage.removeItem('gv_mobile_token');
    }
  } catch { /* ignore */ }
}
export function getWebToken() { return webToken; }

export async function webApi<T = unknown>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (webToken) headers.Authorization = `Bearer ${webToken}`;
  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try { const d = (await res.json()) as { error?: string }; if (d.error) msg = d.error; } catch { /* ignore */ }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export async function downloadFile(path: string, options: RequestInit = {}, fallbackName = 'GoVyapar-Export.xlsx'): Promise<string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (webToken) headers.Authorization = `Bearer ${webToken}`;
  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (!res.ok) {
    let msg = `Export failed (${res.status})`;
    try { const d = (await res.json()) as { error?: string }; if (d.error) msg = d.error; } catch { /* ignore */ }
    throw new Error(msg);
  }
  const cd = res.headers.get('Content-Disposition') || '';
  const m = cd.match(/filename="([^"]+)"/);
  const filename = m ? m[1] : fallbackName;
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return filename;
}
