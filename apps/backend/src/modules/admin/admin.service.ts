import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
  Optional,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import {
  sqlCacheableAvatarUrl,
  toCacheableAvatarUrl,
} from '../../common/utils/media-url.util';
import {
  Prisma,
  Role,
  type ExerciseLibrary,
  type FoodLibrary,
} from '@prisma/client';
import { NotificationsService } from '../notifications/notifications.service';
import { WorkoutService } from '../workout/workout.service';
import { invalidateRoleCache } from '../auth/roles.guard';
import type {
  AdminAnalyticsData,
  AdminPtApplication,
  AdminStats,
  AdminUserItem,
  AdminUserRole,
  AdminUsersResponse,
  AnalyticsGoalDistributionItem,
  AnalyticsPtPerformanceItem,
  AnalyticsRecentApplication,
  AnalyticsRecentUser,
  PtApplicationStatus,
} from '@repo/types';

const ANALYTICS_CACHE_TTL_MS = 30_000;
const ANALYTICS_CACHE_MAX_ENTRIES = 1;
const ANALYTICS_CACHE_KEY = 'overview';

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

interface PtApplicationRawRow {
  id: string;
  userId: string;
  experienceYears: number | bigint;
  specialties: string[] | null;
  certificateUrl: string | null;
  bio: string | null;
  status: string;
  adminNote: string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
  userFullName: string | null;
  userEmail: string | null;
  userPhone: string | null;
  userAvatarUrl: string | null;
}

interface AdminStatsRawRow {
  totalUsers: number | bigint;
  totalPts: number | bigint;
  totalAdmins: number | bigint;
  pendingApps: number | bigint;
  approvedApps: number | bigint;
  rejectedApps: number | bigint;
  totalExercises: number | bigint;
  totalFoods: number | bigint;
}

interface UserListJsonItem {
  id?: string;
  fullName?: string | null;
  email?: string | null;
  phone?: string | null;
  avatarUrl?: string | null;
  role?: string | null;
  goal?: string | null;
  gender?: string | null;
  createdAt?: Date | string | null;
  activePackageId?: string | null;
  packageTitle?: string | null;
  packageRemainingSessions?: number | bigint | null;
  packageTotalSessions?: number | bigint | null;
  coachName?: string | null;
}

interface UsersQueryRawRow {
  totalCount: number | bigint;
  rows: UserListJsonItem[] | string | null;
}

interface AnalyticsGoalRawItem {
  goal?: string | null;
  count?: number | bigint | null;
}

interface AnalyticsRecentUserRawItem {
  id?: string;
  fullName?: string | null;
  email?: string | null;
  role?: string | null;
  avatarUrl?: string | null;
  createdAt?: Date | string | null;
}

interface AnalyticsRecentAppRawItem {
  id?: string;
  fullName?: string | null;
  email?: string | null;
  status?: string | null;
  createdAt?: Date | string | null;
}

interface AnalyticsPtPerformanceRawItem {
  ptId?: string;
  fullName?: string | null;
  email?: string | null;
  avatarUrl?: string | null;
  activeStudentsCount?: number | bigint | null;
  workoutCount?: number | bigint | null;
}

interface AnalyticsOverviewRawRow {
  totalUsers: number | bigint;
  totalPts: number | bigint;
  totalAdmins: number | bigint;
  totalExercises: number | bigint;
  totalFoods: number | bigint;
  totalMealLogs: number | bigint;
  totalWorkouts: number | bigint;
  goalDistribution: AnalyticsGoalRawItem[] | string | null;
  recentUsers: AnalyticsRecentUserRawItem[] | string | null;
  recentApplications: AnalyticsRecentAppRawItem[] | string | null;
  ptPerformance: AnalyticsPtPerformanceRawItem[] | string | null;
}

interface AnalyticsFetchResult {
  data: AdminAnalyticsData;
  cacheable: boolean;
}

interface AdminExercisesQueryRawRow {
  total: number | bigint;
  rows: ExerciseLibrary[] | string | null;
}

type AdminFoodJsonRow = Omit<FoodLibrary, 'createdAt'> & {
  createdAt: Date | string;
};

interface AdminFoodsQueryRawRow {
  total: number | bigint;
  rows: AdminFoodJsonRow[] | string | null;
}

const isUnknownArray = (val: unknown): val is unknown[] => Array.isArray(val);

@Injectable()
export class AdminService {
  private readonly logger = new Logger(AdminService.name);
  private readonly analyticsCache = new Map<
    string,
    CacheEntry<AdminAnalyticsData>
  >();
  private analyticsCacheVersion = 0;
  private analyticsInFlight: Promise<AdminAnalyticsData> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsService: NotificationsService,
    @Optional() private readonly workoutService?: WorkoutService,
  ) {}

  /** Clears the cached analytics overview after admin mutations. */
  invalidateAnalyticsCache(): void {
    this.analyticsCache.clear();
    this.analyticsCacheVersion += 1;
    this.analyticsInFlight = null;
  }

  private getCachedAnalytics(): AdminAnalyticsData | null {
    const entry = this.analyticsCache.get(ANALYTICS_CACHE_KEY);
    if (!entry) return null;
    if (Date.now() >= entry.expiresAt) {
      this.analyticsCache.delete(ANALYTICS_CACHE_KEY);
      return null;
    }
    return entry.value;
  }

  private setCachedAnalytics(value: AdminAnalyticsData): void {
    if (this.analyticsCache.size >= ANALYTICS_CACHE_MAX_ENTRIES) {
      const oldest = this.analyticsCache.keys().next();
      if (!oldest.done) {
        this.analyticsCache.delete(oldest.value);
      }
    }
    this.analyticsCache.set(ANALYTICS_CACHE_KEY, {
      value,
      expiresAt: Date.now() + ANALYTICS_CACHE_TTL_MS,
    });
  }

  private normalizeTimestampToDate(value: unknown): Date {
    if (value instanceof Date) {
      return Number.isNaN(value.getTime()) ? new Date() : value;
    }
    if (typeof value === 'string' && value.trim()) {
      const trimmed = value.trim();
      const hasTz = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed);
      const parsed = new Date(hasTz ? trimmed : `${trimmed}Z`);
      return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
    }
    if (typeof value === 'number' && Number.isFinite(value)) {
      return new Date(value);
    }
    return new Date();
  }

  private parseJsonArray<T extends object>(
    value: T[] | string | null | undefined,
  ): T[] {
    if (Array.isArray(value)) {
      return value;
    }
    if (typeof value === 'string') {
      try {
        const parsed: unknown = JSON.parse(value);
        if (!isUnknownArray(parsed)) {
          return [];
        }
        return parsed.filter(
          (item): item is T => typeof item === 'object' && item !== null,
        );
      } catch {
        return [];
      }
    }
    return [];
  }

  private toAdminUserRole(value: string | null | undefined): AdminUserRole {
    if (value === 'ADMIN' || value === 'PT' || value === 'USER') {
      return value;
    }
    return 'USER';
  }

  private toPtApplicationStatus(
    value: string | null | undefined,
  ): PtApplicationStatus {
    if (value === 'APPROVED' || value === 'REJECTED' || value === 'PENDING') {
      return value;
    }
    return 'PENDING';
  }

  private toPrismaRole(value: string): Role | null {
    if (value === Role.ADMIN) return Role.ADMIN;
    if (value === Role.PT) return Role.PT;
    if (value === Role.USER) return Role.USER;
    return null;
  }

  // 1. PT APPLICATIONS
  async getPtApplications(
    status?: string,
    lite = false,
  ): Promise<AdminPtApplication[]> {
    const statusFilter = status && status !== 'ALL' ? status : undefined;

    try {
      const whereSql = statusFilter
        ? Prisma.sql`WHERE pa.status::text = ${statusFilter}`
        : Prisma.empty;

      const rows = await this.prisma.$queryRaw<PtApplicationRawRow[]>(
        Prisma.sql`
          SELECT
            pa.id,
            pa."userId",
            pa."experienceYears",
            pa.specialties,
            ${lite ? Prisma.sql`NULL::text` : Prisma.sql`pa."certificateUrl"`} AS "certificateUrl",
            ${lite ? Prisma.sql`NULL::text` : Prisma.sql`pa.bio`} AS bio,
            pa.status::text AS status,
            ${lite ? Prisma.sql`NULL::text` : Prisma.sql`pa."adminNote"`} AS "adminNote",
            pa."createdAt",
            pa."updatedAt",
            u."fullName" AS "userFullName",
            u.email AS "userEmail",
            u.phone AS "userPhone",
            ${lite ? Prisma.sql`NULL::text` : sqlCacheableAvatarUrl('u.id', 'u."avatarUrl"')} AS "userAvatarUrl"
          FROM pt_applications pa
          LEFT JOIN users u ON u.id = pa."userId"
          ${whereSql}
          ORDER BY pa."createdAt" DESC
          LIMIT 100
        `,
      );

      return rows.map((app) => ({
        id: app.id,
        userId: app.userId,
        fullName: app.userFullName || 'Huấn luyện viên',
        email: app.userEmail || 'N/A',
        phone: app.userPhone || undefined,
        avatarUrl: app.userAvatarUrl || undefined,
        experienceYears: Number(app.experienceYears ?? 0),
        specialties: Array.isArray(app.specialties) ? app.specialties : [],
        certificateUrl: app.certificateUrl || undefined,
        bio: app.bio || undefined,
        status: this.toPtApplicationStatus(app.status),
        adminNote: app.adminNote || undefined,
        createdAt: this.normalizeTimestampToDate(app.createdAt).toISOString(),
        updatedAt: this.normalizeTimestampToDate(app.updatedAt).toISOString(),
      }));
    } catch (sqlError) {
      this.logger.warn(
        'Falling back to sequential Prisma query for PT applications:',
        sqlError instanceof Error ? sqlError.message : sqlError,
      );
    }

    try {
      let whereCondition: Prisma.PtApplicationWhereInput = {};
      if (statusFilter) {
        if (
          statusFilter !== 'PENDING' &&
          statusFilter !== 'APPROVED' &&
          statusFilter !== 'REJECTED'
        ) {
          return [];
        }
        whereCondition = { status: statusFilter };
      }

      const applications = await this.prisma.ptApplication.findMany({
        where: whereCondition,
        select: {
          id: true,
          userId: true,
          experienceYears: true,
          specialties: true,
          certificateUrl: !lite,
          bio: !lite,
          status: true,
          adminNote: !lite,
          createdAt: true,
          updatedAt: true,
          user: {
            select: {
              fullName: true,
              email: true,
              phone: true,
              avatarUrl: !lite,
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
          avatarUrl:
            toCacheableAvatarUrl(app.userId, userObj?.avatarUrl) || undefined,
          experienceYears: app.experienceYears,
          specialties: app.specialties,
          certificateUrl: app.certificateUrl || undefined,
          bio: app.bio || undefined,
          status: this.toPtApplicationStatus(app.status),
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
    this.invalidateAnalyticsCache();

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
    this.invalidateAnalyticsCache();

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
      const rows = await this.prisma.$queryRaw<AdminStatsRawRow[]>(
        Prisma.sql`
          SELECT
            u."totalUsers",
            u."totalPts",
            u."totalAdmins",
            pa."pendingApps",
            pa."approvedApps",
            pa."rejectedApps",
            (SELECT COUNT(*)::int FROM exercise_libraries) AS "totalExercises",
            (SELECT COUNT(*)::int FROM food_libraries) AS "totalFoods"
          FROM (
            SELECT
              COUNT(*)::int AS "totalUsers",
              COUNT(*) FILTER (WHERE role::text = 'PT')::int AS "totalPts",
              COUNT(*) FILTER (WHERE role::text = 'ADMIN')::int AS "totalAdmins"
            FROM users
          ) u,
          (
            SELECT
              COUNT(*) FILTER (WHERE status::text = 'PENDING')::int AS "pendingApps",
              COUNT(*) FILTER (WHERE status::text = 'APPROVED')::int AS "approvedApps",
              COUNT(*) FILTER (WHERE status::text = 'REJECTED')::int AS "rejectedApps"
            FROM pt_applications
          ) pa
        `,
      );

      const row = rows[0];
      return {
        totalUsers: Number(row?.totalUsers ?? 0),
        totalPts: Number(row?.totalPts ?? 0),
        totalAdmins: Number(row?.totalAdmins ?? 0),
        pendingApps: Number(row?.pendingApps ?? 0),
        approvedApps: Number(row?.approvedApps ?? 0),
        rejectedApps: Number(row?.rejectedApps ?? 0),
        totalExercises: Number(row?.totalExercises ?? 0),
        totalFoods: Number(row?.totalFoods ?? 0),
      };
    } catch (sqlError) {
      this.logger.warn(
        'Falling back to sequential Prisma query for admin stats:',
        sqlError instanceof Error ? sqlError.message : sqlError,
      );
    }

    try {
      const roleGroups = await this.safeQuery(
        this.prisma.user.groupBy({ by: ['role'], _count: { id: true } }),
        [],
        'Error fetching admin stats role counts',
      );
      const appGroups = await this.safeQuery(
        this.prisma.ptApplication.groupBy({
          by: ['status'],
          _count: { id: true },
        }),
        [],
        'Error fetching admin stats application counts',
      );
      const totalExercises = await this.safeQuery(
        this.prisma.exerciseLibrary.count(),
        0,
      );
      const totalFoods = await this.safeQuery(
        this.prisma.foodLibrary.count(),
        0,
      );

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
  }): Promise<AdminUsersResponse> {
    const parsedPage = Number(params?.page);
    const page = Number.isFinite(parsedPage)
      ? Math.max(1, Math.floor(parsedPage))
      : 1;
    const parsedLimit = Number(params?.limit);
    const limit =
      Number.isFinite(parsedLimit) && parsedLimit !== 0
        ? Math.min(50, Math.max(1, Math.floor(parsedLimit)))
        : 10;
    const skip = (page - 1) * limit;
    const roleFilter =
      params?.role && params.role !== 'ALL' ? params.role : undefined;
    const trimmedSearch = params?.search?.trim() || '';

    try {
      const conditions: Prisma.Sql[] = [];
      if (roleFilter) {
        conditions.push(Prisma.sql`u.role::text = ${roleFilter}`);
      }
      if (trimmedSearch) {
        const likePattern = `%${trimmedSearch.replace(/[!%_]/g, '!$&')}%`;
        conditions.push(
          Prisma.sql`(
            u."fullName" ILIKE ${likePattern} ESCAPE '!'
            OR u.email ILIKE ${likePattern} ESCAPE '!'
            OR u.phone ILIKE ${likePattern} ESCAPE '!'
          )`,
        );
      }

      const whereSql =
        conditions.length > 0
          ? Prisma.sql`WHERE ${Prisma.join(conditions, ' AND ')}`
          : Prisma.empty;

      const rawRows = await this.prisma.$queryRaw<UsersQueryRawRow[]>(
        Prisma.sql`
          WITH matching_users AS (
            SELECT
              u.id,
              u."fullName",
              u.email,
              u.phone,
              ${sqlCacheableAvatarUrl('u.id', 'u."avatarUrl"')} AS "avatarUrl",
              u.role::text AS role,
              u.goal,
              u.gender::text AS gender,
              u."createdAt"
            FROM users u
            ${whereSql}
          ),
          total_cte AS (
            SELECT COUNT(*)::int AS total FROM matching_users
          ),
          paged_users AS (
            SELECT *
            FROM matching_users
            ORDER BY "createdAt" DESC, id ASC
            LIMIT ${limit} OFFSET ${skip}
          )
          SELECT
            tc.total AS "totalCount",
            COALESCE(
              (
                SELECT json_agg(
                  row_to_json(r)
                  ORDER BY r."createdAt" DESC, r.id ASC
                )
                FROM (
                  SELECT
                    pu.id,
                    pu."fullName",
                    pu.email,
                    pu.phone,
                    pu."avatarUrl",
                    pu.role,
                    pu.goal,
                    pu.gender,
                    pu."createdAt",
                    mp.id AS "activePackageId",
                    gp.title AS "packageTitle",
                    mp."remainingSessions" AS "packageRemainingSessions",
                    mp."totalSessions" AS "packageTotalSessions",
                    trainer."fullName" AS "coachName"
                  FROM paged_users pu
                  LEFT JOIN LATERAL (
                    SELECT m.id, m."totalSessions", m."remainingSessions", m."packageId"
                    FROM member_packages m
                    WHERE m."userId" = pu.id AND m."isActive" = true
                    ORDER BY m."startDate" DESC
                    LIMIT 1
                  ) mp ON true
                  LEFT JOIN gym_packages gp ON gp.id = mp."packageId"
                  LEFT JOIN LATERAL (
                    SELECT sp."trainerId"
                    FROM student_profiles sp
                    WHERE sp."studentId" = pu.id
                    ORDER BY sp."assignedAt" DESC
                    LIMIT 1
                  ) sp ON true
                  LEFT JOIN users trainer ON trainer.id = sp."trainerId"
                ) r
              ),
              '[]'::json
            ) AS rows
          FROM total_cte tc
        `,
      );

      const resultRow = rawRows[0];
      const total = Number(resultRow?.totalCount ?? 0);
      const parsedUsers = this.parseJsonArray<UserListJsonItem>(
        resultRow?.rows,
      );

      const data: AdminUserItem[] = parsedUsers.map((u) => ({
        id: String(u.id ?? ''),
        fullName: u.fullName || 'Người dùng',
        email: u.email || 'N/A',
        phone: u.phone || undefined,
        avatarUrl: u.avatarUrl || undefined,
        role: this.toAdminUserRole(u.role),
        goal: u.goal || undefined,
        gender: u.gender || undefined,
        createdAt: this.normalizeTimestampToDate(u.createdAt).toISOString(),
        coachName: u.coachName || undefined,
        activePackage: u.activePackageId
          ? {
              title: u.packageTitle || 'Gói tập',
              remainingSessions: Number(u.packageRemainingSessions ?? 0),
              totalSessions: Number(u.packageTotalSessions ?? 0),
            }
          : undefined,
      }));

      return {
        data,
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      };
    } catch (sqlError) {
      this.logger.warn(
        'Falling back to sequential Prisma query for users:',
        sqlError instanceof Error ? sqlError.message : sqlError,
      );
    }

    try {
      const where: Prisma.UserWhereInput = {};
      if (roleFilter) {
        const prismaRole = this.toPrismaRole(roleFilter);
        if (!prismaRole) {
          return {
            data: [],
            total: 0,
            page,
            limit,
            totalPages: 1,
          };
        }
        where.role = prismaRole;
      }

      if (trimmedSearch) {
        where.OR = [
          { fullName: { contains: trimmedSearch, mode: 'insensitive' } },
          { email: { contains: trimmedSearch, mode: 'insensitive' } },
          { phone: { contains: trimmedSearch, mode: 'insensitive' } },
        ];
      }

      const users = await this.prisma.user.findMany({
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
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip,
        take: limit,
      });
      const total = await this.prisma.user.count({ where });

      return {
        data: users.map((u) => ({
          id: u.id,
          fullName: u.fullName || 'Người dùng',
          email: u.email || 'N/A',
          phone: u.phone || undefined,
          avatarUrl: toCacheableAvatarUrl(u.id, u.avatarUrl) || undefined,
          role: this.toAdminUserRole(u.role),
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
    this.invalidateAnalyticsCache();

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
    invalidateRoleCache(id);
    this.invalidateAnalyticsCache();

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
    const category =
      params?.category && params.category !== 'ALL'
        ? params.category
        : undefined;
    const search = params?.search?.trim() || '';

    if (typeof this.prisma.$queryRaw === 'function') {
      try {
        const conditions: Prisma.Sql[] = [];
        if (category) {
          conditions.push(Prisma.sql`el.category = ${category}`);
        }
        if (search) {
          const likePattern = `%${search.replace(/[!%_]/g, '!$&')}%`;
          conditions.push(
            Prisma.sql`(
              el.name ILIKE ${likePattern} ESCAPE '!'
              OR el.equipment ILIKE ${likePattern} ESCAPE '!'
            )`,
          );
        }

        const whereSql =
          conditions.length > 0
            ? Prisma.sql`WHERE ${Prisma.join(conditions, ' AND ')}`
            : Prisma.empty;

        const rawRows = await this.prisma.$queryRaw<
          AdminExercisesQueryRawRow[]
        >(
          Prisma.sql`
            WITH matching AS (
              SELECT
                el.id,
                el.name,
                el.category,
                el.force,
                el.level,
                el.mechanic,
                el.equipment,
                el."primaryMuscles",
                el."secondaryMuscles",
                el.instructions,
                el."setupImageUrl",
                el."startImageUrl"
              FROM exercise_libraries el
              ${whereSql}
            ),
            total_cte AS (
              SELECT COUNT(*)::int AS total FROM matching
            ),
            paged AS (
              SELECT *
              FROM matching
              ORDER BY name ASC
              LIMIT ${limit} OFFSET ${skip}
            )
            SELECT
              t.total,
              COALESCE(
                (SELECT json_agg(row_to_json(p) ORDER BY p.name ASC) FROM paged p),
                '[]'::json
              ) AS rows
            FROM total_cte t
          `,
        );

        const aggregated = rawRows?.[0];
        if (aggregated) {
          const total = Number(aggregated.total ?? 0);
          const exercises = this.parseJsonArray<ExerciseLibrary>(
            aggregated.rows,
          );
          return {
            data: exercises,
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit),
          };
        }
      } catch (sqlErr) {
        this.logger.warn(
          `Admin getExercises SQL fallback: ${(sqlErr as Error)?.message || sqlErr}`,
        );
      }
    }

    const where: Prisma.ExerciseLibraryWhereInput = {};
    if (category) {
      where.category = category;
    }
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { equipment: { contains: search, mode: 'insensitive' } },
      ];
    }

    const exercises = await this.prisma.exerciseLibrary.findMany({
      where,
      orderBy: { name: 'asc' },
      skip,
      take: limit,
    });
    const total =
      skip === 0 && exercises.length < limit
        ? exercises.length
        : await this.prisma.exerciseLibrary.count({ where });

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
    this.invalidateAnalyticsCache();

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
    this.invalidateAnalyticsCache();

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
    this.invalidateAnalyticsCache();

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
    const category =
      params?.category && params.category !== 'ALL'
        ? params.category
        : undefined;
    const search = params?.search?.trim() || '';

    if (typeof this.prisma.$queryRaw === 'function') {
      try {
        const conditions: Prisma.Sql[] = [];
        if (category) {
          conditions.push(
            Prisma.sql`LOWER(COALESCE(fl.category, '')) = LOWER(${category})`,
          );
        }
        if (search) {
          const likePattern = `%${search.replace(/[!%_]/g, '!$&')}%`;
          conditions.push(Prisma.sql`fl.name ILIKE ${likePattern} ESCAPE '!'`);
        }

        const whereSql =
          conditions.length > 0
            ? Prisma.sql`WHERE ${Prisma.join(conditions, ' AND ')}`
            : Prisma.empty;

        const rawRows = await this.prisma.$queryRaw<AdminFoodsQueryRawRow[]>(
          Prisma.sql`
            WITH matching AS (
              SELECT
                fl.id,
                fl.name,
                fl."caloriesPer100g",
                fl."proteinPer100g",
                fl."carbsPer100g",
                fl."fatPer100g",
                fl."fiberPer100g",
                fl.category,
                fl."imageUrl",
                fl."createdAt"
              FROM food_libraries fl
              ${whereSql}
            ),
            total_cte AS (
              SELECT COUNT(*)::int AS total FROM matching
            ),
            paged AS (
              SELECT *
              FROM matching
              ORDER BY name ASC
              LIMIT ${limit} OFFSET ${skip}
            )
            SELECT
              t.total,
              COALESCE(
                (SELECT json_agg(row_to_json(p) ORDER BY p.name ASC) FROM paged p),
                '[]'::json
              ) AS rows
            FROM total_cte t
          `,
        );

        const aggregated = rawRows?.[0];
        if (aggregated) {
          const total = Number(aggregated.total ?? 0);
          const rawFoods = this.parseJsonArray<AdminFoodJsonRow>(
            aggregated.rows,
          );
          const foods: FoodLibrary[] = rawFoods.map((food) => ({
            ...food,
            createdAt: this.normalizeTimestampToDate(food.createdAt),
          }));
          return {
            data: foods,
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit) || 1,
          };
        }
      } catch (sqlErr) {
        this.logger.warn(
          `Admin getFoods SQL fallback: ${(sqlErr as Error)?.message || sqlErr}`,
        );
      }
    }

    const where: Prisma.FoodLibraryWhereInput = {};
    if (category) {
      where.category = { equals: category, mode: 'insensitive' };
    }
    if (search) {
      where.name = { contains: search, mode: 'insensitive' };
    }

    const foods = await this.prisma.foodLibrary.findMany({
      where,
      orderBy: { name: 'asc' },
      skip,
      take: limit,
    });
    const total =
      skip === 0 && foods.length < limit
        ? foods.length
        : await this.prisma.foodLibrary.count({ where });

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

    this.invalidateAnalyticsCache();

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

    this.invalidateAnalyticsCache();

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
    this.invalidateAnalyticsCache();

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
  async getAnalyticsOverview(): Promise<AdminAnalyticsData> {
    const cached = this.getCachedAnalytics();
    if (cached) {
      return cached;
    }

    if (this.analyticsInFlight) {
      return this.analyticsInFlight;
    }

    const versionAtStart = this.analyticsCacheVersion;
    const requestPromise = this.fetchAnalyticsOverview()
      .then((result) => {
        if (result.cacheable && this.analyticsCacheVersion === versionAtStart) {
          this.setCachedAnalytics(result.data);
        }
        return result.data;
      })
      .finally(() => {
        if (this.analyticsInFlight === requestPromise) {
          this.analyticsInFlight = null;
        }
      });

    this.analyticsInFlight = requestPromise;
    return requestPromise;
  }

  private async fetchAnalyticsOverview(): Promise<AnalyticsFetchResult> {
    try {
      const rows = await this.prisma.$queryRaw<AnalyticsOverviewRawRow[]>(
        Prisma.sql`
          WITH
          role_counts AS (
            SELECT
              COUNT(*) FILTER (WHERE role::text = 'USER')::int AS "totalUsers",
              COUNT(*) FILTER (WHERE role::text = 'PT')::int AS "totalPts",
              COUNT(*) FILTER (WHERE role::text = 'ADMIN')::int AS "totalAdmins"
            FROM users
          ),
          goal_dist AS (
            SELECT
              goal,
              COUNT(*)::int AS count
            FROM users
            WHERE goal IS NOT NULL AND goal <> ''
            GROUP BY goal
            ORDER BY count DESC, goal ASC
          ),
          recent_users AS (
            SELECT
              id,
              "fullName",
              email,
              role::text AS role,
              ${sqlCacheableAvatarUrl('users.id', 'users."avatarUrl"')} AS "avatarUrl",
              "createdAt"
            FROM users
            ORDER BY "createdAt" DESC, id ASC
            LIMIT 5
          ),
          recent_apps AS (
            SELECT
              pa.id,
              u."fullName",
              u.email,
              pa.status::text AS status,
              pa."createdAt"
            FROM pt_applications pa
            LEFT JOIN users u ON u.id = pa."userId"
            ORDER BY pa."createdAt" DESC, pa.id ASC
            LIMIT 5
          ),
          pt_stats AS (
            SELECT
              u.id AS "ptId",
              u."fullName",
              u.email,
              ${sqlCacheableAvatarUrl('u.id', 'u."avatarUrl"')} AS "avatarUrl",
              COUNT(sp."studentId")::int AS "activeStudentsCount",
              COALESCE(SUM(ws_cnt.cnt), 0)::int AS "workoutCount"
            FROM users u
            LEFT JOIN student_profiles sp
              ON sp."trainerId" = u.id
              AND sp.status::text = 'APPROVED'
            LEFT JOIN LATERAL (
              SELECT COUNT(*)::int AS cnt
              FROM workout_schedules ws
              WHERE ws."studentId" = sp."studentId"
            ) ws_cnt ON sp."studentId" IS NOT NULL
            WHERE u.role::text = 'PT'
            GROUP BY u.id, u."fullName", u.email, u."avatarUrl"
            ORDER BY "activeStudentsCount" DESC, "workoutCount" DESC, u.id ASC
            LIMIT 10
          )
          SELECT
            rc."totalUsers",
            rc."totalPts",
            rc."totalAdmins",
            (SELECT COUNT(*)::int FROM exercise_libraries) AS "totalExercises",
            (SELECT COUNT(*)::int FROM food_libraries) AS "totalFoods",
            (SELECT COUNT(*)::int FROM meal_logs) AS "totalMealLogs",
            (SELECT COUNT(*)::int FROM workout_schedules) AS "totalWorkouts",
            COALESCE(
              (
                SELECT json_agg(
                  row_to_json(gd)
                  ORDER BY gd.count DESC, gd.goal ASC
                )
                FROM goal_dist gd
              ),
              '[]'::json
            ) AS "goalDistribution",
            COALESCE(
              (
                SELECT json_agg(
                  row_to_json(ru)
                  ORDER BY ru."createdAt" DESC, ru.id ASC
                )
                FROM recent_users ru
              ),
              '[]'::json
            ) AS "recentUsers",
            COALESCE(
              (
                SELECT json_agg(
                  row_to_json(ra)
                  ORDER BY ra."createdAt" DESC, ra.id ASC
                )
                FROM recent_apps ra
              ),
              '[]'::json
            ) AS "recentApplications",
            COALESCE(
              (
                SELECT json_agg(
                  row_to_json(ps)
                  ORDER BY ps."activeStudentsCount" DESC, ps."workoutCount" DESC, ps."ptId" ASC
                )
                FROM pt_stats ps
              ),
              '[]'::json
            ) AS "ptPerformance"
          FROM role_counts rc
        `,
      );

      const raw = rows[0];
      const totalUsers = Number(raw?.totalUsers ?? 0);
      const totalPts = Number(raw?.totalPts ?? 0);
      const totalAdmins = Number(raw?.totalAdmins ?? 0);

      const goalDistribution: AnalyticsGoalDistributionItem[] =
        this.parseJsonArray<AnalyticsGoalRawItem>(raw?.goalDistribution)
          .filter((g) => Boolean(g.goal))
          .map((g) => ({
            goal: g.goal || 'Khác',
            count: Number(g.count ?? 0),
          }));

      const recentUsers: AnalyticsRecentUser[] =
        this.parseJsonArray<AnalyticsRecentUserRawItem>(raw?.recentUsers).map(
          (u) => ({
            id: String(u.id ?? ''),
            fullName: u.fullName || 'Người dùng',
            email: u.email || 'N/A',
            role: String(u.role || 'USER'),
            avatarUrl:
              toCacheableAvatarUrl(String(u.id ?? ''), u.avatarUrl) ||
              undefined,
            createdAt: this.normalizeTimestampToDate(u.createdAt).toISOString(),
          }),
        );

      const recentApplications: AnalyticsRecentApplication[] =
        this.parseJsonArray<AnalyticsRecentAppRawItem>(
          raw?.recentApplications,
        ).map((a) => ({
          id: String(a.id ?? ''),
          fullName: a.fullName || 'Huấn luyện viên',
          email: a.email || 'N/A',
          status: String(a.status || 'PENDING'),
          createdAt: this.normalizeTimestampToDate(a.createdAt).toISOString(),
        }));

      const ptPerformance: AnalyticsPtPerformanceItem[] =
        this.parseJsonArray<AnalyticsPtPerformanceRawItem>(
          raw?.ptPerformance,
        ).map((pt) => ({
          ptId: String(pt.ptId ?? ''),
          fullName: pt.fullName || 'Huấn luyện viên',
          email: pt.email || 'N/A',
          avatarUrl: pt.avatarUrl || undefined,
          activeStudentsCount: Number(pt.activeStudentsCount ?? 0),
          workoutCount: Number(pt.workoutCount ?? 0),
        }));

      return {
        data: {
          overview: {
            totalUsers,
            totalPts,
            totalAdmins,
            totalAccounts: totalUsers + totalPts + totalAdmins,
            totalExercises: Number(raw?.totalExercises ?? 0),
            totalFoods: Number(raw?.totalFoods ?? 0),
            totalMealLogs: Number(raw?.totalMealLogs ?? 0),
            totalWorkouts: Number(raw?.totalWorkouts ?? 0),
          },
          ptPerformance,
          goalDistribution,
          recentUsers,
          recentApplications,
        },
        cacheable: true,
      };
    } catch (sqlError) {
      this.logger.warn(
        'Falling back to sequential Prisma queries for analytics overview:',
        sqlError instanceof Error ? sqlError.message : sqlError,
      );
      return this.fetchAnalyticsOverviewSequentialFallback();
    }
  }

  private async fetchAnalyticsOverviewSequentialFallback(): Promise<AnalyticsFetchResult> {
    try {
      let failedQueries = 0;
      const runSeq = async <T>(
        query: Promise<T>,
        fallback: T,
        logContext?: string,
      ): Promise<T> => {
        try {
          return await query;
        } catch (err) {
          failedQueries += 1;
          if (logContext) {
            this.logger.error(`${logContext}:`, err);
          }
          return fallback;
        }
      };

      const roleGroups = await runSeq(
        this.prisma.user.groupBy({ by: ['role'], _count: { id: true } }),
        [],
        'Error fetching overview role counts',
      );
      const totalExercises = await runSeq(
        this.prisma.exerciseLibrary.count(),
        0,
      );
      const totalFoods = await runSeq(this.prisma.foodLibrary.count(), 0);
      const totalMealLogs = await runSeq(this.prisma.mealLog.count(), 0);
      const totalWorkouts = await runSeq(
        this.prisma.workoutSchedule.count(),
        0,
      );
      const recentUsers = await runSeq(
        this.prisma.user.findMany({
          take: 5,
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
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
      );
      const recentApplications = await runSeq(
        this.prisma.ptApplication.findMany({
          take: 5,
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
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
      );
      const ptUsers = await runSeq(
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
      );
      const usersWithGoals = await runSeq(
        this.prisma.user.groupBy({
          by: ['goal'],
          _count: { id: true },
          where: { NOT: { goal: null } },
        }),
        [],
        'Failed to group users by goal',
      );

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
        const workoutGroups = await runSeq(
          this.prisma.workoutSchedule.groupBy({
            by: ['studentId'],
            where: { studentId: { in: allPtStudentIds } },
            _count: { id: true },
          }),
          [],
          'Error grouping PT student workouts',
        );
        for (const row of workoutGroups) {
          workoutCountByStudent.set(row.studentId, row._count.id);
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
          avatarUrl: toCacheableAvatarUrl(pt.id, pt.avatarUrl) || undefined,
          activeStudentsCount: profiles.length,
          workoutCount,
        };
      });

      const safeRecentUsers = recentUsers.map((u) => ({
        ...u,
        avatarUrl: toCacheableAvatarUrl(u.id, u.avatarUrl) || undefined,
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
        data: {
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
        },
        cacheable: failedQueries === 0,
      };
    } catch (error) {
      this.logger.error('Failed to get analytics overview:', error);
      return {
        data: {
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
        },
        cacheable: false,
      };
    }
  }
}
