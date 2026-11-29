import useSWR, { type SWRConfiguration } from 'swr';
import type {
  AdminAnalyticsData,
  AdminPtApplication,
  AdminStats,
} from '../../interface';
import { DEFAULT_SWR_OPTIONS, swrFetcher, useHasToken } from './common';

/** Fetches system-wide analytics overview for the Admin portal. */
export const useAdminAnalytics = (options?: SWRConfiguration) => {
  const hasToken = useHasToken();
  return useSWR<AdminAnalyticsData>(
    hasToken ? '/admin/analytics' : null,
    swrFetcher,
    {
      ...DEFAULT_SWR_OPTIONS,
      revalidateOnFocus: false,
      keepPreviousData: true,
      dedupingInterval: 30000,
      ...options,
    }
  );
};

/** Fetches high-level user, PT, and application counters for Admin views. */
export const useAdminStats = (options?: SWRConfiguration) => {
  const hasToken = useHasToken();
  return useSWR<AdminStats>(
    hasToken ? '/admin/stats' : null,
    swrFetcher,
    {
      ...DEFAULT_SWR_OPTIONS,
      revalidateOnFocus: false,
      keepPreviousData: true,
      dedupingInterval: 30000,
      ...options,
    }
  );
};

/** Fetches Coach/PT onboarding applications for Admin review. */
export const useAdminPtApplications = (options?: SWRConfiguration) => {
  const hasToken = useHasToken();
  return useSWR<AdminPtApplication[]>(
    hasToken ? '/admin/pt-applications' : null,
    swrFetcher,
    {
      ...DEFAULT_SWR_OPTIONS,
      revalidateOnFocus: false,
      keepPreviousData: true,
      dedupingInterval: 30000,
      ...options,
    }
  );
};
