import {
  Controller,
  Get,
  Param,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { WorkoutService } from './workout.service';
import { JwtGuard } from '../auth/jwt.guard';
import type { RequestWithUser } from '@repo/types';

@UseGuards(JwtGuard)
@Controller('workout')
export class WorkoutController {
  constructor(private readonly workoutService: WorkoutService) {}

  @Get('exercises')
  async getExercises(
    @Query('category') category?: string,
    @Query('muscle') muscle?: string,
    @Query('search') search?: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    try {
      return await this.workoutService.getExercises(
        category,
        muscle,
        search,
        page,
        limit,
      );
    } catch {
      return {
        data: [],
        total: 0,
        page: Number(page) || 1,
        limit: Number(limit) || 10,
        totalPages: 1,
      };
    }
  }

  @Get('exercises/:id')
  async getExerciseById(@Param('id') id: string) {
    return this.workoutService.getExerciseById(id);
  }

  @Get('assigned-meal-plan')
  async getAssignedMealPlan(
    @Request() req: RequestWithUser,
    @Query('lite') lite?: string,
  ) {
    const isLite = lite === '1' || lite === 'true';
    return this.workoutService.getAssignedMealPlan(req.user.sub, isLite);
  }

  @Get('assigned-workout-plan')
  async getAssignedWorkoutPlan(
    @Request() req: RequestWithUser,
    @Query('lite') lite?: string,
  ) {
    const isLite = lite === '1' || lite === 'true';
    return this.workoutService.getAssignedWorkoutPlan(req.user.sub, isLite);
  }
}
