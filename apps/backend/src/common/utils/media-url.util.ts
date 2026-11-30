import { createHash } from 'crypto';
import { Prisma } from '@prisma/client';

const SAFE_DATA_IMAGE_REGEX =
  /^data:image\/(jpeg|jpg|png|webp|gif|avif);base64,([A-Za-z0-9+/=\r\n]+)$/i;

const CACHEABLE_MEDIA_PROXY_REGEX =
  /(?:^|\/)(?:users\/[^/?#]+\/avatar|progress\/photos\/[^/?#]+\/image)(?:\?|$)/i;

export interface DecodedMediaImage {
  mimeType: string;
  buffer: Buffer;
}

/**
 * Computes a short deterministic MD5 version tag bound to both entity ID and raw data URI.
 */
export function computeMediaVersionHash(
  entityId: string,
  rawUrl: string,
): string {
  return createHash('md5')
    .update(`${entityId}:${rawUrl}`)
    .digest('hex')
    .slice(0, 16);
}

/**
 * Rewrites inline base64 avatar data URIs into cacheable HTTP image URLs while passing external URLs through.
 */
export function toCacheableAvatarUrl(
  userId: string,
  rawUrl?: string | null,
): string | null {
  if (!rawUrl) {
    return null;
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return null;
  }
  if (!SAFE_DATA_IMAGE_REGEX.test(trimmed)) {
    return trimmed;
  }
  const version = computeMediaVersionHash(userId, trimmed);
  return `/users/${encodeURIComponent(userId)}/avatar?v=${version}`;
}

/**
 * Rewrites inline base64 progress photo URIs into capability-hashed HTTP image URLs.
 */
export function toCacheableProgressPhotoUrl(
  photoId: string,
  rawUrl?: string | null,
): string {
  if (!rawUrl) {
    return '';
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return '';
  }
  if (!SAFE_DATA_IMAGE_REGEX.test(trimmed)) {
    return trimmed;
  }
  const version = computeMediaVersionHash(photoId, trimmed);
  return `/progress/photos/${encodeURIComponent(photoId)}/image?v=${version}`;
}

/**
 * Prevents profile edit requests from accidentally overwriting stored data URIs with proxy URLs.
 */
export function isCacheableMediaProxyUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') {
    return false;
  }
  const trimmed = url.trim();
  if (!trimmed || trimmed.startsWith('data:')) {
    return false;
  }
  return CACHEABLE_MEDIA_PROXY_REGEX.test(trimmed);
}

/**
 * Decodes a whitelisted raster `data:image/...;base64,...` URI into an HTTP-servable buffer.
 */
export function decodeSafeDataImageUri(
  rawUrl?: string | null,
): DecodedMediaImage | null {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return null;
  }
  const trimmed = rawUrl.trim();
  const match = SAFE_DATA_IMAGE_REGEX.exec(trimmed);
  if (!match || !match[1] || !match[2]) {
    return null;
  }
  const subtype =
    match[1].toLowerCase() === 'jpg' ? 'jpeg' : match[1].toLowerCase();
  const cleanBase64 = match[2].replace(/\s+/g, '');
  if (!cleanBase64) {
    return null;
  }
  const buffer = Buffer.from(cleanBase64, 'base64');
  if (buffer.length === 0) {
    return null;
  }
  return {
    mimeType: `image/${subtype}`,
    buffer,
  };
}

/**
 * Generates a PostgreSQL expression matching `toCacheableAvatarUrl` for compile-time SQL column identifiers.
 */
export function sqlCacheableAvatarUrl(
  idCol: string,
  urlCol: string,
): Prisma.Sql {
  return Prisma.raw(
    `CASE WHEN ${urlCol} ~* '^data:image/(jpeg|jpg|png|webp|gif|avif);base64,' THEN '/users/' || ${idCol} || '/avatar?v=' || substr(md5(${idCol} || ':' || ${urlCol}), 1, 16) ELSE ${urlCol} END`,
  );
}

/**
 * Generates a PostgreSQL expression matching `toCacheableProgressPhotoUrl` for compile-time SQL column identifiers.
 */
export function sqlCacheableProgressPhotoUrl(
  idCol: string,
  urlCol: string,
): Prisma.Sql {
  return Prisma.raw(
    `CASE WHEN ${urlCol} ~* '^data:image/(jpeg|jpg|png|webp|gif|avif);base64,' THEN '/progress/photos/' || ${idCol} || '/image?v=' || substr(md5(${idCol} || ':' || ${urlCol}), 1, 16) ELSE ${urlCol} END`,
  );
}
