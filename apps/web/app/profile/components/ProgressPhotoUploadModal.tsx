/* eslint-disable @next/next/no-img-element */
"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { Trash2, X, Upload, Loader2 } from "lucide-react";
import apiClient from "../../../api/axios";
import { toastStore } from "../../../utils/toast/toastStore";
import { compressImageFile } from "../../../utils/image-compression";

export interface ProgressPhotoUploadModalProps {
  isPtView?: boolean;
  apiEndpoint: string;
  beforeWeight: number | null;
  afterWeight: number | null;
  initialWeightKg?: number;
  weightKg: number;
  onClose: () => void;
  onSuccess: () => void;
}

const PHOTO_STAGE_OPTIONS: ReadonlyArray<{
  tag: "BEFORE" | "AFTER";
  label: string;
}> = [
  { tag: "BEFORE", label: "Trước" },
  { tag: "AFTER", label: "Hiện tại" },
];

/**
 * Modal portal for uploading and compressing student/user progress photos.
 */
const ProgressPhotoUploadModal = ({
  isPtView = false,
  apiEndpoint,
  beforeWeight,
  afterWeight,
  initialWeightKg,
  weightKg,
  onClose,
  onSuccess,
}: ProgressPhotoUploadModalProps) => {
  const getDefaultWeightForTag = (tag: "BEFORE" | "AFTER"): string => {
    const defaultW =
      tag === "BEFORE"
        ? beforeWeight || initialWeightKg || weightKg
        : afterWeight || weightKg;
    return defaultW && defaultW > 0 ? String(defaultW) : "";
  };

  const [newPhotoUrl, setNewPhotoUrl] = useState("");
  const [newTag, setNewTag] = useState<"BEFORE" | "AFTER">("AFTER");
  const [newWeight, setNewWeight] = useState<string>(() =>
    getDefaultWeightForTag("AFTER"),
  );
  const [submitting, setSubmitting] = useState(false);
  const [isCompressing, setIsCompressing] = useState(false);

  const handleTagChange = (tag: "BEFORE" | "AFTER") => {
    setNewTag(tag);
    setNewWeight(getDefaultWeightForTag(tag));
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 12 * 1024 * 1024) {
      toastStore.addToast("Kích thước ảnh tối đa 12MB", "error");
      return;
    }

    setIsCompressing(true);
    try {
      // Downscale image to max 1200px JPEG to optimize upload payload
      const compressedBase64 = await compressImageFile(file, 1200, 1200, 0.75);
      setNewPhotoUrl(compressedBase64);
      toastStore.addToast("Đã tối ưu hóa dung lượng ảnh", "success");
    } catch (err) {
      console.error("Compression failed, fallback to raw reader", err);
      const reader = new FileReader();
      reader.onloadend = () => {
        setNewPhotoUrl(reader.result as string);
      };
      reader.readAsDataURL(file);
    } finally {
      setIsCompressing(false);
    }
  };

  const handleAddPhoto = () => {
    if (!newPhotoUrl.trim()) {
      toastStore.addToast(
        "Vui lòng tải ảnh từ thiết bị hoặc nhập đường dẫn ảnh",
        "error",
      );
      return;
    }

    setSubmitting(true);
    apiClient
      .post(apiEndpoint, {
        photoUrl: newPhotoUrl.trim(),
        tag: newTag,
        weightAtTime:
          parseFloat(newWeight) ||
          (newTag === "BEFORE" ? beforeWeight : afterWeight) ||
          weightKg,
      })
      .then(() => {
        toastStore.addToast(
          "Đã thêm ảnh tiến trình mới thành công!",
          "success",
        );
        setNewPhotoUrl("");
        onClose();
        onSuccess();
      })
      .catch((err) => {
        console.error("Error adding photo:", err);
        toastStore.addToast("Không thể thêm ảnh. Vui lòng thử lại!", "error");
      })
      .finally(() => setSubmitting(false));
  };

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      onClick={onClose}
      className="fixed inset-0 z-[200] flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-md animate-in fade-in duration-200 cursor-pointer"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-[#121620] border border-white/15 rounded-2xl sm:rounded-[32px] max-w-lg w-full max-h-[92vh] overflow-y-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden p-5 sm:p-6 md:p-8 space-y-4 sm:space-y-6 text-white shadow-2xl relative cursor-default animate-in zoom-in-95 duration-200"
      >
        {/* Header Close Button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng"
          className="absolute top-4 right-4 sm:top-5 sm:right-5 w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/10 hover:bg-white/20 text-white/70 hover:text-white border border-white/15 flex items-center justify-center transition-all cursor-pointer z-20"
        >
          <X size={16} />
        </button>

        {/* Modal Header */}
        <div className="pr-8">
          <h3 className="font-extrabold text-base sm:text-xl text-white font-headline-md leading-tight">
            {isPtView
              ? "Cập Nhật Ảnh Tiến Trình Học Viên"
              : "Cập Nhật Ảnh Hình Thể"}
          </h3>
          <p className="text-[11px] sm:text-xs text-white/60 mt-1">
            Lưu lại hình ảnh vóc dáng để theo dõi quá trình thay đổi theo thời gian.
          </p>
        </div>

        {/* Form Fields */}
        <div className="space-y-4">
          {/* Photo Tag */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-white/80">
              Giai đoạn (*):
            </label>
            <div className="grid grid-cols-2 gap-2">
              {PHOTO_STAGE_OPTIONS.map(({ tag, label }) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => handleTagChange(tag)}
                  className={`py-2 sm:py-2.5 text-xs font-bold rounded-xl border transition-all cursor-pointer ${
                    newTag === tag
                      ? "border-primary bg-primary/20 text-primary shadow-[0_0_12px_rgba(102,200,28,0.3)]"
                      : "border-white/15 bg-white/[0.05] text-white/70 hover:border-white/30 hover:text-white"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Weight Input */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-white/80">
              Cân nặng tại thời điểm chụp (kg) (*):
            </label>
            <div className="relative">
              <input
                type="number"
                step="0.1"
                value={newWeight}
                onChange={(e) => setNewWeight(e.target.value)}
                className="w-full bg-white/[0.05] border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/30 focus:border-primary outline-none transition-colors"
                placeholder="Ví dụ: 71"
              />
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-bold text-white/40 pointer-events-none">
                kg
              </span>
            </div>
          </div>

          {/* Image Upload Area */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-white/80">
              Chọn ảnh hình thể (*):
            </label>
            <label className="cursor-pointer flex flex-col items-center justify-center gap-2 p-4 sm:p-5 rounded-2xl border-2 border-dashed border-primary/40 bg-primary/5 hover:bg-primary/10 transition-all text-center group">
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-primary/20 text-primary border border-primary/30 flex items-center justify-center group-hover:scale-110 transition-transform">
                {isCompressing ? (
                  <Loader2 className="w-4 h-4 sm:w-5 sm:h-5 animate-spin" />
                ) : (
                  <Upload className="w-4 h-4 sm:w-5 sm:h-5" />
                )}
              </div>
              <div>
                <span className="text-xs font-bold text-white block">
                  {isCompressing
                    ? "Đang tối ưu & nén ảnh..."
                    : "Tải ảnh từ máy tính hoặc điện thoại"}
                </span>
                <span className="text-[11px] text-white/50 block mt-0.5">
                  Tự động nén ảnh nhanh, hỗ trợ PNG, JPG, JPEG (tối đa 12MB)
                </span>
              </div>
              <input
                type="file"
                accept="image/*"
                disabled={isCompressing}
                className="hidden"
                onChange={handleFileUpload}
              />
            </label>

            <input
              type="text"
              value={
                newPhotoUrl.startsWith("data:")
                  ? "Đã chọn ảnh từ thiết bị (Đã nén tốc độ cao)"
                  : newPhotoUrl
              }
              onChange={(e) => setNewPhotoUrl(e.target.value)}
              className="w-full bg-white/[0.05] border border-white/15 rounded-xl px-4 py-2.5 text-xs text-white placeholder:text-white/30 focus:border-primary outline-none transition-colors"
              placeholder="Hoặc dán đường dẫn ảnh trực tuyến..."
            />

            {newPhotoUrl && (
              <div className="flex items-center gap-3 p-2.5 sm:p-3 rounded-xl bg-white/[0.05] border border-white/15">
                <div className="w-16 h-20 rounded-xl overflow-hidden border border-primary/40 shrink-0 bg-black/50">
                  <img
                    src={newPhotoUrl}
                    alt="Xem trước"
                    className="w-full h-full object-cover object-center"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-primary flex items-center gap-1">
                    Ảnh đã sẵn sàng
                  </p>
                  <p className="text-[11px] text-white/50 truncate">
                    {newPhotoUrl.startsWith("data:")
                      ? "Đã nén tối ưu hiển thị nhanh"
                      : newPhotoUrl}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setNewPhotoUrl("")}
                  className="p-1.5 rounded-lg hover:bg-white/10 text-white/50 hover:text-rose-400 transition-colors cursor-pointer"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-col-reverse sm:flex-row gap-2.5 sm:gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="w-full sm:flex-1 py-2.5 sm:py-3 rounded-xl bg-white/5 border border-white/15 text-white/80 text-sm font-bold hover:bg-white/10 hover:text-white transition-all cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={handleAddPhoto}
            disabled={submitting || !newPhotoUrl || isCompressing}
            className="w-full sm:flex-1 py-2.5 sm:py-3 rounded-xl bg-primary text-dark-slate text-sm font-extrabold shadow-[0_0_20px_rgba(102,200,28,0.4)] hover:bg-primary/90 transition-all cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            {submitting ? "Đang lưu..." : "Lưu ảnh tiến trình"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default ProgressPhotoUploadModal;
