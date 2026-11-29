'use client';

import { useState, useEffect} from 'react';
import Header from '../../components/ui/Header';
import BottomNavBar from '../../components/navigation/BottomNavBar';
import type { MonthCell } from '../../interface';
import { formatYYYYMMDD, isSameDay } from '../../utils/date';
import { useCurrentUser, useDailyNutrition } from '../../hooks/swr';
import { performLogout } from '../../utils/logout';
import { subscribeSync } from '../../utils/realtimeSync';

import HistoryStreakHeroCard from './components/HistoryStreakHeroCard';
import HistoryMonthCalendar from './components/HistoryMonthCalendar';
import HistoryNutritionDetails from './components/HistoryNutritionDetails';

const HistoryPage = () => {
  const [mounted, setMounted] = useState(false);
  const { data: userData, isLoading: userLoading } = useCurrentUser();
  const [selectedDate, setSelectedDate] = useState<Date>(() => new Date());
  const [currentMonth, setCurrentMonth] = useState<Date>(() => new Date());

  useEffect(() => {
    setMounted(true);
    const token = localStorage.getItem('jwt_token');
    if (!token) {
      window.location.href = '/login';
    }
  }, []);

  const selectedDateStr = formatYYYYMMDD(selectedDate);
  const { data: dailyData, isLoading: dailyLoading, mutate: mutateDaily } = useDailyNutrition(selectedDateStr);

  useEffect(() => {
    const unsubscribe = subscribeSync((type) => {
      if (
        type === 'MEAL_PLAN_UPDATED' ||
        type === 'PROFILE_UPDATED' ||
        type === 'PT_BIND_UPDATED' ||
        type === 'WORKOUT_UPDATED'
      ) {
        mutateDaily();
      }
    });
    return () => unsubscribe();
  }, [mutateDaily]);

  const handleSelectDate = (date: Date) => {
    setSelectedDate(date);
  };

  const handlePrevMonth = () => {
    setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1));
  };

  const handleNextMonth = () => {
    setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 1));
  };

  const handleGoToToday = () => {
    const today = new Date();
    setSelectedDate(today);
    setCurrentMonth(new Date());
  };

  const handleLogout = () => {
    performLogout();
  };

  if (!mounted || (userLoading && !userData)) {
    return (
      <div className="min-h-screen bg-background pb-32 text-on-surface">
        <Header userData={mounted ? userData : null} onLogout={handleLogout} />

        <main className="max-w-7xl mx-auto px-container-padding mt-4 md:mt-8 space-y-gutter animate-pulse">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-gutter">
            {/* Streak Hero Card Skeleton */}
            <div className="md:col-span-8 h-72 rounded-3xl bg-surface-container/50 border border-white/5 p-6 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="h-4 w-36 rounded bg-white/10" />
                <div className="h-10 w-52 rounded bg-white/15" />
              </div>
              <div className="grid grid-cols-3 gap-4">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="h-20 rounded-2xl bg-white/5 border border-white/5" />
                ))}
              </div>
            </div>

            {/* Month Calendar Grid Skeleton */}
            <div className="md:col-span-4 h-72 rounded-3xl bg-surface-container/40 border border-white/5 p-5 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <div className="h-5 w-28 rounded bg-white/10" />
                <div className="flex gap-2">
                  <div className="w-7 h-7 rounded-lg bg-white/10" />
                  <div className="w-7 h-7 rounded-lg bg-white/10" />
                </div>
              </div>
              <div className="grid grid-cols-7 gap-2">
                {Array.from({ length: 28 }).map((_, i) => (
                  <div key={i} className="h-7 rounded-lg bg-white/5" />
                ))}
              </div>
            </div>

            {/* Daily Nutrition Details & Meal Cards Skeleton */}
            <div className="md:col-span-12 space-y-4">
              <div className="h-28 rounded-3xl bg-surface-container/40 border border-white/5 p-5 flex items-center justify-between gap-4">
                <div className="space-y-2">
                  <div className="h-5 w-48 rounded bg-white/10" />
                  <div className="h-3.5 w-36 rounded bg-white/5" />
                </div>
                <div className="h-8 w-32 rounded-full bg-white/10" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div
                    key={i}
                    className="h-40 rounded-2xl bg-surface-container/30 border border-white/5 p-5 space-y-4"
                  >
                    <div className="flex items-center justify-between">
                      <div className="h-4 w-24 rounded bg-white/10" />
                      <div className="w-8 h-8 rounded-lg bg-white/5" />
                    </div>
                    <div className="h-6 w-20 rounded bg-white/15" />
                    <div className="h-3 w-28 rounded bg-white/5" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </main>

        <BottomNavBar activeTab="history" />
      </div>
    );
  }

  // Generate Month Calendar Grid
  const generateMonthCalendar = (year: number, month: number): MonthCell[] => {
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const firstDayOfWeek = new Date(year, month, 1).getDay();
    const startOffset = firstDayOfWeek === 0 ? 6 : firstDayOfWeek - 1;

    const daysInPrevMonth = new Date(year, month, 0).getDate();
    const prevMonthCells = Array.from({ length: startOffset }, (_, i) => {
      const day = daysInPrevMonth - startOffset + i + 1;
      return {
        date: new Date(year, month - 1, day),
        dayNumber: day,
        isCurrentMonth: false,
      };
    });

    const currentMonthCells = Array.from({ length: daysInMonth }, (_, i) => {
      const day = i + 1;
      return {
        date: new Date(year, month, day),
        dayNumber: day,
        isCurrentMonth: true,
      };
    });

    const totalCellsSoFar = prevMonthCells.length + currentMonthCells.length;
    const trailingCount = (7 - (totalCellsSoFar % 7)) % 7;

    const nextMonthCells = Array.from({ length: trailingCount }, (_, i) => {
      const day = i + 1;
      return {
        date: new Date(year, month + 1, day),
        dayNumber: day,
        isCurrentMonth: false,
      };
    });

    return [...prevMonthCells, ...currentMonthCells, ...nextMonthCells];
  };

  const monthCells = generateMonthCalendar(
    currentMonth.getFullYear(),
    currentMonth.getMonth()
  );

  const monthNames = [
    'Tháng 1',
    'Tháng 2',
    'Tháng 3',
    'Tháng 4',
    'Tháng 5',
    'Tháng 6',
    'Tháng 7',
    'Tháng 8',
    'Tháng 9',
    'Tháng 10',
    'Tháng 11',
    'Tháng 12',
  ];

  // PT Package info
  const isApprovedPt = Boolean(
    userData?.assignedPt &&
      (userData.assignedPt.status === 'APPROVED' || userData.assignedPt.isApproved)
  );
  const activePkg = userData?.activePackage;
  const totalPtSessions = activePkg?.totalSessions ?? 0;
  const remainingPtSessions = activePkg?.remainingSessions ?? 0;
  const hasPt = Boolean(isApprovedPt && totalPtSessions > 0);
  const checkedInPtSessions = totalPtSessions > 0 ? Math.max(0, totalPtSessions - remainingPtSessions) : 0;
  const ptAttendancePercent = totalPtSessions > 0
    ? Math.min(100, Math.round((checkedInPtSessions / totalPtSessions) * 100))
    : 0;

  // Dynamic Streak & Calorie Compliance Stats from Backend
  const streakDays = dailyData?.streak?.currentStreak ?? 0;
  const totalTrackingDays = dailyData?.streak?.totalLoggedDays ?? 0;
  const calorieComplianceDays = totalTrackingDays;
  const loggedDates = dailyData?.streak?.loggedDates || [];

  // Daily Nutrition stats for selected date
  const targetCalo =
    dailyData?.targets?.calories || userData?.nutritionTargets?.[0]?.targetCalo || 0;
  const targetProtein =
    dailyData?.targets?.protein || userData?.nutritionTargets?.[0]?.targetProtein || 0;
  const targetCarbs =
    dailyData?.targets?.carbs || userData?.nutritionTargets?.[0]?.targetCarbs || 0;
  const targetFat =
    dailyData?.targets?.fat || userData?.nutritionTargets?.[0]?.targetFat || 0;

  const consumedCalo = dailyData?.consumed?.calories || 0;
  const burnedCalories = dailyData?.burnedCalories || 0;
  const activities = dailyData?.activities || [];
  const consumedProtein = dailyData?.consumed?.protein || 0;
  const consumedCarbs = dailyData?.consumed?.carbs || 0;
  const consumedFat = dailyData?.consumed?.fat || 0;

  const proteinPercent =
    dailyData?.progress?.proteinPercent ||
    (targetProtein ? Math.min(100, Math.round((consumedProtein / targetProtein) * 100)) : 0);
  const carbsPercent =
    dailyData?.progress?.carbsPercent ||
    (targetCarbs ? Math.min(100, Math.round((consumedCarbs / targetCarbs) * 100)) : 0);
  const fatPercent =
    dailyData?.progress?.fatPercent ||
    (targetFat ? Math.min(100, Math.round((consumedFat / targetFat) * 100)) : 0);
  const totalCaloPercent = targetCalo
    ? Math.min(100, Math.round((consumedCalo / targetCalo) * 100))
    : 0;

  const mealSlots = dailyData?.mealSlots || [
    { id: 'BREAKFAST', name: 'Bữa Sáng' },
    { id: 'LUNCH', name: 'Bữa Trưa' },
    { id: 'DINNER', name: 'Bữa Tối' },
    { id: 'SNACK', name: 'Bữa Phụ' },
  ];

  const getMealDetails = (type: string) => {
    const summary = dailyData?.mealSummary?.[type];
    return {
      totalCalories: summary?.totalCalories || 0,
      items: summary?.items || [],
    };
  };

  const isSelectedDateToday = isSameDay(selectedDate, new Date());

  return (
    <div className="min-h-screen bg-background pb-32 text-on-surface">
      <Header userData={userData} onLogout={handleLogout} />

      <main className="max-w-7xl mx-auto px-container-padding mt-4 md:mt-8 space-y-gutter">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-gutter">
          {/* 1. Streak Hero Card (8 columns) */}
          <HistoryStreakHeroCard
            streakDays={streakDays}
            calorieComplianceDays={calorieComplianceDays}
            totalTrackingDays={totalTrackingDays}
            hasPt={hasPt}
            checkedInPtSessions={checkedInPtSessions}
            totalPtSessions={totalPtSessions}
            ptAttendancePercent={ptAttendancePercent}
          />

          {/* 2. Round Full Month Calendar Grid (4 columns) */}
          <HistoryMonthCalendar
            currentMonth={currentMonth}
            selectedDate={selectedDate}
            monthCells={monthCells}
            loggedDates={loggedDates}
            monthNames={monthNames}
            isSelectedDateToday={isSelectedDateToday}
            onPrevMonth={handlePrevMonth}
            onNextMonth={handleNextMonth}
            onSelectDate={handleSelectDate}
            onGoToToday={handleGoToToday}
            isSameDay={isSameDay}
          />

          {/* 3. Daily Nutrition Details & Home-style Meal Cards */}
          <HistoryNutritionDetails
            selectedDate={selectedDate}
            isSelectedDateToday={isSelectedDateToday}
            consumedCalo={consumedCalo}
            targetCalo={targetCalo}
            burnedCalories={burnedCalories}
            activities={activities}
            totalCaloPercent={totalCaloPercent}
            consumedProtein={consumedProtein}
            targetProtein={targetProtein}
            proteinPercent={proteinPercent}
            consumedCarbs={consumedCarbs}
            targetCarbs={targetCarbs}
            carbsPercent={carbsPercent}
            consumedFat={consumedFat}
            targetFat={targetFat}
            fatPercent={fatPercent}
            mealSlots={mealSlots}
            getMealDetails={getMealDetails}
            dailyLoading={dailyLoading}
          />
        </div>
      </main>

      <BottomNavBar activeTab="history" />
    </div>
  );
};

export default HistoryPage;
