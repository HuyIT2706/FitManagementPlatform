'use client';

import { useState, useEffect, useMemo } from 'react';
import type { PTSessionItem, PTStudentSummary } from '@repo/types';
import {
  formatYYYYMMDD,
  formatDisplayDate,
  getCalendarMonthInfo,
} from '../../../../utils/date';
import { toast } from '../../../../utils/toast';
import {
  TIME_OPTIONS,
  timeToMinutes,
  minutesToTime,
  getDefaultEndTime,
  formatCalendarCellISO,
} from './scheduleTimeHelpers';

export interface UseAddScheduleFormParams {
  isOpen: boolean;
  students: PTStudentSummary[];
  defaultStartTime: string;
  defaultDate: Date;
  onAddSession: (newSession: PTSessionItem) => void;
  onClose: () => void;
}

/**
 * Manages form state, time-slot calculations, validation, dropdown toggles,
 * and calendar navigation for AddScheduleModal.
 */
export const useAddScheduleForm = ({
  isOpen,
  students,
  defaultStartTime,
  defaultDate,
  onAddSession,
  onClose,
}: UseAddScheduleFormParams) => {
  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    students[0]?.id || '',
  );
  const [sessionDate, setSessionDate] = useState<string>(() =>
    formatYYYYMMDD(defaultDate),
  );
  const [startTime, setStartTime] = useState<string>(defaultStartTime);
  const [endTime, setEndTime] = useState<string>('09:00');
  const [workoutName, setWorkoutName] = useState<string>(
    'Tập Lưng & Bụng Cá Nhân Hóa',
  );

  const [isStudentDropdownOpen, setIsStudentDropdownOpen] = useState(false);
  const [isStartDropdownOpen, setIsStartDropdownOpen] = useState(false);
  const [isEndDropdownOpen, setIsEndDropdownOpen] = useState(false);
  const [isDatePickerOpen, setIsDatePickerOpen] = useState(false);

  // Calendar navigation state
  const [viewDate, setViewDate] = useState<Date>(() => defaultDate || new Date());

  // Sync initial startTime and sessionDate when opening modal
  useEffect(() => {
    if (isOpen) {
      const initDate = defaultDate || new Date();
      setSessionDate(formatYYYYMMDD(initDate));
      setViewDate(initDate);
      setStartTime(defaultStartTime);
      setEndTime(getDefaultEndTime(defaultStartTime));
    }
  }, [isOpen, defaultStartTime, defaultDate]);

  const startMins = useMemo(() => timeToMinutes(startTime), [startTime]);
  const endMins = useMemo(() => timeToMinutes(endTime), [endTime]);
  const durationMinutes = endMins - startMins;
  const isTimeValid = durationMinutes >= 30;

  const validEndOptions = useMemo(() => {
    return TIME_OPTIONS.filter((t) => timeToMinutes(t) > startMins);
  }, [startMins]);

  const handleStartTimeChange = (newStartTime: string) => {
    setStartTime(newStartTime);
    setIsStartDropdownOpen(false);

    const newStartMins = timeToMinutes(newStartTime);
    const curEndMins = timeToMinutes(endTime);

    if (curEndMins <= newStartMins || curEndMins - newStartMins < 30) {
      setEndTime(minutesToTime(newStartMins + 60));
    }
  };

  const handleEndTimeChange = (newEndTime: string) => {
    const newEndMins = timeToMinutes(newEndTime);
    if (newEndMins <= startMins) {
      toast.error('Giờ kết thúc ca tập phải sau giờ bắt đầu!');
      return;
    }
    setEndTime(newEndTime);
    setIsEndDropdownOpen(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (!isTimeValid) {
      toast.error(
        'Thời gian ca tập không hợp lệ! Ca tập phải kéo dài tối thiểu 30 phút.',
      );
      return;
    }

    const studentObj = students.find((s) => s.id === selectedStudentId) ||
      students[0] || {
        id: `st-${Date.now()}`,
        fullName: 'Học viên chọn',
        avatarUrl: '/default-avatar.svg',
        packageName: 'Gói PT 1:1 VIP',
        remainingSessions: 10,
        totalSessions: 12,
      };

    const newSession: PTSessionItem = {
      id: `session-custom-${Date.now()}`,
      timeSlot: `${startTime} - ${endTime}`,
      studentId: studentObj.id,
      studentName: studentObj.fullName,
      studentAvatar: studentObj.avatarUrl || '/default-avatar.svg',
      workoutName: workoutName || 'Giáo Án Tập Luyện 1:1',
      status: 'PENDING',
      remainingSessions: studentObj.remainingSessions || 10,
      totalSessions: studentObj.totalSessions || 12,
      scheduledDate: sessionDate,
    };

    onAddSession(newSession);
    onClose();
  };

  const selectedStudent =
    students.find((s) => s.id === selectedStudentId) || students[0];

  const calendarInfo = getCalendarMonthInfo(viewDate);

  const displayDateStr = sessionDate
    ? formatDisplayDate(new Date(sessionDate + 'T00:00:00'))
    : 'Chọn ngày';

  const todayISO = formatYYYYMMDD(new Date());

  const handlePrevMonth = () => {
    setViewDate(new Date(calendarInfo.year, calendarInfo.month - 1, 1));
  };

  const handleNextMonth = () => {
    setViewDate(new Date(calendarInfo.year, calendarInfo.month + 1, 1));
  };

  const handleSelectDay = (d: number) => {
    setSessionDate(formatCalendarCellISO(calendarInfo.year, calendarInfo.month, d));
    setIsDatePickerOpen(false);
  };

  const handleToday = () => {
    const today = new Date();
    const iso = formatYYYYMMDD(today);
    setSessionDate(iso);
    setViewDate(today);
    setIsDatePickerOpen(false);
  };

  return {
    selectedStudentId,
    setSelectedStudentId,
    selectedStudent,
    sessionDate,
    startTime,
    endTime,
    workoutName,
    setWorkoutName,
    isStudentDropdownOpen,
    setIsStudentDropdownOpen,
    isStartDropdownOpen,
    setIsStartDropdownOpen,
    isEndDropdownOpen,
    setIsEndDropdownOpen,
    isDatePickerOpen,
    setIsDatePickerOpen,
    durationMinutes,
    isTimeValid,
    validEndOptions,
    calendarInfo,
    displayDateStr,
    todayISO,
    handleStartTimeChange,
    handleEndTimeChange,
    handleSubmit,
    handlePrevMonth,
    handleNextMonth,
    handleSelectDay,
    handleToday,
  };
};
