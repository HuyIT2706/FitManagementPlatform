const FALLBACK_SECRET = 'NutriCore@AES-256-GCM#PayloadSecurity!2026';

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function getEncryptionSecret(): string {
  return (
    process.env.API_ENCRYPTION_KEY ||
    process.env.NEXT_PUBLIC_API_ENCRYPTION_KEY ||
    FALLBACK_SECRET
  );
}

function getWebCrypto(): Crypto {
  const cryptoObj =
    typeof window !== 'undefined' ? window.crypto : globalThis.crypto;

  if (!cryptoObj || !cryptoObj.subtle) {
    throw new Error('Web Crypto API is not available in current runtime');
  }

  return cryptoObj;
}

let cachedKey: CryptoKey | null = null;
let cachedKeySecret: string | null = null;

async function getCryptoKey(): Promise<CryptoKey> {
  const secret = getEncryptionSecret();
  if (cachedKey && cachedKeySecret === secret) {
    return cachedKey;
  }

  const cryptoObj = getWebCrypto();
  const secretBytes = textEncoder.encode(secret);
  // Derive deterministic 256-bit key using SHA-256
  const keyHash = await cryptoObj.subtle.digest('SHA-256', secretBytes);

  cachedKey = await cryptoObj.subtle.importKey(
    'raw',
    keyHash,
    { name: 'AES-GCM' },
    false,
    ['encrypt', 'decrypt'],
  );
  cachedKeySecret = secret;

  return cachedKey;
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(
      bytes.buffer,
      bytes.byteOffset,
      bytes.byteLength,
    ).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToUint8Array(base64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(base64, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Encrypt any JavaScript object/primitive into an opaque AES-256-GCM Base64 string.
 */
export async function encryptPayload(data: unknown): Promise<string> {
  if (data === undefined || data === null) {
    return '';
  }

  const cryptoObj = getWebCrypto();
  const key = await getCryptoKey();
  const iv = cryptoObj.getRandomValues(new Uint8Array(12)); // 96-bit IV
  const jsonString = JSON.stringify(data);
  const plaintext = textEncoder.encode(jsonString);

  const ciphertextWithTag = await cryptoObj.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    plaintext,
  );

  const combined = new Uint8Array(iv.length + ciphertextWithTag.byteLength);
  combined.set(iv, 0);
  combined.set(new Uint8Array(ciphertextWithTag), iv.length);

  return uint8ArrayToBase64(combined);
}

/**
 * Decrypt an AES-256-GCM Base64 string back into original JSON data.
 */
export async function decryptPayload<T = unknown>(
  encryptedString: string,
): Promise<T> {
  if (!encryptedString) {
    return null as unknown as T;
  }

  const cryptoObj = getWebCrypto();
  const key = await getCryptoKey();
  const combined = base64ToUint8Array(encryptedString);

  if (combined.length < 28) {
    throw new Error('Encrypted payload is malformed or too short');
  }

  const iv = combined.subarray(0, 12) as unknown as BufferSource;
  const ciphertextWithTag = combined.subarray(12) as unknown as BufferSource;

  const decryptedBuffer = await cryptoObj.subtle.decrypt(
    { name: 'AES-GCM', iv },
    key,
    ciphertextWithTag,
  );

  const jsonString = textDecoder.decode(decryptedBuffer);
  return JSON.parse(jsonString) as T;
}
