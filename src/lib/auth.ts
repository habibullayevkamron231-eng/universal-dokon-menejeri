import type { Employee, OfflineCredential, SyncResponse } from '../types';
import { getOfflineCredential, getOfflineCredentialByUserId, putOfflineCredential } from './localDb';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export async function api<T>(path: string, options: { method?: string; body?: unknown; raw?: boolean } = {}): Promise<T> {
  const method = options.method ?? 'GET';
  const init: RequestInit = {
    method,
    credentials: 'same-origin',
    headers: {},
  };
  if (options.body !== undefined) {
    init.headers = { 'Content-Type': 'application/json' };
    init.body = JSON.stringify(options.body);
  }
  let res: Response;
  try {
    res = await fetch(path, init);
  } catch {
    throw new ApiError("Internet aloqasi yo'q yoki serverga ulanib bo'lmadi.", 0);
  }
  if (options.raw) {
    if (!res.ok) {
      let message = 'Server xatosi.';
      try {
        const data = (await res.json()) as { error?: string };
        if (data?.error) message = data.error;
      } catch {
        // ignore
      }
      throw new ApiError(message, res.status);
    }
    return (await res.blob()) as unknown as T;
  }
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data && typeof (data as { error?: unknown }).error === 'string'
        ? (data as { error: string }).error
        : "So'rovni bajarib bo'lmadi.";
    throw new ApiError(message, res.status);
  }
  return data as T;
}

function bytesToB64(bytes: Uint8Array): string {
  let str = '';
  for (const b of bytes) str += String.fromCharCode(b);
  return btoa(str);
}

async function pbkdf2(password: string, salt: Uint8Array, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as unknown as BufferSource, iterations },
    key,
    256
  );
  return bytesToB64(new Uint8Array(bits));
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const OFFLINE_ITERATIONS = 100000;

export async function storeOfflineCredential(user: Employee, password: string): Promise<void> {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const verifier = await pbkdf2(password, salt, OFFLINE_ITERATIONS);
  const cred: OfflineCredential = {
    username: user.username.toLowerCase(),
    userId: user.id,
    salt: bytesToB64(salt),
    verifier,
    iterations: OFFLINE_ITERATIONS,
    user,
  };
  await putOfflineCredential(cred);
}

export async function refreshOfflineCredentialUser(user: Employee): Promise<void> {
  const existing = await getOfflineCredentialByUserId(user.id);
  if (!existing) return;
  await putOfflineCredential({ ...existing, username: user.username.toLowerCase(), user });
}

export async function verifyOfflineLogin(username: string, password: string): Promise<Employee | null> {
  const cred = await getOfflineCredential(username);
  if (!cred) return null;
  const derived = await pbkdf2(password, b64ToBytes(cred.salt), cred.iterations);
  if (!safeEqual(derived, cred.verifier)) return null;
  return cred.user;
}

export async function getOfflineSession(userId: string): Promise<Employee | null> {
  const cred = await getOfflineCredentialByUserId(userId);
  return cred ? cred.user : null;
}

export async function syncRequest(payload: unknown): Promise<SyncResponse> {
  return api<SyncResponse>('/api/sync', { method: 'POST', body: payload });
}
