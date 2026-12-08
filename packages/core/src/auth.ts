export class AuthError extends Error {
  constructor(public code: 'csrf' | 'origin' | 'setup_used' | 'session' | 'recovery_used') {
    super(code);
    this.name = 'AuthError';
  }
}

export function base64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function timingSafeEqual(left: string, right: string): boolean {
  const a = new TextEncoder().encode(left);
  const b = new TextEncoder().encode(right);
  const length = Math.max(a.length, b.length);
  let mismatch = a.length === b.length ? 0 : 1;
  for (let i = 0; i < length; i += 1) mismatch |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return mismatch === 0;
}

export async function tokenMatches(provided: string, expected: string): Promise<boolean> {
  const [left, right] = await Promise.all([sha256Hex(provided), sha256Hex(expected)]);
  return timingSafeEqual(left, right);
}

export function newSessionToken(): string {
  return base64Url(crypto.getRandomValues(new Uint8Array(32)));
}

export function newRecoveryCodes(count = 8): string[] {
  return Array.from({ length: count }, () => base64Url(crypto.getRandomValues(new Uint8Array(16))));
}

export function assertMutation(input: { origin: string | null; requestHeader: string | null }, expectedOrigin: string): void {
  if (input.requestHeader !== '1') throw new AuthError('csrf');
  if (!input.origin || input.origin !== expectedOrigin) throw new AuthError('origin');
}
