import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { PTSessionItem } from '@repo/types';
import { PrismaService } from '../../../prisma/prisma.service';
import { toCacheableAvatarUrl } from '../../../common/utils/media-url.util';
import { NotificationsService } from '../../notifications/notifications.service';
import {
  CreatePtScheduleBatchInput,
  CreatePtScheduleSessionInput,
  DEFAULT_AVATAR_URL,
  ensureDefaultGymPackage,
  formatLocalYyyyMmDd,
  formatScheduleSessionItems,
  validateTimeSlot,
} from '../utils/pt.helper';

@Injectable()
export class PtScheduleService {
  private readonly logger = new Logger(PtScheduleService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async getPtScheduleRange(
    ptUserId: string,
    startDateStr?: string,
    endDateStr?: string,
    lite: boolean = false,
  ): Promise<PTSessionItem[]> {
    let startDate: Date;
    let endDate: Date;

    if (startDateStr) {
      startDate = new Date(startDateStr);
      startDate.setHours(0, 0, 0, 0);
    } else {
      startDate = new Date();
      startDate.setDate(startDate.getDate() - 7);
      startDate.setHours(0, 0, 0, 0);
    }

    if (endDateStr) {
      endDate = new Date(endDateStr);
      endDate.setHours(23, 59, 59, 999);
    } else {
      endDate = new Date();
      endDate.setDate(endDate.getDate() + 14);
      endDate.setHours(23, 59, 59, 999);
    }

    const scheduleSelectBase = {
      id: true,
      title: true,
      note: true,
      scheduledDate: true,
      studentId: true,
      isCompleted: true,
    } as const;

    const studentPkgSelect = {
      where: { isActive: true },
      orderBy: { startDate: 'desc' as const },
      take: 1,
      select: {
        totalSessions: true,
        remainingSessions: true,
      },
    };

    const schedules = lite
      ? await this.prisma.workoutSchedule.findMany({
          where: {
            scheduledDate: { gte: startDate, lte: endDate },
            student: {
              studentProfiles: {
                some: { trainerId: ptUserId, status: 'APPROVED' },
              },
            },
          },
          select: {
            ...scheduleSelectBase,
            student: {
              select: {
                fullName: true,
                userPackages: studentPkgSelect,
              },
            },
          },
          orderBy: { scheduledDate: 'asc' },
        })
      : await this.prisma.workoutSchedule.findMany({
          where: {
            scheduledDate: { gte: startDate, lte: endDate },
            student: {
              studentProfiles: {
                some: { trainerId: ptUserId, status: 'APPROVED' },
              },
            },
          },
          select: {
            ...scheduleSelectBase,
            student: {
              select: {
                fullName: true,
                avatarUrl: true,
                userPackages: studentPkgSelect,
              },
            },
          },
          orderBy: { scheduledDate: 'asc' },
        });

    return formatScheduleSessionItems(schedules);
  }

  async createPtScheduleSession(
    ptUserId: string,
    dto: CreatePtScheduleSessionInput,
  ) {
    void ptUserId;
    if (!dto.studentId) {
      throw new BadRequestException('Vui lòng chọn học viên');
    }

    const scheduledDate = dto.scheduledDate
      ? new Date(
          dto.scheduledDate +
            (dto.scheduledDate.includes('T') ? '' : 'T08:00:00'),
        )
      : new Date();

    validateTimeSlot(dto.timeSlot);

    const note = dto.timeSlot
      ? `Khung giờ: ${dto.timeSlot}${dto.note ? ` | ${dto.note}` : ''}`
      : dto.note || 'Lịch tập được xếp bởi HLV';

    const schedule = await this.prisma.workoutSchedule.create({
      data: {
        studentId: dto.studentId,
        title: dto.title || 'Giáo Án Tập Luyện 1:1',
        scheduledDate,
        note,
      },
      select: {
        id: true,
        title: true,
        scheduledDate: true,
        studentId: true,
        student: {
          select: {
            fullName: true,
            avatarUrl: true,
            userPackages: {
              where: { isActive: true },
              take: 1,
              select: {
                totalSessions: true,
                remainingSessions: true,
              },
            },
          },
        },
      },
    });

    const pkg = schedule.student?.userPackages?.[0];

    return {
      id: schedule.id,
      timeSlot: dto.timeSlot || '08:00 - 09:00',
      studentId: schedule.studentId,
      studentName: schedule.student?.fullName || 'Học viên',
      studentAvatar:
        toCacheableAvatarUrl(schedule.studentId, schedule.student?.avatarUrl) ||
        DEFAULT_AVATAR_URL,
      workoutName: schedule.title,
      status: 'PENDING' as const,
      remainingSessions: pkg?.remainingSessions ?? 0,
      totalSessions: pkg?.totalSessions ?? 0,
      scheduledDate: formatLocalYyyyMmDd(schedule.scheduledDate),
    };
  }

  async createPtScheduleBatch(
    ptUserId: string,
    dto: CreatePtScheduleBatchInput,
  ) {
    void ptUserId;
    if (!dto.studentId) {
      throw new BadRequestException('Vui lòng chọn học viên');
    }
    if (!dto.dates || dto.dates.length === 0) {
      throw new BadRequestException(
        'Vui lòng chọn ít nhất một ngày để xếp lịch',
      );
    }

    validateTimeSlot(dto.timeSlot);

    const note = dto.timeSlot
      ? `Khung giờ: ${dto.timeSlot} | Tự động xếp lịch`
      : 'Tự động xếp lịch HLV';

    const result = await this.prisma.workoutSchedule.createMany({
      data: dto.dates.map((dateStr) => ({
        studentId: dto.studentId,
        title: dto.title || 'Giáo Án Tập Luyện 1:1',
        scheduledDate: new Date(
          dateStr + (dateStr.includes('T') ? '' : 'T08:00:00'),
        ),
        note,
      })),
    });

    return {
      message: `Đã tự động xếp thành công ${result.count} buổi tập!`,
      count: result.count,
    };
  }

  async checkInSession(sessionId: string) {
    let studentId: string | null = null;
    let workoutScheduleTitle = 'Ca tập 1:1';
    let scheduleId: string | null = null;

    const schedule = await this.prisma.workoutSchedule.findUnique({
      where: { id: sessionId },
      select: {
        id: true,
        studentId: true,
        title: true,
        isCompleted: true,
      },
    });

    if (schedule) {
      studentId = schedule.studentId;
      workoutScheduleTitle = schedule.title;
      scheduleId = schedule.id;

      if (schedule.isCompleted) {
        const existingAttendance =
          await this.prisma.attendanceHistory.findFirst({
            where: {
              studentId,
              note: { contains: schedule.id },
            },
            select: { id: true },
          });

        if (existingAttendance) {
          return this.buildAlreadyCheckedInResponse(
            sessionId,
            studentId,
            'Ca dạy này đã được điểm danh trước đó rồi!',
          );
        }
      }
    } else {
      studentId = await this.resolveFallbackStudentId(sessionId);
    }

    if (!studentId) {
      const firstStudent = await this.prisma.studentProfile.findFirst({
        where: { status: 'APPROVED' },
        select: { studentId: true },
      });
      if (firstStudent) {
        studentId = firstStudent.studentId;
      } else {
        throw new NotFoundException(
          'Không tìm thấy học viên hoặc ca dạy để điểm danh',
        );
      }
    }

    if (!schedule) {
      const threeSecondsAgo = new Date(Date.now() - 3000);
      const recentAttendance = await this.prisma.attendanceHistory.findFirst({
        where: {
          studentId,
          checkInTime: { gte: threeSecondsAgo },
        },
        select: { id: true },
      });

      if (recentAttendance) {
        return this.buildAlreadyCheckedInResponse(
          sessionId,
          studentId,
          'Yêu cầu điểm danh đang được xử lý, vui lòng không bấm liên tục!',
        );
      }
    }

    let activePkg = await this.prisma.memberPackage.findFirst({
      where: {
        userId: studentId,
        isActive: true,
      },
      orderBy: { startDate: 'desc' },
      select: { id: true, totalSessions: true },
    });

    if (!activePkg) {
      const gymPkg = await ensureDefaultGymPackage(this.prisma);
      activePkg = await this.prisma.memberPackage.create({
        data: {
          userId: studentId,
          packageId: gymPkg.id,
          totalSessions: 12,
          remainingSessions: 12,
          endDate: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
        },
        select: { id: true, totalSessions: true },
      });
    }

    const activePkgId = activePkg.id;
    const resolvedStudentId = studentId;

    const { updatedPkg } = await this.prisma.$transaction(async (tx) => {
      if (scheduleId) {
        await tx.workoutSchedule.update({
          where: { id: scheduleId },
          data: { isCompleted: true },
        });
      }

      const pkg = await tx.memberPackage.update({
        where: { id: activePkgId },
        data: {
          remainingSessions: {
            decrement: 1,
          },
        },
        select: { remainingSessions: true },
      });

      if (pkg.remainingSessions < 0) {
        await tx.memberPackage.update({
          where: { id: activePkgId },
          data: { remainingSessions: 0 },
        });
        pkg.remainingSessions = 0;
      }

      await tx.attendanceHistory.create({
        data: {
          memberPackageId: activePkgId,
          studentId: resolvedStudentId,
          checkInTime: new Date(),
          status: 'CHECKED_IN',
          note: `Điểm danh thành công: ${workoutScheduleTitle} [ScheduleId:${scheduleId || sessionId}]`,
        },
      });

      await tx.memberPackage.updateMany({
        where: {
          userId: resolvedStudentId,
          id: { not: activePkgId },
          isActive: true,
        },
        data: { isActive: false },
      });

      return { updatedPkg: pkg };
    });

    const [studentUser, studentProfile] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: resolvedStudentId },
        select: { fullName: true },
      }),
      this.prisma.studentProfile.findFirst({
        where: { studentId: resolvedStudentId, status: 'APPROVED' },
        select: { trainer: { select: { fullName: true } } },
      }),
    ]);

    try {
      const ptName = studentProfile?.trainer?.fullName || 'HLV cá nhân';
      await this.notificationsService.sendNotification({
        userId: resolvedStudentId,
        title: 'Điểm Danh & Trừ Buổi Tập',
        message: `HLV ${ptName} đã điểm danh ca tập "${workoutScheduleTitle}" (Trừ 1 buổi). Số buổi còn lại: ${updatedPkg.remainingSessions}/${activePkg.totalSessions} buổi.`,
        type: 'SESSION_DEDUCT',
        linkUrl: '/training',
      });
    } catch (pushError) {
      this.logger.error(
        'Failed to dispatch session deduction notification:',
        pushError,
      );
    }

    return {
      success: true,
      sessionId,
      studentName: studentUser?.fullName || 'Học viên',
      remainingSessions: updatedPkg.remainingSessions,
      totalSessions: activePkg.totalSessions,
      message: `Đã điểm danh & trừ 1 buổi thành công! Còn lại: ${updatedPkg.remainingSessions}/${activePkg.totalSessions} buổi.`,
    };
  }

  private async resolveFallbackStudentId(
    sessionId: string,
  ): Promise<string | null> {
    const cleanId = sessionId.replace(/^session-(custom-)?/, '').trim();
    const profile = await this.prisma.studentProfile.findFirst({
      where: {
        OR: [
          { id: cleanId },
          { studentId: cleanId },
          { id: sessionId },
          { studentId: sessionId },
        ],
      },
      select: { studentId: true },
    });

    if (profile) {
      return profile.studentId;
    }

    const user = await this.prisma.user.findFirst({
      where: { OR: [{ id: cleanId }, { id: sessionId }] },
      select: { id: true },
    });

    return user?.id ?? null;
  }

  private async buildAlreadyCheckedInResponse(
    sessionId: string,
    studentId: string,
    message: string,
  ) {
    const [activePkg, studentUser] = await Promise.all([
      this.prisma.memberPackage.findFirst({
        where: {
          userId: studentId,
          isActive: true,
        },
        orderBy: { startDate: 'desc' },
        select: { remainingSessions: true, totalSessions: true },
      }),
      this.prisma.user.findUnique({
        where: { id: studentId },
        select: { fullName: true },
      }),
    ]);

    return {
      success: true,
      sessionId,
      alreadyCheckedIn: true,
      studentName: studentUser?.fullName || 'Học viên',
      remainingSessions: activePkg?.remainingSessions ?? 0,
      totalSessions: activePkg?.totalSessions ?? 0,
      message,
    };
  }
}
