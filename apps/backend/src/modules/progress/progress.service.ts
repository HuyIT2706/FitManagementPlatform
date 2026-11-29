import {
  Injectable,
  Logger,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { CreateProgressPhotoDto, CreateBodyMetricDto } from '@repo/types';
import { upsertRecentBodyMetric } from '../../common/utils/body-metric.util';

@Injectable()
export class ProgressService {
  private readonly logger = new Logger(ProgressService.name);
  constructor(private readonly prisma: PrismaService) {}

  async getPhotos(userId: string) {
    if (!userId || typeof userId !== 'string') return [];
    try {
      const [photos, earliestMetric, latestMetric] = await Promise.all([
        this.prisma.progressPhoto.findMany({
          where: { userId },
          orderBy: { takenAt: 'desc' },
          take: 60,
          select: {
            id: true,
            userId: true,
            photoUrl: true,
            tag: true,
            takenAt: true,
          },
        }),
        this.prisma.bodyMetric.findFirst({
          where: { userId },
          orderBy: { recordedAt: 'asc' },
          select: { weight: true },
        }),
        this.prisma.bodyMetric.findFirst({
          where: { userId },
          orderBy: { recordedAt: 'desc' },
          select: { weight: true },
        }),
      ]);

      const earliestWeight = earliestMetric ? earliestMetric.weight : null;
      const latestWeight = latestMetric ? latestMetric.weight : null;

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
          tag: cleanTag,
          weightAtTime,
        };
      });
    } catch (err) {
      this.logger.error(
        `Failed to fetch progress photos for user ${userId}:`,
        err,
      );
      return [];
    }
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

  async getMetrics(userId: string) {
    return this.prisma.bodyMetric.findMany({
      where: { userId },
      orderBy: { recordedAt: 'desc' },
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
