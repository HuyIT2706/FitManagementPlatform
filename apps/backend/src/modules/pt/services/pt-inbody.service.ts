import { Injectable, NotFoundException } from '@nestjs/common';
import type {
  AssignedExerciseItem,
  CreateProgressPhotoDto,
  PTStudentDetail,
  UpdateInBodyDto,
} from '@repo/types';
import {
  formatBodyMetricDisplayDate,
  upsertRecentBodyMetric,
} from '../../../common/utils/body-metric.util';
import { PrismaService } from '../../../prisma/prisma.service';
import { DEFAULT_AVATAR_URL, verifyPtOwnsStudent } from '../utils/pt.helper';

interface ScheduleWithExercisesRow {
  id: string;
  title: string;
  note: string | null;
  scheduledDate: Date;
  exercises: Array<{
    id: string;
    exerciseLibraryId: string;
    sets: number;
    reps: number;
    weight: number | null;
    exercise: {
      id: string;
      name: string;
      category: string | null;
      setupImageUrl: string | null;
      startImageUrl: string | null;
    } | null;
  }>;
}

const WORKOUT_DETAIL_SCHEDULE_SELECT = {
  id: true,
  title: true,
  note: true,
  scheduledDate: true,
  exercises: {
    select: {
      id: true,
      exerciseLibraryId: true,
      sets: true,
      reps: true,
      weight: true,
      exercise: {
        select: {
          id: true,
          name: true,
          category: true,
          setupImageUrl: true,
          startImageUrl: true,
        },
      },
    },
  },
} as const;

@Injectable()
export class PtInbodyService {
  constructor(private readonly prisma: PrismaService) {}

  async getStudentDetail(
    studentId: string,
    ptId?: string,
    lite: boolean = false,
  ): Promise<PTStudentDetail> {
    const [
      ,
      student,
      bodyMetrics,
      earliestMetric,
      nutritionTargets,
      pkg,
      primarySchedule,
      beforePhoto,
      afterPhoto,
    ] = await Promise.all([
      ptId
        ? verifyPtOwnsStudent(this.prisma, ptId, studentId)
        : Promise.resolve(),
      this.prisma.user.findUnique({
        where: { id: studentId },
        select: {
          id: true,
          fullName: true,
          email: true,
          avatarUrl: true,
          phone: true,
          gender: true,
          height: true,
          goal: true,
          targetWeight: true,
        },
      }),
      this.prisma.bodyMetric.findMany({
        where: { userId: studentId },
        orderBy: { recordedAt: 'desc' },
        take: 10,
        select: {
          weight: true,
          height: true,
          bodyFat: true,
          muscleMass: true,
          recordedAt: true,
        },
      }),
      this.prisma.bodyMetric.findFirst({
        where: { userId: studentId },
        orderBy: { recordedAt: 'asc' },
        select: { weight: true },
      }),
      this.prisma.nutritionTarget.findMany({
        where: { studentId },
        orderBy: { effectiveDate: 'desc' },
        take: 5,
        select: {
          targetCalo: true,
          targetProtein: true,
          targetCarbs: true,
          targetFat: true,
          prescribedMealPlan: true,
        },
      }),
      this.prisma.memberPackage.findFirst({
        where: { userId: studentId, isActive: true },
        orderBy: { startDate: 'desc' },
        select: {
          totalSessions: true,
          remainingSessions: true,
        },
      }),
      this.prisma.workoutSchedule.findFirst({
        where: {
          studentId,
          OR: [{ exercises: { some: {} } }, { note: { startsWith: '[' } }],
        },
        orderBy: { scheduledDate: 'desc' },
        select: WORKOUT_DETAIL_SCHEDULE_SELECT,
      }),
      lite
        ? Promise.resolve(null)
        : this.prisma.progressPhoto.findFirst({
            where: {
              userId: studentId,
              OR: [{ tag: 'BEFORE' }, { tag: { startsWith: 'BEFORE|' } }],
            },
            orderBy: { takenAt: 'desc' },
            select: {
              photoUrl: true,
              tag: true,
            },
          }),
      lite
        ? Promise.resolve(null)
        : this.prisma.progressPhoto.findFirst({
            where: {
              userId: studentId,
              OR: [
                { tag: 'AFTER' },
                { tag: { startsWith: 'AFTER|' } },
                { tag: 'FRONT' },
              ],
            },
            orderBy: { takenAt: 'desc' },
            select: {
              photoUrl: true,
              tag: true,
            },
          }),
    ]);

    if (!student) {
      throw new NotFoundException(
        `Không tìm thấy học viên với ID ${studentId}`,
      );
    }

    let latestSchedule: ScheduleWithExercisesRow | undefined =
      primarySchedule ?? undefined;
    if (!latestSchedule) {
      const fallbackSchedule = await this.prisma.workoutSchedule.findFirst({
        where: { studentId },
        orderBy: { scheduledDate: 'desc' },
        select: {
          id: true,
          title: true,
          note: true,
          scheduledDate: true,
        },
      });
      if (fallbackSchedule) {
        latestSchedule = { ...fallbackSchedule, exercises: [] };
      }
    }

    const latestMetric = bodyMetrics?.[0];
    const latestTarget = nutritionTargets?.[0];
    const targetWithPrescribed = nutritionTargets?.find(
      (t) => t.prescribedMealPlan && t.prescribedMealPlan.trim() !== '',
    );
    const mealPlanJson =
      latestTarget?.prescribedMealPlan ||
      targetWithPrescribed?.prescribedMealPlan;

    const assignedExercises = this.extractAssignedExercises(latestSchedule);

    const initialWeight =
      earliestMetric?.weight ??
      student.targetWeight ??
      latestMetric?.weight ??
      0;

    let beforeWeight = initialWeight;
    let afterWeight = latestMetric?.weight ?? 0;

    if (beforePhoto?.tag && beforePhoto.tag.includes('|')) {
      const parsed = parseFloat(beforePhoto.tag.split('|')[1]);
      beforeWeight = !isNaN(parsed) ? parsed : initialWeight;
    }

    if (afterPhoto?.tag && afterPhoto.tag.includes('|')) {
      const parsed = parseFloat(afterPhoto.tag.split('|')[1]);
      afterWeight = !isNaN(parsed) ? parsed : afterWeight;
    }

    const currentWeight = latestMetric?.weight ?? student.targetWeight ?? 0;
    let targetWeight = student.targetWeight ?? undefined;
    if (targetWeight && currentWeight > 0) {
      const isGain =
        student.goal === 'GAIN_WEIGHT' ||
        student.goal === 'GAIN_MUSCLE' ||
        Boolean(initialWeight > 0 && targetWeight > initialWeight);
      const isLoss =
        student.goal === 'LOSE_WEIGHT' ||
        Boolean(initialWeight > 0 && targetWeight < initialWeight);

      if (isGain && currentWeight > targetWeight) {
        targetWeight = currentWeight;
      } else if (isLoss && currentWeight < targetWeight) {
        targetWeight = currentWeight;
      }
    }

    const currentMetricsSummary = {
      weightKg: latestMetric?.weight ?? student.targetWeight ?? 0,
      heightCm: student.height ?? 0,
      bodyFatPercent: latestMetric?.bodyFat ?? 0,
      muscleMassKg: latestMetric?.muscleMass ?? 0,
      updatedAt: latestMetric?.recordedAt
        ? formatBodyMetricDisplayDate(latestMetric.recordedAt)
        : 'Chưa có',
    };

    return {
      id: student.id,
      fullName: student.fullName,
      avatarUrl: student.avatarUrl || DEFAULT_AVATAR_URL,
      email: student.email,
      phone: student.phone || undefined,
      gender: student.gender || 'MALE',
      goal: student.goal || undefined,
      targetWeight,
      initialWeight,
      packageName: pkg ? 'Gói PT 1:1' : 'Gói Tiêu chuẩn',
      remainingSessions: pkg?.remainingSessions ?? 0,
      totalSessions: pkg?.totalSessions ?? 0,
      assignedExercises,
      inBody: { ...currentMetricsSummary },
      bodyMetrics: { ...currentMetricsSummary },
      bodyMetricsHistory: [...(bodyMetrics || [])]
        .sort(
          (a, b) =>
            new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime(),
        )
        .map((bm) => ({
          date: bm.recordedAt.toISOString(),
          displayDate: formatBodyMetricDisplayDate(bm.recordedAt),
          weightKg: bm.weight,
          bodyFatPercent: bm.bodyFat ?? 0,
          muscleMassKg: bm.muscleMass ?? 0,
        })),
      ...(lite
        ? {}
        : {
            beforeAfterPhotos: {
              beforeUrl: beforePhoto?.photoUrl || undefined,
              afterUrl: afterPhoto?.photoUrl || undefined,
              beforeWeight,
              afterWeight,
            },
          }),
      targetCalories: latestTarget?.targetCalo ?? 0,
      targetProtein: latestTarget?.targetProtein ?? 0,
      targetCarbs: latestTarget?.targetCarbs ?? 0,
      targetFat: latestTarget?.targetFat ?? 0,
      nutritionTarget: {
        targetCalories: latestTarget?.targetCalo ?? 0,
        proteinGrams: latestTarget?.targetProtein ?? 0,
        carbsGrams: latestTarget?.targetCarbs ?? 0,
        fatGrams: latestTarget?.targetFat ?? 0,
      },
      prescribedMealPlan: mealPlanJson
        ? (JSON.parse(mealPlanJson) as {
            breakfast?: string;
            lunch?: string;
            dinner?: string;
            snack?: string;
            note?: string;
          })
        : undefined,
      currentWorkoutTitle:
        latestSchedule?.title || 'Lịch Tập Tăng Cơ Cá Nhân Hóa',
    };
  }

  private extractAssignedExercises(
    latestSchedule?: ScheduleWithExercisesRow,
  ): AssignedExerciseItem[] {
    if (latestSchedule?.exercises && latestSchedule.exercises.length > 0) {
      return latestSchedule.exercises.map((se) => ({
        id: se.id,
        exerciseId: se.exerciseLibraryId,
        name: se.exercise?.name || 'Bài tập',
        category: se.exercise?.category || 'FULL_BODY',
        sets: se.sets,
        reps: se.reps,
        weightInKg: se.weight || 0,
        dayOfWeek: 'Thứ 2 - 4 - 6',
        imageUrl:
          se.exercise?.setupImageUrl || se.exercise?.startImageUrl || undefined,
        setupImageUrl: se.exercise?.setupImageUrl || undefined,
        startImageUrl: se.exercise?.startImageUrl || undefined,
      }));
    }

    if (latestSchedule?.note) {
      try {
        const parsed: unknown = JSON.parse(latestSchedule.note);
        if (Array.isArray(parsed)) {
          return parsed
            .filter(
              (entry): entry is Record<string, unknown> =>
                Boolean(entry) && typeof entry === 'object',
            )
            .map((item) => ({
              id: typeof item.id === 'string' ? item.id : `ae-${Date.now()}`,
              exerciseId:
                typeof item.exerciseId === 'string'
                  ? item.exerciseId
                  : undefined,
              name: typeof item.name === 'string' ? item.name : 'Bài tập',
              category:
                typeof item.category === 'string' ? item.category : 'FULL_BODY',
              sets: Number(item.sets) || 3,
              reps: Number(item.reps) || 12,
              weightInKg: Number(item.weightInKg) || 0,
              dayOfWeek:
                typeof item.dayOfWeek === 'string'
                  ? item.dayOfWeek
                  : 'Thứ 2 - 4 - 6',
              imageUrl:
                typeof item.imageUrl === 'string'
                  ? item.imageUrl
                  : typeof item.setupImageUrl === 'string'
                    ? item.setupImageUrl
                    : undefined,
              setupImageUrl:
                typeof item.setupImageUrl === 'string'
                  ? item.setupImageUrl
                  : undefined,
              startImageUrl:
                typeof item.startImageUrl === 'string'
                  ? item.startImageUrl
                  : undefined,
            }));
        }
      } catch {
        // regular note
      }
    }

    return [];
  }

  async getStudentPhotos(studentId: string, ptId?: string) {
    if (ptId) {
      await verifyPtOwnsStudent(this.prisma, ptId, studentId);
    }

    const [photos, earliestMetric, latestMetric] = await Promise.all([
      this.prisma.progressPhoto.findMany({
        where: { userId: studentId },
        orderBy: { takenAt: 'desc' },
        select: {
          id: true,
          userId: true,
          photoUrl: true,
          tag: true,
          takenAt: true,
        },
      }),
      this.prisma.bodyMetric.findFirst({
        where: { userId: studentId },
        orderBy: { recordedAt: 'asc' },
        select: { weight: true },
      }),
      this.prisma.bodyMetric.findFirst({
        where: { userId: studentId },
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
  }

  async addStudentPhoto(
    studentId: string,
    dto: CreateProgressPhotoDto,
    ptId?: string,
  ) {
    if (ptId) {
      await verifyPtOwnsStudent(this.prisma, ptId, studentId);
    }

    const takenAt = dto.takenAt ? new Date(dto.takenAt) : new Date();
    const tagToSave =
      dto.weightAtTime && dto.weightAtTime > 0
        ? `${dto.tag || 'AFTER'}|${dto.weightAtTime}`
        : dto.tag || 'AFTER';

    const [, created] = await Promise.all([
      dto.weightAtTime && dto.weightAtTime > 0
        ? upsertRecentBodyMetric(this.prisma, studentId, {
            weight: dto.weightAtTime,
            recordedAt: takenAt,
          })
        : Promise.resolve(null),
      this.prisma.progressPhoto.create({
        data: {
          userId: studentId,
          photoUrl: dto.photoUrl,
          tag: tagToSave,
          takenAt,
        },
      }),
    ]);

    return {
      ...created,
      tag: dto.tag || 'AFTER',
      weightAtTime: dto.weightAtTime || null,
    };
  }

  async deleteStudentPhoto(studentId: string, photoId: string, ptId?: string) {
    if (ptId) {
      await verifyPtOwnsStudent(this.prisma, ptId, studentId);
    }
    const photo = await this.prisma.progressPhoto.findUnique({
      where: { id: photoId },
      select: { id: true, userId: true },
    });
    if (!photo || photo.userId !== studentId) {
      throw new NotFoundException('Không tìm thấy ảnh tiến trình của học viên');
    }
    return this.prisma.progressPhoto.delete({
      where: { id: photoId },
    });
  }

  async updateInBody(dto: UpdateInBodyDto, ptId?: string) {
    if (ptId) {
      await verifyPtOwnsStudent(this.prisma, ptId, dto.studentId);
    }

    if (dto.studentId) {
      const shouldCheckTargetWeight = Boolean(dto.weightKg && dto.weightKg > 0);
      const [, student] = await Promise.all([
        upsertRecentBodyMetric(this.prisma, dto.studentId, {
          weight: dto.weightKg,
          height: dto.heightCm,
          bodyFat: dto.bodyFatPercent,
          muscleMass: dto.muscleMassKg,
        }),
        shouldCheckTargetWeight
          ? this.prisma.user.findUnique({
              where: { id: dto.studentId },
              select: { targetWeight: true, goal: true },
            })
          : Promise.resolve(null),
      ]);

      let nextTargetWeight: number | undefined;
      if (shouldCheckTargetWeight && student?.targetWeight) {
        const isGain =
          student.goal === 'GAIN_WEIGHT' || student.goal === 'GAIN_MUSCLE';
        const isLoss = student.goal === 'LOSE_WEIGHT';

        if (
          (isGain && dto.weightKg > student.targetWeight) ||
          (isLoss && dto.weightKg < student.targetWeight) ||
          (!student.goal && dto.weightKg > student.targetWeight)
        ) {
          nextTargetWeight = dto.weightKg;
        }
      }

      if (dto.heightCm || nextTargetWeight !== undefined) {
        await this.prisma.user.update({
          where: { id: dto.studentId },
          data: {
            ...(dto.heightCm ? { height: dto.heightCm } : {}),
            ...(nextTargetWeight !== undefined
              ? { targetWeight: nextTargetWeight }
              : {}),
          },
        });
      }
    }

    return {
      success: true,
      studentId: dto.studentId,
      inBody: dto,
      message: 'Đã cập nhật chỉ số InBody học viên thành công!',
    };
  }
}
