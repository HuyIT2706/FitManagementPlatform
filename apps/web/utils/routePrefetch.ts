'use client';

import { mutate as globalMutate } from 'swr';
import { swrFetcher } from '../hooks/swr/common';
import { formatYYYYMMDD } from './date';

const PREFETCH_COOLDOWN_MS = 60_000;
const prefetchedRoutes = new Map<string, number>();

function prefetchKeyIfMissing(key: string): void {
  const now = Date.now();
  const prev = prefetchedRoutes.get(key);
  if (prev !== undefined && now - prev < PREFETCH_COOLDOWN_MS) {
    return;
  }
  prefetchedRoutes.set(key, now);

  void globalMutate(
    key,
    async (current: unknown) => {
      if (current !== undefined) {
        return current;
      }
      return swrFetcher(key);
    },
    { revalidate: false },
  ).catch(() => {
    prefetchedRoutes.delete(key);
  });
}

function getPtScheduleMonthKey(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const start = new Date(year, month - 1, 20);
  const end = new Date(year, month + 1, 15);
  const params = new URLSearchParams({
    lite: '1',
    startDate: formatYYYYMMDD(start),
    endDate: formatYYYYMMDD(end),
  });
  return `/pt/schedule?${params.toString()}`;
}

/**
 * Warms SWR caches on nav hover/touch without re-fetching data already in memory.
 */
export function prefetchRouteData(href: string): void {
  if (typeof window === 'undefined' || !localStorage.getItem('jwt_token')) {
    return;
  }

  if (href === '/training') {
    prefetchKeyIfMissing('/workout/assigned-workout-plan?lite=1');
    prefetchKeyIfMissing('/workout/assigned-meal-plan?lite=1');
    prefetchKeyIfMissing('/workout/exercises?page=1&limit=9');
    return;
  }

  if (href === '/home' || href === '/history') {
    prefetchKeyIfMissing(`/nutrition/daily?date=${formatYYYYMMDD(new Date())}`);
    return;
  }

  if (href === '/profile') {
    prefetchKeyIfMissing('/progress/metrics');
    return;
  }

  if (href === '/pt' || href === '/pt/students') {
    prefetchKeyIfMissing('/pt/dashboard?lite=1');
    return;
  }

  if (href === '/pt/schedule') {
    prefetchKeyIfMissing('/pt/dashboard?lite=1');
    prefetchKeyIfMissing(getPtScheduleMonthKey());
  }
}
