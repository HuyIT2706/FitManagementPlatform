import {
  Injectable,
  Logger,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { CreateProgressPhotoDto, CreateBodyMetricDto } from '@repo/types';
import { upsertRecentBodyMetric } from '../../common/utils/body-metric.util';
import {
  computeMediaVersionHash,
  decodeSafeDataImageUri,
  sqlCacheableProgressPhotoUrl,
  toCacheableProgressPhotoUrl,
} from '../../common/utils/media-url.util';

interface ProgressPhotoRow {
  id: string;
  userId: string;
  photoUrl: string;
  tag: string | null;
  takenAt: Date;
}

interface ProgressPhotoRawRow {
  id: string;
  userId: string;
  photoUrl: string;
  tag: string | null;
  takenAt: Date | string;
  earliestWeight: number | null;
  latestWeight: number | null;
}

@Injectable()
export class ProgressService {
  private readonly logger = new Logger(ProgressService.name);
  constructor(private readonly prisma: PrismaService) {}

  async getProgressPhotoMedia(
    photoId: string,
    version?: string,
  ): Promise<{
    mimeType?: string;
    buffer?: Buffer;
    redirectUrl?: string;
  }> {
    if (!photoId) {
      throw new NotFoundException('Không tìm thấy ảnh tiến trình');
    }
    const photo = await this.prisma.progressPhoto.findUnique({
      where: { id: photoId },
      select: { photoUrl: true },
    });
    const rawUrl = photo?.photoUrl?.trim();
    if (!rawUrl) {
      throw new NotFoundException('Không tìm thấy ảnh tiến trình');
    }

    const decoded = decodeSafeDataImageUri(rawUrl);
    if (decoded) {
      const expectedVersion = computeMediaVersionHash(photoId, rawUrl);
      if (!version || version !== expectedVersion) {
        throw new ForbiddenException('Không có quyền truy cập ảnh này');
      }
      return {
        mimeType: decoded.mimeType,
        buffer: decoded.buffer,
      };
    }

    if (/^https?:\/\//i.test(rawUrl)) {
      return { redirectUrl: rawUrl };
    }
    throw new NotFoundException('Định dạng ảnh không hợp lệ');
  }

  async getPhotos(userId: string, limit: number = 60) {
    if (!userId || typeof userId !== 'string') return [];
    const safeLimit = Math.trunc(
      Math.min(60, Math.max(1, Number(limit) || 60)),
    );

    try {
      let photos: ProgressPhotoRow[] = [];
      let earliestWeight: number | null = null;
      let latestWeight: number | null = null;
      let fetched = false;

      if (typeof this.prisma.$queryRaw === 'function') {
        try {
          const rows = await this.prisma.$queryRaw<ProgressPhotoRawRow[]>`
            WITH metrics AS (
              SELECT
                (
                  SELECT "weight"
                  FROM "body_metrics"
                  WHERE "userId" = ${userId}
                  ORDER BY "recordedAt" ASC
                  LIMIT 1
                ) AS "earliestWeight",
                (
                  SELECT "weight"
                  FROM "body_metrics"
                  WHERE "userId" = ${userId}
                  ORDER BY "recordedAt" DESC
                  LIMIT 1
                ) AS "latestWeight"
            )
            SELECT
              pp."id",
              pp."userId",
              ${sqlCacheableProgressPhotoUrl('pp."id"', 'pp."photoUrl"')} AS "photoUrl",
              pp."tag",
              pp."takenAt",
              m."earliestWeight",
              m."latestWeight"
            FROM "progress_photos" pp
            CROSS JOIN metrics m
            WHERE pp."userId" = ${userId}
            ORDER BY pp."takenAt" DESC
            LIMIT ${safeLimit}
          `;
          earliestWeight = rows[0]?.earliestWeight ?? null;
          latestWeight = rows[0]?.latestWeight ?? null;
          photos = rows.map((row) => ({
            id: row.id,
            userId: row.userId,
            photoUrl: row.photoUrl,
            tag: row.tag,
            takenAt:
              row.takenAt instanceof Date ? row.takenAt : new Date(row.takenAt),
          }));
          fetched = true;
        } catch (sqlErr) {
          this.logger.warn(
            `Progress photos SQL fallback for ${userId}: ${(sqlErr as Error)?.message || sqlErr}`,
          );
        }
      }

      if (!fetched) {
        photos = await this.prisma.progressPhoto.findMany({
          where: { userId },
          orderBy: { takenAt: 'desc' },
          take: safeLimit,
          select: {
            id: true,
            userId: true,
            photoUrl: true,
            tag: true,
            takenAt: true,
          },
        });

        if (photos.length > 0) {
          const earliestMetric = await this.prisma.bodyMetric.findFirst({
            where: { userId },
            orderBy: { recordedAt: 'asc' },
            select: { weight: true },
          });
          const latestMetric = await this.prisma.bodyMetric.findFirst({
            where: { userId },
            orderBy: { recordedAt: 'desc' },
            select: { weight: true },
          });
          earliestWeight = earliestMetric ? earliestMetric.weight : null;
          latestWeight = latestMetric ? latestMetric.weight : null;
        }
      }

      return this.mapProgressPhotos(photos, earliestWeight, latestWeight);
    } catch (err) {
      this.logger.error(
        `Failed to fetch progress photos for user ${userId}:`,
        err,
      );
      return [];
    }
  }

  private mapProgressPhotos(
    photos: ProgressPhotoRow[],
    earliestWeight: number | null,
    latestWeight: number | null,
  ) {
    return photos.map((p) => {
      let cleanTag = p.tag || 'AFTER';
      let weightAtTime: number | null = null;

      if (cleanTag.includes('|')) {
        const parts = cleanTag.split('|');
        cleanTag = parts[0];
        const parsed = parseFloat(parts[1]);
        if (!isNaN(parsed)) {
          weightAtTime = parsed;
        }
      }

      if (weightAtTime === null) {
        if (cleanTag === 'BEFORE') {
          weightAtTime = earliestWeight;
        } else if (cleanTag === 'AFTER') {
          weightAtTime = latestWeight;
        }
      }

      return {
        ...p,
        photoUrl: toCacheableProgressPhotoUrl(p.id, p.photoUrl),
        tag: cleanTag,
        weightAtTime,
      };
    });
  }

  async addPhoto(userId: string, dto: CreateProgressPhotoDto) {
    if (dto.weightAtTime && dto.weightAtTime > 0) {
      await upsertRecentBodyMetric(this.prisma, userId, {
        weight: dto.weightAtTime,
        recordedAt: dto.takenAt ? new Date(dto.takenAt) : new Date(),
      });
    }

    const tagToSave =
      dto.weightAtTime && dto.weightAtTime > 0
        ? `${dto.tag || 'AFTER'}|${dto.weightAtTime}`
        : dto.tag || 'AFTER';

    const created = await this.prisma.progressPhoto.create({
      data: {
        userId,
        photoUrl: dto.photoUrl,
        tag: tagToSave,
        takenAt: dto.takenAt ? new Date(dto.takenAt) : new Date(),
      },
    });

    return {
      ...created,
      photoUrl: toCacheableProgressPhotoUrl(created.id, created.photoUrl),
      tag: dto.tag || 'AFTER',
      weightAtTime: dto.weightAtTime || null,
    };
  }

  async deletePhoto(userId: string, photoId: string) {
    const photo = await this.prisma.progressPhoto.findUnique({
      where: { id: photoId },
      select: { id: true, userId: true },
    });

    if (!photo) {
      throw new NotFoundException('Không tìm thấy ảnh tiến trình');
    }

    if (photo.userId !== userId) {
      throw new ForbiddenException('Bạn không có quyền xóa ảnh này');
    }

    return this.prisma.progressPhoto.delete({
      where: { id: photoId },
    });
  }

  async getMetrics(userId: string, limit: number = 120) {
    const safeLimit = Math.trunc(
      Math.min(365, Math.max(1, Number(limit) || 120)),
    );
    return this.prisma.bodyMetric.findMany({
      where: { userId },
      orderBy: { recordedAt: 'desc' },
      take: safeLimit,
      select: {
        id: true,
        weight: true,
        height: true,
        bodyFat: true,
        muscleMass: true,
        recordedAt: true,
      },
    });
  }

  async addMetric(userId: string, dto: CreateBodyMetricDto) {
    // Parallelize body metric upsert and user data fetch
    const [metric, user] = await Promise.all([
      upsertRecentBodyMetric(this.prisma, userId, {
        weight: dto.weight,
        height: dto.height,
        bodyFat: dto.bodyFat,
        muscleMass: dto.muscleMass,
      }),
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { targetWeight: true, goal: true, height: true },
      }),
    ]);

    // Merge height + targetWeight into a single conditional update
    const updateData: { height?: number; targetWeight?: number } = {};

    if (dto.height) {
      updateData.height = dto.height;
    }

    if (dto.weight && dto.weight > 0 && user?.targetWeight) {
      const isGain = user.goal === 'GAIN_WEIGHT';
      const isLoss = user.goal === 'LOSE_WEIGHT';

      if (
        (isGain && dto.weight > user.targetWeight) ||
        (isLoss && dto.weight < user.targetWeight) ||
        (!user.goal && dto.weight > user.targetWeight)
      ) {
        updateData.targetWeight = dto.weight;
      }
    }

    if (Object.keys(updateData).length > 0) {
      await this.prisma.user.update({
        where: { id: userId },
        data: updateData,
      });
    }

    return metric;
  }

  async updateMetric(
    userId: string,
    metricId: string,
    dto: {
      weight?: number;
      height?: number;
      bodyFat?: number;
      muscleMass?: number;
      recordedAt?: string;
    },
  ) {
    const metric = await this.prisma.bodyMetric.findUnique({
      where: { id: metricId },
    });
    if (!metric || metric.userId !== userId) {
      throw new ForbiddenException(
        'Không tìm thấy chỉ số này hoặc bạn không có quyền chỉnh sửa',
      );
    }
    return this.prisma.bodyMetric.update({
      where: { id: metricId },
      data: {
        weight: dto.weight !== undefined ? Number(dto.weight) : undefined,
        height: dto.height !== undefined ? Number(dto.height) : undefined,
        bodyFat: dto.bodyFat !== undefined ? Number(dto.bodyFat) : undefined,
        muscleMass:
          dto.muscleMass !== undefined ? Number(dto.muscleMass) : undefined,
        recordedAt: dto.recordedAt ? new Date(dto.recordedAt) : undefined,
      },
    });
  }

  async deleteMetric(userId: string, metricId: string) {
    const metric = await this.prisma.bodyMetric.findUnique({
      where: { id: metricId },
      select: { id: true, userId: true },
    });
    if (!metric || metric.userId !== userId) {
      throw new ForbiddenException(
        'Không tìm thấy chỉ số này hoặc bạn không có quyền xóa',
      );
    }
    return this.prisma.bodyMetric.delete({
      where: { id: metricId },
    });
  }
}
