import { Test, TestingModule } from '@nestjs/testing';
import { PtService } from './pt.service';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { PtRosterService } from './services/pt-roster.service';
import { PtScheduleService } from './services/pt-schedule.service';
import { PtAssignmentService } from './services/pt-assignment.service';
import { PtInbodyService } from './services/pt-inbody.service';

describe('PtService - Student Invitation & Binding Guards', () => {
  let service: PtService;
  let moduleRef: TestingModule;
  let prismaMock: any;
  let notificationsServiceMock: any;

  beforeEach(async () => {
    prismaMock = {
      user: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn(),
        update: jest.fn(),
      },
      studentProfile: {
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        findMany: jest.fn(),
        upsert: jest.fn().mockResolvedValue({ id: 'sp-1' }),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
        update: jest.fn(),
      },
      memberPackage: {
        findFirst: jest.fn(),
        create: jest.fn().mockResolvedValue({ id: 'mp-1' }),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      gymPackage: {
        findFirst: jest.fn().mockResolvedValue({ id: 'gp-1' }),
        create: jest.fn(),
      },
      workoutSchedule: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
        findUnique: jest.fn(),
        create: jest.fn().mockResolvedValue({ id: 'ws-1' }),
        createMany: jest.fn().mockResolvedValue({ count: 0 }),
        update: jest.fn(),
      },
      attendanceHistory: {
        findFirst: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
      },
      exerciseLibrary: {
        findMany: jest.fn().mockResolvedValue([]),
        createMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      scheduleExercise: {
        createMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      nutritionTarget: {
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockResolvedValue({ id: 'nt-1' }),
      },
      mealLog: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn(),
      },
      mealReview: {
        create: jest.fn().mockResolvedValue({ id: 'mr-1' }),
      },
      bodyMetric: {
        findFirst: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn().mockResolvedValue({ id: 'bm-1' }),
        create: jest.fn().mockResolvedValue({ id: 'bm-1' }),
      },
      progressPhoto: {
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn(),
        create: jest.fn(),
        delete: jest.fn(),
      },
      ptApplication: {
        findUnique: jest.fn(),
        upsert: jest.fn(),
      },
      $transaction: jest.fn((cb: (tx: any) => Promise<unknown>) =>
        cb(prismaMock),
      ),
    };

    notificationsServiceMock = {
      sendNotification: jest.fn().mockResolvedValue(true),
      emitRealtimeEvent: jest.fn(),
    };

    moduleRef = await Test.createTestingModule({
      providers: [
        PtService,
        PtRosterService,
        PtScheduleService,
        PtAssignmentService,
        PtInbodyService,
        { provide: PrismaService, useValue: prismaMock },
        { provide: NotificationsService, useValue: notificationsServiceMock },
      ],
    }).compile();

    service = moduleRef.get<PtService>(PtService);
  });

  describe('sendStudentInvite', () => {
    const ptId = 'pt-123';

    it('should throw BadRequestException if PT tries to invite themselves', async () => {
      prismaMock.user.findFirst.mockResolvedValue({
        id: ptId,
        email: 'pt@test.com',
        fullName: 'Coach Huy',
        role: 'PT',
      });

      await expect(
        service.sendStudentInvite(ptId, {
          studentEmail: 'pt@test.com',
          packageName: 'Gói VIP',
          totalSessions: 12,
          remainingSessions: 12,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if user is a PT or ADMIN', async () => {
      prismaMock.user.findFirst.mockResolvedValue({
        id: 'other-user',
        email: 'admin@test.com',
        fullName: 'Admin User',
        role: 'ADMIN',
      });

      await expect(
        service.sendStudentInvite(ptId, {
          studentEmail: 'admin@test.com',
          packageName: 'Gói VIP',
          totalSessions: 12,
          remainingSessions: 12,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if user already has an APPROVED PT', async () => {
      prismaMock.user.findFirst.mockResolvedValue({
        id: 'student-1',
        email: 'student@test.com',
        fullName: 'Nguyen Van A',
        role: 'USER',
      });

      prismaMock.studentProfile.findFirst.mockResolvedValue({
        id: 'sp-active',
        studentId: 'student-1',
        trainerId: 'other-pt',
        status: 'APPROVED',
        trainer: {
          id: 'other-pt',
          fullName: 'Coach Nam',
          email: 'nam@test.com',
        },
      });

      await expect(
        service.sendStudentInvite(ptId, {
          studentEmail: 'student@test.com',
          packageName: 'Gói VIP',
          totalSessions: 12,
          remainingSessions: 12,
        }),
      ).rejects.toThrow(/hiện đã có Huấn luyện viên phụ trách/);
    });

    it('should throw BadRequestException if user already has an active package with remaining sessions', async () => {
      prismaMock.user.findFirst.mockResolvedValue({
        id: 'student-1',
        email: 'student@test.com',
        fullName: 'Nguyen Van A',
        role: 'USER',
      });

      prismaMock.studentProfile.findFirst.mockResolvedValue(null);
      prismaMock.memberPackage.findFirst.mockResolvedValue({
        id: 'mp-1',
        userId: 'student-1',
        isActive: true,
        remainingSessions: 5,
        endDate: new Date(Date.now() + 10000000),
        gymPackage: { title: 'Gói Platinum' },
      });

      await expect(
        service.sendStudentInvite(ptId, {
          studentEmail: 'student@test.com',
          packageName: 'Gói VIP',
          totalSessions: 12,
          remainingSessions: 12,
        }),
      ).rejects.toThrow(/hiện đang có gói tập còn hiệu lực/);
    });

    it('should succeed and link student if user exists with no PT and no active package', async () => {
      prismaMock.user.findFirst.mockResolvedValue({
        id: 'student-1',
        email: 'student@test.com',
        fullName: 'Nguyen Van A',
        role: 'USER',
      });

      prismaMock.studentProfile.findFirst.mockResolvedValue(null);
      prismaMock.memberPackage.findFirst.mockResolvedValue(null);

      const res = await service.sendStudentInvite(ptId, {
        studentEmail: 'student@test.com',
        packageName: 'Gói VIP 1:1',
        totalSessions: 12,
        remainingSessions: 12,
      });

      expect(res.success).toBe(true);
      expect(res.inviteCode).toMatch(/^INV-/);
      expect(prismaMock.studentProfile.upsert).toHaveBeenCalled();
      expect(prismaMock.memberPackage.create).toHaveBeenCalled();
    });

    it('should create invite link if user does not exist in DB yet', async () => {
      prismaMock.user.findFirst.mockResolvedValue(null);

      const res = await service.sendStudentInvite(ptId, {
        studentEmail: 'unregistered@test.com',
        packageName: 'Gói VIP 1:1',
        totalSessions: 12,
        remainingSessions: 12,
      });

      expect(res.success).toBe(true);
      expect(res.inviteCode).toMatch(/^INV-/);
      expect(prismaMock.studentProfile.upsert).not.toHaveBeenCalled();
    });
  });

  describe('bindPtByStudent', () => {
    const studentId = 'student-1';
    const ptId = 'pt-123';

    it('should throw BadRequestException if student already has another APPROVED PT', async () => {
      prismaMock.user.findFirst.mockResolvedValue({
        id: ptId,
        fullName: 'Coach Nam',
        role: 'PT',
      });

      prismaMock.studentProfile.findUnique.mockResolvedValue(null); // not with this PT
      prismaMock.studentProfile.findFirst.mockResolvedValue({
        id: 'sp-other',
        studentId,
        status: 'APPROVED',
        trainerId: 'pt-other',
        trainer: { fullName: 'Coach Dung' },
      });

      await expect(
        service.bindPtByStudent(studentId, {
          ptCodeOrInviteCode: 'PT-NAM123',
        }),
      ).rejects.toThrow(/hiện đang có Huấn Luyện Viên phụ trách/);
    });

    it('should throw BadRequestException if student already has an active package with remaining sessions', async () => {
      prismaMock.user.findFirst.mockResolvedValue({
        id: ptId,
        fullName: 'Coach Nam',
        role: 'PT',
      });

      prismaMock.studentProfile.findUnique.mockResolvedValue(null);
      prismaMock.studentProfile.findFirst.mockResolvedValue(null);
      prismaMock.memberPackage.findFirst.mockResolvedValue({
        id: 'mp-active',
        isActive: true,
        remainingSessions: 8,
        gymPackage: { title: 'Gói Gold' },
      });

      await expect(
        service.bindPtByStudent(studentId, {
          ptCodeOrInviteCode: 'PT-NAM123',
        }),
      ).rejects.toThrow(/đang có gói tập còn hiệu lực/);
    });
  });

  describe('cancelBindRequest', () => {
    it('emits realtime PT_REQUEST_UPDATED sync event to affected trainer', async () => {
      prismaMock.studentProfile.findMany.mockResolvedValue([
        { trainerId: 'pt-123' },
      ]);
      prismaMock.studentProfile.deleteMany.mockResolvedValue({ count: 1 });

      const res = await service.cancelBindRequest('student-1');

      expect(res.success).toBe(true);
      expect(notificationsServiceMock.emitRealtimeEvent).toHaveBeenCalledWith(
        'pt-123',
        {
          event: 'sync',
          syncType: 'PT_REQUEST_UPDATED',
          type: 'PT_REQUEST_CANCELLED',
        },
      );
    });
  });

  describe('Facade & Sub-service Optimizations', () => {
    it('registers all sub-services in TestingModule', () => {
      expect(moduleRef.get(PtRosterService)).toBeInstanceOf(PtRosterService);
      expect(moduleRef.get(PtScheduleService)).toBeInstanceOf(
        PtScheduleService,
      );
      expect(moduleRef.get(PtAssignmentService)).toBeInstanceOf(
        PtAssignmentService,
      );
      expect(moduleRef.get(PtInbodyService)).toBeInstanceOf(PtInbodyService);
    });

    it('getDashboardData avoids redundant approved profile queries and aggregates stats accurately', async () => {
      prismaMock.user.findUnique.mockResolvedValue({
        fullName: 'Huy',
        avatarUrl: null,
      });
      prismaMock.studentProfile.findMany
        .mockResolvedValueOnce([
          {
            id: 'sp-1',
            studentId: 'stu-1',
            student: {
              id: 'stu-1',
              fullName: 'Tran Van B',
              avatarUrl: null,
              userPackages: [{ totalSessions: 12, remainingSessions: 8 }],
              mealLogs: [
                {
                  id: 'meal-1',
                  mealName: 'Bữa trưa',
                  logDate: new Date('2026-11-28T05:00:00.000Z'),
                  totalCalories: 550,
                  totalProtein: 42,
                  totalCarbs: 50,
                  totalFat: 15,
                  reviews: [],
                  items: [
                    {
                      id: 'mi-1',
                      foodName: 'Ức gà',
                      weightInGram: 200,
                      calories: 260,
                    },
                  ],
                },
              ],
            },
          },
        ])
        .mockResolvedValueOnce([
          {
            id: 'req-1',
            studentId: 'stu-2',
            assignedAt: new Date('2026-11-28T03:00:00.000Z'),
            status: 'PENDING',
            student: {
              fullName: 'Le Thi C',
              email: 'c@test.com',
              phone: '0901234567',
              avatarUrl: null,
            },
          },
        ]);

      prismaMock.workoutSchedule.findMany.mockResolvedValue([
        {
          id: 'ws-today',
          title: 'Ngực & Tay sau',
          note: 'Khung giờ: 18:00 - 19:00',
          scheduledDate: new Date('2026-11-28T11:00:00.000Z'),
          studentId: 'stu-1',
          isCompleted: false,
          student: {
            fullName: 'Tran Van B',
            avatarUrl: null,
            userPackages: [{ totalSessions: 12, remainingSessions: 8 }],
          },
        },
      ]);

      const dashboard = await service.getDashboardData('pt-1');

      // Only 1 APPROVED findMany + 1 PENDING findMany (no freshApprovedProfiles duplicate!)
      expect(prismaMock.studentProfile.findMany).toHaveBeenCalledTimes(2);
      expect(dashboard.coachName).toBe('Coach Huy');
      expect(dashboard.totalVipStudents).toBe(1);
      expect(dashboard.completedSessionsCount).toBe(4);
      expect(dashboard.totalPackageSessionsCount).toBe(12);
      expect(dashboard.pendingMealCount).toBe(1);
      expect(dashboard.pendingStudentRequestsCount).toBe(1);
      expect(dashboard.todaySessions[0].timeSlot).toBe('18:00 - 19:00');
    });

    it('assignWorkoutToStudent batches exerciseLibrary lookups and scheduleExercise writes', async () => {
      prismaMock.studentProfile.findFirst.mockResolvedValue({ id: 'rel-1' });
      prismaMock.workoutSchedule.create.mockResolvedValue({ id: 'sched-99' });
      prismaMock.exerciseLibrary.findMany.mockResolvedValue([
        { id: 'ex-squat', name: 'Barbell Squat' },
      ]);

      const res = await service.assignWorkoutToStudent(
        {
          studentId: 'stu-1',
          title: 'Leg Day',
          exercises: [
            {
              exerciseId: 'ex-squat',
              name: 'Barbell Squat',
              sets: 4,
              reps: 10,
              weightInKg: 80,
            },
            {
              name: 'Custom Lunge',
              sets: 3,
              reps: 12,
              weightInKg: 20,
            },
          ],
        },
        'pt-1',
      );

      expect(res.success).toBe(true);
      expect(prismaMock.exerciseLibrary.findMany).toHaveBeenCalledTimes(1);
      expect(prismaMock.exerciseLibrary.createMany).toHaveBeenCalledTimes(1);
      expect(prismaMock.scheduleExercise.createMany).toHaveBeenCalledTimes(1);
      const createdLinks =
        prismaMock.scheduleExercise.createMany.mock.calls[0][0].data;
      expect(createdLinks).toHaveLength(2);
      expect(createdLinks[0].exerciseLibraryId).toBe('ex-squat');
    });

    it('createPtScheduleBatch inserts all sessions via single createMany call and validates timeSlot', async () => {
      prismaMock.workoutSchedule.createMany.mockResolvedValue({ count: 3 });

      const res = await service.createPtScheduleBatch('pt-1', {
        studentId: 'stu-1',
        title: 'Full Body',
        timeSlot: '08:00 - 09:30',
        dates: ['2026-12-01', '2026-12-03', '2026-12-05'],
      });

      expect(res.count).toBe(3);
      expect(prismaMock.workoutSchedule.createMany).toHaveBeenCalledTimes(1);
      expect(prismaMock.workoutSchedule.create).not.toHaveBeenCalled();

      await expect(
        service.createPtScheduleBatch('pt-1', {
          studentId: 'stu-1',
          title: 'Invalid',
          timeSlot: '10:00 - 09:00',
          dates: ['2026-12-01'],
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('updateInBody throws ForbiddenException on unauthorized PT and combines user.update fields', async () => {
      prismaMock.studentProfile.findFirst.mockResolvedValue(null);

      await expect(
        service.updateInBody(
          {
            studentId: 'stu-1',
            weightKg: 75,
            heightCm: 175,
            bodyFatPercent: 14,
            muscleMassKg: 35,
          },
          'unauthorized-pt',
        ),
      ).rejects.toThrow(ForbiddenException);

      prismaMock.studentProfile.findFirst.mockResolvedValue({ id: 'rel-1' });
      prismaMock.user.findUnique.mockResolvedValue({
        targetWeight: 72,
        goal: 'GAIN_MUSCLE',
      });

      const res = await service.updateInBody(
        {
          studentId: 'stu-1',
          weightKg: 75,
          heightCm: 175,
          bodyFatPercent: 14,
          muscleMassKg: 35,
        },
        'pt-1',
      );

      expect(res.success).toBe(true);
      expect(prismaMock.user.update).toHaveBeenCalledTimes(1);
      expect(prismaMock.user.update).toHaveBeenCalledWith({
        where: { id: 'stu-1' },
        data: { height: 175, targetWeight: 75 },
      });
    });

    it('getStudentPhotos fetches earliest and latest weights cleanly with ownership guard', async () => {
      prismaMock.studentProfile.findFirst.mockResolvedValue({ id: 'rel-1' });
      prismaMock.progressPhoto.findMany.mockResolvedValue([
        {
          id: 'ph-1',
          userId: 'stu-1',
          photoUrl: 'https://img/1.jpg',
          tag: 'BEFORE',
          takenAt: new Date('2026-10-01T00:00:00.000Z'),
        },
        {
          id: 'ph-2',
          userId: 'stu-1',
          photoUrl: 'https://img/2.jpg',
          tag: 'AFTER|72.5',
          takenAt: new Date('2026-11-01T00:00:00.000Z'),
        },
      ]);
      prismaMock.bodyMetric.findFirst
        .mockResolvedValueOnce({ weight: 65 })
        .mockResolvedValueOnce({ weight: 73 });

      const photos = await service.getStudentPhotos('stu-1', 'pt-1');

      expect(photos).toHaveLength(2);
      expect(photos[0]).toMatchObject({ tag: 'BEFORE', weightAtTime: 65 });
      expect(photos[1]).toMatchObject({ tag: 'AFTER', weightAtTime: 72.5 });
    });

    it('approveMeal creates meal review and notifies student', async () => {
      prismaMock.mealLog.findUnique.mockResolvedValue({ userId: 'stu-1' });

      const res = await service.approveMeal('meal-1', 'pt-1', 'Rất tốt!');

      expect(res.success).toBe(true);
      expect(res.status).toBe('APPROVED');
      expect(prismaMock.mealReview.create).toHaveBeenCalledTimes(1);
      expect(notificationsServiceMock.sendNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'stu-1',
          type: 'MEAL_REVIEW',
        }),
      );
    });

    it('getStudentDetail skips progressPhoto queries when lite=true and enforces PT ownership', async () => {
      prismaMock.studentProfile.findFirst.mockResolvedValue({ id: 'rel-1' });
      prismaMock.user.findUnique.mockResolvedValue({
        id: 'stu-1',
        fullName: 'Nguyen Van A',
        email: 'a@test.com',
        avatarUrl: null,
        phone: null,
        gender: 'MALE',
        height: 175,
        goal: 'MAINTAIN',
        targetWeight: 70,
      });
      prismaMock.bodyMetric.findMany.mockResolvedValue([
        {
          weight: 71,
          height: 175,
          bodyFat: 15,
          muscleMass: 32,
          recordedAt: new Date('2026-11-28T00:00:00.000Z'),
        },
      ]);
      prismaMock.bodyMetric.findFirst.mockResolvedValue({ weight: 72 });
      prismaMock.memberPackage.findFirst.mockResolvedValue({
        totalSessions: 12,
        remainingSessions: 10,
      });

      const detail = await service.getStudentDetail('stu-1', 'pt-1', true);

      expect(detail.id).toBe('stu-1');
      expect(detail.beforeAfterPhotos).toBeUndefined();
      expect(prismaMock.progressPhoto.findFirst).not.toHaveBeenCalled();

      prismaMock.studentProfile.findFirst.mockResolvedValue(null);
      await expect(
        service.getStudentDetail('stu-1', 'unauthorized-pt', true),
      ).rejects.toThrow(ForbiddenException);
    });
  });
});
