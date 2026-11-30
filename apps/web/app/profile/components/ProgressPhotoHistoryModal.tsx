/* eslint-disable @next/next/no-img-element */
"use client";

import { createPortal } from "react-dom";
import { Trash2, X } from "lucide-react";
import type { ProgressPhotoItem } from "../../../interface";
import { getMediaUrl } from "../../../utils/avatar";

export interface ProgressPhotoHistoryModalProps {
  photos: ProgressPhotoItem[];
  onDeletePhoto: (photoId: string) => void;
  onClose: () => void;
}

const PHOTO_TAG_LABELS: Record<string, string> = {
  BEFORE: "Trước",
  AFTER: "Hiện tại",
  FRONT: "Mặt trước",
  SIDE: "Mặt bên",
};

/**
 * Modal portal displaying uploaded progress photo history with delete controls.
 */
const ProgressPhotoHistoryModal = ({
  photos,
  onDeletePhoto,
  onClose,
}: ProgressPhotoHistoryModalProps) => {
  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      onClick={onClose}
      className="fixed inset-0 z-[200] flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-md animate-in fade-in duration-200 cursor-pointer"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-[#121620] border border-white/15 rounded-2xl sm:rounded-[32px] w-full max-w-2xl p-5 sm:p-6 md:p-8 flex flex-col gap-4 sm:gap-5 text-white shadow-2xl max-h-[88vh] relative cursor-default animate-in zoom-in-95 duration-200"
      >
        <div className="flex justify-between items-center pb-2 border-b border-white/10 pr-8">
          <h4 className="text-base sm:text-lg font-bold">
            Lịch Sử Ảnh Tiến Trình ({photos.length})
          </h4>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/10 hover:bg-white/20 text-white/70 hover:text-white border border-white/15 flex items-center justify-center transition-all cursor-pointer absolute top-4 right-4 sm:top-6 sm:right-6"
          >
            <X size={16} />
          </button>
        </div>

        <div className="overflow-y-auto flex-1 pr-1 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
          {photos.length === 0 ? (
            <div className="py-12 text-center text-white/50 text-sm">
              Chưa có ảnh tiến trình nào được lưu. Bấm &quot;Thêm ảnh Body&quot;
              để tải ảnh lên!
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 sm:gap-3">
              {photos.map((photo) => (
                <div
                  key={photo.id}
                  className="relative rounded-xl sm:rounded-2xl overflow-hidden border border-white/10 bg-white/5 flex flex-col group"
                >
                  <div className="h-64 sm:h-72 w-full relative">
                    <img
                      src={getMediaUrl(photo.photoUrl) || ""}
                      alt={photo.tag || "Ảnh tiến trình"}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover object-center"
                    />
                    <span className="absolute top-2 left-2 px-2 py-0.5 rounded-lg bg-black/70 backdrop-blur-md text-[10px] font-bold text-primary border border-primary/30">
                      {(photo.tag && PHOTO_TAG_LABELS[photo.tag]) || "Hình thể"}
                    </span>
                    <button
                      type="button"
                      onClick={() => onDeletePhoto(photo.id)}
                      className="absolute top-2 right-2 p-1.5 rounded-lg bg-rose-500/80 text-white opacity-0 group-hover:opacity-100 transition-opacity hover:bg-rose-600 cursor-pointer"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                  <div className="p-2.5 sm:p-3 text-xs flex justify-between items-center text-white/70">
                    <span className="text-[11px] sm:text-xs">
                      {new Date(photo.takenAt).toLocaleDateString("vi-VN")}
                    </span>
                    {photo.weightAtTime && (
                      <span className="font-bold text-white text-xs">
                        {photo.weightAtTime} kg
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default ProgressPhotoHistoryModal;
