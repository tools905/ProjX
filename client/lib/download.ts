import { API_URL } from './api';
import { accessToken } from './supabase';

/** Downloads a file from the API with the signed-in user's token (Excel exports). */
export async function downloadFile(path: string, fallbackName: string) {
  const r = await fetch(`${API_URL}${path}`, { headers: { Authorization: `Bearer ${await accessToken()}` } });
  if (!r.ok) throw new Error(r.status === 403 ? 'You can’t download this.' : 'The download failed. Try again.');
  const name = r.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1] ?? fallbackName;
  const url = URL.createObjectURL(await r.blob());
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
