import { Module } from '@nestjs/common';
import { NutritionService } from './nutrition.service';
import { NutritionController } from './nutrition.controller';
import { FoodCatalogService } from './services/food-catalog.service';
import { MealLogService } from './services/meal-log.service';
import { SmartParseService } from './services/smart-parse.service';
import { MealPlannerService } from './services/meal-planner.service';

@Module({
  controllers: [NutritionController],
  providers: [
    NutritionService,
    FoodCatalogService,
    MealLogService,
    SmartParseService,
    MealPlannerService,
  ],
  exports: [
    NutritionService,
    FoodCatalogService,
    MealLogService,
    SmartParseService,
    MealPlannerService,
  ],
})
export class NutritionModule {}
