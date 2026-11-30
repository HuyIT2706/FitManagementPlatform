'use client';

import { mutate } from 'swr';
import { API_BASE_URL, getValidAccessToken } from '../api/axios';
import type {
  NotificationsSnapshot,
  RealtimeNotificationEvent,
} from '../interface';
import { toast } from './toast';
import {
  broadcastSync,
  isAssignedMealPlanKey,
  isAssignedWorkoutPlanKey,
  isPtDashboardKey,
  mapNotificationTypeToSyncEvent,
  markNotificationToasted,
  type SyncEventType,
} from './realtimeSync';
import { parseSseBuffer } from './sseParser';

type RealtimeStreamPayload = Partial<
  Omit<RealtimeNotificationEvent, 'syncType'>
> & {
  syncType?: SyncEventType;
};

function handleRealtimeEvent(eventName: string, rawData: string): void {
  if (eventName === 'connected') return;

  let payload: RealtimeStreamPayload;
  try {
    payload = JSON.parse(rawData) as RealtimeStreamPayload;
  } catch {
    return;
  }

  if (eventName === 'notification' && payload.notification) {
    const notif = payload.notification;

    void mutate<NotificationsSnapshot>(
      '/notifications',
      (current) => {
        if (!current) {
          return { notifications: [notif], unreadCount: notif.isRead ? 0 : 1 };
        }
        if (current.notifications.some((item) => item.id === notif.id)) {
          return current;
        }
        return {
          notifications: [notif, ...current.notifications].slice(0, 30),
          unreadCount: current.unreadCount + (notif.isRead ? 0 : 1),
        };
      },
      { revalidate: true },
    );

    if (!notif.isRead && markNotificationToasted(notif.id)) {
      toast.info(notif.message, notif.title);
    }

    broadcastSync(mapNotificationTypeToSyncEvent(notif.type || payload.type));
    return;
  }

  if (eventName === 'sync' && payload.syncType) {
    broadcastSync(payload.syncType);
  }
}

export function startNotificationStream(): () => void {
  if (typeof window === 'undefined') return () => undefined;

  let disposed = false;
  let activeController: AbortController | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let retryDelayMs = 3000;
  let hasConnectedOnce = false;
  let lastReconnectSyncAt = 0;
  let waitingForVisible = false;
  const RECONNECT_SYNC_COOLDOWN_MS = 60_000;

  const scheduleReconnect = (delayMs?: number) => {
    if (disposed || reconnectTimer) return;
    if (
      typeof document !== 'undefined' &&
      document.visibilityState === 'hidden'
    ) {
      waitingForVisible = true;
      return;
    }
    const waitMs = delayMs ?? retryDelayMs;
    retryDelayMs = Math.min(retryDelayMs * 2, 60_000);
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      void connect();
    }, waitMs);
  };

  const handleVisibilityChange = () => {
    if (
      !disposed &&
      waitingForVisible &&
      document.visibilityState === 'visible'
    ) {
      waitingForVisible = false;
      scheduleReconnect(500);
    }
  };

  const disposeStream = () => {
    disposed = true;
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    }
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    activeController?.abort();
    activeController = null;
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityChange);
  }

  const connect = async (forceRefresh = false): Promise<void> => {
    if (disposed) return;
    if (
      typeof document !== 'undefined' &&
      document.visibilityState === 'hidden'
    ) {
      waitingForVisible = true;
      return;
    }

    const token = await getValidAccessToken(forceRefresh);
    if (!token || disposed) return;

    activeController?.abort();
    const controller = new AbortController();
    activeController = controller;

    try {
      const response = await fetch(`${API_BASE_URL}/notifications/stream`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'text/event-stream',
        },
        credentials: 'include',
        cache: 'no-store',
        signal: controller.signal,
      });

      if (response.status === 401 && !forceRefresh) {
        await connect(true);
        return;
      }

      // Serverless backends return 204 when in-memory SSE streaming is disabled; rely on polling cleanly.
      if (response.status === 204) {
        disposeStream();
        return;
      }

      if (!response.ok || !response.body) {
        scheduleReconnect();
        return;
      }

      const streamOpenedAt = Date.now();
      if (
        hasConnectedOnce &&
        streamOpenedAt - lastReconnectSyncAt >= RECONNECT_SYNC_COOLDOWN_MS
      ) {
        lastReconnectSyncAt = streamOpenedAt;
        const currentPath = window.location.pathname;
        void mutate('/notifications');
        if (currentPath.startsWith('/pt')) {
          void mutate(isPtDashboardKey);
        }
        if (
          currentPath.startsWith('/training') ||
          currentPath.startsWith('/profile')
        ) {
          void mutate(isAssignedMealPlanKey);
          void mutate(isAssignedWorkoutPlanKey);
        }
      }
      hasConnectedOnce = true;

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (!disposed) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parsed = parseSseBuffer(buffer);
        buffer = parsed.remainder;

        for (const frame of parsed.events) {
          handleRealtimeEvent(frame.event, frame.data);
        }
      }

      if (Date.now() - streamOpenedAt >= 15_000) {
        retryDelayMs = 3000;
      }

      if (!disposed) {
        scheduleReconnect();
      }
    } catch (err: unknown) {
      if (disposed || (err instanceof Error && err.name === 'AbortError')) {
        return;
      }
      scheduleReconnect();
    }
  };

  void connect();

  return disposeStream;
}
