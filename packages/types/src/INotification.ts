export type NotificationType =
  | 'SESSION_DEDUCT'
  | 'MEAL_LOG'
  | 'WATER'
  | 'WORKOUT'
  | 'STUDENT_REQUEST'
  | 'PT_APPLICATION'
  | 'SYSTEM'
  | string;

export interface NotificationItem {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: NotificationType;
  isRead: boolean;
  linkUrl?: string | null;
  createdAt: string;
}

export interface RealtimeNotificationEvent {
  event: 'notification' | 'sync';
  notification?: NotificationItem;
  syncType?: string;
  type?: string;
  timestamp: string;
}

export interface PushSubscriptionPayload {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

export interface PushSubscriptionRecord {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface UnreadCountRecord {
  unreadCount: number;
}

export interface NotificationsSnapshot {
  notifications: NotificationItem[];
  unreadCount: number;
}
