import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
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
import {
  sqlCacheableAvatarUrl,
  sqlCacheableProgressPhotoUrl,
  toCacheableAvatarUrl,
  toCacheableProgressPhotoUrl,
} from '../../../common/utils/media-url.util';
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

interface StudentDetailRawBodyMetric {
  weight: number;
  height: number | null;
  bodyFat: number | null;
  muscleMass: number | null;
  recordedAt: Date | string;
}

interface StudentDetailRawNutritionTarget {
  targetCalo: number;
  targetProtein: number;
  targetCarbs: number;
  targetFat: number;
  prescribedMealPlan: string | null;
}

interface StudentDetailRawPackage {
  totalSessions: number;
  remainingSessions: number;
}

interface StudentDetailRawPhoto {
  id?: string;
  photoUrl: string;
  tag: string | null;
}

interface StudentPhotoRawRow {
  hasAccess: boolean;
  id: string | null;
  userId: string | null;
  photoUrl: string | null;
  tag: string | null;
  takenAt: Date | string | null;
  earliestWeight: number | null;
  latestWeight: number | null;
}

interface ProgressPhotoSummaryRow {
  id: string;
  userId: string;
  photoUrl: string;
  tag: string | null;
  takenAt: Date;
}

interface StudentDetailRawRow {
  isApprovedPtOwner: boolean;
  id: string | null;
  fullName: string | null;
  email: string | null;
  avatarUrl: string | null;
  phone: string | null;
  gender: string | null;
  height: number | null;
  goal: string | null;
  targetWeight: number | null;
  bodyMetrics: StudentDetailRawBodyMetric[] | null;
  earliestBodyWeight: number | null;
  nutritionTargets: StudentDetailRawNutritionTarget[] | null;
  activePackage: StudentDetailRawPackage | null;
  chosenScheduleId: string | null;
  beforePhoto: StudentDetailRawPhoto | null;
  afterPhoto: StudentDetailRawPhoto | null;
}

interface StudentBasicProfile {
  id: string;
  fullName: string;
  email: string;
  avatarUrl: string | null;
  phone: string | null;
  gender: string | null;
  height: number | null;
  goal: string | null;
  targetWeight: number | null;
}

interface NormalizedBodyMetricPoint {
  weight: number;
  height: number | null;
  bodyFat: number | null;
  muscleMass: number | null;
  recordedAt: Date;
}

function parseSqlTimestamp(value: Date | string): Date {
  if (value instanceof Date) return value;
  const trimmed = value.trim();
  const hasTimezone = /(?:Z|[+-]\d{2}(?::?\d{2})?)$/i.test(trimmed);
  const iso = trimmed.includes('T') ? trimmed : trimmed.replace(' ', 'T');
  return new Date(hasTimezone ? iso : `${iso}Z`);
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
  private readonly logger = new Logger(PtInbodyService.name);

  constructor(private readonly prisma: PrismaService) {}

  async getStudentDetail(
    studentId: string,
    ptId?: string,
    lite: boolean = false,
  ): Promise<PTStudentDetail> {
    const aggregated = await this.fetchStudentDetailAggregated(
      studentId,
      ptId,
      lite,
    );
    if (aggregated) {
      return aggregated;
    }

    return this.fetchStudentDetailSequentialFallback(studentId, ptId, lite);
  }

  private async fetchStudentDetailAggregated(
    studentId: string,
    ptId?: string,
    lite: boolean = false,
  ): Promise<PTStudentDetail | null> {
    if (typeof this.prisma.$queryRaw !== 'function') {
      return null;
    }

    const hasPtId = Boolean(ptId);
    const trainerIdParam = ptId ?? '';
    const includePhotos = !lite;
    let row: StudentDetailRawRow | undefined;

    try {
      const rows = await this.prisma.$queryRaw<StudentDetailRawRow[]>`
        WITH access_check AS (
          SELECT
            CASE
              WHEN ${hasPtId} = false THEN true
              ELSE EXISTS (
                SELECT 1
                FROM "student_profiles" sp
                WHERE sp."trainerId" = ${trainerIdParam}
                  AND sp."studentId" = ${studentId}
                  AND sp."status"::text = 'APPROVED'
              )
            END AS "isApprovedPtOwner"
        )
        SELECT
          ac."isApprovedPtOwner",
          u."id" AS "id",
          u."fullName" AS "fullName",
          u."email" AS "email",
          ${sqlCacheableAvatarUrl('u."id"', 'u."avatarUrl"')} AS "avatarUrl",
          u."phone" AS "phone",
          u."gender"::text AS "gender",
          u."height" AS "height",
          u."goal" AS "goal",
          u."targetWeight" AS "targetWeight",
          CASE
            WHEN u."id" IS NULL THEN '[]'::json
            ELSE (
              SELECT COALESCE(
                json_agg(
                  json_build_object(
                    'weight', bm."weight",
                    'height', bm."height",
                    'bodyFat', bm."bodyFat",
                    'muscleMass', bm."muscleMass",
                    'recordedAt', bm."recordedAt"
                  )
                  ORDER BY bm."recordedAt" DESC
                ),
                '[]'::json
              )
              FROM (
                SELECT "weight", "height", "bodyFat", "muscleMass", "recordedAt"
                FROM "body_metrics"
                WHERE "userId" = u."id"
                ORDER BY "recordedAt" DESC
                LIMIT 10
              ) bm
            )
          END AS "bodyMetrics",
          CASE
            WHEN u."id" IS NULL THEN NULL::double precision
            ELSE (
              SELECT "weight"
              FROM "body_metrics"
              WHERE "userId" = u."id"
              ORDER BY "recordedAt" ASC
              LIMIT 1
            )
          END AS "earliestBodyWeight",
          CASE
            WHEN u."id" IS NULL THEN '[]'::json
            ELSE (
              SELECT COALESCE(
                json_agg(
                  json_build_object(
                    'targetCalo', nt."targetCalo",
                    'targetProtein', nt."targetProtein",
                    'targetCarbs', nt."targetCarbs",
                    'targetFat', nt."targetFat",
                    'prescribedMealPlan', nt."prescribedMealPlan"
                  )
                  ORDER BY nt."effectiveDate" DESC
                ),
                '[]'::json
              )
              FROM (
                SELECT "targetCalo", "targetProtein", "targetCarbs", "targetFat", "prescribedMealPlan", "effectiveDate"
                FROM "nutrition_targets"
                WHERE "studentId" = u."id"
                ORDER BY "effectiveDate" DESC
                LIMIT 5
              ) nt
            )
          END AS "nutritionTargets",
          CASE
            WHEN u."id" IS NULL THEN NULL::json
            ELSE (
              SELECT json_build_object(
                'totalSessions', mp."totalSessions",
                'remainingSessions', mp."remainingSessions"
              )
              FROM "member_packages" mp
              WHERE mp."userId" = u."id"
                AND mp."isActive" = true
              ORDER BY mp."startDate" DESC
              LIMIT 1
            )
          END AS "activePackage",
          CASE
            WHEN u."id" IS NULL THEN NULL::text
            ELSE (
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
            )
          END AS "chosenScheduleId",
          CASE
            WHEN u."id" IS NOT NULL AND ${includePhotos} THEN (
              SELECT json_build_object(
                'id', pp."id",
                'photoUrl', ${sqlCacheableProgressPhotoUrl('pp."id"', 'pp."photoUrl"')},
                'tag', pp."tag"
              )
              FROM "progress_photos" pp
              WHERE pp."userId" = u."id"
                AND (pp."tag" = 'BEFORE' OR pp."tag" LIKE 'BEFORE|%')
              ORDER BY pp."takenAt" DESC
              LIMIT 1
            )
            ELSE NULL::json
          END AS "beforePhoto",
          CASE
            WHEN u."id" IS NOT NULL AND ${includePhotos} THEN (
              SELECT json_build_object(
                'id', pp."id",
                'photoUrl', ${sqlCacheableProgressPhotoUrl('pp."id"', 'pp."photoUrl"')},
                'tag', pp."tag"
              )
              FROM "progress_photos" pp
              WHERE pp."userId" = u."id"
                AND (
                  pp."tag" = 'AFTER'
                  OR pp."tag" LIKE 'AFTER|%'
                  OR pp."tag" = 'FRONT'
                )
              ORDER BY pp."takenAt" DESC
              LIMIT 1
            )
            ELSE NULL::json
          END AS "afterPhoto"
        FROM access_check ac
        LEFT JOIN "users" u
          ON ac."isApprovedPtOwner" = true
         AND u."id" = ${studentId}
        LIMIT 1
      `;
      row = rows?.[0];
    } catch (sqlErr) {
      this.logger.warn(
        `Student detail SQL fallback triggered for ${studentId}: ${(sqlErr as Error)?.message || sqlErr}`,
      );
      return null;
    }

    if (!row) {
      return null;
    }

    if (ptId && !row.isApprovedPtOwner) {
      throw new ForbiddenException(
        'Bạn không có quyền truy cập hoặc thao tác trên dữ liệu học viên này',
      );
    }

    if (!row.id) {
      throw new NotFoundException(
        `Không tìm thấy học viên với ID ${studentId}`,
      );
    }

    const latestSchedule: ScheduleWithExercisesRow | undefined =
      row.chosenScheduleId
        ? ((await this.prisma.workoutSchedule.findUnique({
            where: { id: row.chosenScheduleId },
            select: WORKOUT_DETAIL_SCHEDULE_SELECT,
          })) ?? undefined)
        : undefined;

    const normalizedMetrics: NormalizedBodyMetricPoint[] = (
      row.bodyMetrics ?? []
    ).map((bm) => ({
      weight: bm.weight,
      height: bm.height,
      bodyFat: bm.bodyFat,
      muscleMass: bm.muscleMass,
      recordedAt: parseSqlTimestamp(bm.recordedAt),
    }));

    return this.buildStudentDetailResponse({
      student: {
        id: row.id,
        fullName: row.fullName ?? '',
        email: row.email ?? '',
        avatarUrl: row.avatarUrl,
        phone: row.phone,
        gender: row.gender,
        height: row.height,
        goal: row.goal,
        targetWeight: row.targetWeight,
      },
      bodyMetrics: normalizedMetrics,
      earliestBodyWeight: row.earliestBodyWeight,
      nutritionTargets: row.nutritionTargets ?? [],
      activePackage: row.activePackage,
      latestSchedule,
      beforePhoto: row.beforePhoto,
      afterPhoto: row.afterPhoto,
      lite,
    });
  }

  private async fetchStudentDetailSequentialFallback(
    studentId: string,
    ptId?: string,
    lite: boolean = false,
  ): Promise<PTStudentDetail> {
    if (ptId) {
      await verifyPtOwnsStudent(this.prisma, ptId, studentId);
    }

    const student = await this.prisma.user.findUnique({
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
    });

    if (!student) {
      throw new NotFoundException(
        `Không tìm thấy học viên với ID ${studentId}`,
      );
    }

    const bodyMetrics = await this.prisma.bodyMetric.findMany({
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
    });

    const earliestMetric = await this.prisma.bodyMetric.findFirst({
      where: { userId: studentId },
      orderBy: { recordedAt: 'asc' },
      select: { weight: true },
    });

    const nutritionTargets = await this.prisma.nutritionTarget.findMany({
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
    });

    const pkg = await this.prisma.memberPackage.findFirst({
      where: { userId: studentId, isActive: true },
      orderBy: { startDate: 'desc' },
      select: {
        totalSessions: true,
        remainingSessions: true,
      },
    });

    const primarySchedule = await this.prisma.workoutSchedule.findFirst({
      where: {
        studentId,
        OR: [{ exercises: { some: {} } }, { note: { startsWith: '[' } }],
      },
      orderBy: { scheduledDate: 'desc' },
      select: WORKOUT_DETAIL_SCHEDULE_SELECT,
    });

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

    const beforePhoto = lite
      ? null
      : await this.prisma.progressPhoto.findFirst({
          where: {
            userId: studentId,
            OR: [{ tag: 'BEFORE' }, { tag: { startsWith: 'BEFORE|' } }],
          },
          orderBy: { takenAt: 'desc' },
          select: {
            id: true,
            photoUrl: true,
            tag: true,
          },
        });

    const afterPhoto = lite
      ? null
      : await this.prisma.progressPhoto.findFirst({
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
            id: true,
            photoUrl: true,
            tag: true,
          },
        });

    return this.buildStudentDetailResponse({
      student,
      bodyMetrics,
      earliestBodyWeight: earliestMetric?.weight ?? null,
      nutritionTargets,
      activePackage: pkg,
      latestSchedule,
      beforePhoto,
      afterPhoto,
      lite,
    });
  }

  private buildStudentDetailResponse(input: {
    student: StudentBasicProfile;
    bodyMetrics: NormalizedBodyMetricPoint[];
    earliestBodyWeight: number | null;
    nutritionTargets: StudentDetailRawNutritionTarget[];
    activePackage: StudentDetailRawPackage | null;
    latestSchedule?: ScheduleWithExercisesRow;
    beforePhoto: StudentDetailRawPhoto | null;
    afterPhoto: StudentDetailRawPhoto | null;
    lite: boolean;
  }): PTStudentDetail {
    const {
      student,
      bodyMetrics,
      earliestBodyWeight,
      nutritionTargets,
      activePackage: pkg,
      latestSchedule,
      beforePhoto,
      afterPhoto,
      lite,
    } = input;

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
      earliestBodyWeight ?? student.targetWeight ?? latestMetric?.weight ?? 0;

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
      avatarUrl:
        toCacheableAvatarUrl(student.id, student.avatarUrl) ||
        DEFAULT_AVATAR_URL,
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
              beforeUrl: beforePhoto?.photoUrl
                ? beforePhoto.id
                  ? toCacheableProgressPhotoUrl(
                      beforePhoto.id,
                      beforePhoto.photoUrl,
                    )
                  : beforePhoto.photoUrl
                : undefined,
              afterUrl: afterPhoto?.photoUrl
                ? afterPhoto.id
                  ? toCacheableProgressPhotoUrl(
                      afterPhoto.id,
                      afterPhoto.photoUrl,
                    )
                  : afterPhoto.photoUrl
                : undefined,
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

  private formatStudentPhotos(
    photos: ProgressPhotoSummaryRow[],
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

  async getStudentPhotos(studentId: string, ptId?: string) {
    const checkPtAccess = Boolean(ptId);
    let authorizedByRawQuery = false;

    if (typeof this.prisma.$queryRaw === 'function') {
      try {
        const rows = await this.prisma.$queryRaw<StudentPhotoRawRow[]>`
          WITH access_check AS (
            SELECT
              CASE
                WHEN ${checkPtAccess} THEN EXISTS (
                  SELECT 1
                  FROM "student_profiles" sp
                  WHERE sp."trainerId" = ${ptId || ''}
                    AND sp."studentId" = ${studentId}
                    AND sp."status"::text = 'APPROVED'
                )
                ELSE true
              END AS "hasAccess"
          ),
          metrics AS (
            SELECT
              (
                SELECT "weight"
                FROM "body_metrics"
                WHERE "userId" = ${studentId}
                ORDER BY "recordedAt" ASC
                LIMIT 1
              ) AS "earliestWeight",
              (
                SELECT "weight"
                FROM "body_metrics"
                WHERE "userId" = ${studentId}
                ORDER BY "recordedAt" DESC
                LIMIT 1
              ) AS "latestWeight"
          )
          SELECT
            ac."hasAccess",
            pp."id",
            pp."userId",
            ${sqlCacheableProgressPhotoUrl('pp."id"', 'pp."photoUrl"')} AS "photoUrl",
            pp."tag",
            pp."takenAt",
            m."earliestWeight",
            m."latestWeight"
          FROM access_check ac
          CROSS JOIN metrics m
          LEFT JOIN "progress_photos" pp ON pp."userId" = ${studentId}
          ORDER BY pp."takenAt" DESC NULLS LAST
        `;

        const firstRow = rows[0];
        if (firstRow) {
          if (checkPtAccess && !firstRow.hasAccess) {
            throw new ForbiddenException(
              'Bạn không có quyền truy cập hoặc thao tác trên dữ liệu học viên này',
            );
          }
          authorizedByRawQuery = true;

          const photos: ProgressPhotoSummaryRow[] = [];
          for (const row of rows) {
            if (!row.id || !row.userId || !row.photoUrl || !row.takenAt) {
              continue;
            }
            photos.push({
              id: row.id,
              userId: row.userId,
              photoUrl: row.photoUrl,
              tag: row.tag,
              takenAt: parseSqlTimestamp(row.takenAt),
            });
          }

          return this.formatStudentPhotos(
            photos,
            firstRow.earliestWeight ?? null,
            firstRow.latestWeight ?? null,
          );
        }
      } catch (err) {
        if (err instanceof ForbiddenException) {
          throw err;
        }
        this.logger.warn(
          `getStudentPhotos SQL fallback for student ${studentId}: ${(err as Error)?.message || err}`,
        );
      }
    }

    if (ptId && !authorizedByRawQuery) {
      await verifyPtOwnsStudent(this.prisma, ptId, studentId);
    }

    const photos = await this.prisma.progressPhoto.findMany({
      where: { userId: studentId },
      orderBy: { takenAt: 'desc' },
      select: {
        id: true,
        userId: true,
        photoUrl: true,
        tag: true,
        takenAt: true,
      },
    });

    let earliestWeight: number | null = null;
    let latestWeight: number | null = null;
    if (photos.length > 0) {
      const earliestMetric = await this.prisma.bodyMetric.findFirst({
        where: { userId: studentId },
        orderBy: { recordedAt: 'asc' },
        select: { weight: true },
      });
      const latestMetric = await this.prisma.bodyMetric.findFirst({
        where: { userId: studentId },
        orderBy: { recordedAt: 'desc' },
        select: { weight: true },
      });
      earliestWeight = earliestMetric ? earliestMetric.weight : null;
      latestWeight = latestMetric ? latestMetric.weight : null;
    }

    return this.formatStudentPhotos(photos, earliestWeight, latestWeight);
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
      photoUrl: toCacheableProgressPhotoUrl(created.id, created.photoUrl),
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
