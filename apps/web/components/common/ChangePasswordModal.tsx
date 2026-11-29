"use client";

import React, { useState, useMemo } from "react";
import { Lock, Eye, EyeOff, X, AlertCircle } from "lucide-react";
import apiClient from "../../api/axios";
import { toast } from "../../utils/toast";
import type { ChangePasswordModalProps } from "../../interface";

export interface SharedChangePasswordModalProps extends ChangePasswordModalProps {
  /** Visual/copy preset: 'student' (default) or 'pt'. */
  variant?: "student" | "pt";
  /** Optional modal heading override. */
  title?: string;
  /** Optional submit button label override. */
  submitLabel?: string;
  /** Optional fallback error message override. */
  fallbackErrorMessage?: string;
  /** Whether clicking outside the card closes the modal (defaults to true for student, false for pt). */
  closeOnBackdropClick?: boolean;
  /** Optional callback invoked after password change succeeds. */
  onSuccess?: () => void;
}

type PasswordFieldKey = "current" | "new" | "confirm";

interface VariantConfig {
  defaultTitle: string;
  defaultSubmitLabel: string;
  defaultFallbackError: string;
  defaultCloseOnBackdrop: boolean;
  overlayClass: string;
  cardClass: string;
  formClass: string;
  labelClass: string;
  showLockIcon: boolean;
  inputBaseClass: string;
  inputNormalClass: string;
  eyeButtonClass: string;
  fieldErrorClass: string;
  serverErrorClass: string;
  actionsWrapperClass: string;
  cancelButtonClass: string;
  submitButtonClass: string;
  fields: Record<
    PasswordFieldKey,
    { label: string; placeholder: string }
  >;
}

const VARIANT_CONFIGS: Record<"student" | "pt", VariantConfig> = {
  student: {
    defaultTitle: "Đổi Mật Khẩu Tài Khoản",
    defaultSubmitLabel: "Cập Nhật Mật Khẩu",
    defaultFallbackError:
      "Đổi mật khẩu thất bại, vui lòng kiểm tra lại mật khẩu hiện tại!",
    defaultCloseOnBackdrop: true,
    overlayClass:
      "fixed inset-0 z-[200] flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-md animate-in fade-in duration-200 cursor-pointer",
    cardClass:
      "bg-white dark:bg-[#121620] border border-slate-200 dark:border-white/15 rounded-2xl sm:rounded-[32px] max-w-lg w-full max-h-[90vh] overflow-y-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden p-4 sm:p-6 md:p-8 space-y-4 sm:space-y-6 text-slate-900 dark:text-white shadow-2xl relative cursor-default animate-in zoom-in-95 duration-200",
    formClass: "space-y-4",
    labelClass: "block text-xs font-semibold text-slate-700 dark:text-white/80",
    showLockIcon: true,
    inputBaseClass:
      "w-full bg-slate-50 dark:bg-white/[0.05] border rounded-xl pl-10 pr-11 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-white/30 outline-none transition-colors",
    inputNormalClass:
      "border-slate-200 dark:border-white/15 focus:border-emerald-500 dark:focus:border-primary",
    eyeButtonClass:
      "absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:text-white/40 dark:hover:text-white transition-colors cursor-pointer",
    fieldErrorClass:
      "text-[11px] font-medium text-rose-500 dark:text-rose-400 flex items-center gap-1.5 mt-1.5 animate-in fade-in duration-150",
    serverErrorClass:
      "p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 dark:text-rose-400 text-xs flex items-center gap-2 animate-in fade-in duration-150",
    actionsWrapperClass: "flex gap-3 pt-2",
    cancelButtonClass:
      "flex-1 py-2.5 sm:py-3 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 hover:text-slate-900 dark:bg-white/5 dark:hover:bg-white/10 dark:border-white/15 dark:text-white/80 text-sm font-bold transition-all cursor-pointer",
    submitButtonClass:
      "flex-1 py-2.5 sm:py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 dark:bg-primary dark:hover:bg-primary/90 text-white dark:text-dark-slate text-sm font-extrabold shadow-xs transition-all disabled:opacity-50 cursor-pointer flex items-center justify-center gap-1.5",
    fields: {
      current: {
        label: "Mật khẩu hiện tại (*):",
        placeholder: "Nhập mật khẩu hiện tại...",
      },
      new: {
        label: "Mật khẩu mới (Tối thiểu 6 ký tự) (*):",
        placeholder: "Nhập mật khẩu mới...",
      },
      confirm: {
        label: "Xác nhận mật khẩu mới (*):",
        placeholder: "Nhập lại mật khẩu mới...",
      },
    },
  },
  pt: {
    defaultTitle: "Đổi Mật Khẩu",
    defaultSubmitLabel: "Đổi Mật Khẩu",
    defaultFallbackError: "Không thể đổi mật khẩu!",
    defaultCloseOnBackdrop: false,
    overlayClass:
      "fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200",
    cardClass:
      "bg-white dark:bg-[#12161f] border border-slate-200 dark:border-outline-variant/30 w-full max-w-md rounded-2xl sm:rounded-3xl p-4 sm:p-6 md:p-8 space-y-4 sm:space-y-6 shadow-2xl dark:shadow-[0_0_50px_rgba(0,0,0,0.9)] relative text-left text-slate-900 dark:text-white max-h-[90vh] overflow-y-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden",
    formClass: "space-y-3.5 sm:space-y-4",
    labelClass: "block text-xs font-bold text-slate-800 dark:text-on-surface",
    showLockIcon: false,
    inputBaseClass:
      "w-full bg-slate-50 dark:bg-surface-bright/50 border rounded-xl pl-3.5 pr-10 py-2.5 text-xs sm:text-sm font-bold text-slate-900 dark:text-white outline-none transition-colors",
    inputNormalClass:
      "border-slate-300 dark:border-white/10 focus:border-primary",
    eyeButtonClass:
      "absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:text-on-surface-variant dark:hover:text-white transition-colors cursor-pointer",
    fieldErrorClass:
      "text-[11px] font-medium text-rose-600 dark:text-rose-400 flex items-center gap-1.5 mt-1.5 animate-in fade-in duration-150",
    serverErrorClass:
      "p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-400 text-xs flex items-center gap-2 animate-in fade-in duration-150",
    actionsWrapperClass:
      "flex flex-col-reverse sm:flex-row items-center justify-end gap-2.5 sm:gap-3 pt-3 border-t border-slate-200 dark:border-white/10",
    cancelButtonClass:
      "w-full sm:w-auto px-5 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-100 hover:bg-slate-200 dark:bg-transparent text-slate-700 dark:text-on-surface-variant hover:text-slate-900 dark:hover:text-white text-xs font-bold transition-colors cursor-pointer text-center",
    submitButtonClass:
      "w-full sm:w-auto px-6 py-2.5 rounded-xl bg-primary text-dark-slate font-extrabold text-xs shadow-[0_0_15px_rgba(102,200,28,0.4)] hover:bg-primary/90 transition-all cursor-pointer disabled:opacity-50 text-center",
    fields: {
      current: {
        label: "Mật khẩu hiện tại:",
        placeholder: "Nhập mật khẩu đang sử dụng",
      },
      new: {
        label: "Mật khẩu mới:",
        placeholder: "Tối thiểu 6 ký tự",
      },
      confirm: {
        label: "Xác nhận mật khẩu mới:",
        placeholder: "Nhập lại mật khẩu mới",
      },
    },
  },
};

/**
 * Shared password update modal supporting both Student and PT UI variants.
 */
export const ChangePasswordModal = ({
  isOpen,
  onClose,
  variant = "student",
  title,
  submitLabel,
  fallbackErrorMessage,
  closeOnBackdropClick,
  onSuccess,
}: SharedChangePasswordModalProps) => {
  const config = VARIANT_CONFIGS[variant];
  const resolvedTitle = title ?? config.defaultTitle;
  const resolvedSubmitLabel = submitLabel ?? config.defaultSubmitLabel;
  const resolvedFallbackError =
    fallbackErrorMessage ?? config.defaultFallbackError;
  const shouldCloseOnBackdrop =
    closeOnBackdropClick ?? config.defaultCloseOnBackdrop;

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [currentPasswordError, setCurrentPasswordError] = useState<
    string | null
  >(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [isSubmitted, setIsSubmitted] = useState(false);

  const [showPasswords, setShowPasswords] = useState<
    Record<PasswordFieldKey, boolean>
  >({
    current: false,
    new: false,
    confirm: false,
  });

  const [loading, setLoading] = useState(false);

  // Realtime validation messages
  const newPasswordError = useMemo(() => {
    if (newPassword.length > 0 && newPassword.length < 6) {
      return "Mật khẩu mới phải có tối thiểu 6 ký tự!";
    }
    if (
      newPassword.length >= 6 &&
      currentPassword &&
      newPassword === currentPassword
    ) {
      return "Mật khẩu mới phải khác mật khẩu hiện tại!";
    }
    if (isSubmitted && !newPassword) {
      return "Vui lòng nhập mật khẩu mới!";
    }
    return null;
  }, [newPassword, currentPassword, isSubmitted]);

  const confirmPasswordError = useMemo(() => {
    if (confirmPassword.length > 0 && newPassword !== confirmPassword) {
      return "Mật khẩu xác nhận không khớp với mật khẩu mới!";
    }
    if (isSubmitted && !confirmPassword) {
      return "Vui lòng xác nhận mật khẩu mới!";
    }
    return null;
  }, [confirmPassword, newPassword, isSubmitted]);

  if (!isOpen) return null;

  const handleClose = () => {
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setCurrentPasswordError(null);
    setServerError(null);
    setIsSubmitted(false);
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitted(true);
    setServerError(null);

    if (!currentPassword) {
      setCurrentPasswordError("Vui lòng nhập mật khẩu hiện tại!");
      toast.error("Vui lòng nhập mật khẩu hiện tại!");
      return;
    }

    if (newPasswordError || confirmPasswordError) {
      toast.error("Vui lòng kiểm tra lại thông tin mật khẩu hợp lệ!");
      return;
    }

    if (!newPassword || !confirmPassword) {
      toast.error("Vui lòng nhập đầy đủ các trường thông tin!");
      return;
    }

    setLoading(true);
    try {
      const res = await apiClient.post<{ message?: string }>(
        "/auth/change-password",
        {
          currentPassword,
          newPassword,
        },
      );
      toast.success(res.data.message || "Đổi mật khẩu thành công!");
      onSuccess?.();
      handleClose();
    } catch (err: unknown) {
      if (variant === "pt") {
        console.error(err);
      }
      const errorMsg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message || resolvedFallbackError;

      if (
        errorMsg.toLowerCase().includes("hiện tại") ||
        errorMsg.toLowerCase().includes("không chính xác") ||
        errorMsg.toLowerCase().includes("current")
      ) {
        setCurrentPasswordError(errorMsg);
      } else {
        setServerError(errorMsg);
      }
      toast.error(errorMsg);
    } finally {
      setLoading(false);
    }
  };

  const fieldEntries: Array<{
    key: PasswordFieldKey;
    value: string;
    error: string | null;
    onChange: (val: string) => void;
  }> = [
    {
      key: "current",
      value: currentPassword,
      error: currentPasswordError,
      onChange: (val) => {
        setCurrentPassword(val);
        if (currentPasswordError) setCurrentPasswordError(null);
        if (serverError) setServerError(null);
      },
    },
    {
      key: "new",
      value: newPassword,
      error: newPasswordError,
      onChange: (val) => {
        setNewPassword(val);
        if (serverError) setServerError(null);
      },
    },
    {
      key: "confirm",
      value: confirmPassword,
      error: confirmPasswordError,
      onChange: (val) => {
        setConfirmPassword(val);
        if (serverError) setServerError(null);
      },
    },
  ];

  const isStudent = variant === "student";

  return (
    <div
      onClick={shouldCloseOnBackdrop ? handleClose : undefined}
      className={config.overlayClass}
    >
      <div
        onClick={isStudent ? (e) => e.stopPropagation() : undefined}
        className={config.cardClass}
        suppressHydrationWarning={isStudent}
      >
        {isStudent ? (
          <>
            {/* Header Close Button */}
            <button
              type="button"
              onClick={handleClose}
              aria-label="Đóng modal"
              className="absolute top-3.5 right-3.5 sm:top-5 sm:right-5 w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-slate-900 dark:bg-white/10 dark:hover:bg-white/20 dark:text-white/70 dark:hover:text-white border border-slate-200 dark:border-white/15 flex items-center justify-center transition-all cursor-pointer z-20"
            >
              <X size={16} className="sm:w-[18px] sm:h-[18px]" />
            </button>

            {/* Modal Header */}
            <div className="flex items-center gap-3 pr-8">
              <h3 className="font-extrabold text-lg sm:text-xl text-slate-900 dark:text-white font-headline-md leading-tight">
                {resolvedTitle}
              </h3>
            </div>
          </>
        ) : (
          /* PT Header */
          <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-white/10 gap-3">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 pr-2">
              <h3 className="font-extrabold text-base sm:text-lg text-slate-900 dark:text-white truncate">
                {resolvedTitle}
              </h3>
            </div>
            <button
              type="button"
              onClick={handleClose}
              aria-label="Đóng modal"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 flex items-center justify-center text-slate-500 hover:text-slate-800 dark:text-on-surface-variant dark:hover:text-white transition-colors cursor-pointer shrink-0"
            >
              <X size={18} />
            </button>
          </div>
        )}

        {/* Form Fields */}
        <form onSubmit={handleSubmit} className={config.formClass}>
          {fieldEntries.map(({ key, value, error, onChange }) => {
            const fieldCopy = config.fields[key];
            const isVisible = showPasswords[key];
            return (
              <div key={key} className="space-y-1.5">
                <label className={config.labelClass}>{fieldCopy.label}</label>
                <div className="relative">
                  {config.showLockIcon && (
                    <Lock
                      size={16}
                      className={`absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors ${
                        error
                          ? "text-rose-500"
                          : "text-slate-400 dark:text-white/40"
                      }`}
                    />
                  )}
                  <input
                    type={isVisible ? "text" : "password"}
                    suppressHydrationWarning={isStudent}
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    placeholder={fieldCopy.placeholder}
                    className={`${config.inputBaseClass} ${
                      error
                        ? "border-rose-500/80 focus:border-rose-500 bg-rose-500/[0.04]"
                        : config.inputNormalClass
                    }`}
                  />
                  <button
                    type="button"
                    suppressHydrationWarning={isStudent}
                    onClick={() =>
                      setShowPasswords((prev) => ({
                        ...prev,
                        [key]: !prev[key],
                      }))
                    }
                    className={config.eyeButtonClass}
                  >
                    {isVisible ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                {error && (
                  <p className={config.fieldErrorClass}>
                    <AlertCircle size={12} className="shrink-0" />
                    <span>{error}</span>
                  </p>
                )}
              </div>
            );
          })}

          {/* Server Error Alert Banner */}
          {serverError && (
            <div className={config.serverErrorClass}>
              <AlertCircle size={15} className="shrink-0" />
              <span>{serverError}</span>
            </div>
          )}

          {/* Action Buttons */}
          <div className={config.actionsWrapperClass}>
            <button
              type="button"
              suppressHydrationWarning={isStudent}
              onClick={handleClose}
              disabled={isStudent ? loading : undefined}
              className={config.cancelButtonClass}
            >
              Hủy
            </button>
            <button
              type="submit"
              suppressHydrationWarning={isStudent}
              disabled={loading}
              className={config.submitButtonClass}
            >
              {loading ? "Đang cập nhật..." : resolvedSubmitLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default ChangePasswordModal;
