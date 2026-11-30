import {
  Injectable,
  Logger,
  UnauthorizedException,
  ForbiddenException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  sqlCacheableAvatarUrl,
  toCacheableAvatarUrl,
} from '../../common/utils/media-url.util';
import * as bcrypt from 'bcryptjs';
import {
  IsEmail,
  IsString,
  MinLength,
  IsOptional,
  IsNumber,
  IsArray,
} from 'class-validator';

export class RegisterDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(6)
  password!: string;

  @IsString()
  fullName!: string;

  @IsOptional()
  @IsString()
  avatarUrl?: string;

  @IsOptional()
  @IsString()
  role?: 'USER' | 'PT';

  @IsOptional()
  @IsNumber()
  experienceYears?: number;

  @IsOptional()
  @IsArray()
  specialties?: string[];

  @IsOptional()
  @IsString()
  certificateUrl?: string;

  @IsOptional()
  @IsString()
  bio?: string;
}

export interface StudentTrainerRaw {
  id: string;
  fullName: string;
  avatarUrl: string | null;
  phone: string | null;
  email: string;
}

interface StudentProfileRaw {
  status: string | null;
  trainer: StudentTrainerRaw | null;
}

export interface GymPackageSummaryRaw {
  id: string;
  title: string;
  price: number;
}

interface ActivePackageRaw {
  id: string;
  totalSessions: number;
  remainingSessions: number;
  startDate: Date | string;
  endDate: Date | string;
  isActive: boolean;
  gymPackage: GymPackageSummaryRaw;
}

interface StudentPtAndPackageRawRow {
  studentProfile: StudentProfileRaw | null;
  activePackage: ActivePackageRaw | null;
}

export interface AssignedPtResult extends StudentTrainerRaw {
  status: string | null;
  isApproved: boolean;
  isPending: boolean;
}

export interface ActivePackageResult {
  id: string;
  totalSessions: number;
  remainingSessions: number;
  startDate: Date;
  endDate: Date;
  isActive: boolean;
  gymPackage: GymPackageSummaryRaw;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private notificationsService: NotificationsService,
  ) {}

  async getTokens(userId: string, email: string, role: string) {
    const payload = { sub: userId, email, role };
    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(payload, {
        expiresIn: '1h',
      }),
      this.jwtService.signAsync(payload, {
        expiresIn: '7d',
      }),
    ]);
    return { accessToken, refreshToken };
  }

  async updateRefreshTokenHash(userId: string, refreshToken: string) {
    try {
      const hash = await bcrypt.hash(refreshToken, 10);
      await this.prisma.user.update({
        where: { id: userId },
        data: { refreshTokenHash: hash },
      });
    } catch (err) {
      this.logger.warn(
        `Failed to persist refreshTokenHash for user ${userId}: ${(err as Error)?.message || err}`,
      );
    }
  }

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

  private formatAssignedPt(
    status: string | null | undefined,
    trainer: StudentTrainerRaw | null | undefined,
  ): AssignedPtResult | null {
    if (!trainer) return null;
    const ptBindStatus = status || null;
    return {
      ...trainer,
      avatarUrl: toCacheableAvatarUrl(trainer.id, trainer.avatarUrl),
      status: ptBindStatus,
      isApproved: ptBindStatus === 'APPROVED',
      isPending: ptBindStatus === 'PENDING',
    };
  }

  private async getStudentPtAndPackage(userId: string): Promise<{
    assignedPt: AssignedPtResult | null;
    activePackage: ActivePackageResult | null;
  }> {
    if (typeof this.prisma.$queryRaw === 'function') {
      try {
        const rows = await this.prisma.$queryRaw<StudentPtAndPackageRawRow[]>`
          SELECT
            (
              SELECT json_build_object(
                'status', sp."status"::text,
                'trainer', json_build_object(
                  'id', t."id",
                  'fullName', t."fullName",
                  'avatarUrl', ${sqlCacheableAvatarUrl('t."id"', 't."avatarUrl"')},
                  'phone', t."phone",
                  'email', t."email"
                )
              )
              FROM "student_profiles" sp
              JOIN "users" t ON t."id" = sp."trainerId"
              WHERE sp."studentId" = ${userId}
              ORDER BY
                CASE sp."status"::text
                  WHEN 'APPROVED' THEN 0
                  WHEN 'PENDING' THEN 1
                  ELSE 2
                END,
                sp."assignedAt" DESC
              LIMIT 1
            ) AS "studentProfile",
            (
              SELECT json_build_object(
                'id', mp."id",
                'totalSessions', mp."totalSessions",
                'remainingSessions', mp."remainingSessions",
                'startDate', mp."startDate",
                'endDate', mp."endDate",
                'isActive', mp."isActive",
                'gymPackage', json_build_object(
                  'id', gp."id",
                  'title', gp."title",
                  'price', gp."price"
                )
              )
              FROM "member_packages" mp
              JOIN "gym_packages" gp ON gp."id" = mp."packageId"
              WHERE mp."userId" = ${userId}
              ORDER BY mp."isActive" DESC, mp."startDate" DESC
              LIMIT 1
            ) AS "activePackage"
        `;

        const row = rows?.[0];
        if (row) {
          const assignedPt = this.formatAssignedPt(
            row.studentProfile?.status,
            row.studentProfile?.trainer,
          );
          const activePackage: ActivePackageResult | null = row.activePackage
            ? {
                id: row.activePackage.id,
                totalSessions: row.activePackage.totalSessions,
                remainingSessions: row.activePackage.remainingSessions,
                startDate: this.parsePgTimestamp(row.activePackage.startDate),
                endDate: this.parsePgTimestamp(row.activePackage.endDate),
                isActive: row.activePackage.isActive,
                gymPackage: row.activePackage.gymPackage,
              }
            : null;
          return { assignedPt, activePackage };
        }
      } catch (sqlErr) {
        this.logger.warn(
          `getStudentPtAndPackage SQL fallback for ${userId}: ${(sqlErr as Error)?.message || sqlErr}`,
        );
      }
    }

    if (!this.prisma.studentProfile || !this.prisma.memberPackage) {
      return { assignedPt: null, activePackage: null };
    }

    const memberPackageSelect = {
      id: true,
      totalSessions: true,
      remainingSessions: true,
      startDate: true,
      endDate: true,
      isActive: true,
      gymPackage: {
        select: {
          id: true,
          title: true,
          price: true,
        },
      },
    } as const;

    // Sequential fallback keeps connection usage <= 1 on constrained pools
    const studentProfiles = await this.prisma.studentProfile.findMany({
      where: { studentId: userId },
      take: 5,
      select: {
        status: true,
        assignedAt: true,
        trainer: {
          select: {
            id: true,
            fullName: true,
            avatarUrl: true,
            phone: true,
            email: true,
          },
        },
      },
      orderBy: { assignedAt: 'desc' },
    });

    const memberPackages = this.prisma.memberPackage.findMany
      ? await this.prisma.memberPackage.findMany({
          where: { userId },
          orderBy: [{ isActive: 'desc' }, { startDate: 'desc' }],
          take: 1,
          select: memberPackageSelect,
        })
      : [];

    const approvedProfile = studentProfiles.find(
      (sp) => sp.status === 'APPROVED',
    );
    const pendingProfile = studentProfiles.find(
      (sp) => sp.status === 'PENDING',
    );
    const studentProfile =
      approvedProfile || pendingProfile || studentProfiles[0] || null;

    const assignedPt = this.formatAssignedPt(
      studentProfile?.status,
      studentProfile?.trainer,
    );
    const activePackage = memberPackages[0] ?? null;

    return { assignedPt, activePackage };
  }

  async register(dto: RegisterDto) {
    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });
    if (existing) {
      throw new ConflictException('Email này đã được sử dụng!');
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const isPtRegister = dto.role === 'PT';

    const user = await this.prisma.$transaction(async (tx) => {
      const newUser = await tx.user.create({
        data: {
          email: dto.email,
          fullName: dto.fullName,
          passwordHash,
          avatarUrl: dto.avatarUrl || undefined,
          role: isPtRegister ? 'PT' : 'USER',
        },
      });

      if (isPtRegister) {
        await tx.ptApplication.create({
          data: {
            userId: newUser.id,
            experienceYears: dto.experienceYears
              ? Number(dto.experienceYears)
              : 1,
            specialties: dto.specialties || ['Fitness', 'Tăng cơ'],
            certificateUrl: dto.certificateUrl || undefined,
            bio: dto.bio || undefined,
            status: 'PENDING',
          },
        });
      }

      return newUser;
    });

    const tokens = await this.getTokens(user.id, user.email, user.role);
    await this.updateRefreshTokenHash(user.id, tokens.refreshToken);

    if (isPtRegister) {
      try {
        const admins = await this.prisma.user.findMany({
          where: { role: 'ADMIN' },
          select: { id: true },
        });

        const ptName = user.fullName || user.email;
        await Promise.all(
          admins.map((admin) =>
            this.notificationsService.sendNotification({
              userId: admin.id,
              title: 'Đơn Đăng Ký HLV Mới',
              message: `HLV ${ptName} vừa gửi hồ sơ ứng tuyển, vui lòng vào duyệt.`,
              type: 'PT_APPLICATION',
              linkUrl: '/admin/CoachReview',
            }),
          ),
        );
      } catch (err) {
        console.error('Failed to notify admins of new PT application:', err);
      }
    }

    return {
      access_token: tokens.accessToken,
      refresh_token: tokens.refreshToken,
      isPendingPtApproval: isPtRegister,
      message: isPtRegister
        ? 'Tài khoản Huấn luyện viên PT đã được đăng ký và đang chờ Admin phê duyệt trước khi truy cập hệ thống!'
        : 'Đăng ký tài khoản thành công!',
      user: {
        id: user.id,
        email: user.email,
        name: user.fullName,
        role: user.role,
        avatarUrl: toCacheableAvatarUrl(user.id, user.avatarUrl),
        onboardingCompleted: user.onboardingCompleted,
      },
    };
  }

  async login(email: string, pass: string) {
    if (!email || !pass) {
      throw new UnauthorizedException('Vui lòng nhập Email và Mật khẩu');
    }
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        passwordHash: true,
        fullName: true,
        avatarUrl: true,
        role: true,
        onboardingCompleted: true,
        ptApplication: { select: { status: true } },
      },
    });
    if (!user) {
      throw new UnauthorizedException('Email hoặc mật khẩu không chính xác');
    }
    const isMatch = await bcrypt.compare(pass, user.passwordHash);
    if (!isMatch) {
      throw new UnauthorizedException('Email hoặc mật khẩu không chính xác');
    }

    const isPendingPt =
      user.role === 'PT' && user.ptApplication?.status === 'PENDING';

    // Parallelize token generation and student data fetch; update token hash after
    const [tokens, { assignedPt, activePackage }] = await Promise.all([
      this.getTokens(user.id, user.email, user.role),
      this.getStudentPtAndPackage(user.id),
    ]);
    void this.updateRefreshTokenHash(user.id, tokens.refreshToken);

    return {
      access_token: tokens.accessToken,
      refresh_token: tokens.refreshToken,
      isPendingPtApproval: isPendingPt,
      user: {
        id: user.id,
        email: user.email,
        name: user.fullName,
        fullName: user.fullName,
        avatarUrl: toCacheableAvatarUrl(user.id, user.avatarUrl),
        role: user.role,
        isApprovedPt:
          user.role === 'PT' ? user.ptApplication?.status === 'APPROVED' : true,
        isPendingPtApproval: isPendingPt,
        onboardingCompleted: user.onboardingCompleted,
        assignedPt,
        activePackage,
      },
    };
  }

  async googleLogin(
    token: string,
    clientUserInfo?: { email?: string; name?: string; picture?: string },
  ) {
    if (!token) {
      throw new UnauthorizedException('Google access token is required');
    }
    try {
      let payload: {
        email?: string;
        name?: string;
        picture?: string;
      } | null = null;

      try {
        const googleResponse = await fetch(
          'https://www.googleapis.com/oauth2/v3/userinfo',
          {
            headers: { Authorization: `Bearer ${token}` },
          },
        );
        if (googleResponse.ok) {
          payload = (await googleResponse.json()) as {
            email?: string;
            name?: string;
            picture?: string;
          };
        }
      } catch (fetchErr) {
        console.warn('Backend fetch to Google userinfo failed:', fetchErr);
      }

      // Require verified email from identity provider
      if (!payload || !payload.email) {
        throw new UnauthorizedException(
          'Xác thực Google thất bại: Token không hợp lệ hoặc đã hết hạn',
        );
      }

      const email = payload.email.toLowerCase().trim();
      let user = await this.prisma.user.findUnique({
        where: { email },
        select: {
          id: true,
          email: true,
          fullName: true,
          avatarUrl: true,
          role: true,
          onboardingCompleted: true,
          ptApplication: { select: { status: true } },
        },
      });

      if (!user) {
        user = await this.prisma.user.create({
          data: {
            email: email,
            fullName: payload.name || clientUserInfo?.name || 'Google User',
            passwordHash: '',
            avatarUrl: payload.picture || clientUserInfo?.picture,
          },
          select: {
            id: true,
            email: true,
            fullName: true,
            avatarUrl: true,
            role: true,
            onboardingCompleted: true,
            ptApplication: { select: { status: true } },
          },
        });
      }

      const isPendingPt =
        user.role === 'PT' && user.ptApplication?.status === 'PENDING';
      const isApprovedPt =
        user.role === 'PT' ? user.ptApplication?.status === 'APPROVED' : true;

      // Parallelize token generation and student data fetch; update token hash after
      const [tokens, { assignedPt, activePackage }] = await Promise.all([
        this.getTokens(user.id, user.email, user.role),
        this.getStudentPtAndPackage(user.id),
      ]);
      void this.updateRefreshTokenHash(user.id, tokens.refreshToken);

      return {
        access_token: tokens.accessToken,
        refresh_token: tokens.refreshToken,
        isPendingPtApproval: isPendingPt,
        user: {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          name: user.fullName,
          avatar: toCacheableAvatarUrl(user.id, user.avatarUrl),
          role: user.role,
          isApprovedPt,
          isPendingPtApproval: isPendingPt,
          onboardingCompleted: user.onboardingCompleted,
          assignedPt,
          activePackage,
        },
      };
    } catch (e) {
      console.error('Google authentication error:', e);
      throw new UnauthorizedException(
        e instanceof Error ? e.message : 'Google authentication failed',
      );
    }
  }

  async logout(userId: string) {
    await this.prisma.user.updateMany({
      where: { id: userId, refreshTokenHash: { not: null } },
      data: { refreshTokenHash: null },
    });
  }

  async refreshTokens(userId: string, refreshToken: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || !user.refreshTokenHash) {
      throw new ForbiddenException('Access Denied');
    }

    const isMatch = await bcrypt.compare(refreshToken, user.refreshTokenHash);
    if (!isMatch) {
      throw new ForbiddenException(
        'Access Denied: Invalid or revoked refresh token',
      );
    }

    const tokens = await this.getTokens(user.id, user.email, user.role);
    await this.updateRefreshTokenHash(user.id, tokens.refreshToken);
    return tokens;
  }

  /**
   * Sync active session with current Supabase/Database state (e.g. after manual role change)
   */
  async syncSession(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        fullName: true,
        avatarUrl: true,
        role: true,
        onboardingCompleted: true,
        ptApplication: { select: { status: true } },
      },
    });
    if (!user) {
      throw new UnauthorizedException('Người dùng không tồn tại');
    }

    // Parallelize token generation and student data fetch; update token hash after
    const [tokens, { assignedPt, activePackage }] = await Promise.all([
      this.getTokens(user.id, user.email, user.role),
      this.getStudentPtAndPackage(user.id),
    ]);
    void this.updateRefreshTokenHash(user.id, tokens.refreshToken);

    const isPendingPt =
      user.role === 'PT' && user.ptApplication?.status === 'PENDING';
    const isApprovedPt =
      user.role === 'PT' ? user.ptApplication?.status === 'APPROVED' : true;

    return {
      access_token: tokens.accessToken,
      refresh_token: tokens.refreshToken,
      isPendingPtApproval: isPendingPt,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        isApprovedPt,
        isPendingPtApproval: isPendingPt,
        onboardingCompleted: user.onboardingCompleted,
        assignedPt,
        activePackage,
      },
    };
  }

  async changePassword(userId: string, currentPass: string, newPass: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new BadRequestException('Tài khoản không tồn tại!');
    }

    if (user.passwordHash) {
      const isMatch = await bcrypt.compare(currentPass, user.passwordHash);
      if (!isMatch) {
        throw new BadRequestException('Mật khẩu hiện tại không chính xác!');
      }
    }

    const hashedPassword = await bcrypt.hash(newPass, 10);
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash: hashedPassword },
    });

    return {
      message: user.passwordHash
        ? 'Đổi mật khẩu thành công!'
        : 'Thiết lập mật khẩu mới thành công!',
    };
  }
}
