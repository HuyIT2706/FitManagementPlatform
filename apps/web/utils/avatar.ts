import { API_BASE_URL } from '../api/axios';

export const DEFAULT_AVATAR = '/default-avatar.svg';

/** Resolves backend-hosted media paths (`/users/...`, `/progress/...`) against API_BASE_URL. */
export const getMediaUrl = (url?: string | null): string | undefined => {
  if (!url || typeof url !== 'string') {
    return undefined;
  }
  const trimmed = url.trim();
  if (!trimmed) {
    return undefined;
  }
  if (trimmed.startsWith('/users/') || trimmed.startsWith('/progress/')) {
    return `${API_BASE_URL}${trimmed}`;
  }
  return trimmed;
};

export const getAvatarUrl = (url?: string | null): string => {
  return getMediaUrl(url) || DEFAULT_AVATAR;
};
