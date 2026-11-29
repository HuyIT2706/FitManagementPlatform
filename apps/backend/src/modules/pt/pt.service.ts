import { Injectable } from '@nestjs/common';
import type {
  AssignNutritionDto,
  AssignWorkoutDto,
  BindPtDto,
  CreateProgressPhotoDto,
  PTCodeQrData,
  PTDashboardData,
  PTPendingStudentRequest,
  PTSessionItem,
  PTStudentDetail,
  SendInviteDto,
  UpdateInBodyDto,
  UpdateStudentSessionsDto,
} from '@repo/types';
import { PtAssignmentService } from './services/pt-assignment.service';
import { PtInbodyService } from './services/pt-inbody.service';
import { PtRosterService } from './services/pt-roster.service';
import { PtScheduleService } from './services/pt-schedule.service';
import type {
  CreatePtScheduleBatchInput,
  CreatePtScheduleSessionInput,
  UpdatePtProfileInput,
} from './utils/pt.helper';

export type {
  CreatePtScheduleBatchInput,
  CreatePtScheduleSessionInput,
  UpdatePtProfileInput,
};

@Injectable()
export class PtService {
  constructor(
    private readonly rosterService: PtRosterService,
    private readonly scheduleService: PtScheduleService,
    private readonly assignmentService: PtAssignmentService,
    private readonly inbodyService: PtInbodyService,
  ) {}

  async verifyPtOwnsStudent(ptId: string, studentId: string): Promise<void> {
    return this.rosterService.verifyPtOwnsStudent(ptId, studentId);
  }

  async getDashboardData(
    ptUserId: string,
    lite: boolean = false,
  ): Promise<PTDashboardData> {
    return this.rosterService.getDashboardData(ptUserId, lite);
  }

  async getPendingStudentRequests(
    ptUserId: string,
  ): Promise<PTPendingStudentRequest[]> {
    return this.rosterService.getPendingStudentRequests(ptUserId);
  }

  async approveStudentRequest(ptUserId: string, requestId: string) {
    return this.rosterService.approveStudentRequest(ptUserId, requestId);
  }

  async rejectStudentRequest(ptUserId: string, requestId: string) {
    return this.rosterService.rejectStudentRequest(ptUserId, requestId);
  }

  async getStudentDetail(
    studentId: string,
    ptId?: string,
    lite: boolean = false,
  ): Promise<PTStudentDetail> {
    return this.inbodyService.getStudentDetail(studentId, ptId, lite);
  }

  async getStudentPhotos(studentId: string, ptId?: string) {
    return this.inbodyService.getStudentPhotos(studentId, ptId);
  }

  async addStudentPhoto(
    studentId: string,
    dto: CreateProgressPhotoDto,
    ptId?: string,
  ) {
    return this.inbodyService.addStudentPhoto(studentId, dto, ptId);
  }

  async deleteStudentPhoto(studentId: string, photoId: string, ptId?: string) {
    return this.inbodyService.deleteStudentPhoto(studentId, photoId, ptId);
  }

  async getStudentMeals(studentId: string, ptId?: string) {
    return this.assignmentService.getStudentMeals(studentId, ptId);
  }

  async assignWorkoutToStudent(dto: AssignWorkoutDto, ptId?: string) {
    return this.assignmentService.assignWorkoutToStudent(dto, ptId);
  }

  async assignNutritionToStudent(dto: AssignNutritionDto, ptId?: string) {
    return this.assignmentService.assignNutritionToStudent(dto, ptId);
  }

  async updateInBody(dto: UpdateInBodyDto, ptId?: string) {
    return this.inbodyService.updateInBody(dto, ptId);
  }

  async checkInSession(sessionId: string) {
    return this.scheduleService.checkInSession(sessionId);
  }

  async approveMeal(mealId: string, ptUserId: string, note?: string) {
    return this.assignmentService.approveMeal(mealId, ptUserId, note);
  }

  async getPtCodeAndQr(
    ptUserId: string,
    origin?: string,
  ): Promise<PTCodeQrData> {
    return this.rosterService.getPtCodeAndQr(ptUserId, origin);
  }

  async sendStudentInvite(
    ptUserId: string,
    dto: SendInviteDto,
    origin?: string,
  ) {
    return this.rosterService.sendStudentInvite(ptUserId, dto, origin);
  }

  async bindPtByStudent(studentUserId: string, dto: BindPtDto) {
    return this.rosterService.bindPtByStudent(studentUserId, dto);
  }

  async cancelBindRequest(studentUserId: string) {
    return this.rosterService.cancelBindRequest(studentUserId);
  }

  async updateStudentSessions(
    studentId: string,
    dto: UpdateStudentSessionsDto,
    ptId?: string,
  ) {
    return this.rosterService.updateStudentSessions(studentId, dto, ptId);
  }

  async getPtProfile(ptUserId: string) {
    return this.rosterService.getPtProfile(ptUserId);
  }

  async updatePtProfile(ptUserId: string, dto: UpdatePtProfileInput) {
    return this.rosterService.updatePtProfile(ptUserId, dto);
  }

  async getPtScheduleRange(
    ptUserId: string,
    startDateStr?: string,
    endDateStr?: string,
    lite: boolean = false,
  ): Promise<PTSessionItem[]> {
    return this.scheduleService.getPtScheduleRange(
      ptUserId,
      startDateStr,
      endDateStr,
      lite,
    );
  }

  async createPtScheduleSession(
    ptUserId: string,
    dto: CreatePtScheduleSessionInput,
  ) {
    return this.scheduleService.createPtScheduleSession(ptUserId, dto);
  }

  async createPtScheduleBatch(
    ptUserId: string,
    dto: CreatePtScheduleBatchInput,
  ) {
    return this.scheduleService.createPtScheduleBatch(ptUserId, dto);
  }
}
