const text = new TextEncoder();

function bufferSource(bytes: Uint8Array): BufferSource {
  return Uint8Array.from(bytes);
}

export function decodeKey(base64: string): Uint8Array {
  const normalized = base64.trim();
  const binary = atob(normalized);
  if (binary.length !== 32) throw new Error('key_length');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export async function encryptJson(
  keyRaw: Uint8Array,
  aad: string,
  value: unknown
): Promise<{ ciphertext: Uint8Array; nonce: Uint8Array }> {
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const key = await crypto.subtle.importKey('raw', bufferSource(keyRaw), 'AES-GCM', false, ['encrypt']);
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: bufferSource(nonce), additionalData: text.encode(aad) },
    key,
    text.encode(JSON.stringify(value))
  );
  return { ciphertext: new Uint8Array(cipher), nonce };
}

export async function decryptJson<T>(
  keyRaw: Uint8Array,
  aad: string,
  ciphertext: Uint8Array,
  nonce: Uint8Array
): Promise<T> {
  const key = await crypto.subtle.importKey('raw', bufferSource(keyRaw), 'AES-GCM', false, ['decrypt']);
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: bufferSource(nonce), additionalData: text.encode(aad) },
    key,
    bufferSource(ciphertext)
  );
  return JSON.parse(new TextDecoder().decode(plain)) as T;
}

export function credentialAad(connectionId: string, provider: string): string {
  return `${connectionId}:${provider}`;
}

export function asBytes(value: Uint8Array | ArrayBuffer): Uint8Array {
  return value instanceof Uint8Array ? value : new Uint8Array(value);
}

export async function decryptConnectionSecrets(
  keyRaw: Uint8Array,
  row: { id: string; provider: string; ciphertext: Uint8Array | ArrayBuffer | null; nonce: Uint8Array | ArrayBuffer | null }
): Promise<Record<string, string>> {
  if (!row.ciphertext || !row.nonce) return {};
  const value = await decryptJson<Record<string, string>>(keyRaw, credentialAad(row.id, row.provider), asBytes(row.ciphertext), asBytes(row.nonce));
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('secret_shape');
  return value;
}

export function redactSecrets(value: string, secrets: string[]): string {
  let output = value;
  for (const secret of secrets) {
    if (secret.length < 4) continue;
    output = output.split(secret).join('[redacted]');
  }
  return output;
}
