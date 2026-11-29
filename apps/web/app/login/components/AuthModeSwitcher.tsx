"use client";

import type { AuthMode, RegisterRole } from "../useLoginFlow";

interface AuthModeSwitcherProps {
  authMode: AuthMode;
  onSelectAuthMode: (mode: AuthMode) => void;
  role: RegisterRole;
  onSelectRole: (role: RegisterRole) => void;
}

/**
 * Segmented control for switching between Login/Register modes and,
 * in Register mode, selecting the account role (USER or PT).
 */
export function AuthModeSwitcher({
  authMode,
  onSelectAuthMode,
  role,
  onSelectRole,
}: AuthModeSwitcherProps) {
  return (
    <>
      {/* Mode Switcher: Login vs Register */}
      <div className="flex bg-surface-bright/40 p-1.5 rounded-2xl border border-white/10 w-full">
        <button
          type="button"
          suppressHydrationWarning
          onClick={() => onSelectAuthMode("LOGIN")}
          className={`flex-1 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            authMode === "LOGIN"
              ? "bg-primary text-dark-slate shadow-[0_0_12px_rgba(102,200,28,0.4)]"
              : "text-on-surface-variant hover:text-on-surface"
          }`}
        >
          Đăng Nhập
        </button>
        <button
          type="button"
          suppressHydrationWarning
          onClick={() => onSelectAuthMode("REGISTER")}
          className={`flex-1 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            authMode === "REGISTER"
              ? "bg-primary text-dark-slate shadow-[0_0_12px_rgba(102,200,28,0.4)]"
              : "text-on-surface-variant hover:text-on-surface"
          }`}
        >
          Đăng Ký Mới
        </button>
      </div>

      {/* Role Switcher in Register Mode */}
      {authMode === "REGISTER" && (
        <div className="w-full space-y-1.5">
          <label className="block text-[11px] font-semibold text-on-surface-variant text-center">
            Bạn đăng ký với vai trò:
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              suppressHydrationWarning
              onClick={() => onSelectRole("USER")}
              className={`py-2.5 px-3 rounded-xl border text-xs font-extrabold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                role === "USER"
                  ? "border-primary bg-primary/10 text-primary shadow-[0_0_12px_rgba(102,200,28,0.25)]"
                  : "border-white/10 bg-surface-bright/20 text-on-surface-variant hover:bg-surface-bright/40"
              }`}
            >
              Người dùng
            </button>
            <button
              type="button"
              suppressHydrationWarning
              onClick={() => onSelectRole("PT")}
              className={`py-2.5 px-3 rounded-xl border text-xs font-extrabold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                role === "PT"
                  ? "border-primary bg-primary/10 text-primary shadow-[0_0_12px_rgba(102,200,28,0.25)]"
                  : "border-white/10 bg-surface-bright/20 text-on-surface-variant hover:bg-surface-bright/40"
              }`}
            >
              Huấn luyện viên
            </button>
          </div>
        </div>
      )}
    </>
  );
}
