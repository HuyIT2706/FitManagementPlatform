'use client';

import { useState, useEffect } from 'react';
import dynamic from 'next/dynamic';
import { ModalLoadingOverlay } from '@repo/ui';
import Header from '../../components/ui/Header';
import BottomNavBar from '../../components/navigation/BottomNavBar';

import ProfileHeaderCard from './components/ProfileHeaderCard';
import PtCoachBindCard from './components/PtCoachBindCard';
import ProfileBiometricsGrid from './components/ProfileBiometricsGrid';
import DailyMacroTargetMaster from './components/DailyMacroTargetMaster';
import { useCurrentUser, useAssignedWorkoutPlan } from '../../hooks/swr';
import { performLogout } from '../../utils/logout';
import ProfileSettingsList from './components/ProfileSettingsList';

const TransformationJourneySlider = dynamic(
  () => import('./components/TransformationJourneySlider'),
  {
    ssr: false,
    loading: () => (
      <section className="bento-card rounded-2xl p-4 sm:p-6 md:p-8 flex flex-col gap-4 border border-outline-variant/30 animate-pulse">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
          <div className="space-y-2">
            <div className="h-6 w-44 rounded-lg bg-slate-200 dark:bg-white/10" />
            <div className="h-4 w-56 rounded-full bg-slate-200/80 dark:bg-white/5" />
          </div>
          <div className="h-8 w-24 rounded-lg bg-slate-200 dark:bg-white/10" />
        </div>
        <div className="w-full h-[440px] sm:h-[520px] md:h-[580px] lg:h-[620px] rounded-2xl bg-slate-200/70 dark:bg-white/5 border border-slate-200/60 dark:border-white/10" />
        <div className="flex justify-between items-center">
          <div className="h-3.5 w-60 rounded bg-slate-200/80 dark:bg-white/5" />
          <div className="h-3.5 w-16 rounded bg-slate-200 dark:bg-white/10" />
        </div>
      </section>
    ),
  },
);

const EditProfileModal = dynamic(
  () => import('./components/EditProfileModal'),
  {
    ssr: false,
    loading: () => (
      <ModalLoadingOverlay
        zIndexClassName="z-[200]"
        spinnerClassName="border-[#82c91e]"
      />
    ),
  },
);

const ProfilePage = () => {
  const [mounted, setMounted] = useState(false);
  const { data: userData, isLoading: loading, mutate } = useCurrentUser();
  const { data: assignedWorkoutPlan } = useAssignedWorkoutPlan();
  const [isEditProfileOpen, setIsEditProfileOpen] = useState(false);

  useEffect(() => {
    setMounted(true);
    const token = localStorage.getItem('jwt_token');
    if (!token) {
      window.location.href = '/login';
    }
  }, []);

  const fetchUserData = () => {
    mutate();
  };

  const handleLogout = (): void => {
    performLogout();
  };

  if (!mounted || (loading && !userData)) {
    return (
      <div className="min-h-screen bg-background pb-32 text-on-surface">
        <Header userData={mounted ? userData : null} onLogout={handleLogout} />

        <main className="px-4 md:px-10 pt-4 max-w-7xl mx-auto flex flex-col gap-4 animate-pulse">
          {/* Profile Header Hero Skeleton */}
          <section className="rounded-2xl bg-surface-container/50 border border-white/5 p-5 sm:p-6 md:p-8 flex flex-col md:flex-row items-center gap-4 sm:gap-6">
            <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-white/10 shrink-0" />
            <div className="flex-1 space-y-2.5 w-full">
              <div className="h-6 w-44 rounded bg-white/15 mx-auto md:mx-0" />
              <div className="h-3.5 w-52 max-w-full rounded bg-white/5 mx-auto md:mx-0" />
              <div className="h-8 w-40 rounded-lg bg-white/10 mx-auto md:mx-0" />
            </div>
            <div className="h-9 w-36 rounded-full bg-white/10 shrink-0" />
          </section>

          {/* PT Coach Bind Card Skeleton */}
          <div className="h-28 rounded-2xl bg-surface-container/40 border border-white/5 p-5 flex items-center justify-between gap-4">
            <div className="space-y-2">
              <div className="h-4 w-40 rounded bg-white/10" />
              <div className="h-3 w-56 max-w-full rounded bg-white/5" />
            </div>
            <div className="h-9 w-28 rounded-xl bg-white/10 shrink-0" />
          </div>

          {/* Biometrics Grid Skeleton */}
          <section className="grid grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-24 rounded-2xl bg-surface-container/40 border border-white/5 p-4 flex flex-col justify-between"
              >
                <div className="h-3 w-16 rounded bg-white/10" />
                <div className="h-7 w-20 rounded bg-white/15" />
              </div>
            ))}
            <div className="col-span-2 md:col-span-4 h-28 rounded-2xl bg-surface-container/40 border border-white/5 p-5 grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-white/10 shrink-0" />
                  <div className="space-y-2">
                    <div className="h-3 w-16 rounded bg-white/10" />
                    <div className="h-5 w-28 rounded bg-white/15" />
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Transformation Journey Skeleton */}
          <div className="h-80 rounded-2xl bg-surface-container/40 border border-white/5 p-5 space-y-4">
            <div className="h-5 w-48 rounded bg-white/10" />
            <div className="h-56 rounded-2xl bg-white/5" />
          </div>

          {/* Daily Macro Target Master Skeleton */}
          <div className="h-48 rounded-2xl bg-surface-container/40 border border-white/5 p-5 space-y-4">
            <div className="h-5 w-52 rounded bg-white/10" />
            <div className="h-8 w-36 rounded bg-white/15" />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="h-14 rounded-xl bg-white/5" />
              ))}
            </div>
          </div>

          {/* Settings List Skeleton */}
          <div className="h-36 rounded-2xl bg-surface-container/30 border border-white/5 p-4 space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-9 rounded-xl bg-white/5" />
            ))}
          </div>
        </main>

        <BottomNavBar activeTab="profile" />
      </div>
    );
  }

  if (!loading && !userData) {
    if (typeof window !== 'undefined') {
      performLogout();
    }
    return null;
  }

  // Pure View: Display metrics directly from Backend response
  const heightCm: number = userData?.height ?? 175;
  const weightKg: number = userData?.bodyMetrics?.[0]?.weight ?? userData?.weight ?? 80;
  const targetWeightKg: number = userData?.targetWeight ?? 70;

  const ageYears: number = userData?.dateOfBirth
    ? new Date().getFullYear() - new Date(userData.dateOfBirth).getFullYear()
    : (userData?.age ?? 24);

  // Values calculated directly on Backend (/users/me)
  const bmr = userData?.bmr ?? 1790;
  const tdee = userData?.tdee ?? 3088;
  const bmi = userData?.bmi ?? 24.5;
  const goal = userData?.goal ?? 'LOSE_WEIGHT';
  const suggestedOffset = userData?.suggestedOffset ?? -400;

  // Target Intake Calories (From PT / NutritionTarget DB or deficit fallback)
  const target = userData?.nutritionTargets?.[0];
  const targetCalo = target?.targetCalo ?? tdee + suggestedOffset;
  const targetProtein = target?.targetProtein ?? Math.round((targetCalo * 0.3) / 4);
  const targetCarbs = target?.targetCarbs ?? Math.round((targetCalo * 0.4) / 4);
  const targetFat = target?.targetFat ?? Math.round((targetCalo * 0.3) / 9);

  // Activity level formatting
  const activityLevelLabelMap: Record<string, string> = {
    SEDENTARY: 'Ít vận động',
    LIGHTLY_ACTIVE: 'Vận động nhẹ',
    MODERATELY_ACTIVE: 'Vận động vừa phải',
    VERY_ACTIVE: 'Vận động cao (TDEE x1.725)',
    EXTRA_ACTIVE: 'Vận động rất cao',
  };
  const activityLabel = userData?.activityLevel
    ? activityLevelLabelMap[userData.activityLevel] || userData.activityLevel
    : 'Vận động cao (TDEE x1.725)';

  const goalTextMap: Record<string, string> = {
    LOSE_WEIGHT: 'Mục tiêu Giảm cân (Thâm hụt Calo)',
    GAIN_WEIGHT: 'Mục tiêu Tăng cân (Thặng dư Calo)',
    GAIN_MUSCLE: 'Mục tiêu Tăng cơ (Thặng dư Calo)',
    BUILD_MUSCLE: 'Mục tiêu Tăng cơ (Thặng dư Calo)',
    MAINTAIN: 'Mục tiêu Giữ cân (Cân bằng Calo)',
  };

  return (
    <div className="min-h-screen bg-background pb-32 text-on-surface">
      <Header userData={userData} onLogout={handleLogout} />

      <main className="px-4 md:px-10 pt-4 max-w-7xl mx-auto flex flex-col gap-4">
        {/* 1. Profile Header Hero */}
        <ProfileHeaderCard
          userData={userData || null}
          fallbackCoachName={assignedWorkoutPlan?.coachName}
          onEditProfile={() => setIsEditProfileOpen(true)}
        />

        {/* 2. PT Coach Code & QR Binding Card */}
        <PtCoachBindCard
          assignedPt={userData?.assignedPt}
          fallbackCoachName={assignedWorkoutPlan?.coachName}
          onBindSuccess={fetchUserData}
        />

        {/* 3. Biometrics Grid */}
        <ProfileBiometricsGrid
          ageYears={ageYears}
          heightCm={heightCm}
          weightKg={weightKg}
          targetWeightKg={targetWeightKg}
          bmi={bmi}
          bmr={bmr}
          tdee={tdee}
          activityLabel={activityLabel}
        />

        {/* 4. Transformation Journey Slider */}
        <TransformationJourneySlider
          goal={goal}
          weightKg={weightKg}
          initialWeightKg={userData?.initialWeight ?? weightKg}
          targetWeightKg={targetWeightKg}
          goalTextMap={goalTextMap}
        />

        {/* 5. Daily Macro Target Master Card */}
        <DailyMacroTargetMaster
          targetCalo={targetCalo}
          targetProtein={targetProtein}
          targetCarbs={targetCarbs}
          targetFat={targetFat}
          suggestedOffset={suggestedOffset}
        />

        {/* 6. Settings Bento List */}
        <ProfileSettingsList
          onLogout={handleLogout}
          onEditProfile={() => setIsEditProfileOpen(true)}
        />

        {/* 7. Edit Profile Modal */}
        {isEditProfileOpen && (
          <EditProfileModal
            isOpen={isEditProfileOpen}
            userData={userData || null}
            onClose={() => setIsEditProfileOpen(false)}
            onSuccess={fetchUserData}
          />
        )}
      </main>

      <BottomNavBar activeTab="profile" />
    </div>
  );
};

export default ProfilePage;
