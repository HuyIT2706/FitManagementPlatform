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

export interface MealReminderCheckResult {
  checked: boolean;
  triggered: boolean;
  slot?: string;
  notificationId?: string;
  reason?: string;
}

export interface ScheduledMealReminderResult {
  triggeredCount: number;
  slot?: string;
  date: string;
}

interface MealSlotScheduleConfig {
  id: 'BREAKFAST' | 'LUNCH' | 'SNACK' | 'DINNER';
  startMinute: number;
  endMinute: number;
  title: string;
  message: string;
  aliases: string[];
}

interface InsertedMealReminderRow {
  id: string;
  userId: string;
  createdAt: Date | string;
  pushNotifications: boolean;
}

const MEAL_REMINDER_WINDOWS: MealSlotScheduleConfig[] = [
  {
    id: 'BREAKFAST',
    startMinute: 7 * 60, // 07:00 VN
    endMinute: 11 * 60 + 30, // 11:29 VN
    title: 'Nhắc Nhở Bữa Sáng',
    message:
      'Bạn chưa ghi nhận Bữa Sáng hôm nay. Hãy thêm món ăn để theo dõi calo và dinh dưỡng đúng giờ nhé!',
    aliases: ['breakfast', 'bữa sáng', 'sáng'],
  },
  {
    id: 'LUNCH',
    startMinute: 11 * 60 + 30, // 11:30 VN
    endMinute: 15 * 60, // 14:59 VN
    title: 'Nhắc Nhở Bữa Trưa',
    message:
      'Bạn chưa ghi nhận Bữa Trưa hôm nay. Hãy log món ăn để giữ vững mục tiêu dinh dưỡng trong ngày!',
    aliases: ['lunch', 'bữa trưa', 'trưa'],
  },
  {
    id: 'SNACK',
    startMinute: 15 * 60, // 15:00 VN
    endMinute: 18 * 60, // 17:59 VN
    title: 'Nhắc Nhở Bữa Phụ',
    message:
      'Đã đến khung giờ Bữa Phụ! Hãy ghi nhận bữa nhẹ hôm nay để nhật ký dinh dưỡng của bạn luôn đầy đủ.',
    aliases: ['snack', 'bữa phụ', 'phụ'],
  },
  {
    id: 'DINNER',
    startMinute: 18 * 60, // 18:00 VN
    endMinute: 23 * 60, // 22:59 VN
    title: 'Nhắc Nhở Bữa Tối',
    message:
      'Đừng quên ghi nhận Bữa Tối hôm nay để hoàn thành chuỗi ngày ăn uống khoa học nhé!',
    aliases: ['dinner', 'bữa tối', 'tối'],
  },
];

function getVietnamMealReminderContext(now: Date = new Date()): {
  vnDateStr: string;
  startOfDayUtc: Date;
  endOfDayUtc: Date;
  activeSlot: MealSlotScheduleConfig | null;
} {
  const vnOffsetMs = 7 * 60 * 60 * 1000;
  const vnClock = new Date(now.getTime() + vnOffsetMs);
  const year = vnClock.getUTCFullYear();
  const month = vnClock.getUTCMonth();
  const day = vnClock.getUTCDate();
  const minuteOfDay = vnClock.getUTCHours() * 60 + vnClock.getUTCMinutes();

  const vnDateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const startOfDayUtc = new Date(
    Date.UTC(year, month, day, 0, 0, 0, 0) - vnOffsetMs,
  );
  const endOfDayUtc = new Date(
    Date.UTC(year, month, day, 23, 59, 59, 999) - vnOffsetMs,
  );

  const activeSlot =
    MEAL_REMINDER_WINDOWS.find(
      (slot) => minuteOfDay >= slot.startMinute && minuteOfDay < slot.endMinute,
    ) ?? null;

  return {
    vnDateStr,
    startOfDayUtc,
    endOfDayUtc,
    activeSlot,
  };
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

    await this.dispatchWebPushBatch([
      {
        userId,
        title,
        message,
        linkUrl,
        notifId,
        type,
      },
    ]);

    return { success: true, notificationId: notifId };
  }

  async updateNotificationSettings(
    userId: string,
    pushNotifications: boolean,
  ): Promise<{ success: boolean; pushNotifications: boolean }> {
    if (!userId) {
      return { success: false, pushNotifications: false };
    }
    try {
      await this.prisma.user.update({
        where: { id: userId },
        data: { pushNotifications },
      });
      return { success: true, pushNotifications };
    } catch (err) {
      this.logger.error(
        `Failed to update pushNotifications setting for ${userId}:`,
        err,
      );
      return { success: false, pushNotifications };
    }
  }

  private async dispatchWebPushBatch(
    entries: Array<{
      userId: string;
      title: string;
      message: string;
      linkUrl: string;
      notifId: string;
      type: string;
    }>,
  ): Promise<void> {
    if (entries.length === 0) return;

    try {
      const userIds = Array.from(new Set(entries.map((entry) => entry.userId)));
      const subscriptions = await this.prisma.pushSubscription.findMany({
        where: { userId: { in: userIds } },
        select: {
          userId: true,
          endpoint: true,
          p256dh: true,
          auth: true,
        },
      });

      if (!subscriptions || subscriptions.length === 0) {
        return;
      }

      const subsByUser = new Map<string, typeof subscriptions>();
      for (const sub of subscriptions) {
        const list = subsByUser.get(sub.userId) ?? [];
        list.push(sub);
        subsByUser.set(sub.userId, list);
      }

      const deliveries: Array<{
        sub: (typeof subscriptions)[number];
        payload: string;
      }> = [];

      for (const entry of entries) {
        const userSubs = subsByUser.get(entry.userId);
        if (!userSubs || userSubs.length === 0) continue;
        const payload = JSON.stringify({
          title: entry.title,
          body: entry.message,
          icon: '/android-chrome-192x192.png',
          badge: '/favicon-32x32.png',
          url: entry.linkUrl,
          data: {
            url: entry.linkUrl,
            notifId: entry.notifId,
            type: entry.type,
          },
        });
        for (const sub of userSubs) {
          deliveries.push({ sub, payload });
        }
      }

      if (deliveries.length === 0) return;

      const expiredEndpoints: string[] = [];
      const chunkSize = 10;
      for (let i = 0; i < deliveries.length; i += chunkSize) {
        const chunk = deliveries.slice(i, i + chunkSize);
        await Promise.allSettled(
          chunk.map(async ({ sub, payload }) => {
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
                expiredEndpoints.push(sub.endpoint);
              } else {
                this.logger.warn(
                  `Push failed for endpoint ${sub.endpoint}:`,
                  pushErr.message,
                );
              }
            }
          }),
        );
      }

      if (expiredEndpoints.length > 0) {
        await this.prisma.pushSubscription.deleteMany({
          where: { endpoint: { in: expiredEndpoints } },
        });
      }
    } catch (err) {
      this.logger.error('Error sending batch web push notifications:', err);
    }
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

  /**
   * Evaluates the active Vietnam meal window for one student and atomically inserts a
   * `MEAL_REMINDER` notification if they have not logged that meal today.
   */
  async checkAndSendMealReminderForUser(
    userId: string,
    now?: Date,
  ): Promise<MealReminderCheckResult> {
    if (!userId) {
      return { checked: false, triggered: false, reason: 'missing_user' };
    }

    const { vnDateStr, startOfDayUtc, endOfDayUtc, activeSlot } =
      getVietnamMealReminderContext(now);

    if (!activeSlot) {
      return {
        checked: true,
        triggered: false,
        reason: 'outside_meal_window',
      };
    }

    const linkUrl = `/add-meal?type=${activeSlot.id}&date=${vnDateStr}`;
    const linkPattern = `/add-meal?type=${activeSlot.id}%`;
    const isSnackSlot = activeSlot.id === 'SNACK';
    const isLunchSlot = activeSlot.id === 'LUNCH';
    const candidateNotifId = randomUUID();

    if (typeof this.prisma.$queryRaw === 'function') {
      try {
        const insertedRows = await this.prisma.$queryRaw<
          InsertedMealReminderRow[]
        >`
          WITH eligible AS (
            SELECT
              u."id",
              u."pushNotifications"
            FROM "users" u
            WHERE u."id" = ${userId}
              AND u."role"::text = 'USER'
              AND u."onboardingCompleted" = true
              AND (
                ${!isSnackSlot}
                OR u."mealFrequency" IS NULL
                OR u."mealFrequency" >= 4
              )
              AND (
                ${!isLunchSlot}
                OR u."mealFrequency" IS NULL
                OR u."mealFrequency" <> 2
              )
              AND NOT EXISTS (
                SELECT 1
                FROM "meal_logs" ml
                WHERE ml."userId" = u."id"
                  AND ml."logDate" >= ${startOfDayUtc}
                  AND ml."logDate" <= ${endOfDayUtc}
                  AND LOWER(TRIM(ml."mealName")) = ANY(${activeSlot.aliases}::text[])
              )
              AND NOT EXISTS (
                SELECT 1
                FROM "notifications" n
                WHERE n."user_id" = u."id"
                  AND n."type" = 'MEAL_REMINDER'
                  AND n."created_at" >= ${startOfDayUtc}
                  AND n."created_at" <= ${endOfDayUtc}
                  AND (n."link_url" LIKE ${linkPattern} OR n."title" = ${activeSlot.title})
              )
            LIMIT 1
          ),
          inserted AS (
            INSERT INTO "notifications" (
              "id",
              "user_id",
              "title",
              "message",
              "type",
              "is_read",
              "link_url",
              "created_at"
            )
            SELECT
              ${candidateNotifId},
              e."id",
              ${activeSlot.title},
              ${activeSlot.message},
              'MEAL_REMINDER',
              false,
              ${linkUrl},
              NOW()
            FROM eligible e
            RETURNING "id", "user_id" AS "userId", "created_at" AS "createdAt"
          )
          SELECT
            i."id",
            i."userId",
            i."createdAt",
            e."pushNotifications"
          FROM inserted i
          JOIN eligible e ON e."id" = i."userId"
        `;

        const inserted = insertedRows?.[0];
        if (!inserted) {
          return {
            checked: true,
            triggered: false,
            slot: activeSlot.id,
            reason: 'already_logged_or_notified',
          };
        }

        const createdAtIso = normalizeNotificationTimestamp(inserted.createdAt);
        this.emitRealtimeEvent(userId, {
          event: 'notification',
          type: 'MEAL_REMINDER',
          notification: {
            id: inserted.id,
            userId,
            title: activeSlot.title,
            message: activeSlot.message,
            type: 'MEAL_REMINDER',
            isRead: false,
            linkUrl,
            createdAt: createdAtIso,
          },
        });

        if (inserted.pushNotifications !== false) {
          await this.dispatchWebPushBatch([
            {
              userId,
              title: activeSlot.title,
              message: activeSlot.message,
              linkUrl,
              notifId: inserted.id,
              type: 'MEAL_REMINDER',
            },
          ]);
        }

        return {
          checked: true,
          triggered: true,
          slot: activeSlot.id,
          notificationId: inserted.id,
        };
      } catch (err) {
        this.logger.warn(
          `Meal reminder check failed for user ${userId}: ${(err as Error)?.message || err}`,
        );
      }
    }

    return {
      checked: false,
      triggered: false,
      slot: activeSlot.id,
      reason: 'unavailable',
    };
  }

  /**
   * Batch-creates `MEAL_REMINDER` notifications and sends Web Push alerts for all eligible
   * users during scheduled cron invocations.
   */
  async runScheduledMealReminders(
    now?: Date,
  ): Promise<ScheduledMealReminderResult> {
    const { vnDateStr, startOfDayUtc, endOfDayUtc, activeSlot } =
      getVietnamMealReminderContext(now);

    if (!activeSlot || typeof this.prisma.$queryRaw !== 'function') {
      return { triggeredCount: 0, date: vnDateStr };
    }

    const linkUrl = `/add-meal?type=${activeSlot.id}&date=${vnDateStr}`;
    const linkPattern = `/add-meal?type=${activeSlot.id}%`;
    const isSnackSlot = activeSlot.id === 'SNACK';
    const isLunchSlot = activeSlot.id === 'LUNCH';

    try {
      const insertedRows = await this.prisma.$queryRaw<
        Array<{ id: string; userId: string; createdAt: Date | string }>
      >`
        WITH eligible AS (
          SELECT u."id"
          FROM "users" u
          WHERE u."role"::text = 'USER'
            AND u."onboardingCompleted" = true
            AND u."pushNotifications" = true
            AND (
              ${!isSnackSlot}
              OR u."mealFrequency" IS NULL
              OR u."mealFrequency" >= 4
            )
            AND (
              ${!isLunchSlot}
              OR u."mealFrequency" IS NULL
              OR u."mealFrequency" <> 2
            )
            AND NOT EXISTS (
              SELECT 1
              FROM "meal_logs" ml
              WHERE ml."userId" = u."id"
                AND ml."logDate" >= ${startOfDayUtc}
                AND ml."logDate" <= ${endOfDayUtc}
                AND LOWER(TRIM(ml."mealName")) = ANY(${activeSlot.aliases}::text[])
            )
            AND NOT EXISTS (
              SELECT 1
              FROM "notifications" n
              WHERE n."user_id" = u."id"
                AND n."type" = 'MEAL_REMINDER'
                AND n."created_at" >= ${startOfDayUtc}
                AND n."created_at" <= ${endOfDayUtc}
                AND (n."link_url" LIKE ${linkPattern} OR n."title" = ${activeSlot.title})
            )
          LIMIT 250
        ),
        inserted AS (
          INSERT INTO "notifications" (
            "id",
            "user_id",
            "title",
            "message",
            "type",
            "is_read",
            "link_url",
            "created_at"
          )
          SELECT
            regexp_replace(
              md5(e."id" || ':' || ${vnDateStr} || ':' || ${activeSlot.id} || ':' || clock_timestamp()::text),
              '(.{8})(.{4})(.{4})(.{4})(.{12})',
              '\\1-\\2-\\3-\\4-\\5'
            ),
            e."id",
            ${activeSlot.title},
            ${activeSlot.message},
            'MEAL_REMINDER',
            false,
            ${linkUrl},
            NOW()
          FROM eligible e
          RETURNING "id", "user_id" AS "userId", "created_at" AS "createdAt"
        )
        SELECT "id", "userId", "createdAt" FROM inserted
      `;

      for (const row of insertedRows) {
        const createdAtIso = normalizeNotificationTimestamp(row.createdAt);
        this.emitRealtimeEvent(row.userId, {
          event: 'notification',
          type: 'MEAL_REMINDER',
          notification: {
            id: row.id,
            userId: row.userId,
            title: activeSlot.title,
            message: activeSlot.message,
            type: 'MEAL_REMINDER',
            isRead: false,
            linkUrl,
            createdAt: createdAtIso,
          },
        });
      }

      if (insertedRows.length > 0) {
        await this.dispatchWebPushBatch(
          insertedRows.map((row) => ({
            userId: row.userId,
            title: activeSlot.title,
            message: activeSlot.message,
            linkUrl,
            notifId: row.id,
            type: 'MEAL_REMINDER',
          })),
        );
      }

      return {
        triggeredCount: insertedRows.length,
        slot: activeSlot.id,
        date: vnDateStr,
      };
    } catch (err) {
      this.logger.error('Failed to execute scheduled meal reminders:', err);
      return {
        triggeredCount: 0,
        slot: activeSlot.id,
        date: vnDateStr,
      };
    }
  }
}
