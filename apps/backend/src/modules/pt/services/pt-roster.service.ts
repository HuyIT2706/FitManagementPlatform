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
import { NotificationsService } from '../../notifications/notifications.service';
import {
  DEFAULT_AVATAR_URL,
  DEFAULT_MEAL_IMAGE_URL,
  UpdatePtProfileInput,
  buildPtCode,
  ensureDefaultGymPackage,
  formatScheduleSessionItems,
  getVietnamDayWindow,
  mapPendingStudentRequest,
  removeVietnameseTones,
  ScheduleWithStudentRow,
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

      const approvedProfilesPromise: Promise<DashboardApprovedProfileRow[]> =
        lite
          ? this.prisma.studentProfile.findMany({
              where: { trainerId: ptUserId, status: 'APPROVED' },
              select: {
                id: true,
                studentId: true,
                student: { select: approvedStudentBaseSelect },
              },
            })
          : this.prisma.studentProfile.findMany({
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

      const [ptUser, approvedProfiles, pendingProfiles, rawTodaySchedules] =
        await Promise.all([
          this.prisma.user.findUnique({
            where: { id: ptUserId },
            select: { fullName: true, avatarUrl: !lite },
          }),
          approvedProfilesPromise,
          this.prisma.studentProfile.findMany({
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
          }),
          this.prisma.workoutSchedule.findMany({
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
          }),
        ]);

      const coachName = ptUser ? `Coach ${ptUser.fullName}` : 'Coach PT';
      const coachAvatar = lite
        ? undefined
        : (ptUser as { avatarUrl?: string | null } | null)?.avatarUrl ||
          undefined;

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
          avatarUrl: student?.avatarUrl || DEFAULT_AVATAR_URL,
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

      for (const compSched of unreconciled) {
        const activePkg = await this.prisma.memberPackage.findFirst({
          where: { userId: compSched.studentId, isActive: true },
          orderBy: { startDate: 'desc' },
          select: { id: true, remainingSessions: true, totalSessions: true },
        });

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
            loggedAt: log.logDate
              ? log.logDate instanceof Date
                ? log.logDate.toISOString()
                : new Date(log.logDate).toISOString()
              : new Date().toISOString(),
          });
        }
      }
    }
    return pendingMeals;
  }

  async getPendingStudentRequests(
    ptUserId: string,
  ): Promise<PTPendingStudentRequest[]> {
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
          select: { studentProfiles: true },
        },
      },
    });

    if (!user) {
      throw new NotFoundException('Không tìm thấy thông tin PT');
    }

    return {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone || undefined,
      avatarUrl: user.avatarUrl || undefined,
      bio: user.ptApplication?.bio || 'HLV Cá Nhân Chuyên Nghiệp 1:1',
      experienceYears: user.ptApplication?.experienceYears || 3,
      specialties: user.ptApplication?.specialties?.length
        ? user.ptApplication.specialties
        : ['Tăng cơ giảm mỡ', 'Phục hồi chấn thương', 'Tập luyện 1:1'],
      certificateUrl: user.ptApplication?.certificateUrl || undefined,
      rating: 4.9,
      totalStudents: user._count?.studentProfiles ?? 0,
      monthlySessions: 48,
    };
  }

  async updatePtProfile(ptUserId: string, dto: UpdatePtProfileInput) {
    const [, existingApp] = await Promise.all([
      dto.fullName || dto.phone || dto.avatarUrl
        ? this.prisma.user.update({
            where: { id: ptUserId },
            data: {
              ...(dto.fullName && { fullName: dto.fullName }),
              ...(dto.phone && { phone: dto.phone }),
              ...(dto.avatarUrl && { avatarUrl: dto.avatarUrl }),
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
