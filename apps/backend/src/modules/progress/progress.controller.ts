import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  Res,
  UseGuards,
  Request,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response as ExpressResponse } from 'express';
import { ProgressService } from './progress.service';
import { JwtGuard } from '../auth/jwt.guard';
import type {
  RequestWithUser,
  CreateProgressPhotoDto,
  CreateBodyMetricDto,
} from '@repo/types';

@Controller('progress')
export class ProgressController {
  constructor(private readonly progressService: ProgressService) {}

  @SkipThrottle()
  @Get('photos/:id/image')
  async getPhotoImage(
    @Param('id') photoId: string,
    @Query('v') version: string | undefined,
    @Res() res: ExpressResponse,
  ) {
    const media = await this.progressService.getProgressPhotoMedia(
      photoId,
      version,
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (media.redirectUrl) {
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.redirect(302, media.redirectUrl);
      return;
    }
    if (!media.mimeType || !media.buffer) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', media.mimeType);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.status(200).send(media.buffer);
  }

  @UseGuards(JwtGuard)
  @Get('photos')
  async getPhotos(
    @Request() req: RequestWithUser,
    @Query('limit') limit?: string,
  ) {
    try {
      const user = req.user as { sub?: string; id?: string } | undefined;
      const userId = user?.sub || user?.id;
      if (!userId || typeof userId !== 'string') return [];
      const parsedLimit = limit !== undefined ? Number(limit) : undefined;
      return await this.progressService.getPhotos(userId, parsedLimit);
    } catch {
      return [];
    }
  }

  @UseGuards(JwtGuard)
  @Post('photos')
  async addPhoto(
    @Request() req: RequestWithUser,
    @Body() dto: CreateProgressPhotoDto,
  ) {
    return this.progressService.addPhoto(req.user.sub, dto);
  }

  @UseGuards(JwtGuard)
  @Delete('photos/:id')
  async deletePhoto(
    @Request() req: RequestWithUser,
    @Param('id') photoId: string,
  ) {
    return this.progressService.deletePhoto(req.user.sub, photoId);
  }

  @UseGuards(JwtGuard)
  @Get('metrics')
  async getMetrics(
    @Request() req: RequestWithUser,
    @Query('limit') limit?: string,
  ) {
    const parsedLimit = limit !== undefined ? Number(limit) : undefined;
    return this.progressService.getMetrics(req.user.sub, parsedLimit);
  }

  @UseGuards(JwtGuard)
  @Post('metrics')
  async addMetric(
    @Request() req: RequestWithUser,
    @Body() dto: CreateBodyMetricDto,
  ) {
    return this.progressService.addMetric(req.user.sub, dto);
  }

  @UseGuards(JwtGuard)
  @Patch('metrics/:id')
  async updateMetric(
    @Request() req: RequestWithUser,
    @Param('id') metricId: string,
    @Body()
    dto: {
      weight?: number;
      height?: number;
      bodyFat?: number;
      muscleMass?: number;
      recordedAt?: string;
    },
  ) {
    return this.progressService.updateMetric(req.user.sub, metricId, dto);
  }

  @UseGuards(JwtGuard)
  @Delete('metrics/:id')
  async deleteMetric(
    @Request() req: RequestWithUser,
    @Param('id') metricId: string,
  ) {
    return this.progressService.deleteMetric(req.user.sub, metricId);
  }
}
