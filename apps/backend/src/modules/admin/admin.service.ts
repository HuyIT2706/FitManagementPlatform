import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
  Optional,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { Role, type Prisma } from '@prisma/client';
import { NotificationsService } from '../notifications/notifications.service';
import { WorkoutService } from '../workout/workout.service';
import { invalidateRoleCache } from '../auth/roles.guard';
import type { AdminStats } from '@repo/types';

@Injectable()
export class AdminService {
  private readonly logger = new Logger(AdminService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsService: NotificationsService,
    @Optional() private readonly workoutService?: WorkoutService,
  ) {}

  // 1. PT APPLICATIONS
  async getPtApplications(status?: string) {
    try {
      const whereCondition =
        status && status !== 'ALL'
          ? { status: status as 'PENDING' | 'APPROVED' | 'REJECTED' }
          : {};

      const applications = await this.prisma.ptApplication.findMany({
        where: whereCondition,
        select: {
          id: true,
          userId: true,
          experienceYears: true,
          specialties: true,
          certificateUrl: true,
          bio: true,
          status: true,
          adminNote: true,
          createdAt: true,
          updatedAt: true,
          user: {
            select: {
              fullName: true,
              email: true,
              phone: true,
              avatarUrl: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      });

      return applications.map((app) => {
        const userObj = app.user;

        return {
          id: app.id,
          userId: app.userId,
          fullName: userObj?.fullName || 'Huấn luyện viên',
          email: userObj?.email || 'N/A',
          phone: userObj?.phone || undefined,
          avatarUrl: userObj?.avatarUrl || undefined,
          experienceYears: app.experienceYears,
          specialties: app.specialties,
          certificateUrl: app.certificateUrl || undefined,
          bio: app.bio || undefined,
          status: app.status,
          adminNote: app.adminNote || undefined,
          createdAt: app.createdAt
            ? new Date(app.createdAt).toISOString()
            : new Date().toISOString(),
          updatedAt: app.updatedAt
            ? new Date(app.updatedAt).toISOString()
            : new Date().toISOString(),
        };
      });
    } catch (error) {
      this.logger.error('Failed to get PT applications:', error);
      return [];
    }
  }

  async approvePtApplication(id: string, adminNote?: string) {
    const app = await this.prisma.ptApplication.findUnique({
      where: { id },
      select: {
        id: true,
        userId: true,
        user: { select: { fullName: true } },
      },
    });

    if (!app) {
      throw new NotFoundException('Không tìm thấy đơn đăng ký PT');
    }

    const [updatedApp] = await Promise.all([
      this.prisma.ptApplication.update({
        where: { id },
        data: {
          status: 'APPROVED',
          adminNote: adminNote || 'Đã phê duyệt hồ sơ HLV PT thành công',
        },
      }),
      this.prisma.user.update({
        where: { id: app.userId },
        data: {
          role: 'PT',
        },
      }),
    ]);
    invalidateRoleCache(app.userId);

    try {
      await this.notificationsService.sendNotification({
        userId: app.userId,
        title: 'Phê Duyệt Hồ Sơ HLV Chuyên Nghiệp',
        message:
          'Chúc mừng! Đơn đăng ký Huấn luyện viên của bạn đã được Admin phê duyệt thành công. Bạn đã có thể bắt đầu nhận học viên.',
        type: 'PT_APPLICATION',
        linkUrl: '/pt',
      });
    } catch (err) {
      console.error('Failed to send approval notification:', err);
    }
    const applicantName = app.user?.fullName || 'ứng viên';
    return {
      success: true,
      applicationId: id,
      userId: app.userId,
      message: `Đã phê duyệt đơn và nâng cấp quyền PT cho tài khoản ${applicantName} thành công!`,
      application: updatedApp,
    };
  }

  async rejectPtApplication(id: string, adminNote?: string) {
    const app = await this.prisma.ptApplication.findUnique({
      where: { id },
      select: {
        id: true,
        userId: true,
        user: { select: { fullName: true } },
      },
    });

    if (!app) {
      throw new NotFoundException('Không tìm thấy đơn đăng ký PT');
    }

    const updatedApp = await this.prisma.ptApplication.update({
      where: { id },
      data: {
        status: 'REJECTED',
        adminNote:
          adminNote ||
          'Hồ sơ chưa phù hợp với tiêu chuẩn Huấn luyện viên NutriCore',
      },
    });

    try {
      await this.notificationsService.sendNotification({
        userId: app.userId,
        title: 'Kết Quả Xét Duyệt Hồ Sơ HLV',
        message: `Hồ sơ đăng ký HLV của bạn chưa được phê duyệt. Lý do: ${updatedApp.adminNote || 'Chưa đạt yêu cầu'}`,
        type: 'PT_APPLICATION',
        linkUrl: '/profile',
      });
    } catch (err) {
      console.error('Failed to send rejection notification:', err);
    }

    const applicantName = app.user?.fullName || 'ứng viên';

    return {
      success: true,
      applicationId: id,
      message: `Đã từ chối đơn đăng ký PT của ứng viên ${applicantName}`,
      application: updatedApp,
    };
  }

  async getAdminStats(): Promise<AdminStats> {
    try {
      const [roleGroups, appGroups, totalExercises, totalFoods] =
        await Promise.all([
          this.prisma.user
            .groupBy({ by: ['role'], _count: { id: true } })
            .catch(() => []),
          this.prisma.ptApplication
            .groupBy({ by: ['status'], _count: { id: true } })
            .catch(() => []),
          this.prisma.exerciseLibrary.count().catch(() => 0),
          this.prisma.foodLibrary.count().catch(() => 0),
        ]);

      let totalUsers = 0;
      let totalPts = 0;
      let totalAdmins = 0;
      for (const group of roleGroups) {
        const count = group._count.id;
        totalUsers += count;
        if (group.role === 'PT') totalPts = count;
        else if (group.role === 'ADMIN') totalAdmins = count;
      }

      let pendingApps = 0;
      let approvedApps = 0;
      let rejectedApps = 0;
      for (const group of appGroups) {
        const count = group._count.id;
        if (group.status === 'PENDING') pendingApps = count;
        else if (group.status === 'APPROVED') approvedApps = count;
        else if (group.status === 'REJECTED') rejectedApps = count;
      }

      return {
        totalUsers,
        totalPts,
        totalAdmins,
        pendingApps,
        approvedApps,
        rejectedApps,
        totalExercises,
        totalFoods,
      };
    } catch (error) {
      this.logger.error('Failed to get admin stats:', error);
      return {
        totalUsers: 0,
        totalPts: 0,
        totalAdmins: 0,
        pendingApps: 0,
        approvedApps: 0,
        rejectedApps: 0,
        totalExercises: 0,
        totalFoods: 0,
      };
    }
  }
  // 2. USER MANAGEMENT & ROLE ASSIGNMENT
  async getUsers(params?: {
    page?: number;
    limit?: number;
    search?: string;
    role?: string;
  }) {
    try {
      const page = Math.max(1, Number(params?.page) || 1);
      const limit = Math.min(50, Math.max(1, Number(params?.limit) || 10));
      const skip = (page - 1) * limit;
      const where: Record<string, unknown> = {};
      if (params?.role && params.role !== 'ALL') {
        where.role = params.role;
      }

      if (params?.search && params.search.trim()) {
        const search = params.search.trim();
        where.OR = [
          { fullName: { contains: search, mode: 'insensitive' } },
          { email: { contains: search, mode: 'insensitive' } },
          { phone: { contains: search, mode: 'insensitive' } },
        ];
      }
      const [users, total] = await Promise.all([
        this.prisma.user.findMany({
          where,
          select: {
            id: true,
            fullName: true,
            email: true,
            phone: true,
            avatarUrl: true,
            role: true,
            goal: true,
            gender: true,
            createdAt: true,
            userPackages: {
              where: { isActive: true },
              take: 1,
              select: {
                totalSessions: true,
                remainingSessions: true,
                gymPackage: {
                  select: { title: true },
                },
              },
            },
            studentProfiles: {
              take: 1,
              select: {
                trainer: {
                  select: { fullName: true },
                },
              },
            },
          },
          orderBy: { createdAt: 'desc' },
          skip,
          take: limit,
        }),
        this.prisma.user.count({ where }),
      ]);

      return {
        data: users.map((u) => ({
          id: u.id,
          fullName: u.fullName || 'Người dùng',
          email: u.email || 'N/A',
          phone: u.phone || undefined,
          avatarUrl: u.avatarUrl || undefined,
          role: u.role,
          goal: u.goal || undefined,
          gender: u.gender || undefined,
          createdAt: u.createdAt
            ? u.createdAt.toISOString()
            : new Date().toISOString(),
          coachName: u.studentProfiles?.[0]?.trainer?.fullName || undefined,
          activePackage: u.userPackages?.[0]
            ? {
                title: u.userPackages[0].gymPackage?.title || 'Gói tập',
                remainingSessions: u.userPackages[0].remainingSessions ?? 0,
                totalSessions: u.userPackages[0].totalSessions ?? 0,
              }
            : undefined,
        })),
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      };
    } catch (error) {
      this.logger.error('Failed to get users:', error);
      return {
        data: [],
        total: 0,
        page: 1,
        limit: 10,
        totalPages: 1,
      };
    }
  }

  async updateUserRole(id: string, newRole: Role) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!user) {
      throw new NotFoundException('Không tìm thấy người dùng');
    }

    const updatedUser = await this.prisma.user.update({
      where: { id },
      data: { role: newRole },
      select: {
        id: true,
        fullName: true,
        email: true,
        role: true,
      },
    });
    invalidateRoleCache(id);

    return {
      success: true,
      message: `Đã thay đổi phân quyền của ${updatedUser.fullName} thành [${newRole}] thành công!`,
      user: updatedUser,
    };
  }

  async deleteUser(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true, fullName: true, email: true },
    });
    if (!user) {
      throw new NotFoundException('Không tìm thấy người dùng');
    }

    await this.prisma.user.delete({ where: { id } });

    return {
      success: true,
      message: `Đã xóa tài khoản ${user.fullName} (${user.email}) khỏi hệ thống!`,
    };
  }
  // 3. EXERCISE LIBRARY MANAGEMENT
  async getExercises(params?: {
    page?: number;
    limit?: number;
    search?: string;
    category?: string;
  }) {
    const page = Math.max(1, Number(params?.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(params?.limit) || 10));
    const skip = (page - 1) * limit;
    const where: Record<string, unknown> = {};

    if (params?.category && params.category !== 'ALL') {
      where.category = params.category;
    }

    if (params?.search && params.search.trim()) {
      const search = params.search.trim();
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { equipment: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [exercises, total] = await Promise.all([
      this.prisma.exerciseLibrary.findMany({
        where,
        orderBy: { name: 'asc' },
        skip,
        take: limit,
      }),
      this.prisma.exerciseLibrary.count({ where }),
    ]);

    return {
      data: exercises,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async createExercise(data: {
    id?: string;
    name: string;
    category?: string;
    equipment?: string;
    primaryMuscles?: string[];
    secondaryMuscles?: string[];
    instructions?: string[];
    setupImageUrl?: string;
    startImageUrl?: string;
  }) {
    if (!data.name || !data.name.trim()) {
      throw new BadRequestException('Tên bài tập không được để trống');
    }

    const id =
      data.id?.trim() ||
      data.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '') + `-${Date.now()}`;

    const newExercise = await this.prisma.exerciseLibrary.create({
      data: {
        id,
        name: data.name.trim(),
        category: data.category || 'FULL_BODY',
        equipment: data.equipment || 'Bodyweight',
        primaryMuscles: data.primaryMuscles || [],
        secondaryMuscles: data.secondaryMuscles || [],
        instructions: data.instructions || [],
        setupImageUrl: data.setupImageUrl || undefined,
        startImageUrl: data.startImageUrl || undefined,
      },
    });

    this.workoutService?.invalidateExerciseCache();

    return {
      success: true,
      message: `Đã thêm bài tập "${newExercise.name}" vào thư viện thành công!`,
      exercise: newExercise,
    };
  }

  async updateExercise(
    id: string,
    data: {
      name?: string;
      category?: string;
      equipment?: string;
      primaryMuscles?: string[];
      secondaryMuscles?: string[];
      instructions?: string[];
      setupImageUrl?: string;
      startImageUrl?: string;
    },
  ) {
    const existing = await this.prisma.exerciseLibrary.findUnique({
      where: { id },
      select: { id: true, setupImageUrl: true, startImageUrl: true },
    });
    if (!existing) {
      throw new NotFoundException('Không tìm thấy bài tập để cập nhật');
    }

    const updated = await this.prisma.exerciseLibrary.update({
      where: { id },
      data: {
        ...(data.name ? { name: data.name.trim() } : {}),
        ...(data.category ? { category: data.category } : {}),
        ...(data.equipment ? { equipment: data.equipment } : {}),
        ...(data.primaryMuscles ? { primaryMuscles: data.primaryMuscles } : {}),
        ...(data.secondaryMuscles
          ? { secondaryMuscles: data.secondaryMuscles }
          : {}),
        ...(data.instructions ? { instructions: data.instructions } : {}),
        setupImageUrl: data.setupImageUrl ?? existing.setupImageUrl,
        startImageUrl: data.startImageUrl ?? existing.startImageUrl,
      },
    });

    this.workoutService?.invalidateExerciseCache();

    return {
      success: true,
      message: `Đã cập nhật bài tập "${updated.name}" thành công!`,
      exercise: updated,
    };
  }

  async deleteExercise(id: string) {
    const existing = await this.prisma.exerciseLibrary.findUnique({
      where: { id },
      select: { id: true, name: true },
    });
    if (!existing) {
      throw new NotFoundException('Không tìm thấy bài tập để xóa');
    }

    await this.prisma.exerciseLibrary.delete({ where: { id } });
    this.workoutService?.invalidateExerciseCache();

    return {
      success: true,
      message: `Đã xóa bài tập "${existing.name}" khỏi thư viện!`,
    };
  }
  // 4. FOOD LIBRARY MANAGEMENT (CRUD)
  async getFoods(params?: {
    page?: number;
    limit?: number;
    search?: string;
    category?: string;
  }) {
    const page = Math.max(1, Number(params?.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(params?.limit) || 10));
    const skip = (page - 1) * limit;
    const category = params?.category;
    const search = params?.search?.trim();

    const where: Prisma.FoodLibraryWhereInput = {};
    if (category && category !== 'ALL') {
      where.category = { equals: category, mode: 'insensitive' };
    }
    if (search) {
      where.name = { contains: search, mode: 'insensitive' };
    }

    const [foods, total] = await Promise.all([
      this.prisma.foodLibrary.findMany({
        where,
        orderBy: { name: 'asc' },
        skip,
        take: limit,
      }),
      this.prisma.foodLibrary.count({ where }),
    ]);

    return {
      data: foods,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  async createFood(data: {
    name: string;
    caloriesPer100g: number;
    proteinPer100g: number;
    carbsPer100g: number;
    fatPer100g: number;
    fiberPer100g?: number;
    category?: string;
    imageUrl?: string;
  }) {
    if (!data.name || !data.name.trim()) {
      throw new BadRequestException('Tên món ăn không được để trống');
    }

    const newFood = await this.prisma.foodLibrary.create({
      data: {
        name: data.name.trim(),
        caloriesPer100g: Number(data.caloriesPer100g) || 0,
        proteinPer100g: Number(data.proteinPer100g) || 0,
        carbsPer100g: Number(data.carbsPer100g) || 0,
        fatPer100g: Number(data.fatPer100g) || 0,
        fiberPer100g: data.fiberPer100g ? Number(data.fiberPer100g) : undefined,
        category: data.category || 'Món ăn Việt',
        imageUrl: data.imageUrl || undefined,
      },
    });

    return {
      success: true,
      message: `Đã thêm món "${newFood.name}" vào thư viện thực phẩm thành công!`,
      food: newFood,
    };
  }

  async updateFood(
    id: string,
    data: {
      name?: string;
      caloriesPer100g?: number;
      proteinPer100g?: number;
      carbsPer100g?: number;
      fatPer100g?: number;
      fiberPer100g?: number;
      category?: string;
      imageUrl?: string;
    },
  ) {
    const existing = await this.prisma.foodLibrary.findUnique({
      where: { id },
      select: { id: true, imageUrl: true },
    });
    if (!existing) {
      throw new NotFoundException('Không tìm thấy món ăn để cập nhật');
    }

    const updated = await this.prisma.foodLibrary.update({
      where: { id },
      data: {
        ...(data.name ? { name: data.name.trim() } : {}),
        ...(data.caloriesPer100g !== undefined
          ? { caloriesPer100g: Number(data.caloriesPer100g) }
          : {}),
        ...(data.proteinPer100g !== undefined
          ? { proteinPer100g: Number(data.proteinPer100g) }
          : {}),
        ...(data.carbsPer100g !== undefined
          ? { carbsPer100g: Number(data.carbsPer100g) }
          : {}),
        ...(data.fatPer100g !== undefined
          ? { fatPer100g: Number(data.fatPer100g) }
          : {}),
        ...(data.fiberPer100g !== undefined
          ? { fiberPer100g: Number(data.fiberPer100g) }
          : {}),
        ...(data.category ? { category: data.category } : {}),
        imageUrl: data.imageUrl ?? existing.imageUrl,
      },
    });

    return {
      success: true,
      message: `Đã cập nhật thông tin món "${updated.name}" thành công!`,
      food: updated,
    };
  }

  async deleteFood(id: string) {
    const existing = await this.prisma.foodLibrary.findUnique({
      where: { id },
      select: { id: true, name: true },
    });
    if (!existing) {
      throw new NotFoundException('Không tìm thấy món ăn để xóa');
    }

    await this.prisma.foodLibrary.delete({ where: { id } });

    return {
      success: true,
      message: `Đã xóa món "${existing.name}" khỏi thư viện thực phẩm!`,
    };
  }
  private async safeQuery<T>(
    query: Promise<T>,
    fallback: T,
    logContext?: string,
  ): Promise<T> {
    try {
      return await query;
    } catch (err) {
      if (logContext) {
        this.logger.error(`${logContext}:`, err);
      }
      return fallback;
    }
  }

  // 5. ANALYTICS & SYSTEM ACTIVITY REPORT
  async getAnalyticsOverview() {
    try {
      const [
        [roleGroups, totalExercises, totalFoods, totalMealLogs, totalWorkouts],
        [recentUsers, recentApplications, ptUsers, usersWithGoals],
      ] = await Promise.all([
        Promise.all([
          this.safeQuery(
            this.prisma.user.groupBy({ by: ['role'], _count: { id: true } }),
            [],
            'Error fetching overview role counts',
          ),
          this.safeQuery(this.prisma.exerciseLibrary.count(), 0),
          this.safeQuery(this.prisma.foodLibrary.count(), 0),
          this.safeQuery(this.prisma.mealLog.count(), 0),
          this.safeQuery(this.prisma.workoutSchedule.count(), 0),
        ]),
        Promise.all([
          this.safeQuery(
            this.prisma.user.findMany({
              take: 5,
              orderBy: { createdAt: 'desc' },
              select: {
                id: true,
                fullName: true,
                email: true,
                role: true,
                avatarUrl: true,
                createdAt: true,
              },
            }),
            [],
            'Error fetching recent users',
          ),
          this.safeQuery(
            this.prisma.ptApplication.findMany({
              take: 5,
              orderBy: { createdAt: 'desc' },
              select: {
                id: true,
                status: true,
                createdAt: true,
                user: {
                  select: {
                    fullName: true,
                    email: true,
                  },
                },
              },
            }),
            [],
            'Error fetching recent applications',
          ),
          this.safeQuery(
            this.prisma.user.findMany({
              where: { role: 'PT' },
              take: 10,
              select: {
                id: true,
                fullName: true,
                email: true,
                avatarUrl: true,
                trainerProfiles: {
                  where: { status: 'APPROVED' },
                  select: { studentId: true },
                },
              },
            }),
            [],
            'Error fetching PT users',
          ),
          this.safeQuery(
            this.prisma.user.groupBy({
              by: ['goal'],
              _count: { id: true },
              where: { NOT: { goal: null } },
            }),
            [],
            'Failed to group users by goal',
          ),
        ]),
      ]);

      let totalUsers = 0;
      let totalPts = 0;
      let totalAdmins = 0;
      for (const group of roleGroups) {
        if (group.role === 'USER') totalUsers = group._count.id;
        else if (group.role === 'PT') totalPts = group._count.id;
        else if (group.role === 'ADMIN') totalAdmins = group._count.id;
      }

      const goalDistribution = usersWithGoals
        .filter((g) => Boolean(g.goal))
        .map((g) => ({
          goal: g.goal || 'Khác',
          count: g._count.id,
        }));

      const allPtStudentIds = Array.from(
        new Set(
          ptUsers.flatMap((pt) =>
            (pt.trainerProfiles ?? []).map((sp) => sp.studentId),
          ),
        ),
      );

      const workoutCountByStudent = new Map<string, number>();
      if (allPtStudentIds.length > 0) {
        try {
          const workoutGroups = await this.prisma.workoutSchedule.groupBy({
            by: ['studentId'],
            where: { studentId: { in: allPtStudentIds } },
            _count: { id: true },
          });
          for (const row of workoutGroups) {
            workoutCountByStudent.set(row.studentId, row._count.id);
          }
        } catch (err) {
          this.logger.error('Error grouping PT student workouts:', err);
        }
      }

      const ptPerformance = ptUsers.map((pt) => {
        const profiles = pt.trainerProfiles ?? [];
        const workoutCount = profiles.reduce(
          (sum, sp) => sum + (workoutCountByStudent.get(sp.studentId) ?? 0),
          0,
        );

        return {
          ptId: pt.id,
          fullName: pt.fullName || 'Huấn luyện viên',
          email: pt.email,
          avatarUrl: pt.avatarUrl || undefined,
          activeStudentsCount: profiles.length,
          workoutCount,
        };
      });

      const safeRecentUsers = recentUsers.map((u) => ({
        ...u,
        avatarUrl: u.avatarUrl || undefined,
        createdAt: u.createdAt
          ? new Date(u.createdAt).toISOString()
          : new Date().toISOString(),
      }));

      const safeRecentApplications = recentApplications.map((a) => {
        const userObj = a.user;
        return {
          id: a.id,
          fullName: userObj?.fullName || 'Huấn luyện viên',
          email: userObj?.email || 'N/A',
          status: a.status,
          createdAt: a.createdAt
            ? new Date(a.createdAt).toISOString()
            : new Date().toISOString(),
        };
      });

      return {
        overview: {
          totalUsers,
          totalPts,
          totalAdmins,
          totalAccounts: totalUsers + totalPts + totalAdmins,
          totalExercises,
          totalFoods,
          totalMealLogs,
          totalWorkouts,
        },
        ptPerformance,
        goalDistribution,
        recentUsers: safeRecentUsers,
        recentApplications: safeRecentApplications,
      };
    } catch (error) {
      this.logger.error('Failed to get analytics overview:', error);
      return {
        overview: {
          totalUsers: 0,
          totalPts: 0,
          totalAdmins: 0,
          totalAccounts: 0,
          totalExercises: 0,
          totalFoods: 0,
          totalMealLogs: 0,
          totalWorkouts: 0,
        },
        ptPerformance: [],
        goalDistribution: [],
        recentUsers: [],
        recentApplications: [],
      };
    }
  }
}
