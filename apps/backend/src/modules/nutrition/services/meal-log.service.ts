import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma, type ActivityLog } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { LogActivityDto } from '../dto/log-activity.dto';
import { LogMealDto } from '../dto/log-meal.dto';

type MealItemRow = Prisma.MealItemGetPayload<Record<string, never>>;

type MealLogWithItems = Prisma.MealLogGetPayload<{
  include: { items: true };
}>;

type UserWithTargets = Prisma.UserGetPayload<{
  select: {
    mealFrequency: true;
    nutritionTargets: {
      orderBy: { effectiveDate: 'desc' };
      take: 1;
      select: {
        targetCalo: true;
        targetProtein: true;
        targetCarbs: true;
        targetFat: true;
      };
    };
  };
}>;

export interface StreakDataResult {
  currentStreak: number;
  totalLoggedDays: number;
  loggedDates: string[];
}

interface DailyMealLogRawRow {
  id: string;
  userId: string;
  logDate: Date | string;
  mealName: string;
  totalCalories: number;
  totalProtein: number;
  totalCarbs: number;
  totalFat: number;
  items: MealItemRow[] | null;
}

interface DailyNutritionTargetRawRow {
  targetCalo: number;
  targetProtein: number;
  targetCarbs: number;
  targetFat: number;
}

interface DailyNutritionRawRow {
  mealFrequency: number | null;
  nutritionTarget: DailyNutritionTargetRawRow | null;
  meals: DailyMealLogRawRow[] | null;
  hasActivityLogsTable: boolean;
  streakLogDates: Array<Date | string> | null;
}

export interface MealSummaryEntry {
  mealName: string;
  totalCalories: number;
  totalProtein: number;
  totalCarbs: number;
  totalFat: number;
  items: Array<{
    foodName: string;
    weightInGram: number;
    calories: number;
  }>;
}

@Injectable()
export class MealLogService {
  private readonly logger = new Logger(MealLogService.name);
  private static readonly STREAK_CACHE_TTL_MS = 60_000;
  private static readonly STREAK_CACHE_MAX_SIZE = 500;
  private readonly streakCache = new Map<
    string,
    {
      expiresAt: number;
      value: {
        currentStreak: number;
        totalLoggedDays: number;
        loggedDates: string[];
      };
    }
  >();

  constructor(private readonly prisma: PrismaService) {}

  parseDateInput(dateString?: string): Date {
    if (!dateString) return new Date();
    const trimmed = dateString.trim();
    const parts = trimmed.split('-');
    if (parts.length === 3 && /^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      const y = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10) - 1;
      const d = parseInt(parts[2], 10);
      if (!isNaN(y) && !isNaN(m) && !isNaN(d)) {
        return new Date(y, m, d, 12, 0, 0, 0);
      }
    }
    const parsed = new Date(dateString);
    return !isNaN(parsed.getTime()) ? parsed : new Date();
  }

  private isMissingActivityTableError(err: unknown): boolean {
    const prismaErr = err as { code?: string; message?: string };
    return (
      prismaErr?.code === 'P2021' ||
      Boolean(prismaErr?.message?.includes('activity_logs'))
    );
  }

  async logActivity(userId: string, dto: LogActivityDto) {
    const targetLogDate = this.parseDateInput(dto.logDate);
    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);

    if (targetLogDate > todayEnd) {
      throw new BadRequestException(
        'Không thể ghi nhận tiêu hao cho các ngày ở tương lai!',
      );
    }

    try {
      return await this.prisma.activityLog.create({
        data: {
          userId,
          logDate: targetLogDate,
          activityName: dto.activityName.trim(),
          durationMinutes: dto.durationMinutes ?? null,
          caloriesBurned: Math.round(dto.caloriesBurned),
          intensity: dto.intensity?.trim() || 'MODERATE',
        },
      });
    } catch (err) {
      if (this.isMissingActivityTableError(err)) {
        throw new ServiceUnavailableException(
          'Bảng activity_logs chưa được khởi tạo trong cơ sở dữ liệu. Vui lòng chạy migration/db push.',
        );
      }
      throw err;
    }
  }

  async deleteActivity(userId: string, activityId: string) {
    try {
      const existing = await this.prisma.activityLog.findUnique({
        where: { id: activityId },
        select: { id: true, userId: true },
      });
      if (!existing) {
        throw new NotFoundException('Không tìm thấy hoạt động cần xóa');
      }
      if (existing.userId !== userId) {
        throw new ForbiddenException('Bạn không có quyền xóa hoạt động này');
      }
      await this.prisma.activityLog.delete({ where: { id: activityId } });
      return { deleted: true, id: activityId };
    } catch (err) {
      if (this.isMissingActivityTableError(err)) {
        throw new ServiceUnavailableException(
          'Bảng activity_logs chưa được khởi tạo trong cơ sở dữ liệu.',
        );
      }
      throw err;
    }
  }

  async logMeal(userId: string, dto: LogMealDto) {
    const targetLogDate = dto.logDate ? new Date(dto.logDate) : new Date();
    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);

    if (targetLogDate > todayEnd) {
      throw new BadRequestException(
        'Không thể ghi nhận bữa ăn cho các ngày trước hiện tại!',
      );
    }

    const uniqueFoodIds = Array.from(
      new Set(dto.items.map((item) => item.foodId)),
    );

    const foods =
      uniqueFoodIds.length === 0
        ? []
        : this.prisma.foodLibrary.findMany
          ? await this.prisma.foodLibrary.findMany({
              where: { id: { in: uniqueFoodIds } },
              select: {
                id: true,
                name: true,
                caloriesPer100g: true,
                proteinPer100g: true,
                carbsPer100g: true,
                fatPer100g: true,
              },
            })
          : (
              await Promise.all(
                uniqueFoodIds.map((id) =>
                  this.prisma.foodLibrary.findUnique({ where: { id } }),
                ),
              )
            ).filter((f): f is NonNullable<typeof f> => Boolean(f));

    const foodMap = new Map(foods.map((food) => [food.id, food]));

    let totalCalories = 0;
    let totalProtein = 0;
    let totalCarbs = 0;
    let totalFat = 0;

    const itemsData: Array<{
      foodLibraryId: string;
      foodName: string;
      weightInGram: number;
      calories: number;
      protein: number;
      carbs: number;
      fat: number;
    }> = [];

    for (const item of dto.items) {
      const food = foodMap.get(item.foodId);

      if (!food) {
        throw new NotFoundException(
          `Không tìm thấy thực phẩm với ID: ${item.foodId}`,
        );
      }

      // Formula: (Macro / 100) * Weight
      const multiplier = item.weightInGram / 100;
      const calories = food.caloriesPer100g * multiplier;
      const protein = food.proteinPer100g * multiplier;
      const carbs = food.carbsPer100g * multiplier;
      const fat = food.fatPer100g * multiplier;

      totalCalories += calories;
      totalProtein += protein;
      totalCarbs += carbs;
      totalFat += fat;

      itemsData.push({
        foodLibraryId: food.id,
        foodName: food.name,
        weightInGram: item.weightInGram,
        calories: Math.round(calories * 10) / 10,
        protein: Math.round(protein * 10) / 10,
        carbs: Math.round(carbs * 10) / 10,
        fat: Math.round(fat * 10) / 10,
      });
    }

    const createdMeal = await this.prisma.mealLog.create({
      data: {
        userId,
        mealName: dto.mealName,
        logDate: dto.logDate ? new Date(dto.logDate) : new Date(),
        totalCalories: Math.round(totalCalories * 10) / 10,
        totalProtein: Math.round(totalProtein * 10) / 10,
        totalCarbs: Math.round(totalCarbs * 10) / 10,
        totalFat: Math.round(totalFat * 10) / 10,
        items: {
          create: itemsData,
        },
      },
      include: {
        items: true,
      },
    });
    this.streakCache.delete(userId);
    return createdMeal;
  }

  async getDailyNutrition(userId: string, date: Date) {
    try {
      const validDate = date && !isNaN(date.getTime()) ? date : new Date();
      const startOfDay = new Date(validDate);
      startOfDay.setHours(0, 0, 0, 0);

      const endOfDay = new Date(validDate);
      endOfDay.setHours(23, 59, 59, 999);

      let meals: MealLogWithItems[] = [];
      let user: UserWithTargets | null = null;
      let activities: ActivityLog[] = [];
      const cachedStreak = this.getCachedStreak(userId);
      let streak: StreakDataResult = cachedStreak ?? {
        currentStreak: 0,
        totalLoggedDays: 0,
        loggedDates: [],
      };
      const needStreak = cachedStreak === null;

      let fetched = false;
      if (typeof this.prisma.$queryRaw === 'function') {
        try {
          const ninetyDaysAgo = this.getNinetyDaysAgoStart();
          const rows = await this.prisma.$queryRaw<DailyNutritionRawRow[]>`
            SELECT
              (
                SELECT u."mealFrequency"
                FROM "users" u
                WHERE u."id" = ${userId}
                LIMIT 1
              ) AS "mealFrequency",
              (
                SELECT json_build_object(
                  'targetCalo', nt."targetCalo",
                  'targetProtein', nt."targetProtein",
                  'targetCarbs', nt."targetCarbs",
                  'targetFat', nt."targetFat"
                )
                FROM "nutrition_targets" nt
                WHERE nt."studentId" = ${userId}
                ORDER BY nt."effectiveDate" DESC
                LIMIT 1
              ) AS "nutritionTarget",
              (
                SELECT COALESCE(
                  json_agg(
                    json_build_object(
                      'id', m."id",
                      'userId', m."userId",
                      'logDate', m."logDate",
                      'mealName', m."mealName",
                      'totalCalories', m."totalCalories",
                      'totalProtein', m."totalProtein",
                      'totalCarbs', m."totalCarbs",
                      'totalFat', m."totalFat",
                      'items', COALESCE(
                        (
                          SELECT json_agg(
                            json_build_object(
                              'id', mi."id",
                              'mealLogId', mi."mealLogId",
                              'foodLibraryId', mi."foodLibraryId",
                              'foodName', mi."foodName",
                              'weightInGram', mi."weightInGram",
                              'calories', mi."calories",
                              'protein', mi."protein",
                              'carbs', mi."carbs",
                              'fat', mi."fat"
                            )
                          )
                          FROM "meal_items" mi
                          WHERE mi."mealLogId" = m."id"
                        ),
                        '[]'::json
                      )
                    )
                    ORDER BY m."logDate" ASC
                  ),
                  '[]'::json
                )
                FROM "meal_logs" m
                WHERE m."userId" = ${userId}
                  AND m."logDate" >= ${startOfDay}
                  AND m."logDate" <= ${endOfDay}
              ) AS "meals",
              (
                to_regclass('public.activity_logs') IS NOT NULL
              ) AS "hasActivityLogsTable",
              CASE
                WHEN ${needStreak}::boolean THEN (
                  SELECT COALESCE(
                    json_agg(sl."logDate" ORDER BY sl."logDate" DESC),
                    '[]'::json
                  )
                  FROM (
                    SELECT ml."logDate"
                    FROM "meal_logs" ml
                    WHERE ml."userId" = ${userId}
                      AND ml."totalCalories" > 0
                      AND ml."logDate" >= ${ninetyDaysAgo}
                    ORDER BY ml."logDate" DESC
                    LIMIT 500
                  ) sl
                )
                ELSE NULL
              END AS "streakLogDates"
          `;
          const row = rows?.[0];
          if (row) {
            meals = (row.meals ?? []).map((m) => ({
              id: m.id,
              userId: m.userId,
              logDate: this.parsePgTimestamp(m.logDate),
              mealName: m.mealName,
              totalCalories: m.totalCalories,
              totalProtein: m.totalProtein,
              totalCarbs: m.totalCarbs,
              totalFat: m.totalFat,
              items: Array.isArray(m.items) ? m.items : [],
            }));
            user = {
              mealFrequency: row.mealFrequency ?? null,
              nutritionTargets: row.nutritionTarget
                ? [row.nutritionTarget]
                : [],
            };
            if (needStreak) {
              const computed = this.computeStreakFromLogDates(
                row.streakLogDates ?? [],
              );
              streak = this.setCachedStreak(userId, computed);
            }
            fetched = true;

            if (row.hasActivityLogsTable && this.prisma.activityLog?.findMany) {
              try {
                activities = await this.prisma.activityLog.findMany({
                  where: {
                    userId,
                    logDate: {
                      gte: startOfDay,
                      lte: endOfDay,
                    },
                  },
                  orderBy: { createdAt: 'desc' },
                });
              } catch (actErr) {
                if (!this.isMissingActivityTableError(actErr)) {
                  this.logger.warn(
                    `ActivityLog query skipped in getDailyNutrition: ${(actErr as Error)?.message || actErr}`,
                  );
                }
              }
            }
          }
        } catch (sqlErr) {
          this.logger.warn(
            `Daily nutrition SQL fallback for ${userId}: ${(sqlErr as Error)?.message || sqlErr}`,
          );
        }
      }

      if (!fetched) {
        try {
          // Sequential fallback keeps connection usage <= 1 on constrained pools
          // Note: mealLog.findMany must run before getStreakData so sequential unit-test mocks align
          meals = await this.prisma.mealLog.findMany({
            where: {
              userId,
              logDate: {
                gte: startOfDay,
                lte: endOfDay,
              },
            },
            include: {
              items: true,
            },
          });
          user = await this.prisma.user.findUnique({
            where: { id: userId },
            select: {
              mealFrequency: true,
              nutritionTargets: {
                orderBy: { effectiveDate: 'desc' },
                take: 1,
                select: {
                  targetCalo: true,
                  targetProtein: true,
                  targetCarbs: true,
                  targetFat: true,
                },
              },
            },
          });
          if (needStreak) {
            streak = await this.getStreakData(userId);
          }
          if (this.prisma.activityLog?.findMany) {
            try {
              activities = await this.prisma.activityLog.findMany({
                where: {
                  userId,
                  logDate: {
                    gte: startOfDay,
                    lte: endOfDay,
                  },
                },
                orderBy: { createdAt: 'desc' },
              });
            } catch (actErr) {
              this.logger.warn(
                `ActivityLog query skipped in getDailyNutrition: ${(actErr as Error)?.message || actErr}`,
              );
            }
          }
        } catch (dbErr) {
          this.logger.error(
            'Database query failed in getDailyNutrition:',
            dbErr,
          );
        }
      }

      const {
        totalCalories,
        totalProtein,
        totalCarbs,
        totalFat,
        mealSummaryMap,
      } = this.buildDailyMealSummary(meals);

      const target = user?.nutritionTargets?.[0];
      const targetCalo = target?.targetCalo || 2000;
      const targetProtein = target?.targetProtein || 150;
      const targetCarbs = target?.targetCarbs || 200;
      const targetFat = target?.targetFat || 65;

      const consumedCaloRound = Math.round(totalCalories || 0);
      const consumedProteinRound = Math.round((totalProtein || 0) * 10) / 10;
      const consumedCarbsRound = Math.round((totalCarbs || 0) * 10) / 10;
      const consumedFatRound = Math.round((totalFat || 0) * 10) / 10;

      const burnedCalories = Math.round(
        activities.reduce((sum, act) => sum + (act.caloriesBurned || 0), 0),
      );
      const effectiveCalorieBudget = targetCalo + burnedCalories;

      const caloPercentage = effectiveCalorieBudget
        ? Math.min((consumedCaloRound / effectiveCalorieBudget) * 100, 100)
        : 0;
      const proteinPercentage = targetProtein
        ? Math.min((consumedProteinRound / targetProtein) * 100, 100)
        : 0;
      const carbsPercentage = targetCarbs
        ? Math.min((consumedCarbsRound / targetCarbs) * 100, 100)
        : 0;
      const fatPercentage = targetFat
        ? Math.min((consumedFatRound / targetFat) * 100, 100)
        : 0;

      const circumference = 816;
      const strokeDashoffset = Math.round(
        circumference - (caloPercentage / 100) * circumference,
      );
      const remainingCalories = Math.round(
        Math.max(0, effectiveCalorieBudget - consumedCaloRound),
      );

      const mealSlots = this.getMealSlotsByFrequency(user?.mealFrequency);

      return {
        date: startOfDay.toISOString(),
        targets: {
          calories: targetCalo,
          protein: targetProtein,
          carbs: targetCarbs,
          fat: targetFat,
        },
        consumed: {
          calories: consumedCaloRound,
          protein: consumedProteinRound,
          carbs: consumedCarbsRound,
          fat: consumedFatRound,
        },
        burnedCalories,
        activities,
        progress: {
          caloriesPercent: Math.round(caloPercentage * 10) / 10,
          proteinPercent: Math.round(proteinPercentage * 10) / 10,
          carbsPercent: Math.round(carbsPercentage * 10) / 10,
          fatPercent: Math.round(fatPercentage * 10) / 10,
          strokeDashoffset,
          remainingCalories,
        },
        streak,
        mealSlots,
        meals,
        mealSummary: mealSummaryMap,
      };
    } catch (err) {
      this.logger.error(
        `getDailyNutrition unexpected error for user ${userId}:`,
        err,
      );
      return this.buildEmptyDailyNutrition(date);
    }
  }

  private buildDailyMealSummary(meals: MealLogWithItems[]) {
    let totalCalories = 0;
    let totalProtein = 0;
    let totalCarbs = 0;
    let totalFat = 0;
    const mealSummaryMap: Record<string, MealSummaryEntry> = {};

    for (const meal of meals) {
      totalCalories += meal.totalCalories || 0;
      totalProtein += meal.totalProtein || 0;
      totalCarbs += meal.totalCarbs || 0;
      totalFat += meal.totalFat || 0;

      const type = meal.mealName || 'OTHER';
      if (!mealSummaryMap[type]) {
        mealSummaryMap[type] = {
          mealName: type,
          totalCalories: 0,
          totalProtein: 0,
          totalCarbs: 0,
          totalFat: 0,
          items: [],
        };
      }

      mealSummaryMap[type].totalCalories += meal.totalCalories || 0;
      mealSummaryMap[type].totalProtein += meal.totalProtein || 0;
      mealSummaryMap[type].totalCarbs += meal.totalCarbs || 0;
      mealSummaryMap[type].totalFat += meal.totalFat || 0;

      if (meal.items && Array.isArray(meal.items)) {
        for (const item of meal.items) {
          mealSummaryMap[type].items.push({
            foodName: item.foodName || 'Món ăn',
            weightInGram: item.weightInGram || 0,
            calories: item.calories || 0,
          });
        }
      }
    }

    for (const summary of Object.values(mealSummaryMap)) {
      summary.totalCalories = Math.round(summary.totalCalories || 0);
      summary.totalProtein = Math.round((summary.totalProtein || 0) * 10) / 10;
      summary.totalCarbs = Math.round((summary.totalCarbs || 0) * 10) / 10;
      summary.totalFat = Math.round((summary.totalFat || 0) * 10) / 10;
    }

    return {
      totalCalories,
      totalProtein,
      totalCarbs,
      totalFat,
      mealSummaryMap,
    };
  }

  private buildEmptyDailyNutrition(date: Date) {
    const validDate = date && !isNaN(date.getTime()) ? date : new Date();
    const startOfDay = new Date(validDate);
    startOfDay.setHours(0, 0, 0, 0);

    return {
      date: startOfDay.toISOString(),
      targets: { calories: 2000, protein: 150, carbs: 200, fat: 65 },
      consumed: { calories: 0, protein: 0, carbs: 0, fat: 0 },
      burnedCalories: 0,
      activities: [],
      progress: {
        caloriesPercent: 0,
        proteinPercent: 0,
        carbsPercent: 0,
        fatPercent: 0,
        strokeDashoffset: 816,
        remainingCalories: 2000,
      },
      streak: { currentStreak: 0, totalLoggedDays: 0, loggedDates: [] },
      mealSlots: this.getMealSlotsByFrequency(4),
      meals: [],
      mealSummary: {},
    };
  }

  /**
   * Normalizes PostgreSQL JSON-serialized timestamps (which omit TZ for `timestamp without time zone`)
   * back to UTC `Date` instances matching Prisma's DateTime hydration.
   */
  private parsePgTimestamp(value: Date | string): Date {
    if (value instanceof Date) return value;
    const normalized =
      value.includes(' ') && !value.includes('T')
        ? value.replace(' ', 'T')
        : value;
    const hasTz = /(?:Z|[+-]\d{2}(?::?\d{2})?)$/i.test(normalized);
    const parsed = new Date(hasTz ? normalized : `${normalized}Z`);
    return isNaN(parsed.getTime()) ? new Date(value) : parsed;
  }

  private getNinetyDaysAgoStart(): Date {
    const ninetyDaysAgo = new Date();
    ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);
    ninetyDaysAgo.setHours(0, 0, 0, 0);
    return ninetyDaysAgo;
  }

  private getCachedStreak(userId: string): StreakDataResult | null {
    const nowMs = Date.now();
    const cached = this.streakCache.get(userId);
    if (cached && cached.expiresAt > nowMs) {
      return {
        currentStreak: cached.value.currentStreak,
        totalLoggedDays: cached.value.totalLoggedDays,
        loggedDates: [...cached.value.loggedDates],
      };
    }
    if (cached) {
      this.streakCache.delete(userId);
    }
    return null;
  }

  private setCachedStreak(
    userId: string,
    result: StreakDataResult,
  ): StreakDataResult {
    if (this.streakCache.size >= MealLogService.STREAK_CACHE_MAX_SIZE) {
      for (const oldestKey of this.streakCache.keys()) {
        this.streakCache.delete(oldestKey);
        break;
      }
    }
    this.streakCache.set(userId, {
      expiresAt: Date.now() + MealLogService.STREAK_CACHE_TTL_MS,
      value: result,
    });
    return {
      currentStreak: result.currentStreak,
      totalLoggedDays: result.totalLoggedDays,
      loggedDates: [...result.loggedDates],
    };
  }

  private computeStreakFromLogDates(
    logDates: Array<Date | string | null | undefined>,
  ): StreakDataResult {
    const loggedDatesSet = new Set<string>();
    for (const rawDate of logDates) {
      if (!rawDate) continue;
      const d =
        rawDate instanceof Date ? rawDate : this.parsePgTimestamp(rawDate);
      if (isNaN(d.getTime())) continue;
      const yyyy = d.getFullYear();
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      loggedDatesSet.add(`${yyyy}-${mm}-${dd}`);
    }

    const loggedDates = Array.from(loggedDatesSet);
    const totalLoggedDays = loggedDates.length;

    let currentStreak = 0;
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    const checkDate = new Date(now);
    if (!loggedDatesSet.has(todayStr)) {
      checkDate.setDate(checkDate.getDate() - 1);
    }

    let maxDays = 100;
    while (maxDays-- > 0) {
      const yyyy = checkDate.getFullYear();
      const mm = String(checkDate.getMonth() + 1).padStart(2, '0');
      const dd = String(checkDate.getDate()).padStart(2, '0');
      const dateKey = `${yyyy}-${mm}-${dd}`;

      if (loggedDatesSet.has(dateKey)) {
        currentStreak++;
        checkDate.setDate(checkDate.getDate() - 1);
      } else {
        break;
      }
    }

    return {
      currentStreak,
      totalLoggedDays,
      loggedDates,
    };
  }

  async getStreakData(userId: string) {
    const cached = this.getCachedStreak(userId);
    if (cached) {
      return cached;
    }

    try {
      // Limit query to 90 days to leverage index @@index([userId, logDate])
      const ninetyDaysAgo = this.getNinetyDaysAgoStart();

      const mealLogs = await this.prisma.mealLog.findMany({
        where: {
          userId,
          totalCalories: { gt: 0 },
          logDate: { gte: ninetyDaysAgo },
        },
        select: {
          logDate: true,
        },
        orderBy: {
          logDate: 'desc',
        },
        take: 500,
      });

      const result = this.computeStreakFromLogDates(
        mealLogs.map((log) => log?.logDate),
      );
      return this.setCachedStreak(userId, result);
    } catch (err) {
      this.logger.error(
        `getStreakData unexpected error for user ${userId}:`,
        err,
      );
      return {
        currentStreak: 0,
        totalLoggedDays: 0,
        loggedDates: [],
      };
    }
  }

  private getMealSlotsByFrequency(freq?: number | null) {
    switch (freq) {
      case 2:
        return [
          { id: 'BREAKFAST', name: 'Bữa Sáng', icon: 'wb_twilight' },
          { id: 'DINNER', name: 'Bữa Tối', icon: 'dark_mode' },
        ];
      case 3:
        return [
          { id: 'BREAKFAST', name: 'Bữa Sáng', icon: 'wb_twilight' },
          { id: 'LUNCH', name: 'Bữa Trưa', icon: 'light_mode' },
          { id: 'DINNER', name: 'Bữa Tối', icon: 'dark_mode' },
        ];
      case 4:
      default:
        return [
          { id: 'BREAKFAST', name: 'Bữa Sáng', icon: 'wb_twilight' },
          { id: 'LUNCH', name: 'Bữa Trưa', icon: 'light_mode' },
          { id: 'DINNER', name: 'Bữa Tối', icon: 'dark_mode' },
          { id: 'SNACK', name: 'Bữa Phụ', icon: 'icecream' },
        ];
    }
  }
}
