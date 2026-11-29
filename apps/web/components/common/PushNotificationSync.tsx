'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { mutate } from 'swr';
import {
  autoSyncPushSubscription,
  registerServiceWorker,
} from '../../utils/pushNotification';
import { hydrateSwrSnapshotCache } from '../../hooks/swr';
import { AUTH_CHANGED_EVENT } from '../../api/axios';
import { startNotificationStream } from '../../utils/notificationStream';
import {
  isAssignedMealPlanKey,
  isAssignedWorkoutPlanKey,
  isPtDashboardKey,
} from '../../utils/realtimeSync';

const RESUME_SYNC_COOLDOWN_MS = 30_000;
const STALE_BACKGROUND_MS = 60_000;

export default function PushNotificationSync() {
  const pathname = usePathname();
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;
  const activeTokenRef = useRef<string | null>(null);
  const stopStreamRef = useRef<(() => void) | null>(null);
  const lastHiddenAtRef = useRef<number | null>(null);
  const lastResumeSyncAtRef = useRef<number>(0);
  const wasOfflineRef = useRef<boolean>(false);

  useEffect(() => {
    hydrateSwrSnapshotCache();

    const isNative =
      typeof window !== 'undefined' &&
      (navigator.userAgent.includes('NutriCoreApp') ||
        Boolean(
          (
            window as unknown as {
              Capacitor?: { isNativePlatform?: () => boolean };
            }
          ).Capacitor?.isNativePlatform?.(),
        ));

    if (isNative) return;

    void registerServiceWorker();
    void autoSyncPushSubscription();
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const syncStreamConnection = () => {
      const token = localStorage.getItem('jwt_token');
      if (!token) {
        stopStreamRef.current?.();
        stopStreamRef.current = null;
        activeTokenRef.current = null;
        return;
      }

      if (activeTokenRef.current === token && stopStreamRef.current) {
        return;
      }

      stopStreamRef.current?.();
      activeTokenRef.current = token;
      stopStreamRef.current = startNotificationStream();
    };

    syncStreamConnection();

    const handleResumeSync = (fromReconnect = false) => {
      syncStreamConnection();
      if (!localStorage.getItem('jwt_token')) return;

      const now = Date.now();
      const hiddenDuration = lastHiddenAtRef.current
        ? now - lastHiddenAtRef.current
        : 0;
      const shouldSyncData =
        fromReconnect ||
        wasOfflineRef.current ||
        hiddenDuration >= STALE_BACKGROUND_MS;

      if (!shouldSyncData) {
        return;
      }

      lastHiddenAtRef.current = null;
      wasOfflineRef.current = false;

      if (now - lastResumeSyncAtRef.current < RESUME_SYNC_COOLDOWN_MS) {
        return;
      }
      lastResumeSyncAtRef.current = now;

      const currentPath = pathnameRef.current;
      void mutate('/notifications');
      void mutate('/users/me');
      if (currentPath?.startsWith('/pt')) {
        void mutate(isPtDashboardKey);
      }
      if (
        currentPath?.startsWith('/training') ||
        currentPath?.startsWith('/profile')
      ) {
        void mutate(isAssignedMealPlanKey);
        void mutate(isAssignedWorkoutPlanKey);
      }
    };

    const handleStorage = (event: StorageEvent) => {
      if (!event.key || event.key === 'jwt_token') {
        syncStreamConnection();
      }
    };

    const handleOffline = () => {
      wasOfflineRef.current = true;
    };

    const handleOnline = () => {
      handleResumeSync(true);
    };

    const handleFocus = () => {
      handleResumeSync(false);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        lastHiddenAtRef.current = Date.now();
      } else if (document.visibilityState === 'visible') {
        handleResumeSync(false);
      }
    };

    window.addEventListener(AUTH_CHANGED_EVENT, syncStreamConnection);
    window.addEventListener('storage', handleStorage);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener(AUTH_CHANGED_EVENT, syncStreamConnection);
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  useEffect(() => {
    return () => {
      stopStreamRef.current?.();
      stopStreamRef.current = null;
      activeTokenRef.current = null;
    };
  }, []);

  return null;
}
