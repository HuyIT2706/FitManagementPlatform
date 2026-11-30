import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { PTPendingStudentRequest, PTSessionItem } from '@repo/types';
import { PrismaService } from '../../../prisma/prisma.service';
import { toCacheableAvatarUrl } from '../../../common/utils/media-url.util';

export const DEFAULT_AVATAR_URL = '/default-avatar.svg';
export const DEFAULT_MEAL_IMAGE_URL =
  'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=800&q=80';

export const PT_DEFAULT_TIME_SLOTS = [
  '08:00 - 09:00',
  '10:00 - 11:00',
  '14:00 - 15:00',
  '16:30 - 17:30',
  '18:00 - 19:00',
  '19:30 - 20:30',
] as const;

export interface UpdatePtProfileInput {
  fullName?: string;
  phone?: string;
  avatarUrl?: string;
  bio?: string;
  experienceYears?: number;
  specialties?: string[];
  certificateUrl?: string;
}

export interface CreatePtScheduleSessionInput {
  studentId: string;
  title: string;
  scheduledDate: string;
  timeSlot?: string;
  note?: string;
}

export interface CreatePtScheduleBatchInput {
  studentId: string;
  title: string;
  timeSlot?: string;
  dates: string[];
}

export interface ScheduleWithStudentRow {
  id: string;
  title: string;
  note: string | null;
  scheduledDate: Date;
  studentId: string;
  isCompleted: boolean;
  student?: {
    fullName: string | null;
    avatarUrl?: string | null;
    userPackages?: Array<{
      totalSessions: number;
      remainingSessions: number;
    }>;
  } | null;
}

export interface PendingProfileRow {
  id: string;
  studentId: string;
  assignedAt?: Date | string | null;
  status?: string | null;
  student?: {
    fullName?: string | null;
    email?: string | null;
    phone?: string | null;
    avatarUrl?: string | null;
  } | null;
}

function isUnknownArray(value: unknown): value is unknown[] {
  return Array.isArray(value);
}

/**
 * Safely parses a JSON array column returned by PostgreSQL `$queryRaw` (`json_agg`)
 * whether already hydrated as an array or serialized as a JSON string.
 */
export function parseJsonArray<T>(value: unknown): T[] {
  if (isUnknownArray(value)) {
    return value as T[];
  }
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value) as unknown;
      return isUnknownArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

/**
 * Normalizes a Date or ISO/PostgreSQL timestamp string into a valid UTC Date instance.
 * PostgreSQL `json_build_object` formats `timestamp without time zone` (Prisma UTC DateTime)
 * without a trailing `Z`; appending `Z` prevents local-timezone drift on non-UTC hosts.
 */
export function normalizeJsonDate(
  value: Date | string | null | undefined,
): Date | null {
  if (!value) {
    return null;
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  const isoCandidate =
    trimmed.includes(' ') && !trimmed.includes('T')
      ? trimmed.replace(' ', 'T')
      : trimmed;
  const needsUtcSuffix = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(
    isoCandidate,
  );
  const parsed = new Date(needsUtcSuffix ? `${isoCandidate}Z` : isoCandidate);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Enforces IDOR protection by verifying that the PT is assigned and approved for the student.
 */
export async function verifyPtOwnsStudent(
  prisma: PrismaService,
  ptId: string,
  studentId: string,
): Promise<void> {
  const relation = await prisma.studentProfile.findFirst({
    where: {
      trainerId: ptId,
      studentId,
      status: 'APPROVED',
    },
    select: { id: true },
  });
  if (!relation) {
    throw new ForbiddenException(
      'Bạn không có quyền truy cập hoặc thao tác trên dữ liệu học viên này',
    );
  }
}

/**
 * Strips Vietnamese diacritics and non-alphanumeric characters, returning uppercase text.
 */
export function removeVietnameseTones(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();
}

/**
 * Generates a deterministic PT invite code from the trainer's ID and full name.
 */
export function buildPtCode(userId: string, fullName: string): string {
  const nameParts = fullName.trim().split(/\s+/);
  const lastName = nameParts[nameParts.length - 1] || 'PT';
  const cleanName =
    removeVietnameseTones(lastName).slice(0, 4) ||
    removeVietnameseTones(fullName).slice(0, 4) ||
    'COACH';
  const idPart = userId
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 3)
    .toUpperCase();
  return `PT-${cleanName}${idPart}`;
}

/**
 * Computes UTC timestamps bounding the current day in Vietnam timezone (UTC+7).
 */
export function getVietnamDayWindow(referenceDate: Date = new Date()): {
  startOfDay: Date;
  endOfDay: Date;
} {
  const vnDate = new Date(referenceDate.getTime() + 7 * 60 * 60 * 1000);
  const y = vnDate.getUTCFullYear();
  const m = vnDate.getUTCMonth();
  const d = vnDate.getUTCDate();
  return {
    startOfDay: new Date(Date.UTC(y, m, d, 0, 0, 0) - 7 * 60 * 60 * 1000),
    endOfDay: new Date(Date.UTC(y, m, d, 23, 59, 59, 999) - 7 * 60 * 60 * 1000),
  };
}

/**
 * Formats a Date into local YYYY-MM-DD format matching legacy schedule payloads.
 */
export function formatLocalYyyyMmDd(dateInput: Date | string): string {
  const dateObj = normalizeJsonDate(dateInput) ?? new Date(dateInput);
  const year = dateObj.getFullYear();
  const month = String(dateObj.getMonth() + 1).padStart(2, '0');
  const day = String(dateObj.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Validates that an optional "HH:mm - HH:mm" slot ends strictly after it starts.
 */
export function validateTimeSlot(timeSlot?: string): void {
  if (!timeSlot) return;
  const match = timeSlot.match(/^(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})$/);
  if (!match) return;
  const [startH, startM] = match[1].split(':').map(Number);
  const [endH, endM] = match[2].split(':').map(Number);
  const startMins = startH * 60 + startM;
  const endMins = endH * 60 + endM;
  if (endMins <= startMins) {
    throw new BadRequestException('Giờ kết thúc ca tập phải sau giờ bắt đầu');
  }
}

/**
 * Maps WorkoutSchedule rows into PTSessionItem contracts for dashboard and calendar views.
 */
export function formatScheduleSessionItems(
  schedules: ScheduleWithStudentRow[],
  remainingOverrides?: Map<string, number>,
): PTSessionItem[] {
  return (schedules || []).map((ws, idx) => {
    const student = ws.student;
    const pkg = student?.userPackages?.[0];
    const isCheckedIn = Boolean(ws.isCompleted);

    let timeSlot: string =
      PT_DEFAULT_TIME_SLOTS[idx % PT_DEFAULT_TIME_SLOTS.length] ||
      '08:00 - 09:00';
    if (ws.note && ws.note.includes(' - ')) {
      const match = ws.note.match(/\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2}/);
      if (match) timeSlot = match[0];
    }

    const overriddenRemaining = remainingOverrides?.get(ws.studentId);

    return {
      id: ws.id,
      timeSlot,
      studentId: ws.studentId,
      studentName: student?.fullName || 'Học viên',
      studentAvatar:
        toCacheableAvatarUrl(ws.studentId, student?.avatarUrl) ||
        DEFAULT_AVATAR_URL,
      workoutName: ws.title || 'Giáo Án Tập Luyện 1:1',
      status: isCheckedIn ? 'CHECKED_IN' : 'PENDING',
      remainingSessions: overriddenRemaining ?? pkg?.remainingSessions ?? 0,
      totalSessions: pkg?.totalSessions ?? 0,
      scheduledDate: formatLocalYyyyMmDd(ws.scheduledDate),
    };
  });
}

function normalizeBindStatus(
  status?: string | null,
): 'PENDING' | 'APPROVED' | 'REJECTED' {
  if (status === 'APPROVED' || status === 'REJECTED') {
    return status;
  }
  return 'PENDING';
}

/**
 * Maps a pending StudentProfile record into the PTPendingStudentRequest response shape.
 */
export function mapPendingStudentRequest(
  sp: PendingProfileRow,
): PTPendingStudentRequest {
  const student = sp.student;
  const requestedDate = normalizeJsonDate(sp.assignedAt) ?? new Date();

  return {
    id: sp.id,
    studentId: sp.studentId,
    studentName: student?.fullName || 'Học viên',
    studentEmail: student?.email || 'N/A',
    studentPhone: student?.phone || undefined,
    studentAvatar:
      toCacheableAvatarUrl(sp.studentId, student?.avatarUrl) ||
      DEFAULT_AVATAR_URL,
    requestedAt: requestedDate.toISOString(),
    status: normalizeBindStatus(sp.status),
  };
}

/**
 * Finds the first available GymPackage or provisions a default 1:1 PT package when missing.
 */
export async function ensureDefaultGymPackage(
  prisma: PrismaService,
  options?: { title?: string; totalSessions?: number },
): Promise<{ id: string }> {
  const existing = await prisma.gymPackage.findFirst({
    select: { id: true },
  });
  if (existing) {
    return existing;
  }

  return prisma.gymPackage.create({
    data: {
      title: options?.title || 'Gói PT 1-1 (12 Buổi)',
      description: 'Gói tập huấn luyện viên 1:1 cá nhân hóa',
      price: 3600000,
      durationDays: 90,
      totalSessions: options?.totalSessions || 12,
    },
    select: { id: true },
  });
}
