import { Injectable, Logger } from '@nestjs/common';
import type { AssignNutritionDto, AssignWorkoutDto } from '@repo/types';
import { PrismaService } from '../../../prisma/prisma.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { verifyPtOwnsStudent } from '../utils/pt.helper';

interface WorkoutExerciseInput {
  exerciseId?: string;
  name?: string;
  setupImageUrl?: string;
  imageUrl?: string;
  sets?: number;
  reps?: number;
  weightInKg?: number;
}

@Injectable()
export class PtAssignmentService {
  private readonly logger = new Logger(PtAssignmentService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async assignWorkoutToStudent(dto: AssignWorkoutDto, ptId?: string) {
    if (dto.studentId) {
      if (ptId) {
        await verifyPtOwnsStudent(this.prisma, ptId, dto.studentId);
      }

      const exercises = Array.isArray(dto.exercises)
        ? (dto.exercises as WorkoutExerciseInput[])
        : [];
      const exerciseIds = Array.from(
        new Set(
          exercises
            .map((e) => e.exerciseId)
            .filter((id): id is string => Boolean(id)),
        ),
      );
      const exerciseNames = Array.from(
        new Set(
          exercises
            .map((e) => e.name)
            .filter((name): name is string => Boolean(name)),
        ),
      );

      const orConditions: Array<
        { id: { in: string[] } } | { name: { in: string[] } }
      > = [];
      if (exerciseIds.length > 0)
        orConditions.push({ id: { in: exerciseIds } });
      if (exerciseNames.length > 0)
        orConditions.push({ name: { in: exerciseNames } });

      const [schedule, existingLibs] = await Promise.all([
        this.prisma.workoutSchedule.create({
          data: {
            studentId: dto.studentId,
            title: dto.title ? String(dto.title) : 'Giáo Án Tập Luyện 1:1',
            scheduledDate: dto.scheduledDate
              ? new Date(dto.scheduledDate)
              : new Date(),
            note:
              exercises.length > 0
                ? JSON.stringify(dto.exercises)
                : dto.note
                  ? String(dto.note)
                  : 'Tập đúng phom dáng và đảm bảo đủ số reps.',
          },
          select: { id: true },
        }),
        orConditions.length > 0
          ? this.prisma.exerciseLibrary.findMany({
              where: { OR: orConditions },
              select: { id: true, name: true },
            })
          : Promise.resolve([]),
      ]);

      if (exercises.length > 0) {
        const byId = new Map<string, string>();
        const byName = new Map<string, string>();
        for (const lib of existingLibs) {
          byId.set(lib.id, lib.id);
          byName.set(lib.name, lib.id);
        }

        const newLibsToCreate: Array<{
          id: string;
          name: string;
          category: string;
          setupImageUrl?: string;
          startImageUrl?: string;
        }> = [];
        const scheduleExercisesToCreate: Array<{
          workoutScheduleId: string;
          exerciseLibraryId: string;
          sets: number;
          reps: number;
          weight: number;
        }> = [];

        for (const item of exercises) {
          let matchedLibId =
            (item.exerciseId ? byId.get(item.exerciseId) : undefined) ||
            (item.name ? byName.get(item.name) : undefined);

          if (!matchedLibId && item.name) {
            const img = item.setupImageUrl || item.imageUrl || undefined;
            const exId =
              item.exerciseId ||
              `ex-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
            newLibsToCreate.push({
              id: exId,
              name: item.name,
              category: 'FULL_BODY',
              setupImageUrl: img,
              startImageUrl: img,
            });
            byId.set(exId, exId);
            byName.set(item.name, exId);
            matchedLibId = exId;
          }

          if (matchedLibId) {
            scheduleExercisesToCreate.push({
              workoutScheduleId: schedule.id,
              exerciseLibraryId: matchedLibId,
              sets: Number(item.sets) || 3,
              reps: Number(item.reps) || 12,
              weight: Number(item.weightInKg) || 0,
            });
          }
        }

        if (newLibsToCreate.length > 0) {
          await this.prisma.exerciseLibrary.createMany({
            data: newLibsToCreate,
            skipDuplicates: true,
          });
        }

        if (scheduleExercisesToCreate.length > 0) {
          await this.prisma.scheduleExercise.createMany({
            data: scheduleExercisesToCreate,
          });
        }
      }

      try {
        await this.notificationsService.sendNotification({
          userId: dto.studentId,
          title: 'Kế Hoạch Tập Luyện Mới',
          message: `HLV vừa giao giáo án tập luyện mới: ${dto.title || 'Lịch tập 1:1'}`,
          type: 'WORKOUT_ASSIGNED',
          linkUrl: '/training',
        });
      } catch (err) {
        this.logger.error('Failed to notify student of workout plan:', err);
      }
    }

    return {
      success: true,
      studentId: dto.studentId,
      workoutPlanTitle: dto.title ? String(dto.title) : undefined,
      message: 'Đã giao bài tập 1:1 thành công!',
    };
  }

  async assignNutritionToStudent(dto: AssignNutritionDto, ptId?: string) {
    if (dto.studentId) {
      if (ptId) {
        await verifyPtOwnsStudent(this.prisma, ptId, dto.studentId);
      }
      const targetCalories = Number(dto.targetCalories ?? 2200);
      const targetProtein = Number(
        dto.targetProtein ??
          dto.proteinGrams ??
          Math.round((targetCalories * 0.3) / 4),
      );
      const targetCarbs = Number(
        dto.targetCarbs ??
          dto.carbsGrams ??
          Math.round((targetCalories * 0.4) / 4),
      );
      const targetFat = Number(
        dto.targetFat ?? dto.fatGrams ?? Math.round((targetCalories * 0.3) / 9),
      );

      const prescribedMealPlan = dto.prescribedMealPlan
        ? JSON.stringify(dto.prescribedMealPlan)
        : undefined;

      await this.prisma.nutritionTarget.create({
        data: {
          studentId: dto.studentId,
          targetCalo: targetCalories,
          targetProtein,
          targetCarbs,
          targetFat,
          prescribedMealPlan,
        },
      });

      try {
        await this.notificationsService.sendNotification({
          userId: dto.studentId,
          title: 'Thực Đơn & Dinh Dưỡng Mới',
          message: `HLV vừa cập nhật mục tiêu dinh dưỡng (${targetCalories} kcal) & thực đơn mới cho bạn.`,
          type: 'NUTRITION_ASSIGNED',
          linkUrl: '/nutrition',
        });
      } catch (err) {
        this.logger.error('Failed to notify student of nutrition plan:', err);
      }
    }

    return {
      success: true,
      studentId: dto.studentId,
      targetCalories: dto.targetCalories,
      prescribedMealPlan: dto.prescribedMealPlan,
      message:
        'Đã lưu mục tiêu dinh dưỡng & thực đơn 4 bữa vào CSDL thành công!',
    };
  }

  async getStudentMeals(studentId: string, ptId?: string) {
    if (ptId) {
      await verifyPtOwnsStudent(this.prisma, ptId, studentId);
    }
    return this.prisma.mealLog.findMany({
      where: { userId: studentId },
      orderBy: { logDate: 'desc' },
      select: {
        id: true,
        mealName: true,
        logDate: true,
        totalCalories: true,
        totalProtein: true,
        totalCarbs: true,
        totalFat: true,
        items: {
          select: {
            id: true,
            foodName: true,
            weightInGram: true,
            calories: true,
            protein: true,
            carbs: true,
            fat: true,
          },
        },
        reviews: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            comment: true,
            createdAt: true,
            pt: {
              select: {
                fullName: true,
                avatarUrl: true,
              },
            },
          },
        },
      },
    });
  }

  async approveMeal(mealId: string, ptUserId: string, note?: string) {
    const comment = note || 'PT đã duyệt bữa ăn - Đạt chuẩn dinh dưỡng!';
    const [, meal] = await Promise.all([
      this.prisma.mealReview.create({
        data: {
          mealLogId: mealId,
          ptId: ptUserId,
          comment,
        },
      }),
      this.prisma.mealLog
        .findUnique({
          where: { id: mealId },
          select: { userId: true },
        })
        .catch(() => null),
    ]);

    try {
      if (meal?.userId) {
        await this.notificationsService.sendNotification({
          userId: meal.userId,
          title: '🍽️ Bữa Ăn Đã Được HLV Đánh Giá',
          message:
            note || 'HLV đã duyệt bữa ăn của bạn - Đạt chuẩn dinh dưỡng!',
          type: 'MEAL_REVIEW',
          linkUrl: '/nutrition',
        });
      }
    } catch (err) {
      this.logger.error('Failed to notify student of meal review:', err);
    }

    return {
      success: true,
      mealId,
      status: 'APPROVED',
      note: comment,
      message: 'Đã phê duyệt bữa ăn của học viên thành công!',
    };
  }
}
