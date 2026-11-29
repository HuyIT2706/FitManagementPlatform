import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type {
  ExerciseDetailResponse,
  ExerciseItem,
  ExercisePaginatedResponse,
  MealPlanAssigned,
} from '@repo/types';

const EXERCISE_CACHE_TTL_MS = 60_000;
const EXERCISE_CACHE_MAX_ENTRIES = 200;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const WORKOUT_SCHEDULE_SELECT = {
  title: true,
  note: true,
  exercises: {
    select: {
      id: true,
      exerciseLibraryId: true,
      sets: true,
      reps: true,
      weight: true,
      exercise: {
        select: {
          name: true,
          category: true,
          force: true,
          level: true,
          mechanic: true,
          equipment: true,
          primaryMuscles: true,
          secondaryMuscles: true,
          instructions: true,
          setupImageUrl: true,
          startImageUrl: true,
        },
      },
    },
  },
} as const;

@Injectable()
export class WorkoutService {
  private readonly logger = new Logger(WorkoutService.name);
  private readonly exerciseListCache = new Map<
    string,
    CacheEntry<ExercisePaginatedResponse>
  >();
  private readonly exerciseDetailCache = new Map<
    string,
    CacheEntry<ExerciseDetailResponse>
  >();

  constructor(private readonly prisma: PrismaService) {}

  /** Clears exercise library caches after admin catalog mutations. */
  invalidateExerciseCache(): void {
    this.exerciseListCache.clear();
    this.exerciseDetailCache.clear();
  }

  private getCached<T>(
    cache: Map<string, CacheEntry<T>>,
    key: string,
  ): T | null {
    const entry = cache.get(key);
    if (!entry) return null;
    if (Date.now() >= entry.expiresAt) {
      cache.delete(key);
      return null;
    }
    return entry.value;
  }

  private setCached<T>(
    cache: Map<string, CacheEntry<T>>,
    key: string,
    value: T,
  ): void {
    if (cache.size >= EXERCISE_CACHE_MAX_ENTRIES) {
      const now = Date.now();
      for (const [k, entry] of cache) {
        if (now >= entry.expiresAt) {
          cache.delete(k);
        }
      }
      if (cache.size >= EXERCISE_CACHE_MAX_ENTRIES) {
        const oldest = cache.keys().next();
        if (!oldest.done) {
          cache.delete(oldest.value);
        }
      }
    }
    cache.set(key, {
      value,
      expiresAt: Date.now() + EXERCISE_CACHE_TTL_MS,
    });
  }

  private normalizeExerciseRow(
    row: Record<string, unknown>,
  ): Record<string, unknown> {
    const parseArray = (val: unknown): string[] => {
      if (Array.isArray(val)) {
        return val.map((item) =>
          typeof item === 'string' ? item : String(item),
        );
      }
      if (typeof val === 'string') {
        try {
          const parsed: unknown = JSON.parse(val);
          return Array.isArray(parsed)
            ? parsed.map((item) =>
                typeof item === 'string' ? item : String(item),
              )
            : [val];
        } catch {
          return val ? [val] : [];
        }
      }
      return [];
    };

    const toStrOrNull = (val: unknown): string | null => {
      if (val === null || val === undefined) return null;
      if (typeof val === 'string') return val;
      if (typeof val === 'number' || typeof val === 'boolean')
        return String(val);
      return null;
    };

    const toStr = (val: unknown): string => {
      if (val === null || val === undefined) return '';
      if (typeof val === 'string') return val;
      if (typeof val === 'number' || typeof val === 'boolean')
        return String(val);
      return '';
    };

    return {
      id: toStr(row.id),
      name: toStr(row.name),
      category: toStrOrNull(row.category),
      force: toStrOrNull(row.force),
      level: toStrOrNull(row.level),
      mechanic: toStrOrNull(row.mechanic),
      equipment: toStrOrNull(row.equipment),
      primaryMuscles: parseArray(
        row.primaryMuscles ?? row.primary_muscles ?? row.primarymuscles,
      ),
      secondaryMuscles: parseArray(
        row.secondaryMuscles ?? row.secondary_muscles ?? row.secondarymuscles,
      ),
      instructions: parseArray(row.instructions ?? row.instruction),
      setupImageUrl: toStrOrNull(
        row.setupImageUrl ?? row.setup_image_url ?? row.setupimageurl,
      ),
      startImageUrl: toStrOrNull(
        row.startImageUrl ?? row.start_image_url ?? row.startimageurl,
      ),
    };
  }

  async getExercises(
    category?: string,
    muscle?: string,
    search?: string,
    page = 1,
    limit = 10,
  ): Promise<ExercisePaginatedResponse> {
    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.max(1, Number(limit) || 10);
    const trimmedSearch = search?.trim() ?? '';
    const cacheKey = `${category ?? ''}|${muscle ?? ''}|${trimmedSearch.toLowerCase()}|${pageNum}|${limitNum}`;

    const cached = this.getCached(this.exerciseListCache, cacheKey);
    if (cached) {
      return cached;
    }

    // 1. Try standard Prisma query first (when columns match schema)
    try {
      const where: Prisma.ExerciseLibraryWhereInput = {};
      if (category && category !== 'ALL') {
        where.category = {
          contains: category,
          mode: 'insensitive',
        };
      }

      if (muscle && muscle !== 'ALL') {
        const lower = muscle.toLowerCase().trim();
        let matchedMuscles: string[] = [muscle];

        if (lower.includes('lưng') || lower.includes('xô')) {
          matchedMuscles = [
            'cơ lưng giữa',
            'cơ lưng dưới',
            'cơ xô',
            'cơ cầu vai',
            'cơ lưng',
          ];
        } else if (lower.includes('đùi') || lower.includes('mông')) {
          matchedMuscles = [
            'cơ đùi trước',
            'cơ đùi sau',
            'cơ mông',
            'cơ khép (đùi trong)',
            'bắp chân',
            'cơ đùi',
          ];
        } else if (lower.includes('tay')) {
          matchedMuscles = ['cơ tay trước', 'cơ tay sau', 'cẳng tay', 'cơ tay'];
        } else if (lower.includes('ngực')) {
          matchedMuscles = ['cơ ngực'];
        } else if (lower.includes('vai')) {
          matchedMuscles = ['cơ vai', 'cơ cầu vai'];
        } else if (lower.includes('bụng') || lower.includes('core')) {
          matchedMuscles = ['cơ bụng'];
        }

        where.primaryMuscles = {
          hasSome: matchedMuscles,
        };
      }

      if (trimmedSearch !== '') {
        where.name = {
          contains: trimmedSearch,
          mode: 'insensitive',
        };
      }

      const [total, exercises] = await Promise.all([
        this.prisma.exerciseLibrary.count({ where }),
        this.prisma.exerciseLibrary.findMany({
          where,
          skip: (pageNum - 1) * limitNum,
          take: limitNum,
          orderBy: { name: 'asc' },
        }),
      ]);

      const totalPages = Math.ceil(total / limitNum) || 1;
      const result: ExercisePaginatedResponse = {
        data: exercises,
        total,
        page: pageNum,
        limit: limitNum,
        totalPages,
      };
      this.setCached(this.exerciseListCache, cacheKey, result);
      return result;
    } catch (err) {
      this.logger.error('Exercise library query failed:', err);
      return {
        data: [],
        total: 0,
        page: pageNum,
        limit: limitNum,
        totalPages: 1,
      };
    }
  }

  async getExerciseById(idOrName: string): Promise<ExerciseDetailResponse> {
    const clean = decodeURIComponent(idOrName || '').trim();
    if (!clean) {
      throw new NotFoundException('Không tìm thấy bài tập');
    }

    const cached = this.getCached(this.exerciseDetailCache, clean);
    if (cached) {
      return cached;
    }

    let exercise: ExerciseItem | null =
      await this.prisma.exerciseLibrary.findUnique({
        where: { id: clean },
      });

    if (!exercise) {
      const [scheduled, byName] = await Promise.all([
        this.prisma.scheduleExercise.findUnique({
          where: { id: clean },
          select: { exercise: true },
        }),
        this.prisma.exerciseLibrary.findFirst({
          where: {
            name: {
              equals: clean,
              mode: 'insensitive',
            },
          },
        }),
      ]);
      exercise = scheduled?.exercise ?? byName ?? null;
    }

    if (!exercise) {
      throw new NotFoundException('Không tìm thấy bài tập trong thư viện');
    }

    const primaryMuscles = exercise.primaryMuscles || [];
    let similarExercises: ExerciseItem[] = [];

    if (primaryMuscles.length > 0) {
      similarExercises = await this.prisma.exerciseLibrary.findMany({
        where: {
          id: { not: exercise.id },
          primaryMuscles: { hasSome: primaryMuscles },
        },
        take: 12,
        orderBy: { name: 'asc' },
      });

      // Rank exercises sharing category or force slightly higher while keeping deterministic order
      similarExercises.sort((a, b) => {
        const scoreA =
          (a.category === exercise.category ? 2 : 0) +
          (a.mechanic === exercise.mechanic ? 1 : 0);
        const scoreB =
          (b.category === exercise.category ? 2 : 0) +
          (b.mechanic === exercise.mechanic ? 1 : 0);
        return scoreB - scoreA;
      });
      similarExercises = similarExercises.slice(0, 8);
    } else if (exercise.category) {
      similarExercises = await this.prisma.exerciseLibrary.findMany({
        where: {
          id: { not: exercise.id },
          category: exercise.category,
        },
        take: 8,
        orderBy: { name: 'asc' },
      });
    }

    const detail: ExerciseDetailResponse = {
      exercise,
      similarExercises,
    };
    this.setCached(this.exerciseDetailCache, clean, detail);
    return detail;
  }

  async getAssignedMealPlan(
    userId: string,
    lite = false,
  ): Promise<MealPlanAssigned | null> {
    const [user, studentProfiles, nutritionTargets] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        select: {
          tdee: true,
        },
      }),
      this.prisma.studentProfile.findMany({
        where: { studentId: userId },
        orderBy: { assignedAt: 'desc' },
        take: 5,
        select: {
          status: true,
          trainer: {
            select: {
              fullName: true,
              avatarUrl: !lite,
            },
          },
        },
      }),
      this.prisma.nutritionTarget.findMany({
        where: { studentId: userId },
        orderBy: { effectiveDate: 'desc' },
        take: 5,
        select: {
          targetCalo: true,
          prescribedMealPlan: true,
        },
      }),
    ]);

    const preferredProfile =
      studentProfiles.find((sp) => sp.status === 'APPROVED') ||
      studentProfiles.find((sp) => sp.status === 'PENDING') ||
      studentProfiles[0];
    const trainer = preferredProfile?.trainer;
    const latestTarget = nutritionTargets?.[0];
    const targetWithPrescribed = nutritionTargets?.find(
      (t) => t.prescribedMealPlan && t.prescribedMealPlan.trim() !== '',
    );

    const mealPlanJson =
      latestTarget?.prescribedMealPlan ||
      targetWithPrescribed?.prescribedMealPlan;

    if (!mealPlanJson) {
      return null;
    }

    let prescribed: {
      breakfast?: string;
      lunch?: string;
      dinner?: string;
      snack?: string;
      note?: string;
    } | null = null;

    try {
      prescribed = JSON.parse(mealPlanJson) as {
        breakfast?: string;
        lunch?: string;
        dinner?: string;
        snack?: string;
        note?: string;
      };
    } catch {
      return null;
    }

    if (!prescribed) {
      return null;
    }

    const coachName = trainer
      ? `Coach ${trainer.fullName}`
      : 'Hệ Thống NutriCore';
    const coachAvatar = lite ? undefined : trainer?.avatarUrl || undefined;

    // Use DB target calories or fallback to user TDEE/default
    const targetKcal = Math.round(
      latestTarget?.targetCalo || user?.tdee || 2000,
    );

    // Calculate calories per meal based on targets
    const breakfastKcal = Math.round(targetKcal * 0.25);
    const lunchKcal = Math.round(targetKcal * 0.35);
    const dinnerKcal = Math.round(targetKcal * 0.3);
    const snackKcal = Math.round(targetKcal * 0.1);

    const extractKcal = (text: string, defaultKcal: number): number => {
      if (!text) return defaultKcal;
      const matches = [...text.matchAll(/(\d+(?:\.\d+)?)\s*kcal/gi)];
      if (matches.length > 0) {
        const sum = matches.reduce(
          (acc, m) => acc + Math.round(Number(m[1])),
          0,
        );
        if (sum > 0) return sum;
      }
      return defaultKcal;
    };

    const meals: Array<{
      name: string;
      kcal: number;
      description: string;
      icon: string;
    }> = [];

    if (prescribed.breakfast && prescribed.breakfast.trim() !== '') {
      meals.push({
        name: 'Bữa Sáng',
        kcal: extractKcal(prescribed.breakfast, breakfastKcal),
        description: prescribed.breakfast.trim(),
        icon: 'wb_twilight',
      });
    }

    if (prescribed.lunch && prescribed.lunch.trim() !== '') {
      meals.push({
        name: 'Bữa Trưa',
        kcal: extractKcal(prescribed.lunch, lunchKcal),
        description: prescribed.lunch.trim(),
        icon: 'wb_sunny',
      });
    }

    if (prescribed.dinner && prescribed.dinner.trim() !== '') {
      meals.push({
        name: 'Bữa Tối',
        kcal: extractKcal(prescribed.dinner, dinnerKcal),
        description: prescribed.dinner.trim(),
        icon: 'nights_stay',
      });
    }

    if (prescribed.snack && prescribed.snack.trim() !== '') {
      meals.push({
        name: 'Bữa Phụ',
        kcal: extractKcal(prescribed.snack, snackKcal),
        description: prescribed.snack.trim(),
        icon: 'local_cafe',
      });
    }

    if (meals.length === 0) {
      return null;
    }

    const defaultAdvice = ``;
    const totalPrescribedKcal = meals.reduce((acc, m) => acc + m.kcal, 0);

    return {
      coachName,
      coachAvatar,
      coachAdvice:
        prescribed.note && prescribed.note.trim() !== ''
          ? prescribed.note.trim()
          : defaultAdvice,
      meals,
      totalKcal: totalPrescribedKcal,
      targetKcal,
    };
  }

  async getAssignedWorkoutPlan(userId: string, lite = false) {
    const [user, studentProfiles, scheduleCandidates] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          email: true,
          fullName: true,
        },
      }),
      this.prisma.studentProfile.findMany({
        where: { studentId: userId },
        orderBy: { assignedAt: 'desc' },
        take: 5,
        select: {
          status: true,
          trainer: {
            select: {
              fullName: true,
              avatarUrl: !lite,
            },
          },
        },
      }),
      this.prisma.workoutSchedule.findMany({
        where: { studentId: userId },
        orderBy: { scheduledDate: 'desc' },
        take: 5,
        select: {
          id: true,
          note: true,
          _count: {
            select: {
              exercises: true,
            },
          },
        },
      }),
    ]);

    const preferredProfile =
      studentProfiles.find((sp) => sp.status === 'APPROVED') ||
      studentProfiles.find((sp) => sp.status === 'PENDING') ||
      studentProfiles[0];
    let trainer: { fullName: string; avatarUrl?: string | null } | undefined =
      preferredProfile?.trainer;

    const chosenCandidate =
      scheduleCandidates.find(
        (s) =>
          (s._count?.exercises ?? 0) > 0 || (s.note && s.note.startsWith('[')),
      ) ?? scheduleCandidates[0];

    type SelectedWorkoutSchedule = Prisma.WorkoutScheduleGetPayload<{
      select: typeof WORKOUT_SCHEDULE_SELECT;
    }>;

    let targetSchedule: SelectedWorkoutSchedule | null | undefined =
      chosenCandidate
        ? await this.prisma.workoutSchedule.findUnique({
            where: { id: chosenCandidate.id },
            select: WORKOUT_SCHEDULE_SELECT,
          })
        : null;

    if (!targetSchedule && user) {
      targetSchedule = await this.prisma.workoutSchedule.findFirst({
        where: {
          OR: [
            { studentId: userId },
            { student: { email: { equals: user.email, mode: 'insensitive' } } },
            {
              student: {
                fullName: { contains: user.fullName, mode: 'insensitive' },
              },
            },
          ],
        },
        orderBy: { scheduledDate: 'desc' },
        select: WORKOUT_SCHEDULE_SELECT,
      });
    }

    if (!targetSchedule) {
      return null;
    }

    if (!trainer) {
      const activePt = await this.prisma.user.findFirst({
        where: { role: 'PT' },
        select: {
          id: true,
          fullName: true,
          avatarUrl: !lite,
        },
      });
      if (activePt) {
        trainer = activePt;
        if (user) {
          try {
            await this.prisma.studentProfile.upsert({
              where: {
                trainerId_studentId: {
                  trainerId: activePt.id,
                  studentId: user.id,
                },
              },
              create: {
                trainerId: activePt.id,
                studentId: user.id,
                status: 'APPROVED',
              },
              update: {
                status: 'APPROVED',
              },
            });
          } catch {
            // Safe fallback
          }
        }
      }
    }

    const coachName = trainer
      ? `Coach ${trainer.fullName}`
      : 'Hệ Thống NutriCore';
    const coachAvatar = lite ? undefined : trainer?.avatarUrl || undefined;

    let exercises: Array<{
      id: string;
      exerciseLibraryId?: string;
      name: string;
      category?: string;
      force?: string | null;
      level?: string | null;
      mechanic?: string | null;
      equipment?: string | null;
      primaryMuscles?: string[];
      secondaryMuscles?: string[];
      sets: number;
      reps: number;
      weightInKg: number;
      instructions?: string[];
      setupImageUrl?: string;
      startImageUrl?: string;
      dayOfWeek?: string;
    }> = [];

    if (targetSchedule.exercises && targetSchedule.exercises.length > 0) {
      exercises = targetSchedule.exercises.map((se) => {
        const ex = se.exercise as {
          name?: string;
          category?: string;
          force?: string;
          level?: string;
          mechanic?: string;
          equipment?: string;
          primaryMuscles?: string[];
          secondaryMuscles?: string[];
          instructions?: string[];
          setupImageUrl?: string;
          startImageUrl?: string;
        } | null;

        const defaultExImg =
          'https://images.unsplash.com/photo-1517838277536-f5f99be501cd?auto=format&fit=crop&w=800&q=80';
        const setupImg =
          (ex?.setupImageUrl && ex.setupImageUrl.trim() !== ''
            ? ex.setupImageUrl
            : undefined) ||
          (ex?.startImageUrl && ex.startImageUrl.trim() !== ''
            ? ex.startImageUrl
            : undefined) ||
          defaultExImg;

        return {
          id: se.id,
          exerciseLibraryId: se.exerciseLibraryId,
          name: ex?.name || 'Bài tập 1:1',
          category: ex?.category || 'FULL_BODY',
          force: ex?.force,
          level: ex?.level,
          mechanic: ex?.mechanic,
          equipment: ex?.equipment,
          primaryMuscles: ex?.primaryMuscles || [],
          secondaryMuscles: ex?.secondaryMuscles || [],
          sets: se.sets,
          reps: se.reps,
          weightInKg: se.weight || 0,
          instructions: ex?.instructions || [],
          setupImageUrl: setupImg,
          startImageUrl: ex?.startImageUrl || setupImg,
          dayOfWeek: 'Thứ 2 - 4 - 6',
        };
      });
    } else if (targetSchedule.note) {
      try {
        const parsed: unknown = JSON.parse(targetSchedule.note);
        if (Array.isArray(parsed)) {
          exercises = parsed.map((item: Record<string, unknown>) => {
            const rawSetup =
              typeof item.setupImageUrl === 'string' &&
              item.setupImageUrl.trim() !== ''
                ? item.setupImageUrl.trim()
                : typeof item.imageUrl === 'string' &&
                    item.imageUrl.trim() !== ''
                  ? item.imageUrl.trim()
                  : undefined;
            const rawStart =
              typeof item.startImageUrl === 'string' &&
              item.startImageUrl.trim() !== ''
                ? item.startImageUrl.trim()
                : undefined;
            const fallbackImg =
              rawSetup ||
              rawStart ||
              'https://images.unsplash.com/photo-1517838277536-f5f99be501cd?auto=format&fit=crop&w=800&q=80';

            return {
              id: typeof item.id === 'string' ? item.id : `ex-${Date.now()}`,
              name: typeof item.name === 'string' ? item.name : 'Bài tập 1:1',
              category:
                typeof item.category === 'string' ? item.category : 'FULL_BODY',
              sets: Number(item.sets) || 3,
              reps: Number(item.reps) || 12,
              weightInKg: Number(item.weightInKg) || 0,
              instructions: [],
              setupImageUrl: fallbackImg,
              startImageUrl: rawStart || fallbackImg,
              dayOfWeek:
                typeof item.dayOfWeek === 'string' ? item.dayOfWeek : undefined,
            };
          });
        }
      } catch {
        // note is regular string
      }
    }

    if (exercises.length === 0) {
      return null;
    }

    return {
      coachName,
      coachAvatar,
      scheduleTitle: targetSchedule.title || 'Lịch Tập 1:1 Cá Nhân Hóa',
      note:
        targetSchedule.note && !targetSchedule.note.startsWith('[')
          ? targetSchedule.note
          : '',
      exercisesCount: exercises.length,
      exercises,
    };
  }
}
