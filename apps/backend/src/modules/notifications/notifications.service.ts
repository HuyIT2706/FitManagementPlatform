import {
  Injectable,
  OnModuleInit,
  Logger,
  BadRequestException,
} from '@nestjs/common';
import * as webpush from 'web-push';
import { PrismaService } from '../../prisma/prisma.service';
import { randomUUID } from 'crypto';
import type {
  NotificationItem,
  PushSubscriptionPayload,
  PushSubscriptionRecord,
  RealtimeNotificationEvent,
  UnreadCountRecord,
} from '@repo/types';

export type {
  NotificationItem,
  PushSubscriptionPayload,
  PushSubscriptionRecord,
  RealtimeNotificationEvent,
  UnreadCountRecord,
};

export interface NotificationRecord {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: string;
  isRead: boolean;
  linkUrl: string | null;
  createdAt: string | Date;
}

export interface WebPushErrorLike {
  statusCode?: number;
  message?: string;
}

interface NotificationsRawRow {
  unreadCount: number | bigint;
  rows: NotificationRecord[] | string | null;
}

function normalizeNotificationTimestamp(
  value: string | Date | null | undefined,
): string {
  if (!value) {
    return new Date().toISOString();
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime())
      ? new Date().toISOString()
      : value.toISOString();
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return new Date().toISOString();
  }
  const hasTimezone = /(?:Z|[+-]\d{2}(?::?\d{2})?)$/i.test(trimmed);
  const iso = trimmed.includes('T') ? trimmed : trimmed.replace(' ', 'T');
  const parsed = new Date(hasTimezone ? iso : `${iso}Z`);
  return Number.isNaN(parsed.getTime())
    ? new Date().toISOString()
    : parsed.toISOString();
}

@Injectable()
export class NotificationsService implements OnModuleInit {
  private readonly logger = new Logger(NotificationsService.name);
  private readonly streamSubscribers = new Map<
    string,
    Set<(payload: RealtimeNotificationEvent) => void>
  >();

  public readonly vapidPublicKey = process.env.VAPID_PUBLIC_KEY;
  private readonly vapidPrivateKey = process.env.VAPID_PRIVATE_KEY;
  private readonly vapidSubject = process.env.VAPID_SUBJECT;

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Registers an in-memory SSE listener for the given user and returns an unsubscribe handler.
   */
  subscribeStream(
    userId: string,
    listener: (payload: RealtimeNotificationEvent) => void,
  ): () => void {
    if (!userId) {
      return () => undefined;
    }

    let listeners = this.streamSubscribers.get(userId);
    if (!listeners) {
      listeners = new Set();
      this.streamSubscribers.set(userId, listeners);
    }
    listeners.add(listener);

    return () => {
      const current = this.streamSubscribers.get(userId);
      if (!current) return;
      current.delete(listener);
      if (current.size === 0) {
        this.streamSubscribers.delete(userId);
      }
    };
  }

  /**
   * Pushes a realtime notification or cache-sync signal to active SSE clients of userId.
   */
  emitRealtimeEvent(
    userId: string,
    payload: Omit<RealtimeNotificationEvent, 'timestamp'>,
  ): void {
    if (!userId) return;
    const listeners = this.streamSubscribers.get(userId);
    if (!listeners || listeners.size === 0) return;

    const eventPayload: RealtimeNotificationEvent = {
      ...payload,
      timestamp: new Date().toISOString(),
    };

    for (const listener of listeners) {
      try {
        listener(eventPayload);
      } catch (err) {
        this.logger.warn(
          `Failed to push SSE notification to user ${userId}:`,
          err,
        );
      }
    }
  }

  onModuleInit(): void {
    if (this.vapidSubject && this.vapidPublicKey && this.vapidPrivateKey) {
      try {
        webpush.setVapidDetails(
          this.vapidSubject,
          this.vapidPublicKey,
          this.vapidPrivateKey,
        );
        this.logger.log('WebPush VAPID details configured successfully.');
      } catch (err) {
        this.logger.error('Failed to configure VAPID details:', err);
      }
    } else {
      this.logger.warn(
        'WebPush VAPID keys not configured in environment variables.',
      );
    }
  }

  async savePushSubscription(
    userId: string,
    subscription: PushSubscriptionPayload,
  ) {
    if (
      !subscription?.endpoint ||
      !subscription?.keys?.p256dh ||
      !subscription?.keys?.auth
    ) {
      throw new BadRequestException(
        'Thông tin push subscription không hợp lệ hoặc thiếu keys',
      );
    }

    try {
      await this.prisma.pushSubscription.upsert({
        where: { endpoint: subscription.endpoint },
        create: {
          userId,
          endpoint: subscription.endpoint,
          p256dh: subscription.keys.p256dh,
          auth: subscription.keys.auth,
        },
        update: {
          userId,
          p256dh: subscription.keys.p256dh,
          auth: subscription.keys.auth,
          updatedAt: new Date(),
        },
      });

      this.logger.log(`Saved push subscription for user ${userId}`);
      return {
        success: true,
        message: 'Đăng ký nhận thông báo đẩy thành công!',
      };
    } catch (dbErr) {
      this.logger.error(
        `Failed to save push subscription for user ${userId}:`,
        dbErr,
      );
      return { success: false, message: 'Không thể lưu subscription vào CSDL' };
    }
  }

  async sendNotification(data: {
    userId: string;
    title: string;
    message: string;
    type?: string;
    linkUrl?: string;
  }) {
    const { userId, title, message, type = 'INFO', linkUrl = '/home' } = data;
    let notifId: string;
    let createdAt = new Date().toISOString();

    try {
      const created = await this.prisma.notification.create({
        data: {
          userId,
          title,
          message,
          type,
          linkUrl,
        },
      });
      notifId = created.id;
      if (created.createdAt instanceof Date) {
        createdAt = created.createdAt.toISOString();
      }
    } catch (err) {
      this.logger.error(
        `Failed to store notification for user ${userId}:`,
        err,
      );
      notifId = randomUUID();
    }

    this.emitRealtimeEvent(userId, {
      event: 'notification',
      type,
      notification: {
        id: notifId,
        userId,
        title,
        message,
        type,
        isRead: false,
        linkUrl,
        createdAt,
      },
    });

    try {
      const subscriptions = await this.prisma.pushSubscription.findMany({
        where: { userId },
        select: {
          endpoint: true,
          p256dh: true,
          auth: true,
        },
      });

      if (subscriptions && subscriptions.length > 0) {
        const payload = JSON.stringify({
          title,
          body: message,
          icon: '/android-chrome-192x192.png',
          badge: '/favicon-32x32.png',
          url: linkUrl,
          data: {
            url: linkUrl,
            notifId,
            type,
          },
        });

        for (const sub of subscriptions) {
          try {
            await webpush.sendNotification(
              {
                endpoint: sub.endpoint,
                keys: {
                  p256dh: sub.p256dh,
                  auth: sub.auth,
                },
              },
              payload,
              {
                TTL: 86400,
                urgency: 'high',
              },
            );
          } catch (err) {
            const pushErr = err as WebPushErrorLike;
            if (pushErr.statusCode === 410 || pushErr.statusCode === 404) {
              await this.prisma.pushSubscription.deleteMany({
                where: { endpoint: sub.endpoint },
              });
            } else {
              this.logger.warn(
                `Push failed for endpoint ${sub.endpoint}:`,
                pushErr.message,
              );
            }
          }
        }
      }
    } catch (err) {
      this.logger.error(`Error sending web push to user ${userId}:`, err);
    }

    return { success: true, notificationId: notifId };
  }

  private formatNotificationRow(
    row: Omit<NotificationRecord, 'type'> & { type?: string | null },
  ): NotificationRecord {
    return {
      id: row.id,
      userId: row.userId,
      title: row.title,
      message: row.message,
      type: row.type || 'INFO',
      isRead: Boolean(row.isRead),
      linkUrl: row.linkUrl || null,
      createdAt: normalizeNotificationTimestamp(row.createdAt),
    };
  }

  async getNotifications(userId: string, limit = 20) {
    if (!userId) {
      return { notifications: [], unreadCount: 0 };
    }
    const safeLimit = Math.trunc(
      Math.min(100, Math.max(1, Number(limit) || 20)),
    );

    if (typeof this.prisma.$queryRaw === 'function') {
      try {
        const resultRows = await this.prisma.$queryRaw<NotificationsRawRow[]>`
          WITH unread AS (
            SELECT COUNT(*)::int AS "unreadCount"
            FROM "notifications"
            WHERE "user_id" = ${userId} AND "is_read" = false
          ),
          recent AS (
            SELECT
              "id",
              "user_id" AS "userId",
              "title",
              "message",
              COALESCE("type", 'INFO') AS "type",
              "is_read" AS "isRead",
              "link_url" AS "linkUrl",
              "created_at" AS "createdAt"
            FROM "notifications"
            WHERE "user_id" = ${userId}
            ORDER BY "created_at" DESC
            LIMIT ${safeLimit}
          )
          SELECT
            u."unreadCount",
            COALESCE(
              (SELECT json_agg(r ORDER BY r."createdAt" DESC) FROM recent r),
              '[]'::json
            ) AS "rows"
          FROM unread u
        `;

        const aggregated = resultRows?.[0];
        if (aggregated) {
          const parsedRows: NotificationRecord[] = Array.isArray(
            aggregated.rows,
          )
            ? aggregated.rows
            : typeof aggregated.rows === 'string'
              ? (JSON.parse(aggregated.rows) as NotificationRecord[])
              : [];

          return {
            notifications: parsedRows.map((r) => this.formatNotificationRow(r)),
            unreadCount: Number(aggregated.unreadCount ?? 0),
          };
        }
      } catch (sqlErr) {
        this.logger.warn(
          `getNotifications SQL fallback for user ${userId}: ${(sqlErr as Error)?.message || sqlErr}`,
        );
      }
    }

    try {
      const rows = await this.prisma.notification.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: safeLimit,
      });
      const unreadCount = await this.prisma.notification.count({
        where: { userId, isRead: false },
      });

      return {
        notifications: rows.map((r) => this.formatNotificationRow(r)),
        unreadCount,
      };
    } catch (err) {
      this.logger.error(`Failed to get notifications for user ${userId}:`, err);
      return { notifications: [], unreadCount: 0 };
    }
  }

  async markAsRead(notificationId: string, userId: string) {
    if (!notificationId || !userId) return { success: true };
    try {
      await this.prisma.notification.updateMany({
        where: { id: notificationId, userId },
        data: { isRead: true },
      });
    } catch (err) {
      this.logger.error(
        `Failed to mark notification ${notificationId} as read:`,
        err,
      );
    }
    return { success: true };
  }

  async markAllAsRead(userId: string) {
    if (!userId) return { success: true };
    try {
      await this.prisma.notification.updateMany({
        where: { userId, isRead: false },
        data: { isRead: true },
      });
    } catch (err) {
      this.logger.error(
        `Failed to mark all notifications as read for ${userId}:`,
        err,
      );
    }
    return { success: true };
  }
}
