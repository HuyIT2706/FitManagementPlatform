"use client";

import { Suspense } from "react";
import { GoogleOAuthProvider } from "@react-oauth/google";
import { GOOGLE_CLIENT_ID, useLoginFlow } from "./useLoginFlow";
import { MobileAuthRedirectScreen } from "./components/MobileAuthRedirectScreen";
import { LoginHeader } from "./components/LoginHeader";
import { LoginBranding } from "./components/LoginBranding";
import { AuthModeSwitcher } from "./components/AuthModeSwitcher";
import { PendingPtNotice } from "./components/PendingPtNotice";
import { LoginForm } from "./components/LoginForm";
import { SocialLoginSection } from "./components/SocialLoginSection";

const LoginContent = () => {
  const {
    authMode,
    selectAuthMode,
    role,
    setRole,
    fullName,
    setFullName,
    email,
    setEmail,
    password,
    setPassword,
    showPassword,
    toggleShowPassword,
    avatarUrl,
    setAvatarUrl,
    experienceYears,
    setExperienceYears,
    specialties,
    setSpecialties,
    bio,
    setBio,
    isProcessingAvatar,
    loading,
    pendingPtNotice,
    mobileAuthRedirectUrl,
    handleAvatarFile,
    handleSubmit,
    handleGoogleClick,
  } = useLoginFlow();

  if (mobileAuthRedirectUrl) {
    return <MobileAuthRedirectScreen redirectUrl={mobileAuthRedirectUrl} />;
  }

  return (
    <div className="bg-background text-on-background min-h-screen flex flex-col justify-between overflow-x-hidden relative">
      <div
        className="absolute inset-0 pointer-events-none opacity-20"
        style={{
          backgroundImage:
            "radial-gradient(circle at 50% 50%, rgba(16, 185, 129, 0.1) 0%, transparent 100%)",
        }}
      />

      <LoginHeader />

      <main className="flex-1 flex flex-col justify-center items-center px-4 max-w-md mx-auto w-full z-10 space-y-5 my-auto">
        <LoginBranding />

        <AuthModeSwitcher
          authMode={authMode}
          onSelectAuthMode={selectAuthMode}
          role={role}
          onSelectRole={setRole}
        />

        <section className="w-full space-y-4">
          <PendingPtNotice notice={pendingPtNotice} />

          <LoginForm
            authMode={authMode}
            role={role}
            fullName={fullName}
            onFullNameChange={setFullName}
            email={email}
            onEmailChange={setEmail}
            password={password}
            onPasswordChange={setPassword}
            showPassword={showPassword}
            onToggleShowPassword={toggleShowPassword}
            avatarUrl={avatarUrl}
            isProcessingAvatar={isProcessingAvatar}
            onAvatarFileChange={handleAvatarFile}
            onClearAvatar={() => setAvatarUrl("")}
            experienceYears={experienceYears}
            onExperienceYearsChange={setExperienceYears}
            specialties={specialties}
            onSpecialtiesChange={setSpecialties}
            bio={bio}
            onBioChange={setBio}
            loading={loading}
            onSubmit={handleSubmit}
          />

          <SocialLoginSection
            loading={loading}
            onGoogleClick={handleGoogleClick}
          />
        </section>
      </main>

      <footer className="w-full px-4 py-3 text-center space-y-1.5 z-10 pb-6">
        <p className="text-xs font-medium text-on-surface-variant max-w-xs mx-auto leading-relaxed opacity-75">
          Tự động đồng bộ hệ thống Dinh dưỡng & Thể hình NutriCore
        </p>
      </footer>
    </div>
  );
};

const LoginPage = () => {
  return (
    <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
      <Suspense fallback={<div className="min-h-screen bg-background" />}>
        <LoginContent />
      </Suspense>
    </GoogleOAuthProvider>
  );
};

export default LoginPage;
