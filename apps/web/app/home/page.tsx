'use client';

import { useEffect, useState, useMemo, Suspense } from 'react';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import { ModalLoadingOverlay } from '@repo/ui';
import Header from '../../components/ui/Header';
import BottomNavBar from '../../components/navigation/BottomNavBar';
import AccessDenied from '../../components/ui/AccessDenied';
import { Loader2 } from 'lucide-react';
import type { MealSlotConfig } from '../../interface';
import {
  formatYYYYMMDD,
  getMonday,
  isSameDay,
  formatDisplayDate,
  getWeekDays,
} from '../../utils/date';

import { useCurrentUser, useDailyNutrition } from '../../hooks/swr';
import { performLogout } from '../../utils/logout';
import { broadcastSync, subscribeSync } from '../../utils/realtimeSync';
import apiClient from '../../api/axios';
import toast from '../../utils/toast';
import CalendarStrip from './components/CalendarStrip';
import DailyFuelHeroCard from './components/DailyFuelHeroCard';
import MacroCards from './components/MacroCards';
import DailyMealGrid from './components/DailyMealGrid';
import HomeLoading from './loading';

const LogBurnedCaloriesModal = dynamic(
  () => import('../../components/nutrition/LogBurnedCaloriesModal'),
  {
    ssr: false,
    loading: () => (
      <ModalLoadingOverlay
        zIndexClassName="z-[70]"
        spinnerClassName="border-orange-500"
      />
    ),
  },
);

const HomeContent = () => {
  const router = useRouter();
  const searchParams = useSearchParams();
  const dateQuery = searchParams.get('date');
  const isSavingQuery = searchParams.get('saving') === 'true';

  const [mounted, setMounted] = useState(false);
  const { data: userData, isLoading: userLoading } = useCurrentUser();
  const [selectedDate, setSelectedDate] = useState<Date>(() => new Date());
  const [currentMonday, setCurrentMonday] = useState<Date>(() => getMonday(new Date()));
  const [isSavingMeal, setIsSavingMeal] = useState(isSavingQuery);
  const [isBurnModalOpen, setIsBurnModalOpen] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Sync date from URL if user is redirected after saving meal
  useEffect(() => {
    if (dateQuery) {
      const parts = dateQuery.split('-');
      const p0 = parts[0];
      const p1 = parts[1];
      const p2 = parts[2];
      if (parts.length === 3 && p0 && p1 && p2) {
        const y = parseInt(p0, 10);
        const m = parseInt(p1, 10) - 1;
        const d = parseInt(p2, 10);
        const target = new Date(y, m, d);
        if (!isNaN(target.getTime())) {
          setSelectedDate(target);
          setCurrentMonday(getMonday(target));
        }
      }
    }
  }, [dateQuery]);

  useEffect(() => {
    if (isSavingQuery) {
      setIsSavingMeal(true);
    }
  }, [isSavingQuery]);

  const selectedDateStr = formatYYYYMMDD(selectedDate);
  const { data: dailyData, isLoading: dailyLoading, mutate: mutateDaily } = useDailyNutrition(selectedDateStr);

  // Automatically dismiss saving banner once fresh daily data is hydrated
  useEffect(() => {
    if (isSavingMeal) {
      const timer = setTimeout(() => {
        setIsSavingMeal(false);
        router.replace(`/home?date=${selectedDateStr}`, { scroll: false });
      }, 1500);
      return () => clearTimeout(timer);
    }
  }, [isSavingMeal, dailyData, router, selectedDateStr]);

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

  useEffect(() => {
    const token = localStorage.getItem('jwt_token');
    if (!token) {
      router.replace('/login');
      return;
    }
    if (userData && userData.role === 'USER' && userData.onboardingCompleted === false) {
      router.replace('/onboarding');
    }
  }, [userData, router]);

  const handleSelectDate = (date: Date) => {
    setSelectedDate(date);
  };

  const handlePrevWeek = () => {
    const prevMon = new Date(currentMonday);
    prevMon.setDate(prevMon.getDate() - 7);
    setCurrentMonday(prevMon);
  };

  const handleNextWeek = () => {
    const nextMon = new Date(currentMonday);
    nextMon.setDate(nextMon.getDate() + 7);
    setCurrentMonday(nextMon);
  };

  const handleGoToToday = () => {
    const today = new Date();
    setSelectedDate(today);
    setCurrentMonday(getMonday(today));
  };

  const handleLogout = () => {
    performLogout();
  };

  // Memoized nutrition stats
  const nutritionStats = useMemo(() => {
    const targetCalo = dailyData?.targets?.calories || userData?.nutritionTargets?.[0]?.targetCalo || 0;
    const targetProtein = dailyData?.targets?.protein || userData?.nutritionTargets?.[0]?.targetProtein || 0;
    const targetCarbs = dailyData?.targets?.carbs || userData?.nutritionTargets?.[0]?.targetCarbs || 0;
    const targetFat = dailyData?.targets?.fat || userData?.nutritionTargets?.[0]?.targetFat || 0;

    const consumedCalo = Math.round(dailyData?.consumed?.calories || 0);
    const burnedCalories = Math.round(dailyData?.burnedCalories || 0);
    const activities = dailyData?.activities || [];
    const consumedProtein = Math.round((dailyData?.consumed?.protein || 0) * 10) / 10;
    const consumedCarbs = Math.round((dailyData?.consumed?.carbs || 0) * 10) / 10;
    const consumedFat = Math.round((dailyData?.consumed?.fat || 0) * 10) / 10;

    const proteinPercentage = Math.round((dailyData?.progress?.proteinPercent || 0) * 10) / 10;
    const carbsPercentage = Math.round((dailyData?.progress?.carbsPercent || 0) * 10) / 10;
    const fatPercentage = Math.round((dailyData?.progress?.fatPercent || 0) * 10) / 10;
    const strokeDashoffset = dailyData?.progress?.strokeDashoffset ?? 816;
    const remainingCalories = Math.round(
      dailyData?.progress?.remainingCalories ??
        Math.max(0, targetCalo + burnedCalories - consumedCalo)
    );

    return {
      targetCalo, targetProtein, targetCarbs, targetFat,
      consumedCalo, burnedCalories, activities, consumedProtein, consumedCarbs, consumedFat,
      proteinPercentage, carbsPercentage, fatPercentage,
      strokeDashoffset, remainingCalories,
    };
  }, [dailyData, userData]);

  const {
    targetCalo, targetProtein, targetCarbs, targetFat,
    consumedCalo, burnedCalories, activities, consumedProtein, consumedCarbs, consumedFat,
    proteinPercentage, carbsPercentage, fatPercentage,
    strokeDashoffset, remainingCalories,
  } = nutritionStats;

  const handleDeleteActivity = async (activityId: string) => {
    try {
      await apiClient.delete(`/nutrition/activities/${encodeURIComponent(activityId)}`);
      broadcastSync('WORKOUT_UPDATED');
      await mutateDaily();
      toast.success('Đã xóa hoạt động tiêu hao');
    } catch {
      toast.error('Không thể xóa hoạt động lúc này');
    }
  };

  if (!mounted || (userLoading && !userData)) {
    return (
      <div className="min-h-screen bg-background pb-32 text-on-surface">
        <Header userData={mounted ? userData : null} onLogout={handleLogout} />

        <main className="max-w-7xl mx-auto px-container-padding md:mt-8 space-y-6 pt-4 animate-pulse">
          {/* Calendar Strip Skeleton */}
          <div className="h-20 rounded-2xl bg-surface-container/40 border border-white/5 p-4 flex items-center justify-between gap-2">
            {Array.from({ length: 7 }).map((_, i) => (
              <div key={i} className="flex-1 h-12 rounded-xl bg-white/5" />
            ))}
          </div>

          {/* Bento Grid Skeleton */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-gutter">
            {/* Hero Fuel Card Skeleton */}
            <div className="md:col-span-8 h-80 rounded-3xl bg-surface-container/50 border border-white/5 p-6 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="h-4 w-32 rounded bg-white/10" />
                <div className="h-10 w-48 rounded bg-white/15" />
              </div>
              <div className="flex items-center justify-center">
                <div className="w-36 h-36 rounded-full border-8 border-white/5 bg-white/5" />
              </div>
              <div className="h-4 w-40 rounded bg-white/10" />
            </div>

            {/* Macro Cards Skeleton */}
            <div className="md:col-span-4 flex flex-col gap-4">
              {Array.from({ length: 3 }).map((_, i) => (
                <div
                  key={i}
                  className="h-24 rounded-2xl bg-surface-container/40 border border-white/5 p-4 flex items-center justify-between"
                >
                  <div className="space-y-2">
                    <div className="h-3 w-20 rounded bg-white/10" />
                    <div className="h-5 w-16 rounded bg-white/15" />
                  </div>
                  <div className="w-12 h-12 rounded-xl bg-white/10" />
                </div>
              ))}
            </div>

            {/* Daily Meal Grid Skeleton */}
            <div className="col-span-1 md:col-span-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="h-44 rounded-2xl bg-surface-container/30 border border-white/5 p-5 space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <div className="h-4 w-24 rounded bg-white/10" />
                    <div className="w-8 h-8 rounded-lg bg-white/5" />
                  </div>
                  <div className="h-6 w-20 rounded bg-white/15" />
                  <div className="h-3 w-32 rounded bg-white/5" />
                </div>
              ))}
            </div>
          </div>
        </main>

        <BottomNavBar activeTab="diary" />
      </div>
    );
  }

  if (userData && userData.role !== 'USER') {
    return (
      <AccessDenied
        requiredRole="USER"
        currentUser={userData}
        onLogout={handleLogout}
        title="Không Phải Tài Khoản Học Viên"
        message="Khu vực này dành riêng cho Học viên theo dõi chế độ dinh dưỡng & tập luyện cá nhân. Huấn luyện viên vui lòng sử dụng Không gian PT."
      />
    );
  }

  const weekDays = getWeekDays(currentMonday);
  const dayLabelMap = ['CN', 'Th 2', 'Th 3', 'Th 4', 'Th 5', 'Th 6', 'Th 7'];

  const mealSlots: MealSlotConfig[] = dailyData?.mealSlots || [
    { id: 'BREAKFAST', name: 'Bữa Sáng', icon: 'wb_twilight' },
    { id: 'LUNCH', name: 'Bữa Trưa', icon: 'light_mode' },
    { id: 'DINNER', name: 'Bữa Tối', icon: 'dark_mode' },
    { id: 'SNACK', name: 'Bữa Phụ', icon: 'icecream' },
  ];

  const getMealDetails = (type: string) => {
    const summary = dailyData?.mealSummary?.[type];
    return {
      totalCalories: summary?.totalCalories || 0,
      items: summary?.items || [],
    };
  };

  const isSelectedDateToday = isSameDay(selectedDate, new Date());
  const selectedDateFormattedStr = formatYYYYMMDD(selectedDate);
  const selectedDateFormattedDisplay = formatDisplayDate(selectedDate);
  const todayEnd = new Date();
  todayEnd.setHours(23, 59, 59, 999);
  const isFutureSelectedDate = selectedDate > todayEnd;

  return (
    <div className="min-h-screen bg-background pb-32 text-on-surface">
      <Header userData={userData} onLogout={handleLogout} />

      <main className="max-w-7xl mx-auto px-container-padding md:mt-8 space-y-6">
        {/* Horizontal Calendar Strip */}
        <CalendarStrip
          currentMonday={currentMonday}
          selectedDate={selectedDate}
          weekDays={weekDays}
          dayLabelMap={dayLabelMap}
          isSelectedDateToday={isSelectedDateToday}
          onSelectDate={handleSelectDate}
          onPrevWeek={handlePrevWeek}
          onNextWeek={handleNextWeek}
          onGoToToday={handleGoToToday}
          isSameDay={isSameDay}
        />

        {/* Live Saving Feedback Banner */}
        {isSavingMeal && (
          <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 text-xs sm:text-sm font-semibold shadow-[0_0_20px_rgba(16,185,129,0.15)] animate-pulse">
            <div className="flex items-center gap-2.5">
              <Loader2 size={17} className="animate-spin text-[#10b981] shrink-0" />
              <span>Đang lưu và nạp số liệu bữa ăn vào nhật ký hôm nay...</span>
            </div>
            <span className="text-[11px] text-emerald-300/80 font-bold hidden sm:inline-block">Đang đồng bộ</span>
          </div>
        )}

        {/* Bento Grid Layout */}
        <div
          className={`grid grid-cols-1 md:grid-cols-12 gap-gutter transition-all duration-300 ${
            dailyLoading || isSavingMeal ? 'opacity-80' : 'opacity-100'
          }`}
        >
          {/* Hero Fuel Card */}
          <DailyFuelHeroCard
            consumedCalo={consumedCalo}
            targetCalo={targetCalo}
            remainingCalories={remainingCalories}
            burnedCalories={burnedCalories}
            activities={activities}
            strokeDashoffset={strokeDashoffset}
            isSelectedDateToday={isSelectedDateToday}
            selectedDateFormatted={selectedDateFormattedDisplay}
            isFutureDate={isFutureSelectedDate}
            onOpenBurnModal={() => setIsBurnModalOpen(true)}
            onDeleteActivity={handleDeleteActivity}
          />

          {/* Macros Column */}
          <MacroCards
            consumedProtein={consumedProtein}
            targetProtein={targetProtein}
            proteinPercentage={proteinPercentage}
            consumedCarbs={consumedCarbs}
            targetCarbs={targetCarbs}
            carbsPercentage={carbsPercentage}
            consumedFat={consumedFat}
            targetFat={targetFat}
            fatPercentage={fatPercentage}
          />

          {/* Daily Meal Grid */}
          <DailyMealGrid
            mealSlots={mealSlots}
            getMealDetails={getMealDetails}
            selectedDateFormattedStr={selectedDateFormattedStr}
          />
        </div>
      </main>

      {isBurnModalOpen && (
        <LogBurnedCaloriesModal
          isOpen={isBurnModalOpen}
          onClose={() => setIsBurnModalOpen(false)}
          selectedDateStr={selectedDateFormattedStr}
          userWeightKg={userData?.weight ?? userData?.initialWeight}
          onSaved={() => void mutateDaily()}
        />
      )}

      <BottomNavBar activeTab="diary" />
    </div>
  );
};

const Home = () => {
  return (
    <Suspense fallback={<HomeLoading />}>
      <HomeContent />
    </Suspense>
  );
};

export default Home;
