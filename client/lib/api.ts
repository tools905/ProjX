import type { ApiError } from '@projx/shared';
import { supabase } from './supabase';

export const API_URL = process.env.NEXT_PUBLIC_API_URL!;

export class ApiFailure extends Error {
  constructor(public status: number, public body: ApiError) { super(body.message); }
}

/** Calls the ProjX API with the Supabase access token. Errors become ApiFailure({code,message}). */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const { data } = await supabase().auth.getSession();
  const headers = new Headers(init.headers);
  if (data.session) headers.set('Authorization', `Bearer ${data.session.access_token}`);
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const res = await fetch(`${API_URL}${path}`, { ...init, headers });
  const body = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new ApiFailure(res.status, body ?? { code: 'INTERNAL', message: 'Something went wrong.' });
  return body as T;
}
