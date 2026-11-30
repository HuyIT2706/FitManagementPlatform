import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Headers,
  Param,
  UseGuards,
  Request,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { timingSafeEqual } from 'crypto';
import type {
  Response as ExpressResponse,
  Request as ExpressRequest,
} from 'express';
import {
  IsString,
  IsNotEmpty,
  ValidateNested,
  IsObject,
  IsOptional,
  IsBoolean,
} from 'class-validator';
import { Type } from 'class-transformer';
import { NotificationsService } from './notifications.service';
import { JwtGuard } from '../auth/jwt.guard';
import type { RequestWithUser } from '@repo/types';

export class CheckMealReminderDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

export class UpdateNotificationSettingsDto {
  @IsBoolean()
  pushNotifications!: boolean;
}

export class PushSubscriptionKeysDto {
  @IsString()
  @IsNotEmpty()
  p256dh!: string;

  @IsString()
  @IsNotEmpty()
  auth!: string;
}

export class PushSubscriptionDto {
  @IsString()
  @IsNotEmpty()
  endpoint!: string;

  @IsObject()
  @ValidateNested()
  @Type(() => PushSubscriptionKeysDto)
  keys!: PushSubscriptionKeysDto;
}

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get('vapid-public-key')
  getVapidPublicKey() {
    return {
      publicKey: this.notificationsService.vapidPublicKey || '',
    };
  }

  @UseGuards(JwtGuard)
  @Post('subscribe')
  async subscribe(
    @Request() req: RequestWithUser,
    @Body() body: PushSubscriptionDto,
  ) {
    const userId =
      req.user?.sub || (req.user as unknown as { id?: string })?.id || '';
    return this.notificationsService.savePushSubscription(userId, body);
  }

  @UseGuards(JwtGuard)
  @Get()
  async getNotifications(@Request() req: RequestWithUser) {
    const userId =
      req.user?.sub || (req.user as unknown as { id?: string })?.id || '';
    return this.notificationsService.getNotifications(userId);
  }

  @SkipThrottle()
  @UseGuards(JwtGuard)
  @Get('stream')
  streamNotifications(
    @Request() req: RequestWithUser,
    @Res() res: ExpressResponse,
  ) {
    const userId =
      req.user?.sub || (req.user as unknown as { id?: string })?.id || '';
    if (!userId) {
      res.status(401).end();
      return;
    }

    // In-memory SSE subscribers cannot span serverless instances and hit function timeouts.
    if (process.env.VERCEL || process.env.VERCEL_ENV) {
      res.status(204).end();
      return;
    }

    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const writeEvent = (eventName: string, data: unknown) => {
      if (res.writableEnded) return;
      res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
      (res as unknown as { flush?: () => void }).flush?.();
    };

    writeEvent('connected', { userId, timestamp: new Date().toISOString() });

    const unsubscribe = this.notificationsService.subscribeStream(
      userId,
      (payload) => {
        writeEvent(payload.event, payload);
      },
    );

    const heartbeat = setInterval(() => {
      if (res.writableEnded) return;
      res.write(': ping\n\n');
      (res as unknown as { flush?: () => void }).flush?.();
    }, 25000);

    const rawReq = req as unknown as ExpressRequest;
    rawReq.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
      if (!res.writableEnded) {
        res.end();
      }
    });
  }

  @UseGuards(JwtGuard)
  @Patch(':id/read')
  async markAsRead(@Request() req: RequestWithUser, @Param('id') id: string) {
    const userId =
      req.user?.sub || (req.user as unknown as { id?: string })?.id || '';
    return this.notificationsService.markAsRead(id, userId);
  }

  @UseGuards(JwtGuard)
  @Patch('read-all')
  async markAllAsRead(@Request() req: RequestWithUser) {
    const userId =
      req.user?.sub || (req.user as unknown as { id?: string })?.id || '';
    return this.notificationsService.markAllAsRead(userId);
  }

  @UseGuards(JwtGuard)
  @Patch('settings')
  async updateSettings(
    @Request() req: RequestWithUser,
    @Body() body: UpdateNotificationSettingsDto,
  ) {
    const userId =
      req.user?.sub || (req.user as unknown as { id?: string })?.id || '';
    return this.notificationsService.updateNotificationSettings(
      userId,
      body.pushNotifications,
    );
  }

  @UseGuards(JwtGuard)
  @Post('meal-reminders/check')
  async checkMealReminders(
    @Request() req: RequestWithUser,
    @Body() body: CheckMealReminderDto,
  ) {
    if (body?.enabled === false) {
      return { checked: false, triggered: false, reason: 'disabled_by_user' };
    }
    const userId =
      req.user?.sub || (req.user as unknown as { id?: string })?.id || '';
    return this.notificationsService.checkAndSendMealReminderForUser(userId);
  }

  @SkipThrottle()
  @Get('cron/meal-reminders')
  async cronMealRemindersGet(
    @Headers('authorization') authHeader?: string,
    @Headers('x-cron-secret') cronSecretHeader?: string,
  ) {
    this.verifyCronSecret(authHeader, cronSecretHeader);
    return this.notificationsService.runScheduledMealReminders();
  }

  @SkipThrottle()
  @Post('cron/meal-reminders')
  async cronMealRemindersPost(
    @Headers('authorization') authHeader?: string,
    @Headers('x-cron-secret') cronSecretHeader?: string,
  ) {
    this.verifyCronSecret(authHeader, cronSecretHeader);
    return this.notificationsService.runScheduledMealReminders();
  }

  private verifyCronSecret(
    authHeader?: string,
    cronSecretHeader?: string,
  ): void {
    const expected = process.env.CRON_SECRET?.trim();
    if (!expected) {
      throw new UnauthorizedException('CRON_SECRET is not configured');
    }
    const bearer = authHeader?.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : '';
    const candidate = (cronSecretHeader?.trim() || bearer || '').trim();
    const expectedBuf = Buffer.from(expected, 'utf8');
    const candidateBuf = Buffer.from(candidate, 'utf8');
    if (
      candidateBuf.length !== expectedBuf.length ||
      !timingSafeEqual(candidateBuf, expectedBuf)
    ) {
      throw new UnauthorizedException('Invalid cron secret');
    }
  }
}
