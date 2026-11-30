import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  sqlCacheableAvatarUrl,
  toCacheableAvatarUrl,
} from '../../common/utils/media-url.util';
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

interface AssignedMealPlanRawRow {
  tdee: number | null;
  trainer: {
    id?: string;
    fullName: string;
    avatarUrl: string | null;
  } | null;
  nutritionTargets: Array<{
    targetCalo: number;
    prescribedMealPlan: string | null;
  }> | null;
}

interface AssignedWorkoutMetaRawRow {
  id: string;
  email: string;
  fullName: string;
  trainer: {
    id?: string;
    fullName: string;
    avatarUrl: string | null;
  } | null;
  chosenScheduleId: string | null;
}

interface ExerciseListRawRow {
  total: number | bigint;
  rows: ExerciseItem[] | null;
}

interface ExerciseDetailRawRow {
  exercise: ExerciseItem | null;
  similarExercises: ExerciseItem[] | null;
}

function escapeSqlLikePattern(value: string): string {
  return value.replace(/[!%_]/g, '!$&');
}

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

    const skip = (pageNum - 1) * limitNum;

    // 1. Prefer single-RTT CTE query on PostgreSQL
    try {
      let matchedMuscles: string[] | null = null;
      if (muscle && muscle !== 'ALL') {
        const lower = muscle.toLowerCase().trim();
        matchedMuscles = [muscle];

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
      }

      if (typeof this.prisma.$queryRaw === 'function') {
        try {
          const conditions: Prisma.Sql[] = [];
          if (category && category !== 'ALL') {
            conditions.push(
              Prisma.sql`"category" ILIKE ${`%${escapeSqlLikePattern(category)}%`} ESCAPE '!'`,
            );
          }
          if (matchedMuscles) {
            conditions.push(
              Prisma.sql`"primaryMuscles" && ${matchedMuscles}::text[]`,
            );
          }
          if (trimmedSearch !== '') {
            conditions.push(
              Prisma.sql`"name" ILIKE ${`%${escapeSqlLikePattern(trimmedSearch)}%`} ESCAPE '!'`,
            );
          }

          const whereSql =
            conditions.length > 0
              ? Prisma.sql`WHERE ${Prisma.join(conditions, ' AND ')}`
              : Prisma.empty;

          const rawRows = await this.prisma.$queryRaw<ExerciseListRawRow[]>(
            Prisma.sql`
              WITH filtered AS (
                SELECT
                  "id",
                  "name",
                  "category",
                  "force",
                  "level",
                  "mechanic",
                  "equipment",
                  "primaryMuscles",
                  "secondaryMuscles",
                  "instructions",
                  "setupImageUrl",
                  "startImageUrl"
                FROM "exercise_libraries"
                ${whereSql}
              ),
              total_cte AS (
                SELECT COUNT(*)::int AS "total" FROM filtered
              ),
              paged AS (
                SELECT *
                FROM filtered
                ORDER BY "name" ASC
                LIMIT ${limitNum} OFFSET ${skip}
              )
              SELECT
                t."total",
                COALESCE(
                  (SELECT json_agg(row_to_json(p) ORDER BY p."name" ASC) FROM paged p),
                  '[]'::json
                ) AS "rows"
              FROM total_cte t
            `,
          );

          const aggregated = rawRows?.[0];
          if (aggregated) {
            const total = Number(aggregated.total ?? 0);
            const exercises = Array.isArray(aggregated.rows)
              ? aggregated.rows
              : [];
            const result: ExercisePaginatedResponse = {
              data: exercises,
              total,
              page: pageNum,
              limit: limitNum,
              totalPages: Math.ceil(total / limitNum) || 1,
            };
            this.setCached(this.exerciseListCache, cacheKey, result);
            return result;
          }
        } catch (sqlErr) {
          this.logger.warn(
            `getExercises SQL fallback: ${(sqlErr as Error)?.message || sqlErr}`,
          );
        }
      }

      const where: Prisma.ExerciseLibraryWhereInput = {};
      if (category && category !== 'ALL') {
        where.category = {
          contains: category,
          mode: 'insensitive',
        };
      }
      if (matchedMuscles) {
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

      const exercises = await this.prisma.exerciseLibrary.findMany({
        where,
        skip,
        take: limitNum,
        orderBy: { name: 'asc' },
      });
      const total =
        skip === 0 && exercises.length < limitNum
          ? exercises.length
          : await this.prisma.exerciseLibrary.count({ where });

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

    if (typeof this.prisma.$queryRaw === 'function') {
      try {
        const rows = await this.prisma.$queryRaw<ExerciseDetailRawRow[]>`
          WITH target AS (
            SELECT
              el."id",
              el."name",
              el."category",
              el."force",
              el."level",
              el."mechanic",
              el."equipment",
              el."primaryMuscles",
              el."secondaryMuscles",
              el."instructions",
              el."setupImageUrl",
              el."startImageUrl"
            FROM "exercise_libraries" el
            LEFT JOIN "schedule_exercises" se
              ON se."id" = ${clean}
             AND se."exerciseLibraryId" = el."id"
            WHERE el."id" = ${clean}
               OR se."id" IS NOT NULL
               OR LOWER(el."name") = LOWER(${clean})
            ORDER BY
              CASE
                WHEN el."id" = ${clean} THEN 0
                WHEN se."id" IS NOT NULL THEN 1
                ELSE 2
              END
            LIMIT 1
          ),
          similar_exercises AS (
            SELECT
              s."id",
              s."name",
              s."category",
              s."force",
              s."level",
              s."mechanic",
              s."equipment",
              s."primaryMuscles",
              s."secondaryMuscles",
              s."instructions",
              s."setupImageUrl",
              s."startImageUrl",
              (
                (CASE WHEN s."category" = t."category" THEN 2 ELSE 0 END) +
                (CASE WHEN s."mechanic" = t."mechanic" THEN 1 ELSE 0 END)
              ) AS _score
            FROM "exercise_libraries" s
            CROSS JOIN target t
            WHERE s."id" <> t."id"
              AND (
                (COALESCE(array_length(t."primaryMuscles", 1), 0) > 0 AND s."primaryMuscles" && t."primaryMuscles")
                OR (
                  COALESCE(array_length(t."primaryMuscles", 1), 0) = 0
                  AND t."category" IS NOT NULL
                  AND s."category" = t."category"
                )
              )
            ORDER BY _score DESC, s."name" ASC
            LIMIT 8
          )
          SELECT
            (SELECT row_to_json(t) FROM target t) AS "exercise",
            COALESCE(
              (
                SELECT json_agg(
                  json_build_object(
                    'id', s."id",
                    'name', s."name",
                    'category', s."category",
                    'force', s."force",
                    'level', s."level",
                    'mechanic', s."mechanic",
                    'equipment', s."equipment",
                    'primaryMuscles', s."primaryMuscles",
                    'secondaryMuscles', s."secondaryMuscles",
                    'instructions', s."instructions",
                    'setupImageUrl', s."setupImageUrl",
                    'startImageUrl', s."startImageUrl"
                  )
                  ORDER BY s._score DESC, s."name" ASC
                )
                FROM similar_exercises s
              ),
              '[]'::json
            ) AS "similarExercises"
        `;

        const row = rows?.[0];
        if (row) {
          if (!row.exercise) {
            throw new NotFoundException(
              'Không tìm thấy bài tập trong thư viện',
            );
          }
          const detail: ExerciseDetailResponse = {
            exercise: row.exercise,
            similarExercises: Array.isArray(row.similarExercises)
              ? row.similarExercises
              : [],
          };
          this.setCached(this.exerciseDetailCache, clean, detail);
          return detail;
        }
      } catch (err) {
        if (err instanceof NotFoundException) {
          throw err;
        }
        this.logger.warn(
          `getExerciseById SQL fallback for ${clean}: ${(err as Error)?.message || err}`,
        );
      }
    }

    let exercise: ExerciseItem | null =
      await this.prisma.exerciseLibrary.findUnique({
        where: { id: clean },
      });

    if (!exercise) {
      const scheduled = await this.prisma.scheduleExercise.findUnique({
        where: { id: clean },
        select: { exercise: true },
      });
      exercise = scheduled?.exercise ?? null;
    }

    if (!exercise) {
      exercise = await this.prisma.exerciseLibrary.findFirst({
        where: {
          name: {
            equals: clean,
            mode: 'insensitive',
          },
        },
      });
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
    let userTdee: number | null = null;
    let trainer:
      { id?: string; fullName: string; avatarUrl?: string | null } | undefined;
    let nutritionTargets: Array<{
      targetCalo: number;
      prescribedMealPlan: string | null;
    }> = [];

    const includeAvatar = !lite;
    let fetched = false;
    if (typeof this.prisma.$queryRaw === 'function') {
      try {
        const rows = await this.prisma.$queryRaw<AssignedMealPlanRawRow[]>`
          SELECT
            u."tdee",
            (
              SELECT json_build_object(
                'id', t."id",
                'fullName', t."fullName",
                'avatarUrl', CASE WHEN ${includeAvatar} THEN ${sqlCacheableAvatarUrl('t."id"', 't."avatarUrl"')} ELSE NULL END
              )
              FROM "student_profiles" sp
              JOIN "users" t ON t."id" = sp."trainerId"
              WHERE sp."studentId" = u."id"
              ORDER BY
                CASE sp."status"::text
                  WHEN 'APPROVED' THEN 0
                  WHEN 'PENDING' THEN 1
                  ELSE 2
                END,
                sp."assignedAt" DESC
              LIMIT 1
            ) AS "trainer",
            (
              SELECT COALESCE(json_agg(nt), '[]'::json)
              FROM (
                SELECT "targetCalo", "prescribedMealPlan"
                FROM "nutrition_targets"
                WHERE "studentId" = u."id"
                ORDER BY "effectiveDate" DESC
                LIMIT 5
              ) nt
            ) AS "nutritionTargets"
          FROM "users" u
          WHERE u."id" = ${userId}
          LIMIT 1
        `;
        const row = rows?.[0];
        userTdee = row?.tdee ?? null;
        trainer = row?.trainer ?? undefined;
        nutritionTargets = row?.nutritionTargets ?? [];
        fetched = true;
      } catch (sqlErr) {
        this.logger.warn(
          `AssignedMealPlan SQL fallback for ${userId}: ${(sqlErr as Error)?.message || sqlErr}`,
        );
      }
    }

    if (!fetched) {
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { tdee: true },
      });
      const studentProfiles = await this.prisma.studentProfile.findMany({
        where: { studentId: userId },
        orderBy: { assignedAt: 'desc' },
        take: 5,
        select: {
          status: true,
          trainer: lite
            ? { select: { id: true, fullName: true } }
            : { select: { id: true, fullName: true, avatarUrl: true } },
        },
      });
      nutritionTargets = await this.prisma.nutritionTarget.findMany({
        where: { studentId: userId },
        orderBy: { effectiveDate: 'desc' },
        take: 5,
        select: { targetCalo: true, prescribedMealPlan: true },
      });
      userTdee = user?.tdee ?? null;
      const preferredProfile =
        studentProfiles.find((sp) => sp.status === 'APPROVED') ||
        studentProfiles.find((sp) => sp.status === 'PENDING') ||
        studentProfiles[0];
      trainer = preferredProfile?.trainer;
    }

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
    const coachAvatar = lite
      ? undefined
      : (trainer?.id
          ? toCacheableAvatarUrl(trainer.id, trainer.avatarUrl)
          : trainer?.avatarUrl) || undefined;

    // Use DB target calories or fallback to user TDEE/default
    const targetKcal = Math.round(latestTarget?.targetCalo || userTdee || 2000);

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
    let user: { id: string; email: string; fullName: string } | null = null;
    let trainer:
      { id?: string; fullName: string; avatarUrl?: string | null } | undefined;
    let chosenCandidateId: string | null = null;

    const includeAvatar = !lite;
    if (typeof this.prisma.$queryRaw === 'function') {
      try {
        const rows = await this.prisma.$queryRaw<AssignedWorkoutMetaRawRow[]>`
          SELECT
            u."id",
            u."email",
            u."fullName",
            (
              SELECT json_build_object(
                'id', t."id",
                'fullName', t."fullName",
                'avatarUrl', CASE WHEN ${includeAvatar} THEN ${sqlCacheableAvatarUrl('t."id"', 't."avatarUrl"')} ELSE NULL END
              )
              FROM "student_profiles" sp
              JOIN "users" t ON t."id" = sp."trainerId"
              WHERE sp."studentId" = u."id"
              ORDER BY
                CASE sp."status"::text
                  WHEN 'APPROVED' THEN 0
                  WHEN 'PENDING' THEN 1
                  ELSE 2
                END,
                sp."assignedAt" DESC
              LIMIT 1
            ) AS "trainer",
            (
              SELECT ws."id"
              FROM "workout_schedules" ws
              WHERE ws."studentId" = u."id"
              ORDER BY
                CASE
                  WHEN EXISTS (
                    SELECT 1
                    FROM "schedule_exercises" se
                    WHERE se."workoutScheduleId" = ws."id"
                  ) OR ws."note" LIKE '[%'
                  THEN 0
                  ELSE 1
                END,
                ws."scheduledDate" DESC
              LIMIT 1
            ) AS "chosenScheduleId"
          FROM "users" u
          WHERE u."id" = ${userId}
          LIMIT 1
        `;
        const row = rows?.[0];
        if (row) {
          user = { id: row.id, email: row.email, fullName: row.fullName };
          trainer = row.trainer ?? undefined;
          chosenCandidateId = row.chosenScheduleId;
        }
      } catch (sqlErr) {
        this.logger.warn(
          `AssignedWorkoutPlan SQL fallback for ${userId}: ${(sqlErr as Error)?.message || sqlErr}`,
        );
      }
    }

    if (!user) {
      user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, email: true, fullName: true },
      });
      if (user) {
        const studentProfiles = await this.prisma.studentProfile.findMany({
          where: { studentId: userId },
          orderBy: { assignedAt: 'desc' },
          take: 5,
          select: {
            status: true,
            trainer: lite
              ? { select: { id: true, fullName: true } }
              : { select: { id: true, fullName: true, avatarUrl: true } },
          },
        });
        const scheduleCandidates = await this.prisma.workoutSchedule.findMany({
          where: { studentId: userId },
          orderBy: { scheduledDate: 'desc' },
          take: 5,
          select: {
            id: true,
            note: true,
            _count: { select: { exercises: true } },
          },
        });
        const preferredProfile =
          studentProfiles.find((sp) => sp.status === 'APPROVED') ||
          studentProfiles.find((sp) => sp.status === 'PENDING') ||
          studentProfiles[0];
        trainer = preferredProfile?.trainer;
        const chosenCandidate =
          scheduleCandidates.find(
            (s) =>
              (s._count?.exercises ?? 0) > 0 ||
              (s.note && s.note.startsWith('[')),
          ) ?? scheduleCandidates[0];
        chosenCandidateId = chosenCandidate?.id ?? null;
      }
    }

    type SelectedWorkoutSchedule = Prisma.WorkoutScheduleGetPayload<{
      select: typeof WORKOUT_SCHEDULE_SELECT;
    }>;

    let targetSchedule: SelectedWorkoutSchedule | null | undefined =
      chosenCandidateId
        ? await this.prisma.workoutSchedule.findUnique({
            where: { id: chosenCandidateId },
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
      const activePt = lite
        ? await this.prisma.user.findFirst({
            where: { role: 'PT' },
            select: { id: true, fullName: true },
          })
        : await this.prisma.user.findFirst({
            where: { role: 'PT' },
            select: { id: true, fullName: true, avatarUrl: true },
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
    const coachAvatar = lite
      ? undefined
      : (trainer?.id
          ? toCacheableAvatarUrl(trainer.id, trainer.avatarUrl)
          : trainer?.avatarUrl) || undefined;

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
