import useSWR, { mutate as globalMutate, type SWRConfiguration } from 'swr';
import type { PTCodeQrData, PTSessionItem, PTStudentDetail } from '@repo/types';
import type { PTDashboardData } from '../../interface';
import { DEFAULT_SWR_OPTIONS, swrFetcher, useHasToken } from './common';

/** Fetches the Personal Trainer dashboard summary, roster, and today's sessions. */
export const usePtDashboard = (options?: SWRConfiguration) => {
  const hasToken = useHasToken();
  return useSWR<PTDashboardData>(
    hasToken ? '/pt/dashboard?lite=1' : null,
    swrFetcher,
    {
      ...DEFAULT_SWR_OPTIONS,
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      keepPreviousData: true,
      dedupingInterval: 15000,
      ...options,
    }
  );
};

/** Fetches the PT's static invite code and QR payload. */
export const usePtCodeQr = (options?: SWRConfiguration) => {
  const hasToken = useHasToken();
  return useSWR<PTCodeQrData>(
    hasToken ? '/pt/code-qr' : null,
    swrFetcher,
    {
      ...DEFAULT_SWR_OPTIONS,
      revalidateOnFocus: false,
      revalidateIfStale: false,
      keepPreviousData: true,
      dedupingInterval: 60000,
      ...options,
    }
  );
};

/** Fetches scheduled PT sessions optionally bounded by startDate and endDate. */
export const usePtSchedule = (
  startDate?: string,
  endDate?: string,
  options?: SWRConfiguration
) => {
  const hasToken = useHasToken();
  const params = new URLSearchParams({ lite: '1' });
  if (startDate) params.set('startDate', startDate);
  if (endDate) params.set('endDate', endDate);
  const query = `?${params.toString()}`;

  return useSWR<PTSessionItem[]>(
    hasToken ? `/pt/schedule${query}` : null,
    swrFetcher,
    {
      ...DEFAULT_SWR_OPTIONS,
      revalidateIfStale: false,
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      keepPreviousData: true,
      dedupingInterval: 60000,
      ...options,
    }
  );
};

export const usePtScheduleSessions = usePtSchedule;

const getPtStudentDetailKey = (studentId?: string | null) =>
  studentId ? `/pt/students/${studentId}?lite=1` : null;

const prefetchedStudentKeys = new Set<string>();

/** Prefetches lightweight PT student detail into SWR cache on hover/focus. */
export const prefetchPtStudentDetail = (studentId?: string | null): void => {
  if (typeof window === 'undefined' || !studentId) return;
  if (!localStorage.getItem('jwt_token')) return;
  const key = getPtStudentDetailKey(studentId);
  if (!key || prefetchedStudentKeys.has(key)) return;
  prefetchedStudentKeys.add(key);
  void globalMutate(key, () => swrFetcher<PTStudentDetail>(key), {
    revalidate: false,
  });
};

/** Fetches lightweight student detail for the PT student profile view. */
export const usePtStudentDetail = (
  studentId?: string | null,
  options?: SWRConfiguration,
) => {
  const hasToken = useHasToken();
  const key = hasToken ? getPtStudentDetailKey(studentId) : null;
  return useSWR<PTStudentDetail>(key, swrFetcher, {
    ...DEFAULT_SWR_OPTIONS,
    revalidateOnFocus: false,
    revalidateIfStale: false,
    keepPreviousData: true,
    dedupingInterval: 60000,
    ...options,
  });
};
