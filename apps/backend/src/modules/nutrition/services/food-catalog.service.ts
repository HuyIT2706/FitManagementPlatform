import { BadRequestException, Injectable } from '@nestjs/common';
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

@Injectable()
export class FoodCatalogService {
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
      const [data, total] = await Promise.all([
        this.prisma.foodLibrary.findMany({
          select: FOOD_ITEM_SELECT,
          skip,
          take: limitNum,
          orderBy: [{ createdAt: 'desc' }, { name: 'asc' }],
        }),
        this.prisma.foodLibrary.count(),
      ]);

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

      let orderClause = Prisma.sql`name ASC`;
      if (normalized) {
        orderClause = Prisma.sql`
          CASE
            WHEN name ILIKE ${normalized + '%'} THEN 0
            WHEN name ~* ${'(^|[^a-zA-Z0-9à-ỹ])' + normalized + '([^a-zA-Z0-9à-ỹ]|$)'} THEN 1
            WHEN unaccent(name) ILIKE unaccent(${normalized + '%'}) THEN 2
            WHEN unaccent(name) ILIKE unaccent(${'%' + normalized + '%'}) THEN 3
            ELSE 4
          END,
          name ASC
        `;
      } else if (activeCatRule) {
        const startsConds = activeCatRule.startsWithKeywords.map(
          (k) => Prisma.sql`unaccent(name) ILIKE unaccent(${k + '%'})`,
        );
        orderClause = Prisma.sql`
          CASE
            WHEN ${Prisma.join(startsConds, ' OR ')} THEN 0
            ELSE 1
          END,
          name ASC
        `;
      }

      const [data, totalResult] = await Promise.all([
        this.prisma.$queryRaw<FoodItem[]>(
          Prisma.sql`
            SELECT id, name, "caloriesPer100g", "proteinPer100g", "carbsPer100g", "fatPer100g", "fiberPer100g", "category", "imageUrl"
            FROM food_libraries
            WHERE ${whereClause}
            ORDER BY ${orderClause}
            LIMIT ${limitNum} OFFSET ${skip}
          `,
        ),
        this.prisma.$queryRaw<Array<{ count: number }>>(
          Prisma.sql`
            SELECT COUNT(*)::int as count
            FROM food_libraries
            WHERE ${whereClause}
          `,
        ),
      ]);

      const total = Number(totalResult[0]?.count || 0);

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

      const [data, total] = await Promise.all([
        this.prisma.foodLibrary.findMany({
          where,
          select: FOOD_ITEM_SELECT,
          skip,
          take: limitNum,
          orderBy: { name: 'asc' },
        }),
        this.prisma.foodLibrary.count({ where }),
      ]);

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
    const skip = (pageNum - 1) * limitNum;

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
