'use client';

import { mutate as globalMutate } from 'swr';
import apiClient from '../api/axios';
import type { NotificationOptions } from '../interface';

export const NOTIFICATION_SETTINGS_STORAGE_KEY = 'fit_notification_settings';
const MEAL_REMINDER_SESSION_PREFIX = 'nutricore_meal_reminder_slot_v1_';

let inFlightReminderCheck: Promise<boolean> | null = null;

function getTokenUserScope(): string {
  if (typeof window === 'undefined') return 'anon';
  const token = localStorage.getItem('jwt_token');
  if (!token) return 'anon';
  try {
    const segment = token.split('.')[1];
    if (!segment) return 'anon';
    const base64 = segment.replace(/-/g, '+').replace(/_/g, '/');
    const parsed = JSON.parse(atob(base64)) as { sub?: string };
    return parsed?.sub || 'anon';
  } catch {
    return 'anon';
  }
}

export function isMealRemindersEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = localStorage.getItem(NOTIFICATION_SETTINGS_STORAGE_KEY);
    if (!raw) return true;
    const parsed = JSON.parse(raw) as Partial<NotificationOptions>;
    return parsed.mealReminders !== false;
  } catch {
    return true;
  }
}

export function getActiveVietnamMealWindowKey(now: Date = new Date()): string | null {
  const vnOffsetMs = 7 * 60 * 60 * 1000;
  const vnClock = new Date(now.getTime() + vnOffsetMs);
  const year = vnClock.getUTCFullYear();
  const month = String(vnClock.getUTCMonth() + 1).padStart(2, '0');
  const day = String(vnClock.getUTCDate()).padStart(2, '0');
  const mins = vnClock.getUTCHours() * 60 + vnClock.getUTCMinutes();

  let slot: string | null = null;
  if (mins >= 7 * 60 && mins < 11 * 60 + 30) {
    slot = 'BREAKFAST';
  } else if (mins >= 11 * 60 + 30 && mins < 15 * 60) {
    slot = 'LUNCH';
  } else if (mins >= 15 * 60 && mins < 18 * 60) {
    slot = 'SNACK';
  } else if (mins >= 18 * 60 && mins < 23 * 60) {
    slot = 'DINNER';
  }

  return slot ? `${year}-${month}-${day}:${slot}` : null;
}

/**
 * Checks whether the current user has missed logging the active meal slot and refreshes
 * the in-app notification list + bell toast when a new `MEAL_REMINDER` is created.
 */
export async function triggerMealReminderCheck(options?: {
  force?: boolean;
}): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (!localStorage.getItem('jwt_token')) return false;
  if (!isMealRemindersEnabled()) return false;

  const windowKey = getActiveVietnamMealWindowKey();
  if (!windowKey) return false;

  const sessionKey = `${MEAL_REMINDER_SESSION_PREFIX}${getTokenUserScope()}_${windowKey}`;
  if (!options?.force) {
    try {
      if (sessionStorage.getItem(sessionKey) === '1') {
        return false;
      }
    } catch {
      // Ignore storage errors
    }
  }

  if (inFlightReminderCheck) {
    return inFlightReminderCheck;
  }

  inFlightReminderCheck = (async () => {
    try {
      const res = await apiClient.post<{ triggered?: boolean }>(
        '/notifications/meal-reminders/check',
        { enabled: true },
      );
      try {
        sessionStorage.setItem(sessionKey, '1');
      } catch {
        // Ignore storage errors
      }
      if (res.data?.triggered) {
        await globalMutate('/notifications');
        return true;
      }
      return false;
    } catch {
      return false;
    } finally {
      inFlightReminderCheck = null;
    }
  })();

  return inFlightReminderCheck;
}
