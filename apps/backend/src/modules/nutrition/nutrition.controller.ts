import {
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Body,
  UseGuards,
  Request,
  Query,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { NutritionService } from './nutrition.service';
import { LogMealDto } from './dto/log-meal.dto';
import { LogActivityDto } from './dto/log-activity.dto';
import {
  SmartParseFoodDto,
  SmartParseFoodImageDto,
} from './dto/smart-parse.dto';
import { GenerateMealPlanDto } from './dto/generate-meal-plan.dto';
import { JwtGuard } from '../auth/jwt.guard';
import type { RequestWithUser } from '@repo/types';

@UseGuards(JwtGuard)
@Controller('nutrition')
export class NutritionController {
  constructor(private readonly nutritionService: NutritionService) {}

  @Get('foods')
  async searchFoods(
    @Request() req: RequestWithUser,
    @Query('q') query?: string,
    @Query('category') category?: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
    @Query('isHistory') isHistory?: string,
  ) {
    if (isHistory === 'true' && (!query || query.trim() === '')) {
      return this.nutritionService.getUserRecentFoods(
        req.user.sub,
        page,
        limit,
      );
    }
    return this.nutritionService.searchFoods(query, page, limit, category);
  }

  @Post('foods')
  async createFood(
    @Body()
    dto: {
      name: string;
      caloriesPer100g: number;
      proteinPer100g: number;
      carbsPer100g: number;
      fatPer100g: number;
      fiberPer100g?: number;
      category?: string;
      imageUrl?: string;
    },
  ) {
    return this.nutritionService.createFood(dto);
  }

  // AI rate limit: 10 requests / minute per IP via named 'ai' throttler bucket
  @Throttle({ ai: { limit: 10, ttl: 60000 } })
  @Post('smart-parse')
  async smartParseFood(@Body() dto: SmartParseFoodDto) {
    return this.nutritionService.smartParseFoodInput(dto.text);
  }

  // AI rate limit: 10 image analyses per minute per IP via named 'ai' throttler bucket
  @Throttle({ ai: { limit: 10, ttl: 60000 } })
  @Post('smart-image-parse')
  async smartParseFoodImage(@Body() dto: SmartParseFoodImageDto) {
    return this.nutritionService.smartParseFoodImage(dto.imageBase64);
  }

  @Post('meals')
  async logMeal(@Request() req: RequestWithUser, @Body() dto: LogMealDto) {
    return this.nutritionService.logMeal(req.user.sub, dto);
  }

  @Post('activities')
  async logActivity(
    @Request() req: RequestWithUser,
    @Body() dto: LogActivityDto,
  ) {
    return this.nutritionService.logActivity(req.user.sub, dto);
  }

  @Delete('activities/:id')
  async deleteActivity(
    @Request() req: RequestWithUser,
    @Param('id') id: string,
  ) {
    return this.nutritionService.deleteActivity(req.user.sub, id);
  }

  @Get('streak')
  async getStreakData(@Request() req: RequestWithUser) {
    return this.nutritionService.getStreakData(req.user.sub);
  }

  @Get('daily')
  async getDailyNutrition(
    @Request() req: RequestWithUser,
    @Query('date') dateString?: string,
  ) {
    const date = this.nutritionService.parseDateInput(dateString);
    return this.nutritionService.getDailyNutrition(req.user.sub, date);
  }

  // AI rate limit: 10 meal-plan generations per minute per IP via named 'ai' throttler bucket
  @Throttle({ ai: { limit: 10, ttl: 60000 } })
  @Post('generate-meal-plan')
  async generateMealPlan(
    @Request() req: RequestWithUser,
    @Body() dto: GenerateMealPlanDto,
  ) {
    return this.nutritionService.generateMealPlan(req.user.sub, dto);
  }
}
