import {
  Controller,
  Patch,
  Body,
  UseGuards,
  Request,
  Get,
  Post,
  Param,
  Query,
  Res,
  NotFoundException,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response as ExpressResponse } from 'express';
import { UsersService, type UpdateProfileDto } from './users.service';
import { OnboardingDto } from './dto/onboarding.dto';
import { JwtGuard } from '../auth/jwt.guard';
import type { RequestWithUser } from '@repo/types';

@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @SkipThrottle()
  @Get(':id/avatar')
  async getAvatar(
    @Param('id') userId: string,
    @Query('v') version: string | undefined,
    @Res() res: ExpressResponse,
  ) {
    const media = await this.usersService.getAvatarMedia(userId, version);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (media.redirectUrl) {
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.redirect(302, media.redirectUrl);
      return;
    }
    if (!media.mimeType || !media.buffer) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', media.mimeType);
    res.setHeader(
      'Cache-Control',
      media.versionMatched
        ? 'public, max-age=31536000, immutable'
        : 'public, max-age=60, stale-while-revalidate=300',
    );
    res.status(200).send(media.buffer);
  }

  @UseGuards(JwtGuard)
  @Get('me')
  async getMe(@Request() req: RequestWithUser) {
    const user = await this.usersService.getMe(req.user.sub);
    if (!user) {
      throw new NotFoundException('Người dùng không tồn tại');
    }
    return user;
  }

  @UseGuards(JwtGuard)
  @Patch('me')
  async updateProfile(
    @Request() req: RequestWithUser,
    @Body() dto: UpdateProfileDto,
  ) {
    return this.usersService.updateProfile(req.user.sub, dto);
  }

  @UseGuards(JwtGuard)
  @Patch('onboarding')
  async completeOnboarding(
    @Request() req: RequestWithUser,
    @Body() dto: OnboardingDto,
  ) {
    return this.usersService.completeOnboarding(req.user.sub, dto);
  }

  @UseGuards(JwtGuard)
  @Post('preview-tdee')
  previewTdee(@Body() dto: OnboardingDto) {
    return this.usersService.previewTDEE(dto);
  }
}
