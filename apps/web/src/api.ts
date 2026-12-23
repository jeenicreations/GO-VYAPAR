import { api, fetchBinaryBlob, getToken, setToken } from '../../mobile/src/api';

export function setWebToken(t: string | null) {
  setToken(t);
}
export function getWebToken() {
  return getToken();
}

export async function webApi<T = unknown>(path: string, options: RequestInit = {}): Promise<T> {
  return api<T>(path, options);
}

export async function downloadFile(path: string, options: RequestInit = {}, fallbackName = 'GoVyapar-Export.xlsx'): Promise<string> {
  const { blob, filename } = await fetchBinaryBlob(path, options);
  const finalName = filename || fallbackName;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = finalName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return finalName;
}
