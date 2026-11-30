import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type {
  BindPtDto,
  PTCodeQrData,
  PTDashboardData,
  PTPendingStudentRequest,
  SendInviteDto,
  UpdateStudentSessionsDto,
} from '@repo/types';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  isCacheableMediaProxyUrl,
  toCacheableAvatarUrl,
} from '../../../common/utils/media-url.util';
import { NotificationsService } from '../../notifications/notifications.service';
import {
  DEFAULT_AVATAR_URL,
  DEFAULT_MEAL_IMAGE_URL,
  PendingProfileRow,
  ScheduleWithStudentRow,
  UpdatePtProfileInput,
  buildPtCode,
  ensureDefaultGymPackage,
  formatScheduleSessionItems,
  getVietnamDayWindow,
  mapPendingStudentRequest,
  normalizeJsonDate,
  parseJsonArray,
  removeVietnameseTones,
  verifyPtOwnsStudent,
} from '../utils/pt.helper';

interface DashboardApprovedProfileRow {
  id: string;
  studentId: string;
  student: {
    id: string;
    fullName: string;
    avatarUrl: string | null;
    userPackages: Array<{
      totalSessions: number;
      remainingSessions: number;
    }>;
    mealLogs?: Array<{
      id: string;
      mealName: string;
      logDate: Date | string;
      totalCalories: number;
      totalProtein: number;
      totalCarbs: number;
      totalFat: number;
      reviews: Array<{ id: string; ptId: string; comment: string }>;
      items: Array<{
        id: string;
        foodName: string;
        weightInGram: number;
        calories: number;
      }>;
    }>;
  } | null;
}

interface DashboardApprovedProfileRawRow {
  id: string;
  studentId: string;
  student: {
    id: string;
    fullName: string;
    avatarUrl: string | null;
    userPackages?: Array<{
      totalSessions: number;
      remainingSessions: number;
    }>;
    mealLogs?: Array<{
      id: string;
      mealName: string;
      logDate: Date | string;
      totalCalories: number;
      totalProtein: number;
      totalCarbs: number;
      totalFat: number;
      reviews?: Array<{ id: string; ptId: string; comment: string }>;
      items?: Array<{
        id: string;
        foodName: string;
        weightInGram: number;
        calories: number;
      }>;
    }> | null;
  } | null;
}

interface DashboardPendingProfileRawRow {
  id: string;
  studentId: string;
  assignedAt: Date | string | null;
  status: string | null;
  student: {
    fullName: string | null;
    email: string | null;
    phone: string | null;
    avatarUrl: string | null;
  } | null;
}

interface DashboardScheduleRawRow {
  id: string;
  title: string;
  note: string | null;
  scheduledDate: Date | string;
  studentId: string;
  isCompleted: boolean;
}

interface DashboardScheduleRow {
  id: string;
  title: string;
  note: string | null;
  scheduledDate: Date;
  studentId: string;
  isCompleted: boolean;
}

interface DashboardAggregatedRawRow {
  coachFullName: string | null;
  coachAvatar: string | null;
  approvedProfiles: unknown;
  pendingProfiles: unknown;
  rawTodaySchedules: unknown;
}

interface DashboardSnapshot {
  ptUser: {
    fullName: string;
    avatarUrl?: string | null;
  } | null;
  approvedProfiles: DashboardApprovedProfileRow[];
  pendingProfiles: PendingProfileRow[];
  rawTodaySchedules: DashboardScheduleRow[];
}

interface ReconcileActivePackageRow {
  id: string;
  userId: string;
  remainingSessions: number;
  totalSessions: number;
}

interface PendingStudentRequestRawRow {
  id: string;
  studentId: string;
  assignedAt: Date | string | null;
  status: string;
  studentFullName: string | null;
  studentEmail: string | null;
  studentPhone: string | null;
  studentAvatarUrl: string | null;
}

interface PtProfileRawRow {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  avatarUrl: string | null;
  bio: string | null;
  experienceYears: number | null;
  specialties: string[] | null;
  certificateUrl: string | null;
  totalStudents: number | null;
}

@Injectable()
export class PtRosterService {
  private readonly logger = new Logger(PtRosterService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async verifyPtOwnsStudent(ptId: string, studentId: string): Promise<void> {
    return verifyPtOwnsStudent(this.prisma, ptId, studentId);
  }

  async getDashboardData(
    ptUserId: string,
    lite: boolean = false,
  ): Promise<PTDashboardData> {
    try {
      const { startOfDay: startOfToday, endOfDay: endOfToday } =
        getVietnamDayWindow();

      const { ptUser, approvedProfiles, pendingProfiles, rawTodaySchedules } =
        await this.fetchDashboardSnapshot(
          ptUserId,
          startOfToday,
          endOfToday,
          lite,
        );

      const coachName = ptUser ? `Coach ${ptUser.fullName}` : 'Coach PT';
      const coachAvatar = lite
        ? undefined
        : toCacheableAvatarUrl(ptUserId, ptUser?.avatarUrl) || undefined;

      const validApprovedProfiles = (approvedProfiles || []).filter((sp) =>
        Boolean(sp && sp.student),
      );

      const studentLookup = new Map(
        validApprovedProfiles.map((sp) => [sp.studentId, sp.student]),
      );

      const todaySchedules: ScheduleWithStudentRow[] = rawTodaySchedules.map(
        (ws) => {
          const student = studentLookup.get(ws.studentId);
          return {
            ...ws,
            student: student
              ? {
                  fullName: student.fullName,
                  avatarUrl: student.avatarUrl,
                  userPackages: student.userPackages,
                }
              : null,
          };
        },
      );

      const totalVipStudents = validApprovedProfiles.length;

      const reconciledRemaining = await this.reconcileCompletedSchedulesToday(
        todaySchedules,
        startOfToday,
        endOfToday,
        ptUser?.fullName,
      );

      let totalPackageSessionsCount = 0;
      let remainingSessionsSum = 0;

      const students = validApprovedProfiles.map((sp) => {
        const student = sp.student;
        const pkg = student?.userPackages?.[0];
        const totalSessions = pkg?.totalSessions ?? 0;
        const remainingSessions =
          reconciledRemaining.get(sp.studentId) ?? pkg?.remainingSessions ?? 0;

        totalPackageSessionsCount += totalSessions;
        remainingSessionsSum += remainingSessions;

        return {
          id: student?.id || sp.studentId,
          fullName: student?.fullName || 'Học viên',
          avatarUrl:
            toCacheableAvatarUrl(
              student?.id || sp.studentId,
              student?.avatarUrl,
            ) || DEFAULT_AVATAR_URL,
          packageName: pkg ? 'Gói PT 1:1' : 'Gói Tiêu chuẩn',
          remainingSessions,
          totalSessions,
          lastWorkoutDate: 'Hôm nay',
        };
      });

      const completedSessionsCount = Math.max(
        0,
        totalPackageSessionsCount - remainingSessionsSum,
      );

      const todaySessions = formatScheduleSessionItems(
        todaySchedules,
        reconciledRemaining,
      );
      const pendingMeals = lite
        ? []
        : this.extractPendingMeals(validApprovedProfiles);
      const pendingStudentRequests = (pendingProfiles || []).map((sp) =>
        mapPendingStudentRequest(sp),
      );

      return {
        coachName,
        coachAvatar,
        totalVipStudents,
        todaySessionsCount: todaySessions.length,
        completedSessionsCount,
        totalPackageSessionsCount,
        warningsCount: 0,
        pendingMealCount: pendingMeals.length,
        pendingStudentRequestsCount: pendingStudentRequests.length,
        pendingStudentRequests,
        todaySessions,
        pendingMeals,
        students,
      };
    } catch (error) {
      this.logger.error(
        `Failed to get PT dashboard data for user ${ptUserId}:`,
        error,
      );
      return {
        coachName: 'Coach PT',
        coachAvatar: undefined,
        totalVipStudents: 0,
        todaySessionsCount: 0,
        completedSessionsCount: 0,
        totalPackageSessionsCount: 0,
        warningsCount: 0,
        pendingMealCount: 0,
        pendingStudentRequestsCount: 0,
        pendingStudentRequests: [],
        todaySessions: [],
        pendingMeals: [],
        students: [],
      };
    }
  }

  private async fetchDashboardSnapshot(
    ptUserId: string,
    startOfToday: Date,
    endOfToday: Date,
    lite: boolean,
  ): Promise<DashboardSnapshot> {
    if (typeof this.prisma.$queryRaw === 'function') {
      try {
        const includeFullData = !lite;
        const rows = await this.prisma.$queryRaw<DashboardAggregatedRawRow[]>`
          SELECT
            u."fullName" AS "coachFullName",
            CASE
              WHEN ${includeFullData} THEN (
                CASE
                  WHEN u."avatarUrl" ~* '^data:image/(jpeg|jpg|png|webp|gif|avif);base64,'
                  THEN '/users/' || u."id" || '/avatar?v=' || substr(md5(u."id" || ':' || u."avatarUrl"), 1, 16)
                  ELSE u."avatarUrl"
                END
              )
              ELSE NULL
            END AS "coachAvatar",
            (
              SELECT COALESCE(json_agg(ap_row.item), '[]'::json)
              FROM (
                SELECT json_build_object(
                  'id', sp."id",
                  'studentId', sp."studentId",
                  'student', json_build_object(
                    'id', st."id",
                    'fullName', st."fullName",
                    'avatarUrl', CASE
                      WHEN st."avatarUrl" ~* '^data:image/(jpeg|jpg|png|webp|gif|avif);base64,'
                      THEN '/users/' || st."id" || '/avatar?v=' || substr(md5(st."id" || ':' || st."avatarUrl"), 1, 16)
                      ELSE st."avatarUrl"
                    END,
                    'userPackages', (
                      SELECT COALESCE(
                        json_agg(mp_row.item ORDER BY mp_row."startDate" DESC),
                        '[]'::json
                      )
                      FROM (
                        SELECT
                          mp."startDate",
                          json_build_object(
                            'totalSessions', mp."totalSessions",
                            'remainingSessions', mp."remainingSessions"
                          ) AS item
                        FROM "member_packages" mp
                        WHERE mp."userId" = st."id"
                          AND mp."isActive" = true
                        ORDER BY mp."startDate" DESC
                        LIMIT 1
                      ) mp_row
                    ),
                    'mealLogs', CASE
                      WHEN ${includeFullData} THEN (
                        SELECT COALESCE(
                          json_agg(ml_row.item ORDER BY ml_row."logDate" DESC),
                          '[]'::json
                        )
                        FROM (
                          SELECT
                            ml."logDate",
                            json_build_object(
                              'id', ml."id",
                              'mealName', ml."mealName",
                              'logDate', ml."logDate",
                              'totalCalories', ml."totalCalories",
                              'totalProtein', ml."totalProtein",
                              'totalCarbs', ml."totalCarbs",
                              'totalFat', ml."totalFat",
                              'reviews', (
                                SELECT COALESCE(
                                  json_agg(
                                    json_build_object(
                                      'id', mr."id",
                                      'ptId', mr."ptId",
                                      'comment', mr."comment"
                                    )
                                  ),
                                  '[]'::json
                                )
                                FROM "meal_reviews" mr
                                WHERE mr."mealLogId" = ml."id"
                              ),
                              'items', (
                                SELECT COALESCE(
                                  json_agg(
                                    json_build_object(
                                      'id', mi."id",
                                      'foodName', mi."foodName",
                                      'weightInGram', mi."weightInGram",
                                      'calories', mi."calories"
                                    )
                                  ),
                                  '[]'::json
                                )
                                FROM "meal_items" mi
                                WHERE mi."mealLogId" = ml."id"
                              )
                            ) AS item
                          FROM "meal_logs" ml
                          WHERE ${includeFullData}
                            AND ml."userId" = st."id"
                          ORDER BY ml."logDate" DESC
                          LIMIT 5
                        ) ml_row
                      )
                      ELSE NULL
                    END
                  )
                ) AS item
                FROM "student_profiles" sp
                JOIN "users" st ON st."id" = sp."studentId"
                WHERE sp."trainerId" = u."id"
                  AND sp."status"::text = 'APPROVED'
              ) ap_row
            ) AS "approvedProfiles",
            (
              SELECT COALESCE(
                json_agg(
                  json_build_object(
                    'id', sp."id",
                    'studentId', sp."studentId",
                    'assignedAt', sp."assignedAt",
                    'status', sp."status"::text,
                    'student', json_build_object(
                      'fullName', st."fullName",
                      'email', st."email",
                      'phone', st."phone",
                      'avatarUrl', CASE
                        WHEN st."avatarUrl" ~* '^data:image/(jpeg|jpg|png|webp|gif|avif);base64,'
                        THEN '/users/' || st."id" || '/avatar?v=' || substr(md5(st."id" || ':' || st."avatarUrl"), 1, 16)
                        ELSE st."avatarUrl"
                      END
                    )
                  )
                  ORDER BY sp."assignedAt" DESC
                ),
                '[]'::json
              )
              FROM "student_profiles" sp
              JOIN "users" st ON st."id" = sp."studentId"
              WHERE sp."trainerId" = u."id"
                AND sp."status"::text = 'PENDING'
            ) AS "pendingProfiles",
            (
              SELECT COALESCE(
                json_agg(
                  json_build_object(
                    'id', ws."id",
                    'title', ws."title",
                    'note', ws."note",
                    'scheduledDate', ws."scheduledDate",
                    'studentId', ws."studentId",
                    'isCompleted', ws."isCompleted"
                  )
                  ORDER BY ws."scheduledDate" ASC
                ),
                '[]'::json
              )
              FROM "workout_schedules" ws
              WHERE ws."scheduledDate" >= ${startOfToday}
                AND ws."scheduledDate" <= ${endOfToday}
                AND EXISTS (
                  SELECT 1
                  FROM "student_profiles" sp
                  WHERE sp."studentId" = ws."studentId"
                    AND sp."trainerId" = u."id"
                    AND sp."status"::text = 'APPROVED'
                )
            ) AS "rawTodaySchedules"
          FROM "users" u
          WHERE u."id" = ${ptUserId}
          LIMIT 1
        `;
        const row = rows?.[0];
        if (!row) {
          return {
            ptUser: null,
            approvedProfiles: [],
            pendingProfiles: [],
            rawTodaySchedules: [],
          };
        }

        return {
          ptUser: {
            fullName: row.coachFullName ?? '',
            avatarUrl: row.coachAvatar,
          },
          approvedProfiles: this.normalizeApprovedProfiles(
            row.approvedProfiles,
            lite,
          ),
          pendingProfiles: this.normalizePendingProfiles(row.pendingProfiles),
          rawTodaySchedules: this.normalizeTodaySchedules(
            row.rawTodaySchedules,
          ),
        };
      } catch (sqlErr) {
        this.logger.warn(
          `PT dashboard SQL fallback triggered for ${ptUserId}: ${(sqlErr as Error)?.message || sqlErr}`,
        );
        return this.fetchDashboardSnapshotSequential(
          ptUserId,
          startOfToday,
          endOfToday,
          lite,
        );
      }
    }

    return this.fetchDashboardSnapshotSequential(
      ptUserId,
      startOfToday,
      endOfToday,
      lite,
    );
  }

  private async fetchDashboardSnapshotSequential(
    ptUserId: string,
    startOfToday: Date,
    endOfToday: Date,
    lite: boolean,
  ): Promise<DashboardSnapshot> {
    // Sequential fallback keeps connection usage <= 1 on constrained pools
    const ptUser: { fullName: string; avatarUrl?: string | null } | null = lite
      ? await this.prisma.user.findUnique({
          where: { id: ptUserId },
          select: { fullName: true },
        })
      : await this.prisma.user.findUnique({
          where: { id: ptUserId },
          select: { fullName: true, avatarUrl: true },
        });

    const approvedStudentBaseSelect = {
      id: true,
      fullName: true,
      avatarUrl: true,
      userPackages: {
        where: { isActive: true },
        orderBy: { startDate: 'desc' as const },
        take: 1,
        select: {
          totalSessions: true,
          remainingSessions: true,
        },
      },
    };

    const approvedProfiles: DashboardApprovedProfileRow[] = lite
      ? await this.prisma.studentProfile.findMany({
          where: { trainerId: ptUserId, status: 'APPROVED' },
          select: {
            id: true,
            studentId: true,
            student: { select: approvedStudentBaseSelect },
          },
        })
      : await this.prisma.studentProfile.findMany({
          where: { trainerId: ptUserId, status: 'APPROVED' },
          select: {
            id: true,
            studentId: true,
            student: {
              select: {
                ...approvedStudentBaseSelect,
                mealLogs: {
                  take: 5,
                  orderBy: { logDate: 'desc' },
                  select: {
                    id: true,
                    mealName: true,
                    logDate: true,
                    totalCalories: true,
                    totalProtein: true,
                    totalCarbs: true,
                    totalFat: true,
                    reviews: {
                      select: { id: true, ptId: true, comment: true },
                    },
                    items: {
                      select: {
                        id: true,
                        foodName: true,
                        weightInGram: true,
                        calories: true,
                      },
                    },
                  },
                },
              },
            },
          },
        });

    const pendingProfiles = await this.prisma.studentProfile.findMany({
      where: {
        trainerId: ptUserId,
        status: 'PENDING',
      },
      select: {
        id: true,
        studentId: true,
        assignedAt: true,
        status: true,
        student: {
          select: {
            fullName: true,
            email: true,
            phone: true,
            avatarUrl: true,
          },
        },
      },
      orderBy: { assignedAt: 'desc' },
    });

    const rawTodaySchedules = await this.prisma.workoutSchedule.findMany({
      where: {
        scheduledDate: {
          gte: startOfToday,
          lte: endOfToday,
        },
        student: {
          studentProfiles: {
            some: {
              trainerId: ptUserId,
              status: 'APPROVED',
            },
          },
        },
      },
      select: {
        id: true,
        title: true,
        note: true,
        scheduledDate: true,
        studentId: true,
        isCompleted: true,
      },
      orderBy: { scheduledDate: 'asc' },
    });

    return {
      ptUser,
      approvedProfiles,
      pendingProfiles,
      rawTodaySchedules,
    };
  }

  private normalizeApprovedProfiles(
    raw: unknown,
    lite: boolean,
  ): DashboardApprovedProfileRow[] {
    const rows = parseJsonArray<DashboardApprovedProfileRawRow>(raw);
    return rows.map((sp) => {
      if (!sp.student) {
        return {
          id: sp.id,
          studentId: sp.studentId,
          student: null,
        };
      }

      const mealLogs =
        !lite && Array.isArray(sp.student.mealLogs)
          ? sp.student.mealLogs.map((log) => ({
              id: log.id,
              mealName: log.mealName,
              logDate: normalizeJsonDate(log.logDate) ?? new Date(),
              totalCalories: Number(log.totalCalories || 0),
              totalProtein: Number(log.totalProtein || 0),
              totalCarbs: Number(log.totalCarbs || 0),
              totalFat: Number(log.totalFat || 0),
              reviews: Array.isArray(log.reviews) ? log.reviews : [],
              items: Array.isArray(log.items) ? log.items : [],
            }))
          : undefined;

      return {
        id: sp.id,
        studentId: sp.studentId,
        student: {
          id: sp.student.id,
          fullName: sp.student.fullName,
          avatarUrl: sp.student.avatarUrl ?? null,
          userPackages: Array.isArray(sp.student.userPackages)
            ? sp.student.userPackages
            : [],
          ...(mealLogs !== undefined ? { mealLogs } : {}),
        },
      };
    });
  }

  private normalizePendingProfiles(raw: unknown): PendingProfileRow[] {
    const rows = parseJsonArray<DashboardPendingProfileRawRow>(raw);
    return rows.map((sp) => ({
      id: sp.id,
      studentId: sp.studentId,
      assignedAt: normalizeJsonDate(sp.assignedAt),
      status: sp.status,
      student: sp.student
        ? {
            fullName: sp.student.fullName,
            email: sp.student.email,
            phone: sp.student.phone,
            avatarUrl: sp.student.avatarUrl,
          }
        : null,
    }));
  }

  private normalizeTodaySchedules(raw: unknown): DashboardScheduleRow[] {
    const rows = parseJsonArray<DashboardScheduleRawRow>(raw);
    return rows.map((ws) => ({
      id: ws.id,
      title: ws.title,
      note: ws.note ?? null,
      scheduledDate: normalizeJsonDate(ws.scheduledDate) ?? new Date(),
      studentId: ws.studentId,
      isCompleted: Boolean(ws.isCompleted),
    }));
  }

  private async reconcileCompletedSchedulesToday(
    todaySchedules: ScheduleWithStudentRow[],
    startOfToday: Date,
    endOfToday: Date,
    ptFullName?: string | null,
  ): Promise<Map<string, number>> {
    const reconciledRemaining = new Map<string, number>();
    const completedSchedulesToday = todaySchedules.filter((s) => s.isCompleted);
    if (completedSchedulesToday.length === 0) {
      return reconciledRemaining;
    }

    try {
      const compStudentIds = Array.from(
        new Set(completedSchedulesToday.map((s) => s.studentId)),
      );
      const todayAttendances = await this.prisma.attendanceHistory.findMany({
        where: {
          studentId: { in: compStudentIds },
          checkInTime: { gte: startOfToday, lte: endOfToday },
        },
        select: { studentId: true, note: true },
      });

      const unreconciled = completedSchedulesToday.filter(
        (compSched) =>
          !todayAttendances.some(
            (a) =>
              a.studentId === compSched.studentId &&
              a.note?.includes(compSched.id),
          ),
      );

      if (unreconciled.length === 0) {
        return reconciledRemaining;
      }

      const unreconciledStudentIds = Array.from(
        new Set(unreconciled.map((s) => s.studentId)),
      );
      const activePackages = await this.prisma.memberPackage.findMany({
        where: {
          userId: { in: unreconciledStudentIds },
          isActive: true,
        },
        orderBy: { startDate: 'desc' },
        select: {
          id: true,
          userId: true,
          remainingSessions: true,
          totalSessions: true,
        },
      });

      const activePackageByUser = new Map<string, ReconcileActivePackageRow>();
      for (const pkg of activePackages) {
        if (!activePackageByUser.has(pkg.userId)) {
          activePackageByUser.set(pkg.userId, pkg);
        }
      }

      for (const compSched of unreconciled) {
        const activePkg = activePackageByUser.get(compSched.studentId);
        if (!activePkg) continue;

        let currentRemaining = activePkg.remainingSessions;
        await this.prisma.$transaction(async (tx) => {
          const updatedPkg = await tx.memberPackage.update({
            where: { id: activePkg.id },
            data: {
              remainingSessions: {
                decrement: 1,
              },
            },
            select: { remainingSessions: true },
          });

          if (updatedPkg.remainingSessions < 0) {
            await tx.memberPackage.update({
              where: { id: activePkg.id },
              data: { remainingSessions: 0 },
            });
            currentRemaining = 0;
          } else {
            currentRemaining = updatedPkg.remainingSessions;
          }

          await tx.attendanceHistory.create({
            data: {
              memberPackageId: activePkg.id,
              studentId: compSched.studentId,
              checkInTime: new Date(),
              status: 'CHECKED_IN',
              note: `Điểm danh thành công: ${compSched.title} [ScheduleId:${compSched.id}]`,
            },
          });
        });

        reconciledRemaining.set(compSched.studentId, currentRemaining);

        try {
          const ptDisplayName = ptFullName || 'HLV cá nhân';
          await this.notificationsService.sendNotification({
            userId: compSched.studentId,
            title: 'Điểm Danh & Trừ Buổi Tập',
            message: `HLV ${ptDisplayName} đã điểm danh (Trừ 1 buổi). Số buổi còn lại: ${currentRemaining}/${activePkg.totalSessions} buổi.`,
            type: 'SESSION_DEDUCT',
            linkUrl: '/training',
          });
        } catch (notifyErr) {
          this.logger.warn(
            'Failed to send reconciled notification:',
            notifyErr,
          );
        }
      }
    } catch (reconcileErr) {
      this.logger.warn(
        'Reconcile completed schedules check skipped:',
        reconcileErr,
      );
    }

    return reconciledRemaining;
  }

  private extractPendingMeals(
    validApprovedProfiles: DashboardApprovedProfileRow[],
  ): PTDashboardData['pendingMeals'] {
    const pendingMeals: PTDashboardData['pendingMeals'] = [];
    for (const sp of validApprovedProfiles) {
      if (!sp.student?.mealLogs || !Array.isArray(sp.student.mealLogs)) {
        continue;
      }
      for (const log of sp.student.mealLogs) {
        if (Array.isArray(log.reviews) && log.reviews.length === 0) {
          const desc =
            log.items?.map((i) => i.foodName).join(' + ') || log.mealName;
          const loggedDate = normalizeJsonDate(log.logDate) ?? new Date();
          pendingMeals.push({
            id: log.id,
            studentId: sp.student.id,
            studentName: sp.student.fullName || 'Học viên',
            studentAvatar: sp.student.avatarUrl || DEFAULT_AVATAR_URL,
            mealName: log.mealName,
            calories: Math.round(log.totalCalories || 0),
            imageUrl: DEFAULT_MEAL_IMAGE_URL,
            foodDescription: desc,
            proteinGrams: Math.round(log.totalProtein || 0),
            carbsGrams: Math.round(log.totalCarbs || 0),
            fatGrams: Math.round(log.totalFat || 0),
            loggedAt: loggedDate.toISOString(),
          });
        }
      }
    }
    return pendingMeals;
  }

  async getPendingStudentRequests(
    ptUserId: string,
  ): Promise<PTPendingStudentRequest[]> {
    if (typeof this.prisma.$queryRaw === 'function') {
      try {
        const rows = await this.prisma.$queryRaw<PendingStudentRequestRawRow[]>`
          SELECT
            sp."id",
            sp."studentId",
            sp."assignedAt",
            sp."status"::text AS "status",
            st."fullName" AS "studentFullName",
            st."email" AS "studentEmail",
            st."phone" AS "studentPhone",
            CASE
              WHEN st."avatarUrl" ~* '^data:image/(jpeg|jpg|png|webp|gif|avif);base64,'
              THEN '/users/' || st."id" || '/avatar?v=' || substr(md5(st."id" || ':' || st."avatarUrl"), 1, 16)
              ELSE st."avatarUrl"
            END AS "studentAvatarUrl"
          FROM "student_profiles" sp
          JOIN "users" st ON st."id" = sp."studentId"
          WHERE sp."trainerId" = ${ptUserId}
            AND sp."status"::text = 'PENDING'
          ORDER BY sp."assignedAt" DESC
        `;
        return (rows || []).map((row) =>
          mapPendingStudentRequest({
            id: row.id,
            studentId: row.studentId,
            assignedAt: normalizeJsonDate(row.assignedAt),
            status: row.status,
            student: {
              fullName: row.studentFullName,
              email: row.studentEmail,
              phone: row.studentPhone,
              avatarUrl: row.studentAvatarUrl,
            },
          }),
        );
      } catch (sqlErr) {
        this.logger.warn(
          `Pending student requests SQL fallback triggered for ${ptUserId}: ${(sqlErr as Error)?.message || sqlErr}`,
        );
      }
    }

    const pendingProfiles = await this.prisma.studentProfile.findMany({
      where: {
        trainerId: ptUserId,
        status: 'PENDING',
      },
      select: {
        id: true,
        studentId: true,
        assignedAt: true,
        status: true,
        student: {
          select: {
            id: true,
            fullName: true,
            email: true,
            phone: true,
            avatarUrl: true,
          },
        },
      },
      orderBy: { assignedAt: 'desc' },
    });

    return pendingProfiles.map((sp) => mapPendingStudentRequest(sp));
  }

  async approveStudentRequest(ptUserId: string, requestId: string) {
    const profile = await this.prisma.studentProfile.findUnique({
      where: { id: requestId },
      select: {
        id: true,
        studentId: true,
        trainerId: true,
        student: {
          select: { fullName: true },
        },
      },
    });

    if (!profile || profile.trainerId !== ptUserId) {
      throw new NotFoundException('Không tìm thấy yêu cầu liên kết học viên');
    }

    const [otherApprovedProfile, existingPkg, ptUser] = await Promise.all([
      this.prisma.studentProfile.findFirst({
        where: {
          studentId: profile.studentId,
          status: 'APPROVED',
          trainerId: { not: ptUserId },
        },
        select: {
          id: true,
          trainer: { select: { fullName: true } },
        },
      }),
      this.prisma.memberPackage.findFirst({
        where: { userId: profile.studentId, isActive: true },
        select: { id: true },
      }),
      this.prisma.user.findUnique({
        where: { id: ptUserId },
        select: { fullName: true },
      }),
    ]);

    if (otherApprovedProfile) {
      throw new BadRequestException(
        `Học viên này đã được ghép lớp và có HLV phụ trách (Coach ${otherApprovedProfile.trainer?.fullName || 'HLV khác'})!`,
      );
    }

    await this.prisma.studentProfile.update({
      where: { id: requestId },
      data: { status: 'APPROVED' },
    });

    if (!existingPkg) {
      const gymPkg = await ensureDefaultGymPackage(this.prisma);
      await this.prisma.memberPackage.create({
        data: {
          userId: profile.studentId,
          packageId: gymPkg.id,
          totalSessions: 12,
          remainingSessions: 12,
          endDate: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
        },
      });
    }

    try {
      const ptDisplayName = ptUser?.fullName || 'Huấn luyện viên';
      await this.notificationsService.sendNotification({
        userId: profile.studentId,
        title: 'Huấn Luyện Viên Đã Phê Duyệt!',
        message: `Coach ${ptDisplayName} đã chấp nhận yêu cầu ghép lớp 1:1. Chào mừng bạn tham gia huấn luyện!`,
        type: 'PT_ACCEPTED',
        linkUrl: '/training',
      });
    } catch {
      // Notification send is non-blocking
    }

    return {
      success: true,
      requestId,
      studentName: profile.student.fullName,
      message: `Đã phê duyệt chấp nhận học viên ${profile.student.fullName} vào danh sách 1-1 thành công!`,
    };
  }

  async rejectStudentRequest(ptUserId: string, requestId: string) {
    const profile = await this.prisma.studentProfile.findUnique({
      where: { id: requestId },
      select: {
        id: true,
        studentId: true,
        trainerId: true,
        student: {
          select: { fullName: true },
        },
      },
    });

    if (!profile || profile.trainerId !== ptUserId) {
      throw new NotFoundException('Không tìm thấy yêu cầu liên kết học viên');
    }

    await this.prisma.studentProfile.update({
      where: { id: requestId },
      data: { status: 'REJECTED' },
    });

    try {
      await this.notificationsService.sendNotification({
        userId: profile.studentId,
        title: 'Yêu Cầu Ghép PT Chưa Được Chấp Nhận',
        message: `Huấn luyện viên chưa thể nhận học viên vào lúc này. Bạn có thể kết nối với Coach khác.`,
        type: 'PT_REJECTED',
        linkUrl: '/profile',
      });
    } catch {
      // Notification send is non-blocking
    }

    return {
      success: true,
      requestId,
      studentName: profile.student.fullName,
      message: `Đã từ chối yêu cầu liên kết của học viên ${profile.student.fullName}`,
    };
  }

  async getPtCodeAndQr(
    ptUserId: string,
    origin?: string,
  ): Promise<PTCodeQrData> {
    const ptUser = await this.prisma.user.findUnique({
      where: { id: ptUserId },
      select: { id: true, fullName: true },
    });

    const ptCode = ptUser
      ? buildPtCode(ptUser.id, ptUser.fullName)
      : 'PT-HUY066';

    const baseUrl = (
      origin ||
      process.env.FRONTEND_URL ||
      'https://nutricore-olive.vercel.app'
    ).replace(/\/+$/, '');
    const qrTargetUrl = `${baseUrl}/invite?code=${ptCode}&pt=${ptUserId}`;
    const qrCodeUrl = `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(qrTargetUrl)}`;

    return {
      ptCode,
      qrCodeUrl,
      coachName: ptUser ? `Coach ${ptUser.fullName}` : 'Hệ Thống NutriCore',
    };
  }

  async sendStudentInvite(
    ptUserId: string,
    dto: SendInviteDto,
    origin?: string,
  ) {
    const rawEmail = (dto.studentEmail || '').trim().toLowerCase();
    if (!rawEmail) {
      throw new BadRequestException(
        'Vui lòng nhập địa chỉ email của học viên!',
      );
    }

    const inviteCode = `INV-${Math.floor(1000 + Math.random() * 9000)}`;
    const baseUrl = (
      dto.clientBaseUrl ||
      origin ||
      process.env.FRONTEND_URL ||
      'https://nutricore-olive.vercel.app'
    ).replace(/\/+$/, '');
    const sessionsParam = dto.totalSessions
      ? `&sessions=${dto.totalSessions}`
      : '';
    const pkgParam = dto.packageName
      ? `&pkg=${encodeURIComponent(dto.packageName)}`
      : '';
    const inviteUrl = `${baseUrl}/invite?code=${inviteCode}&pt=${ptUserId}${sessionsParam}${pkgParam}`;

    const studentUser = await this.prisma.user.findFirst({
      where: { email: { equals: rawEmail, mode: 'insensitive' } },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
      },
    });

    if (studentUser) {
      if (studentUser.id === ptUserId) {
        throw new BadRequestException(
          'Bạn không thể tự mời chính mình làm học viên!',
        );
      }

      if (studentUser.role === 'PT' || studentUser.role === 'ADMIN') {
        throw new BadRequestException(
          `Tài khoản (${rawEmail}) hiện là ${studentUser.role === 'PT' ? 'Huấn luyện viên' : 'Quản trị viên'}, không thể thêm làm học viên!`,
        );
      }

      const [existingStudentProfile, activePackage] = await Promise.all([
        this.prisma.studentProfile.findFirst({
          where: {
            studentId: studentUser.id,
            status: { in: ['APPROVED', 'PENDING'] },
          },
          select: {
            status: true,
            trainerId: true,
            trainer: {
              select: { id: true, fullName: true, email: true },
            },
          },
        }),
        this.prisma.memberPackage.findFirst({
          where: {
            userId: studentUser.id,
            isActive: true,
            remainingSessions: { gt: 0 },
            endDate: { gte: new Date() },
          },
          select: {
            remainingSessions: true,
            gymPackage: {
              select: { title: true },
            },
          },
        }),
      ]);

      if (existingStudentProfile) {
        const isCurrentPt = existingStudentProfile.trainerId === ptUserId;
        const coachName =
          existingStudentProfile.trainer?.fullName || 'HLV khác';

        if (existingStudentProfile.status === 'APPROVED') {
          throw new BadRequestException(
            isCurrentPt
              ? `Học viên (${rawEmail}) hiện đã nằm trong danh sách huấn luyện của bạn!`
              : `Học viên (${rawEmail}) hiện đã có Huấn luyện viên phụ trách (Coach ${coachName}). Không thể tạo mã mời mới để tránh đè lên gói tập cũ!`,
          );
        } else {
          throw new BadRequestException(
            isCurrentPt
              ? `Học viên (${rawEmail}) đang có yêu cầu ghép lớp chờ bạn phê duyệt!`
              : `Học viên (${rawEmail}) đang có yêu cầu ghép lớp chờ duyệt với Coach ${coachName}.`,
          );
        }
      }

      if (activePackage) {
        const pkgName = activePackage.gymPackage?.title || 'Gói PT';
        throw new BadRequestException(
          `Học viên (${rawEmail}) hiện đang có gói tập còn hiệu lực (${pkgName} - còn ${activePackage.remainingSessions} buổi). Không thể tạo mã mời mới vì sẽ đè lên gói cũ!`,
        );
      }

      const [, activeMemberPkg, ptUser] = await Promise.all([
        this.prisma.studentProfile
          .upsert({
            where: {
              trainerId_studentId: {
                trainerId: ptUserId,
                studentId: studentUser.id,
              },
            },
            create: {
              trainerId: ptUserId,
              studentId: studentUser.id,
              status: 'APPROVED',
            },
            update: {
              status: 'APPROVED',
            },
          })
          .catch(() => null),
        this.prisma.memberPackage.findFirst({
          where: { userId: studentUser.id, isActive: true },
          select: { id: true, totalSessions: true, remainingSessions: true },
        }),
        this.prisma.user.findUnique({
          where: { id: ptUserId },
          select: { fullName: true },
        }),
      ]);

      if (activeMemberPkg) {
        await this.prisma.memberPackage.update({
          where: { id: activeMemberPkg.id },
          data: {
            totalSessions: dto.totalSessions || activeMemberPkg.totalSessions,
            remainingSessions:
              dto.remainingSessions ??
              (dto.totalSessions || activeMemberPkg.remainingSessions),
          },
        });
      } else {
        const gymPkg = await ensureDefaultGymPackage(this.prisma, {
          title: dto.packageName || 'Gói PT 1-1',
          totalSessions: dto.totalSessions || 12,
        });

        await this.prisma.memberPackage
          .create({
            data: {
              userId: studentUser.id,
              packageId: gymPkg.id,
              totalSessions: dto.totalSessions || 12,
              remainingSessions:
                dto.remainingSessions ?? (dto.totalSessions || 12),
              endDate: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
            },
          })
          .catch(() => null);
      }

      try {
        const coachName = ptUser
          ? `Coach ${ptUser.fullName}`
          : 'Huấn luyện viên';
        await this.notificationsService.sendNotification({
          userId: studentUser.id,
          title: 'Bạn Đã Được Thêm Vào Lớp Huấn Luyện 1:1!',
          message: `${coachName} đã kích hoạt gói tập "${dto.packageName || 'Gói PT 1-1'}" (${dto.totalSessions || 12} buổi) cho bạn.`,
          type: 'PT_ACCEPTED',
          linkUrl: '/training',
        });
      } catch (notifyErr) {
        this.logger.warn(
          'Failed to send notification to invited student:',
          notifyErr,
        );
      }
    }

    return {
      success: true,
      inviteCode,
      inviteUrl,
      studentEmail: rawEmail,
      packageName: dto.packageName,
      totalSessions: dto.totalSessions,
      message: studentUser
        ? `Đã liên kết học viên ${studentUser.fullName} (${rawEmail}) vào danh sách HLV phụ trách!`
        : `Đã tạo link mời học viên qua Gmail (${rawEmail}) thành công!`,
    };
  }

  async bindPtByStudent(studentUserId: string, dto: BindPtDto) {
    const rawCode = (dto.ptCodeOrInviteCode || '').trim();
    if (!rawCode) {
      throw new BadRequestException('Vui lòng nhập Mã PT hoặc Mã mời!');
    }

    let ptUser = await this.prisma.user.findFirst({
      where: {
        role: 'PT',
        OR: [
          { id: rawCode },
          { email: { equals: rawCode, mode: 'insensitive' } },
          { phone: rawCode },
        ],
      },
      select: { id: true, fullName: true, email: true },
    });

    if (!ptUser) {
      const allPts = await this.prisma.user.findMany({
        where: { role: 'PT' },
        select: { id: true, fullName: true, email: true },
      });

      const cleanCode = removeVietnameseTones(rawCode.replace(/^PT-?/i, ''));

      if (allPts.length > 0 && cleanCode) {
        ptUser =
          allPts.find((p) => {
            const expectedCode = buildPtCode(p.id, p.fullName).toUpperCase();
            const rawUpper = rawCode.toUpperCase();

            return (
              expectedCode === rawUpper ||
              expectedCode.includes(cleanCode) ||
              removeVietnameseTones(p.fullName).includes(cleanCode) ||
              p.id.toUpperCase().startsWith(cleanCode) ||
              p.email.toUpperCase().includes(cleanCode)
            );
          }) || null;
      }
    }

    if (!ptUser) {
      throw new NotFoundException(
        'Không tìm thấy Huấn Luyện Viên với mã PT này. Vui lòng kiểm tra lại!',
      );
    }

    const trainerId = ptUser.id;

    const [existingProfile, otherApprovedProfile, studentActivePackage] =
      await Promise.all([
        this.prisma.studentProfile.findUnique({
          where: {
            trainerId_studentId: {
              trainerId,
              studentId: studentUserId,
            },
          },
          select: { status: true },
        }),
        this.prisma.studentProfile.findFirst({
          where: {
            studentId: studentUserId,
            status: 'APPROVED',
            trainerId: { not: trainerId },
          },
          select: {
            trainer: { select: { fullName: true } },
          },
        }),
        this.prisma.memberPackage.findFirst({
          where: {
            userId: studentUserId,
            isActive: true,
            remainingSessions: { gt: 0 },
            endDate: { gte: new Date() },
          },
          select: {
            remainingSessions: true,
            gymPackage: { select: { title: true } },
          },
        }),
      ]);

    if (existingProfile && existingProfile.status === 'APPROVED') {
      return {
        success: true,
        message: `Bạn đã được liên kết với Coach ${ptUser.fullName}!`,
        coachName: ptUser.fullName,
      };
    }

    if (otherApprovedProfile) {
      throw new BadRequestException(
        `Bạn hiện đang có Huấn Luyện Viên phụ trách (Coach ${otherApprovedProfile.trainer?.fullName || 'HLV khác'}). Không thể liên kết thêm HLV mới để tránh xung đột gói tập!`,
      );
    }

    if (studentActivePackage) {
      throw new BadRequestException(
        `Bạn đang có gói tập còn hiệu lực (${studentActivePackage.gymPackage?.title || 'Gói PT'} - còn ${studentActivePackage.remainingSessions} buổi). Vui lòng hoàn thành gói tập cũ trước khi liên kết HLV mới!`,
      );
    }

    const hasCustomSessions = Boolean(
      dto.totalSessions && dto.totalSessions > 0,
    );
    const [, , student, existingMemberPkg] = await Promise.all([
      this.prisma.studentProfile.deleteMany({
        where: {
          studentId: studentUserId,
          trainerId: { not: trainerId },
          status: 'PENDING',
        },
      }),
      this.prisma.studentProfile.upsert({
        where: {
          trainerId_studentId: {
            trainerId,
            studentId: studentUserId,
          },
        },
        create: {
          trainerId,
          studentId: studentUserId,
          status: 'PENDING',
        },
        update: {
          status: 'PENDING',
          assignedAt: new Date(),
        },
      }),
      this.prisma.user.findUnique({
        where: { id: studentUserId },
        select: { fullName: true, email: true },
      }),
      hasCustomSessions
        ? this.prisma.memberPackage.findFirst({
            where: { userId: studentUserId, isActive: true },
            select: { id: true },
          })
        : Promise.resolve(null),
    ]);

    if (hasCustomSessions && dto.totalSessions) {
      if (existingMemberPkg) {
        await this.prisma.memberPackage.update({
          where: { id: existingMemberPkg.id },
          data: {
            totalSessions: dto.totalSessions,
            remainingSessions: dto.totalSessions,
          },
        });
      } else {
        const gymPkg = await ensureDefaultGymPackage(this.prisma, {
          title: dto.packageName || 'Gói PT 1-1',
          totalSessions: dto.totalSessions,
        });
        await this.prisma.memberPackage.create({
          data: {
            userId: studentUserId,
            packageId: gymPkg.id,
            totalSessions: dto.totalSessions,
            remainingSessions: dto.totalSessions,
            endDate: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
          },
        });
      }
    }

    try {
      const studentName = student?.fullName || student?.email || 'Học viên';
      await this.notificationsService.sendNotification({
        userId: trainerId,
        title: 'Yêu Cầu Ghép Lớp 1:1 Mới',
        message: `${studentName} vừa gửi yêu cầu ghép lớp với bạn. Vui lòng kiểm tra và duyệt yêu cầu.`,
        type: 'STUDENT_REQUEST',
        linkUrl: '/pt',
      });
    } catch (err) {
      this.logger.error('Failed to notify PT of new bind request:', err);
    }

    return {
      success: true,
      studentUserId,
      ptCode: dto.ptCodeOrInviteCode,
      coachName: `Coach ${ptUser.fullName}`,
      message: `Đã gửi lời mời kết nối tới Coach ${ptUser.fullName}! Đang chờ HLV phê duyệt.`,
    };
  }

  async cancelBindRequest(studentUserId: string) {
    const pendingProfiles = await this.prisma.studentProfile.findMany({
      where: {
        studentId: studentUserId,
        status: 'PENDING',
      },
      select: { trainerId: true },
    });

    const deleted = await this.prisma.studentProfile.deleteMany({
      where: {
        studentId: studentUserId,
        status: 'PENDING',
      },
    });

    if (deleted.count > 0 && pendingProfiles.length > 0) {
      const trainerIds = Array.from(
        new Set(pendingProfiles.map((p) => p.trainerId).filter(Boolean)),
      );
      for (const trainerId of trainerIds) {
        this.notificationsService.emitRealtimeEvent?.(trainerId, {
          event: 'sync',
          syncType: 'PT_REQUEST_UPDATED',
          type: 'PT_REQUEST_CANCELLED',
        });
      }
    }

    return {
      success: true,
      message:
        deleted.count > 0
          ? 'Đã hủy yêu cầu liên kết PT thành công!'
          : 'Không có yêu cầu chờ duyệt nào!',
    };
  }

  async updateStudentSessions(
    studentId: string,
    dto: UpdateStudentSessionsDto,
    ptId?: string,
  ) {
    if (ptId) {
      await verifyPtOwnsStudent(this.prisma, ptId, studentId);
    }
    if (
      dto.totalSessions !== undefined &&
      dto.remainingSessions !== undefined &&
      dto.remainingSessions > dto.totalSessions
    ) {
      throw new BadRequestException(
        'Số buổi còn lại không được lớn hơn tổng số buổi',
      );
    }

    if (
      (dto.totalSessions !== undefined && dto.totalSessions < 0) ||
      (dto.remainingSessions !== undefined && dto.remainingSessions < 0)
    ) {
      throw new BadRequestException('Số buổi không được nhỏ hơn 0!');
    }

    const [, activeMemberPkg] = await Promise.all([
      dto.fullName || dto.phone
        ? this.prisma.user.update({
            where: { id: studentId },
            data: {
              ...(dto.fullName && { fullName: dto.fullName }),
              ...(dto.phone && { phone: dto.phone }),
            },
          })
        : Promise.resolve(null),
      this.prisma.memberPackage.findFirst({
        where: { userId: studentId, isActive: true },
        select: { id: true, totalSessions: true, remainingSessions: true },
      }),
    ]);

    if (activeMemberPkg) {
      await this.prisma.memberPackage.update({
        where: { id: activeMemberPkg.id },
        data: {
          totalSessions: dto.totalSessions ?? activeMemberPkg.totalSessions,
          remainingSessions:
            dto.remainingSessions ?? activeMemberPkg.remainingSessions,
        },
      });
    } else {
      const gymPkg = await ensureDefaultGymPackage(this.prisma, {
        title: dto.packageName || 'Gói PT 1-1',
        totalSessions: dto.totalSessions || 12,
      });

      await this.prisma.memberPackage.create({
        data: {
          userId: studentId,
          packageId: gymPkg.id,
          totalSessions: dto.totalSessions ?? 0,
          remainingSessions: dto.remainingSessions ?? dto.totalSessions ?? 0,
          endDate: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
        },
      });
    }

    const remaining = dto.remainingSessions ?? 0;
    const total = dto.totalSessions ?? 0;

    if (
      dto.remainingSessions !== undefined ||
      dto.totalSessions !== undefined
    ) {
      try {
        await this.notificationsService.sendNotification({
          userId: studentId,
          title: 'Cập Nhật Gói Tập & Số Buổi',
          message: `Huấn luyện viên đã cập nhật số buổi tập của bạn: ${remaining}/${total} buổi.`,
          type: 'PACKAGE_UPDATE',
          linkUrl: '/training',
        });
      } catch (err) {
        this.logger.error('Failed to notify student of session update:', err);
      }
    }

    return {
      success: true,
      studentId,
      updatedInfo: dto,
      message: `Đã cập nhật gói tập ${dto.packageName || 'PT 1:1'} (${remaining}/${total} buổi)`,
    };
  }

  async getPtProfile(ptUserId: string) {
    let rawRow: PtProfileRawRow | null = null;
    let fetchedViaRaw = false;

    if (typeof this.prisma.$queryRaw === 'function') {
      try {
        const rows = await this.prisma.$queryRaw<PtProfileRawRow[]>`
          SELECT
            u."id",
            u."fullName",
            u."email",
            u."phone",
            CASE
              WHEN u."avatarUrl" ~* '^data:image/(jpeg|jpg|png|webp|gif|avif);base64,'
              THEN '/users/' || u."id" || '/avatar?v=' || substr(md5(u."id" || ':' || u."avatarUrl"), 1, 16)
              ELSE u."avatarUrl"
            END AS "avatarUrl",
            pa."bio",
            pa."experienceYears",
            pa."specialties",
            pa."certificateUrl",
            (
              SELECT COUNT(*)::int
              FROM "student_profiles" sp
              WHERE sp."trainerId" = u."id"
                AND sp."status"::text = 'APPROVED'
            ) AS "totalStudents"
          FROM "users" u
          LEFT JOIN "pt_applications" pa ON pa."userId" = u."id"
          WHERE u."id" = ${ptUserId}
          LIMIT 1
        `;
        rawRow = rows?.[0] ?? null;
        fetchedViaRaw = true;
      } catch (sqlErr) {
        this.logger.warn(
          `PT profile SQL fallback triggered for ${ptUserId}: ${(sqlErr as Error)?.message || sqlErr}`,
        );
      }
    }

    if (fetchedViaRaw) {
      if (!rawRow) {
        throw new NotFoundException('Không tìm thấy thông tin PT');
      }
      return this.formatPtProfileResponse(rawRow);
    }

    const user = await this.prisma.user.findUnique({
      where: { id: ptUserId },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        avatarUrl: true,
        ptApplication: {
          select: {
            bio: true,
            experienceYears: true,
            specialties: true,
            certificateUrl: true,
          },
        },
        _count: {
          select: {
            trainerProfiles: {
              where: { status: 'APPROVED' },
            },
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundException('Không tìm thấy thông tin PT');
    }

    return this.formatPtProfileResponse({
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      avatarUrl: user.avatarUrl,
      bio: user.ptApplication?.bio ?? null,
      experienceYears: user.ptApplication?.experienceYears ?? null,
      specialties: user.ptApplication?.specialties ?? null,
      certificateUrl: user.ptApplication?.certificateUrl ?? null,
      totalStudents: user._count?.trainerProfiles ?? 0,
    });
  }

  private formatPtProfileResponse(row: PtProfileRawRow) {
    return {
      id: row.id,
      fullName: row.fullName,
      email: row.email,
      phone: row.phone || undefined,
      avatarUrl: toCacheableAvatarUrl(row.id, row.avatarUrl) || undefined,
      bio: row.bio || 'HLV Cá Nhân Chuyên Nghiệp 1:1',
      experienceYears: row.experienceYears || 3,
      specialties:
        Array.isArray(row.specialties) && row.specialties.length > 0
          ? row.specialties
          : ['Tăng cơ giảm mỡ', 'Phục hồi chấn thương', 'Tập luyện 1:1'],
      certificateUrl: row.certificateUrl || undefined,
      rating: 4.9,
      totalStudents: Number(row.totalStudents ?? 0),
      monthlySessions: 48,
    };
  }

  async updatePtProfile(ptUserId: string, dto: UpdatePtProfileInput) {
    const safeAvatarUrl =
      dto.avatarUrl && !isCacheableMediaProxyUrl(dto.avatarUrl)
        ? dto.avatarUrl
        : undefined;
    const [, existingApp] = await Promise.all([
      dto.fullName || dto.phone || safeAvatarUrl
        ? this.prisma.user.update({
            where: { id: ptUserId },
            data: {
              ...(dto.fullName && { fullName: dto.fullName }),
              ...(dto.phone && { phone: dto.phone }),
              ...(safeAvatarUrl && { avatarUrl: safeAvatarUrl }),
            },
          })
        : Promise.resolve(null),
      this.prisma.ptApplication.findUnique({
        where: { userId: ptUserId },
        select: { status: true },
      }),
    ]);

    const shouldResetToPending = existingApp?.status === 'REJECTED';

    await this.prisma.ptApplication.upsert({
      where: { userId: ptUserId },
      create: {
        userId: ptUserId,
        bio: dto.bio || 'HLV Cá Nhân Chuyên Nghiệp 1:1',
        experienceYears: dto.experienceYears || 3,
        specialties: dto.specialties || ['Tăng cơ giảm mỡ'],
        certificateUrl: dto.certificateUrl,
        status: 'PENDING',
      },
      update: {
        ...(dto.bio && { bio: dto.bio }),
        ...(dto.experienceYears && { experienceYears: dto.experienceYears }),
        ...(dto.specialties && { specialties: dto.specialties }),
        ...(dto.certificateUrl !== undefined && {
          certificateUrl: dto.certificateUrl,
        }),
        ...(shouldResetToPending && {
          status: 'PENDING',
          adminNote: null,
        }),
      },
    });

    if (!existingApp || shouldResetToPending) {
      try {
        const [admins, ptUser] = await Promise.all([
          this.prisma.user.findMany({
            where: { role: 'ADMIN' },
            select: { id: true },
          }),
          this.prisma.user.findUnique({
            where: { id: ptUserId },
            select: { fullName: true, email: true },
          }),
        ]);
        const ptName = ptUser?.fullName || ptUser?.email || 'Huấn luyện viên';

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
        this.logger.error(
          'Failed to notify admins of PT application update:',
          err,
        );
      }
    }

    return {
      success: true,
      ptUserId,
      message: 'Cập nhật hồ sơ cá nhân HLV thành công!',
    };
  }
}
