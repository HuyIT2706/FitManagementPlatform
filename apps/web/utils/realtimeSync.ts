'use client';

import { mutate } from 'swr';

export type SyncEventType =
  | 'PT_BIND_UPDATED'
  | 'PT_REQUEST_UPDATED'
  | 'PT_APPLICATION_UPDATED'
  | 'PROFILE_UPDATED'
  | 'MEAL_PLAN_UPDATED'
  | 'WORKOUT_UPDATED'
  | 'SCHEDULE_UPDATED'
  | 'NOTIFICATION_RECEIVED';

const CHANNEL_NAME = 'nutricore_realtime_sync';
const SYNC_DEDUPE_WINDOW_MS = 1000;

export const isAssignedMealPlanKey = (key: unknown): boolean =>
  typeof key === 'string' && key.startsWith('/workout/assigned-meal-plan');

export const isAssignedWorkoutPlanKey = (key: unknown): boolean =>
  typeof key === 'string' && key.startsWith('/workout/assigned-workout-plan');

export const isPtDashboardKey = (key: unknown): boolean =>
  typeof key === 'string' && key.startsWith('/pt/dashboard');

// Global BroadcastChannel instance
let broadcastChannel: BroadcastChannel | null = null;
const syncListeners = new Set<(type: SyncEventType) => void>();
const toastedNotificationIds = new Set<string>();
const lastSyncByType = new Map<SyncEventType, number>();

const NOTIFICATION_SYNC_MAP: Record<string, SyncEventType> = {
  STUDENT_REQUEST: 'PT_REQUEST_UPDATED',
  PT_REQUEST: 'PT_REQUEST_UPDATED',
  PT_REQUEST_CANCELLED: 'PT_REQUEST_UPDATED',
  PT_ACCEPTED: 'PT_REQUEST_UPDATED',
  PT_REJECTED: 'PT_REQUEST_UPDATED',
  PT_APPLICATION: 'PT_APPLICATION_UPDATED',
  NUTRITION_ASSIGNED: 'MEAL_PLAN_UPDATED',
  MEAL_REVIEW: 'MEAL_PLAN_UPDATED',
  WORKOUT_ASSIGNED: 'WORKOUT_UPDATED',
  SESSION_DEDUCT: 'SCHEDULE_UPDATED',
  PACKAGE_UPDATE: 'SCHEDULE_UPDATED',
};

export const mapNotificationTypeToSyncEvent = (type?: string): SyncEventType => {
  if (!type) return 'NOTIFICATION_RECEIVED';
  return NOTIFICATION_SYNC_MAP[type] || 'NOTIFICATION_RECEIVED';
};

export const markNotificationToasted = (id: string): boolean => {
  if (!id || toastedNotificationIds.has(id)) return false;
  if (toastedNotificationIds.size >= 200) {
    const oldest = toastedNotificationIds.values().next().value;
    if (oldest) toastedNotificationIds.delete(oldest);
  }
  toastedNotificationIds.add(id);
  return true;
};

export const subscribeSync = (listener: (type: SyncEventType) => void): (() => void) => {
  syncListeners.add(listener);
  return () => {
    syncListeners.delete(listener);
  };
};

if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
  try {
    broadcastChannel = new BroadcastChannel(CHANNEL_NAME);
    broadcastChannel.onmessage = (event) => {
      if (typeof event.data === 'string') {
        executeSync(event.data as SyncEventType);
      }
    };
  } catch (err) {
    console.warn('BroadcastChannel not supported or error:', err);
  }
}

export const executeSync = (type: SyncEventType): void => {
  const now = Date.now();
  const prev = lastSyncByType.get(type);
  if (prev !== undefined && now - prev < SYNC_DEDUPE_WINDOW_MS) {
    return;
  }
  lastSyncByType.set(type, now);

  // Notify custom subscribers
  syncListeners.forEach((fn) => {
    try {
      fn(type);
    } catch (err) {
      console.error('Error in sync listener:', err);
    }
  });
  switch (type) {
    case 'PT_BIND_UPDATED':
    case 'PT_REQUEST_UPDATED':
      mutate('/users/me');
      mutate(isPtDashboardKey);
      mutate((key) => typeof key === 'string' && key.startsWith('/pt/schedule'));
      mutate('/pt/students/requests');
      mutate('/notifications');
      mutate(isAssignedMealPlanKey);
      mutate(isAssignedWorkoutPlanKey);
      mutate((key) => typeof key === 'string' && key.startsWith('/nutrition/daily'));
      break;
    case 'SCHEDULE_UPDATED':
      mutate(isPtDashboardKey);
      mutate((key) => typeof key === 'string' && key.startsWith('/pt/schedule'));
      mutate('/notifications');
      break;
    case 'PT_APPLICATION_UPDATED':
      mutate('/users/me');
      mutate('/admin/pt-applications');
      mutate('/admin/stats');
      mutate('/notifications');
      break;
    case 'PROFILE_UPDATED':
      mutate('/users/me');
      mutate('/pt/profile');
      mutate('/admin/stats');
      mutate((key) => typeof key === 'string' && key.startsWith('/nutrition/daily'));
      break;
    case 'MEAL_PLAN_UPDATED':
      mutate(isAssignedMealPlanKey);
      mutate(isPtDashboardKey);
      mutate('/notifications');
      mutate('/users/me');
      mutate((key) => typeof key === 'string' && key.startsWith('/nutrition/daily'));
      break;
    case 'WORKOUT_UPDATED':
      mutate(isAssignedWorkoutPlanKey);
      mutate(isPtDashboardKey);
      mutate('/notifications');
      mutate((key) => typeof key === 'string' && key.startsWith('/nutrition/daily'));
      break;
    default:
      mutate('/users/me');
      mutate('/notifications');
      break;
  }
};

/**
 * Broadcasts a realtime synchronization event across all open tabs
 * and immediately triggers SWR revalidation on the current page.
 */
export const broadcastSync = (type: SyncEventType): void => {
  if (typeof window === 'undefined') return;

  // 1. Revalidate on the current tab immediately
  executeSync(type);

  // 2. Broadcast to other tabs in the browser
  try {
    broadcastChannel?.postMessage(type);
  } catch {
    // Fallback if BroadcastChannel fails: localStorage event
    try {
      localStorage.setItem('nutricore_sync_ping', `${type}_${Date.now()}`);
    } catch {
      // Storage set fallback failed silently
    }
  }
};

// Listen to storage event as fallback for cross-tab communication
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === 'nutricore_sync_ping' && e.newValue) {
      const sepIndex = e.newValue.lastIndexOf('_');
      const type = (sepIndex > 0 ? e.newValue.slice(0, sepIndex) : e.newValue) as SyncEventType;
      if (type) {
        executeSync(type);
      }
    }
  });
}
