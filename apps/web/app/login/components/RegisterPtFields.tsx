"use client";

import type { ChangeEvent } from "react";
import {
  Award,
  Briefcase,
  Check,
  Loader2,
  Trash2,
  Upload,
  User,
} from "lucide-react";

interface RegisterPtFieldsProps {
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
}

/** PT-specific registration fields: avatar upload, experience, specialties, and bio. */
export function RegisterPtFields({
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
}: RegisterPtFieldsProps) {
  return (
    <div className="p-4 rounded-2xl bg-surface-bright/30 border border-primary/30 space-y-3 pt-3">
      <div className="text-xs font-bold text-primary flex items-center gap-1.5 uppercase">
        <Award size={16} /> Hồ sơ Đăng ký Huấn luyện viên (PT):
      </div>

      {/* 1. Ảnh đại diện HLV */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label className="block text-[11px] font-semibold text-on-surface-variant">
            Ảnh đại diện HLV (Avatar):
          </label>
          {avatarUrl && (
            <span className="text-[10px] text-primary flex items-center gap-1 font-bold">
              <Check size={12} /> Đã chọn ảnh
            </span>
          )}
        </div>
        <div className="flex items-center gap-3 bg-black/40 p-2.5 rounded-xl border border-white/10">
          <div className="w-12 h-12 rounded-full overflow-hidden border border-primary/50 bg-black/60 flex items-center justify-center shrink-0 relative">
            {isProcessingAvatar ? (
              <Loader2 size={18} className="text-primary animate-spin" />
            ) : avatarUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={avatarUrl}
                alt="Avatar preview"
                className="w-full h-full object-cover"
              />
            ) : (
              <User size={20} className="text-white/40" />
            )}
          </div>

          <div className="flex-1">
            <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary/15 border border-primary/40 text-primary text-xs font-bold hover:bg-primary/25 transition-all">
              {isProcessingAvatar ? (
                <>
                  <Loader2 size={13} className="animate-spin" />
                  Đang xử lý...
                </>
              ) : (
                <>
                  <Upload size={13} />
                  {avatarUrl ? "Đổi ảnh đại diện" : "Chọn ảnh đại diện"}
                </>
              )}
              <input
                type="file"
                accept="image/*"
                suppressHydrationWarning
                disabled={isProcessingAvatar}
                onChange={onAvatarFileChange}
                className="hidden"
              />
            </label>
            {avatarUrl && !isProcessingAvatar && (
              <button
                type="button"
                suppressHydrationWarning
                onClick={onClearAvatar}
                className="ml-2 text-[11px] text-rose-400 hover:underline inline-flex items-center gap-1 font-semibold cursor-pointer"
              >
                <Trash2 size={12} /> Xóa
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="space-y-1">
        <label className="block text-[11px] font-semibold text-on-surface-variant">
          Số năm kinh nghiệm:
        </label>
        <div className="relative">
          <Briefcase
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-white/40 pointer-events-none"
          />
          <input
            type="number"
            min="0"
            max="50"
            placeholder="0"
            suppressHydrationWarning
            value={
              experienceYears === 0 || experienceYears === ""
                ? ""
                : experienceYears
            }
            onChange={(e) =>
              onExperienceYearsChange(
                e.target.value === "" ? "" : Math.max(0, Number(e.target.value)),
              )
            }
            className="w-full h-9 pl-9 pr-3 rounded-lg bg-black/40 border border-white/10 text-xs text-white outline-none focus:border-primary"
          />
        </div>
      </div>

      <div className="space-y-1">
        <label className="block text-[11px] font-semibold text-on-surface-variant">
          Chuyên môn chính:
        </label>
        <input
          type="text"
          suppressHydrationWarning
          value={specialties}
          onChange={(e) => onSpecialtiesChange(e.target.value)}
          placeholder="Tăng cơ, Giảm mỡ, Calisthenics"
          className="w-full h-9 px-3 rounded-lg bg-black/40 border border-white/10 text-xs text-white outline-none"
        />
      </div>

      <div className="space-y-1">
        <label className="block text-[11px] font-semibold text-on-surface-variant">
          Giới thiệu ngắn (Bio):
        </label>
        <textarea
          rows={2}
          suppressHydrationWarning
          value={bio}
          onChange={(e) => onBioChange(e.target.value)}
          placeholder="Giới thiệu kinh nghiệm và phong cách huấn luyện của bạn..."
          className="w-full p-2.5 rounded-lg bg-black/40 border border-white/10 text-xs text-white outline-none resize-none"
        />
      </div>
    </div>
  );
}
