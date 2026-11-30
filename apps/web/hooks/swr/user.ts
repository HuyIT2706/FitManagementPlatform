import useSWR, { type SWRConfiguration, mutate as globalMutate } from 'swr';
import apiClient from '../../api/axios';
import { writeSwrCache } from '../../utils/swrCache';
import type {
  AssignedWorkoutPlanData,
  BodyMetricItem,
  ExerciseDetailResponse,
  ExercisePaginatedResponse,
  NotificationsSnapshot,
  UserDataHome,
} from '../../interface';
import { DEFAULT_SWR_OPTIONS, swrFetcher, useHasToken } from './common';

export type { BodyMetricItem } from '../../interface';

/** Prefetches `/users/me` into SWR cache to prevent render waterfalls. */
export const prefetchCurrentUser = (): void => {
  if (typeof window === 'undefined') return;
  if (!localStorage.getItem('jwt_token')) return;
  void globalMutate('/users/me', () => swrFetcher<UserDataHome>('/users/me'), {
    revalidate: false,
  });
};

/** Fetches and caches the currently authenticated user profile. */
export const useCurrentUser = (options?: SWRConfiguration) => {
  const hasToken = useHasToken();
  return useSWR<UserDataHome>(
    hasToken ? '/users/me' : null,
    swrFetcher,
    {
      ...DEFAULT_SWR_OPTIONS,
      revalidateIfStale: false,
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      keepPreviousData: true,
      dedupingInterval: 60000,
      onSuccess: (data) => {
        writeSwrCache('me', data);
      },
      ...options,
    }
  );
};

/** Fetches user body-composition history with a 5-minute dedupe window. */
export const useBodyMetrics = (options?: SWRConfiguration) => {
  return useSWR<BodyMetricItem[]>(
    '/progress/metrics',
    swrFetcher,
    {
      ...DEFAULT_SWR_OPTIONS,
      revalidateIfStale: false,
      revalidateOnFocus: false,
      keepPreviousData: true,
      dedupingInterval: 300000, // 5 minutes cache
      ...options,
    }
  );
};

/** Fetches the user's PT-assigned workout plan. */
export const useAssignedWorkoutPlan = (options?: SWRConfiguration) => {
  const hasToken = useHasToken();
  return useSWR<AssignedWorkoutPlanData | null>(
    hasToken ? '/workout/assigned-workout-plan?lite=1' : null,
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

/** Fetches paginated exercise catalog entries filtered by muscle group and search term. */
export const useExerciseLibrary = (
  page = 1,
  limit = 8,
  muscle = 'ALL',
  search = '',
  options?: SWRConfiguration
) => {
  const hasToken = useHasToken();
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  if (muscle && muscle !== 'ALL') params.set('muscle', muscle);
  if (search.trim()) params.set('search', search.trim());

  return useSWR<ExercisePaginatedResponse>(
    hasToken ? `/workout/exercises?${params.toString()}` : null,
    swrFetcher,
    {
      ...DEFAULT_SWR_OPTIONS,
      revalidateOnFocus: false,
      keepPreviousData: true,
      dedupingInterval: 60000,
      ...options,
    }
  );
};

const getExerciseDetailKey = (id?: string | null) =>
  id ? `/workout/exercises/${encodeURIComponent(id)}` : null;

const prefetchedExerciseKeys = new Set<string>();

/** Prefetches catalog exercise detail into SWR cache on hover/focus. */
export const prefetchExerciseDetail = (exerciseId?: string | null): void => {
  if (typeof window === 'undefined' || !exerciseId) return;
  if (!localStorage.getItem('jwt_token')) return;
  const key = getExerciseDetailKey(exerciseId);
  if (!key || prefetchedExerciseKeys.has(key)) return;
  prefetchedExerciseKeys.add(key);
  void globalMutate(key, () => swrFetcher<ExerciseDetailResponse>(key), {
    revalidate: false,
  });
};

/** Fetches full detail for a single catalog exercise by ID. */
export const useExerciseDetail = (
  id?: string | null,
  options?: SWRConfiguration
) => {
  const hasToken = useHasToken();
  const key = hasToken ? getExerciseDetailKey(id) : null;
  return useSWR<ExerciseDetailResponse>(
    key,
    swrFetcher,
    {
      ...DEFAULT_SWR_OPTIONS,
      revalidateOnFocus: false,
      keepPreviousData: true,
      dedupingInterval: 60000,
      ...options,
    }
  );
};

export type NotificationsResponse = NotificationsSnapshot;

function getNotificationRefreshInterval(): number {
  if (typeof document === 'undefined') return 0;
  return document.visibilityState === 'hidden' ? 0 : 30000;
}

/** Polls in-app notifications while the document tab is visible. */
export const useNotifications = (options?: SWRConfiguration) => {
  const hasToken = useHasToken();
  return useSWR<NotificationsResponse>(
    hasToken ? '/notifications' : null,
    swrFetcher,
    {
      ...DEFAULT_SWR_OPTIONS,
      refreshInterval: getNotificationRefreshInterval,
      shouldRetryOnError: false,
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      dedupingInterval: 15000,
      ...options,
    }
  );
};

/** Syncs user session & refreshed JWT into localStorage and SWR cache. */
export const syncUserSession = async (): Promise<UserDataHome | null> => {
  if (typeof window === 'undefined') return null;
  try {
    const res = await apiClient.post<{
      access_token: string;
      user: UserDataHome;
      isPendingPtApproval?: boolean;
    }>('/auth/sync-session');
    if (res.data?.access_token) {
      localStorage.setItem('jwt_token', res.data.access_token);
      await globalMutate('/users/me', res.data.user, false);
      return res.data.user;
    }
    return null;
  } catch (err) {
    console.warn('Sync session failed:', err);
    return null;
  }
};
