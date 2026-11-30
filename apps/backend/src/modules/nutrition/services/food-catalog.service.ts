import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { FoodItem, FoodPaginatedResponse } from '@repo/types';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  CreateFoodInput,
  FOOD_ITEM_SELECT,
  MEAL_PLANNER_FOOD_SELECT,
  normalizeFoodSearchTerm,
  SMART_CATEGORY_FILTERS,
  SmartCategoryRule,
} from '../utils/food-catalog.constants';
import {
  normalizeCatalogFood,
  NormalizedCatalogFood,
} from '../utils/meal-planner.helper';

const SEARCH_CACHE_TTL_MS = 60_000;
const SEARCH_CACHE_MAX_ENTRIES = 200;
const CATALOG_CACHE_TTL_MS = 60_000;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

interface RecentFoodsRawRow {
  total: number;
  data: FoodItem[] | null;
}

@Injectable()
export class FoodCatalogService {
  private readonly logger = new Logger(FoodCatalogService.name);
  private readonly searchCache = new Map<
    string,
    CacheEntry<FoodPaginatedResponse>
  >();
  private mealPlannerCatalogCache: CacheEntry<NormalizedCatalogFood[]> | null =
    null;

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Invalidates in-memory catalog caches after mutating FoodLibrary.
   */
  invalidateCaches(): void {
    this.searchCache.clear();
    this.mealPlannerCatalogCache = null;
  }

  private getCachedSearch(key: string): FoodPaginatedResponse | null {
    const entry = this.searchCache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.searchCache.delete(key);
      return null;
    }
    // Refresh LRU order on cache hit
    this.searchCache.delete(key);
    this.searchCache.set(key, entry);
    return entry.value;
  }

  private setCachedSearch(key: string, value: FoodPaginatedResponse): void {
    if (this.searchCache.has(key)) {
      this.searchCache.delete(key);
    }
    while (this.searchCache.size >= SEARCH_CACHE_MAX_ENTRIES) {
      const oldest = this.searchCache.keys().next();
      if (oldest.done) break;
      this.searchCache.delete(oldest.value);
    }
    this.searchCache.set(key, {
      value,
      expiresAt: Date.now() + SEARCH_CACHE_TTL_MS,
    });
  }

  async searchFoods(
    query?: string,
    page: number = 1,
    limit: number = 8,
    category?: string,
  ): Promise<FoodPaginatedResponse> {
    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.max(1, Number(limit) || 8);
    const skip = (pageNum - 1) * limitNum;

    const trimmed = (query || '').trim();
    const catKey = (category || '').trim().toUpperCase();
    const activeCatRule: SmartCategoryRule | null =
      SMART_CATEGORY_FILTERS[catKey] || null;

    const cacheKey = `${pageNum}:${limitNum}:${activeCatRule ? catKey : ''}:${trimmed.toLowerCase()}`;
    const cached = this.getCachedSearch(cacheKey);
    if (cached) {
      return cached;
    }

    if (!trimmed && !activeCatRule) {
      if (typeof this.prisma.$queryRaw === 'function') {
        try {
          const rows = await this.prisma.$queryRaw<RecentFoodsRawRow[]>(
            Prisma.sql`
              WITH total_cte AS (
                SELECT COUNT(*)::int AS total FROM food_libraries
              ),
              paged AS (
                SELECT
                  id,
                  name,
                  "caloriesPer100g",
                  "proteinPer100g",
                  "carbsPer100g",
                  "fatPer100g",
                  "fiberPer100g",
                  category,
                  "imageUrl",
                  "createdAt"
                FROM food_libraries
                ORDER BY "createdAt" DESC, name ASC
                LIMIT ${limitNum} OFFSET ${skip}
              )
              SELECT
                t.total,
                COALESCE(
                  (
                    SELECT json_agg(
                      json_build_object(
                        'id', p.id,
                        'name', p.name,
                        'caloriesPer100g', p."caloriesPer100g",
                        'proteinPer100g', p."proteinPer100g",
                        'carbsPer100g', p."carbsPer100g",
                        'fatPer100g', p."fatPer100g",
                        'fiberPer100g', p."fiberPer100g",
                        'category', p.category,
                        'imageUrl', p."imageUrl"
                      )
                      ORDER BY p."createdAt" DESC, p.name ASC
                    )
                    FROM paged p
                  ),
                  '[]'::json
                ) AS data
              FROM total_cte t
            `,
          );

          const row = rows?.[0];
          if (row) {
            const total = Number(row.total || 0);
            const data = Array.isArray(row.data) ? row.data : [];
            const response: FoodPaginatedResponse = {
              data,
              total,
              page: pageNum,
              limit: limitNum,
              totalPages: Math.ceil(total / limitNum) || 1,
            };
            this.setCachedSearch(cacheKey, response);
            return response;
          }
        } catch (sqlErr) {
          this.logger.warn(
            `searchFoods default SQL fallback: ${(sqlErr as Error)?.message || sqlErr}`,
          );
        }
      }

      const data = await this.prisma.foodLibrary.findMany({
        select: FOOD_ITEM_SELECT,
        skip,
        take: limitNum,
        orderBy: [{ createdAt: 'desc' }, { name: 'asc' }],
      });
      const total =
        skip === 0 && data.length < limitNum
          ? data.length
          : await this.prisma.foodLibrary.count();

      const response: FoodPaginatedResponse = {
        data,
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(total / limitNum) || 1,
      };
      this.setCachedSearch(cacheKey, response);
      return response;
    }

    // Smart Vietnamese Food Search: normalize typos and common synonyms
    const normalized = normalizeFoodSearchTerm(trimmed);
    const words = normalized.split(/\s+/).filter(Boolean);

    try {
      const allConditions: Prisma.Sql[] = [];

      if (words.length > 0) {
        const queryConds = words.map((w) => {
          if (w.length <= 3) {
            return Prisma.sql`(name ~* ${'(^|[^a-zA-Z0-9à-ỹ])' + w + '([^a-zA-Z0-9à-ỹ]|$)'} OR unaccent(name) ~* ${'(^|[^a-zA-Z0-9])' + w + '([^a-zA-Z0-9]|$)'})`;
          }
          return Prisma.sql`unaccent(name) ILIKE unaccent(${'%' + w + '%'})`;
        });
        allConditions.push(Prisma.sql`(${Prisma.join(queryConds, ' AND ')})`);
      }

      if (activeCatRule) {
        const incConds = activeCatRule.includeKeywords.map(
          (k) => Prisma.sql`unaccent(name) ILIKE unaccent(${'%' + k + '%'})`,
        );
        const excConds = activeCatRule.excludeKeywords.map(
          (k) =>
            Prisma.sql`unaccent(name) NOT ILIKE unaccent(${'%' + k + '%'})`,
        );
        allConditions.push(
          Prisma.sql`(${Prisma.join(incConds, ' OR ')}) AND (${Prisma.join(excConds, ' AND ')})`,
        );
      }

      const whereClause = Prisma.join(allConditions, ' AND ');

      let rankExpr = Prisma.sql`0`;
      if (normalized) {
        rankExpr = Prisma.sql`
          CASE
            WHEN name ILIKE ${normalized + '%'} THEN 0
            WHEN name ~* ${'(^|[^a-zA-Z0-9à-ỹ])' + normalized + '([^a-zA-Z0-9à-ỹ]|$)'} THEN 1
            WHEN unaccent(name) ILIKE unaccent(${normalized + '%'}) THEN 2
            WHEN unaccent(name) ILIKE unaccent(${'%' + normalized + '%'}) THEN 3
            ELSE 4
          END
        `;
      } else if (activeCatRule) {
        const startsConds = activeCatRule.startsWithKeywords.map(
          (k) => Prisma.sql`unaccent(name) ILIKE unaccent(${k + '%'})`,
        );
        rankExpr = Prisma.sql`
          CASE
            WHEN ${Prisma.join(startsConds, ' OR ')} THEN 0
            ELSE 1
          END
        `;
      }

      const rows = await this.prisma.$queryRaw<RecentFoodsRawRow[]>(
        Prisma.sql`
          WITH filtered AS (
            SELECT
              id,
              name,
              "caloriesPer100g",
              "proteinPer100g",
              "carbsPer100g",
              "fatPer100g",
              "fiberPer100g",
              category,
              "imageUrl",
              ${rankExpr} AS _rank
            FROM food_libraries
            WHERE ${whereClause}
          ),
          total_cte AS (
            SELECT COUNT(*)::int AS total FROM filtered
          ),
          paged AS (
            SELECT
              id,
              name,
              "caloriesPer100g",
              "proteinPer100g",
              "carbsPer100g",
              "fatPer100g",
              "fiberPer100g",
              category,
              "imageUrl",
              _rank
            FROM filtered
            ORDER BY _rank ASC, name ASC
            LIMIT ${limitNum} OFFSET ${skip}
          )
          SELECT
            t.total,
            COALESCE(
              (
                SELECT json_agg(
                  json_build_object(
                    'id', p.id,
                    'name', p.name,
                    'caloriesPer100g', p."caloriesPer100g",
                    'proteinPer100g', p."proteinPer100g",
                    'carbsPer100g', p."carbsPer100g",
                    'fatPer100g', p."fatPer100g",
                    'fiberPer100g', p."fiberPer100g",
                    'category', p.category,
                    'imageUrl', p."imageUrl"
                  )
                  ORDER BY p._rank ASC, p.name ASC
                )
                FROM paged p
              ),
              '[]'::json
            ) AS data
          FROM total_cte t
        `,
      );

      const aggregated = rows?.[0];
      const total = Number(aggregated?.total || 0);
      const data = Array.isArray(aggregated?.data) ? aggregated.data : [];

      const response: FoodPaginatedResponse = {
        data,
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(total / limitNum) || 1,
      };
      this.setCachedSearch(cacheKey, response);
      return response;
    } catch (err) {
      console.warn('Smart unaccent search fallback to Prisma findMany:', err);
      const where: Prisma.FoodLibraryWhereInput = {};
      const andConditions: Prisma.FoodLibraryWhereInput[] = [];

      if (normalized) {
        andConditions.push({
          name: {
            contains: normalized,
            mode: 'insensitive',
          },
        });
      }

      if (activeCatRule) {
        andConditions.push({
          OR: activeCatRule.includeKeywords.map((k) => ({
            name: { contains: k, mode: 'insensitive' as const },
          })),
        });
        activeCatRule.excludeKeywords.forEach((k) => {
          andConditions.push({
            name: { not: { contains: k } },
          });
        });
      }

      if (andConditions.length > 0) {
        where.AND = andConditions;
      }

      const data = await this.prisma.foodLibrary.findMany({
        where,
        select: FOOD_ITEM_SELECT,
        skip,
        take: limitNum,
        orderBy: { name: 'asc' },
      });
      const total =
        skip === 0 && data.length < limitNum
          ? data.length
          : await this.prisma.foodLibrary.count({ where });

      const response: FoodPaginatedResponse = {
        data,
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(total / limitNum) || 1,
      };
      this.setCachedSearch(cacheKey, response);
      return response;
    }
  }

  async getUserRecentFoods(
    userId: string,
    page: number = 1,
    limit: number = 8,
  ): Promise<FoodPaginatedResponse> {
    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.max(1, Number(limit) || 8);
    const skip = (pageNum - 1) * limitNum;

    if (typeof this.prisma.$queryRaw === 'function') {
      try {
        const rows = await this.prisma.$queryRaw<RecentFoodsRawRow[]>`
          WITH recent_foods AS (
            SELECT
              mi."foodLibraryId" AS id,
              MAX(ml."logDate") AS "lastLoggedAt"
            FROM "meal_logs" ml
            JOIN "meal_items" mi ON mi."mealLogId" = ml."id"
            WHERE ml."userId" = ${userId}
              AND mi."foodLibraryId" IS NOT NULL
            GROUP BY mi."foodLibraryId"
          ),
          paged AS (
            SELECT
              fl."id",
              fl."name",
              fl."caloriesPer100g",
              fl."proteinPer100g",
              fl."carbsPer100g",
              fl."fatPer100g",
              fl."fiberPer100g",
              fl."category",
              fl."imageUrl",
              rf."lastLoggedAt"
            FROM recent_foods rf
            JOIN "food_libraries" fl ON fl."id" = rf.id
            ORDER BY rf."lastLoggedAt" DESC, fl."name" ASC
            LIMIT ${limitNum} OFFSET ${skip}
          )
          SELECT
            (SELECT COUNT(*)::int FROM recent_foods) AS "total",
            (
              SELECT COALESCE(
                json_agg(
                  json_build_object(
                    'id', p."id",
                    'name', p."name",
                    'caloriesPer100g', p."caloriesPer100g",
                    'proteinPer100g', p."proteinPer100g",
                    'carbsPer100g', p."carbsPer100g",
                    'fatPer100g', p."fatPer100g",
                    'fiberPer100g', p."fiberPer100g",
                    'category', p."category",
                    'imageUrl', p."imageUrl",
                    'isRecent', true
                  )
                  ORDER BY p."lastLoggedAt" DESC, p."name" ASC
                ),
                '[]'::json
              )
              FROM paged p
            ) AS "data"
        `;

        const row = rows?.[0];
        if (row) {
          const total = Number(row.total || 0);
          const data = Array.isArray(row.data) ? row.data : [];
          return {
            data,
            total,
            page: pageNum,
            limit: limitNum,
            totalPages: Math.ceil(total / limitNum) || 1,
          };
        }
      } catch (sqlErr) {
        this.logger.warn(
          `getUserRecentFoods SQL fallback for ${userId}: ${(sqlErr as Error)?.message || sqlErr}`,
        );
      }
    }

    const recentItems = await this.prisma.mealItem.findMany({
      where: {
        mealLog: { userId },
        foodLibraryId: { not: null },
      },
      orderBy: {
        mealLog: { logDate: 'desc' },
      },
      take: 100,
      select: {
        food: {
          select: FOOD_ITEM_SELECT,
        },
      },
    });

    const uniqueFoodsMap = new Map<string, FoodItem>();
    for (const item of recentItems) {
      if (item.food && !uniqueFoodsMap.has(item.food.id)) {
        uniqueFoodsMap.set(item.food.id, {
          ...item.food,
          isRecent: true,
        });
      }
    }

    const userFoods: FoodItem[] = Array.from(uniqueFoodsMap.values());
    const total = userFoods.length;

    return {
      data: userFoods.slice(skip, skip + limitNum),
      total,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.ceil(total / limitNum) || 1,
    };
  }

  async createFood(data: CreateFoodInput) {
    if (!data.name || !data.name.trim()) {
      throw new BadRequestException('Tên món ăn không được để trống');
    }

    const created = await this.prisma.foodLibrary.create({
      data: {
        name: data.name.trim(),
        caloriesPer100g: Math.max(0, Number(data.caloriesPer100g) || 0),
        proteinPer100g: Math.max(0, Number(data.proteinPer100g) || 0),
        carbsPer100g: Math.max(0, Number(data.carbsPer100g) || 0),
        fatPer100g: Math.max(0, Number(data.fatPer100g) || 0),
        fiberPer100g: data.fiberPer100g ? Number(data.fiberPer100g) : undefined,
        category: data.category || 'Món ăn tự tạo',
        imageUrl: data.imageUrl || undefined,
      },
    });

    this.invalidateCaches();
    return created;
  }

  /**
   * Returns pre-normalized food catalog cached in memory for meal plan generation.
   */
  async getMealPlannerCatalog(): Promise<NormalizedCatalogFood[]> {
    const now = Date.now();
    if (
      this.mealPlannerCatalogCache &&
      this.mealPlannerCatalogCache.expiresAt > now
    ) {
      return this.mealPlannerCatalogCache.value;
    }

    const rawFoods = await this.prisma.foodLibrary.findMany({
      select: MEAL_PLANNER_FOOD_SELECT,
      orderBy: { createdAt: 'desc' },
    });

    const normalizedFoods = rawFoods.map((food) => normalizeCatalogFood(food));
    if (normalizedFoods.length > 0) {
      this.mealPlannerCatalogCache = {
        value: normalizedFoods,
        expiresAt: now + CATALOG_CACHE_TTL_MS,
      };
    }

    return normalizedFoods;
  }
}
