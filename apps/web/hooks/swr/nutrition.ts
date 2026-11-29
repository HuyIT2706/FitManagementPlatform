import useSWR, { type SWRConfiguration } from 'swr';
import { writeSwrCache } from '../../utils/swrCache';
import type { DailyNutritionData, MealPlanAssigned } from '../../interface';
import { DEFAULT_SWR_OPTIONS, swrFetcher, useHasToken } from './common';

/** Fetches daily nutrition log and macro progress for a specific YYYY-MM-DD date. */
export const useDailyNutrition = (dateStr?: string, options?: SWRConfiguration) => {
  const hasToken = useHasToken();
  const url = hasToken && dateStr ? `/nutrition/daily?date=${dateStr}` : null;
  return useSWR<DailyNutritionData>(
    url,
    swrFetcher,
    {
      ...DEFAULT_SWR_OPTIONS,
      revalidateIfStale: false,
      keepPreviousData: true,
      dedupingInterval: 120000,
      onSuccess: (data) => {
        if (dateStr) {
          writeSwrCache(`daily_${dateStr}`, data);
        }
      },
      ...options,
    }
  );
};

/** Fetches the user's PT-assigned or AI-generated meal plan. */
export const useAssignedMealPlan = (options?: SWRConfiguration) => {
  const hasToken = useHasToken();
  return useSWR<MealPlanAssigned | null>(
    hasToken ? '/workout/assigned-meal-plan?lite=1' : null,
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
