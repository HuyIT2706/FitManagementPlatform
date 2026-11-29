import { Injectable } from '@nestjs/common';
import type {
  FoodPaginatedResponse,
  GenerateMealPlanDto,
  GeneratedMealPlanResponse,
  SmartParseResponse,
} from '@repo/types';
import { LogActivityDto } from './dto/log-activity.dto';
import { LogMealDto } from './dto/log-meal.dto';
import { FoodCatalogService } from './services/food-catalog.service';
import { MealLogService } from './services/meal-log.service';
import { MealPlannerService } from './services/meal-planner.service';
import { SmartParseService } from './services/smart-parse.service';
import type { CreateFoodInput } from './utils/food-catalog.constants';

@Injectable()
export class NutritionService {
  constructor(
    private readonly foodCatalogService: FoodCatalogService,
    private readonly mealLogService: MealLogService,
    private readonly smartParseService: SmartParseService,
    private readonly mealPlannerService: MealPlannerService,
  ) {}

  parseDateInput(dateString?: string): Date {
    return this.mealLogService.parseDateInput(dateString);
  }

  async logActivity(userId: string, dto: LogActivityDto) {
    return this.mealLogService.logActivity(userId, dto);
  }

  async deleteActivity(userId: string, activityId: string) {
    return this.mealLogService.deleteActivity(userId, activityId);
  }

  async searchFoods(
    query?: string,
    page: number = 1,
    limit: number = 8,
    category?: string,
  ): Promise<FoodPaginatedResponse> {
    return this.foodCatalogService.searchFoods(query, page, limit, category);
  }

  async getUserRecentFoods(
    userId: string,
    page: number = 1,
    limit: number = 8,
  ): Promise<FoodPaginatedResponse> {
    return this.foodCatalogService.getUserRecentFoods(userId, page, limit);
  }

  async logMeal(userId: string, dto: LogMealDto) {
    return this.mealLogService.logMeal(userId, dto);
  }

  async getDailyNutrition(userId: string, date: Date) {
    return this.mealLogService.getDailyNutrition(userId, date);
  }

  async getStreakData(userId: string) {
    return this.mealLogService.getStreakData(userId);
  }

  parseSmartFoodText(
    rawText: string,
  ): Array<{ query: string; weight: number }> {
    return this.smartParseService.parseSmartFoodText(rawText);
  }

  async smartParseFoodInput(rawText: string): Promise<SmartParseResponse> {
    return this.smartParseService.smartParseFoodInput(rawText);
  }

  async smartParseFoodImage(imageBase64: string): Promise<SmartParseResponse> {
    return this.smartParseService.smartParseFoodImage(imageBase64);
  }

  async createFood(data: CreateFoodInput) {
    return this.foodCatalogService.createFood(data);
  }

  async generateMealPlan(
    currentUserId: string,
    dto: GenerateMealPlanDto,
  ): Promise<GeneratedMealPlanResponse> {
    return this.mealPlannerService.generateMealPlan(currentUserId, dto);
  }
}
