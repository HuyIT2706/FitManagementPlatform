"use client";

import type { ChangeEvent, FormEvent } from "react";
import { Eye, EyeOff } from "lucide-react";
import type { AuthMode, RegisterRole } from "../useLoginFlow";
import { RegisterPtFields } from "./RegisterPtFields";

interface LoginFormProps {
  authMode: AuthMode;
  role: RegisterRole;
  fullName: string;
  onFullNameChange: (value: string) => void;
  email: string;
  onEmailChange: (value: string) => void;
  password: string;
  onPasswordChange: (value: string) => void;
  showPassword: boolean;
  onToggleShowPassword: () => void;
  avatarUrl: string;
  isProcessingAvatar: boolean;
  onAvatarFileChange: (e: ChangeEvent<HTMLInputElement>) => void;
  onClearAvatar: () => void;
  experienceYears: number | "";
  onExperienceYearsChange: (value: number | "") => void;
  specialties: string;
  onSpecialtiesChange: (value: string) => void;
  bio: string;
  onBioChange: (value: string) => void;
  loading: boolean;
  onSubmit: (e: FormEvent) => void;
}

/** Email/password login and registration form, including conditional PT fields. */
export function LoginForm({
  authMode,
  role,
  fullName,
  onFullNameChange,
  email,
  onEmailChange,
  password,
  onPasswordChange,
  showPassword,
  onToggleShowPassword,
  avatarUrl,
  isProcessingAvatar,
  onAvatarFileChange,
  onClearAvatar,
  experienceYears,
  onExperienceYearsChange,
  specialties,
  onSpecialtiesChange,
  bio,
  onBioChange,
  loading,
  onSubmit,
}: LoginFormProps) {
  return (
    <form
      onSubmit={onSubmit}
      className="w-full space-y-3 animate-in fade-in zoom-in-95 duration-200"
    >
      {authMode === "REGISTER" && (
        <div className="space-y-1">
          <label className="block text-xs font-semibold text-on-surface-variant">
            Họ và Tên (*):
          </label>
          <input
            type="text"
            required
            suppressHydrationWarning
            placeholder="Nguyễn Văn A"
            value={fullName}
            onChange={(e) => onFullNameChange(e.target.value)}
            className="w-full h-11 px-4 rounded-xl bg-surface-container border border-outline-variant focus:border-primary outline-none text-xs text-on-surface"
          />
        </div>
      )}

      <div className="space-y-1">
        <label className="block text-xs font-semibold text-on-surface-variant">
          Địa chỉ Email (*):
        </label>
        <input
          type="email"
          required
          suppressHydrationWarning
          placeholder="Email"
          value={email}
          onChange={(e) => onEmailChange(e.target.value)}
          className="w-full h-11 px-4 rounded-xl bg-surface-container border border-outline-variant focus:border-primary outline-none text-xs text-on-surface"
        />
      </div>

      <div className="space-y-1">
        <label className="block text-xs font-semibold text-on-surface-variant">
          Mật khẩu (*):
        </label>
        <div className="relative">
          <input
            type={showPassword ? "text" : "password"}
            required
            suppressHydrationWarning
            placeholder="Mật khẩu"
            value={password}
            onChange={(e) => onPasswordChange(e.target.value)}
            className="w-full h-11 px-4 pr-12 rounded-xl bg-surface-container border border-outline-variant focus:border-primary outline-none text-xs text-on-surface"
          />
          <button
            type="button"
            suppressHydrationWarning
            onClick={onToggleShowPassword}
            className="absolute right-4 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-on-surface cursor-pointer"
          >
            {showPassword ? (
              <EyeOff className="w-4 h-4" />
            ) : (
              <Eye className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>

      {authMode === "REGISTER" && role === "PT" && (
        <RegisterPtFields
          avatarUrl={avatarUrl}
          isProcessingAvatar={isProcessingAvatar}
          onAvatarFileChange={onAvatarFileChange}
          onClearAvatar={onClearAvatar}
          experienceYears={experienceYears}
          onExperienceYearsChange={onExperienceYearsChange}
          specialties={specialties}
          onSpecialtiesChange={onSpecialtiesChange}
          bio={bio}
          onBioChange={onBioChange}
        />
      )}

      <button
        type="submit"
        suppressHydrationWarning
        disabled={loading}
        className="w-full h-12 rounded-full bg-primary text-dark-slate font-extrabold flex items-center justify-center hover:bg-primary/90 transition-colors active:scale-95 disabled:opacity-50 cursor-pointer shadow-[0_0_15px_rgba(102,200,28,0.4)] text-sm mt-2"
      >
        {loading
          ? "Đang xử lý..."
          : authMode === "LOGIN"
            ? "Đăng nhập"
            : role === "PT"
              ? "Đăng ký làm HLV PT (Chờ Duyệt)"
              : "Tạo tài khoản Học viên"}
      </button>
    </form>
  );
}
