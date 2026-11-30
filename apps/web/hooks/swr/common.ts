import { type SWRConfiguration, mutate as globalMutate } from 'swr';
import apiClient from '../../api/axios';
import { readSwrCache } from '../../utils/swrCache';
import { formatYYYYMMDD } from '../../utils/date';
import type { DailyNutritionData, UserDataHome } from '../../interface';

/** Base SWR fetcher wrapping the configured Axios API client. */
export const swrFetcher = async <T>(url: string): Promise<T> => {
  const res = await apiClient.get<T>(url);
  return res.data;
};

/** Global SWR defaults: deduplicate requests within 30s and cap retries on transient 5xx errors. */
export const DEFAULT_SWR_OPTIONS: SWRConfiguration = {
  revalidateOnFocus: false,
  revalidateIfStale: false,
  revalidateOnReconnect: false,
  dedupingInterval: 30000,
  errorRetryCount: 1,
  errorRetryInterval: 4000,
  shouldRetryOnError: (err: unknown) => {
    const status = (err as { response?: { status?: number } })?.response?.status;
    return !status || status >= 500;
  },
};

/** Checks whether an auth token is currently present in browser storage. */
export function useHasToken(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(localStorage.getItem('jwt_token'));
}

/** Hydrates SWR cache from sessionStorage after mount without causing SSR mismatch. */
export const hydrateSwrSnapshotCache = (): void => {
  if (typeof window === 'undefined') return;
  if (!localStorage.getItem('jwt_token')) return;

  const cachedUser = readSwrCache<UserDataHome>('me');
  if (cachedUser) {
    void globalMutate('/users/me', cachedUser, { revalidate: false });
  }

  const todayStr = formatYYYYMMDD(new Date());
  const cachedDaily = readSwrCache<DailyNutritionData>(`daily_${todayStr}`);
  if (cachedDaily) {
    void globalMutate(`/nutrition/daily?date=${todayStr}`, cachedDaily, {
      revalidate: false,
    });
  }
};
