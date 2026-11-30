/* eslint-disable @next/next/no-img-element */
"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import dynamic from "next/dynamic";
import useSWR from "swr";
import { ModalLoadingOverlay } from "@repo/ui";
import { ChevronsLeftRight } from "lucide-react";
import apiClient from "../../../api/axios";
import { DEFAULT_SWR_OPTIONS, swrFetcher, useHasToken } from "../../../hooks/swr";
import type {
  TransformationJourneyProps,
  ProgressPhotoItem,
} from "../../../interface";
import { toastStore } from "../../../utils/toast/toastStore";
import { getMediaUrl } from "../../../utils/avatar";

const ProgressPhotoUploadModal = dynamic(
  () => import("./ProgressPhotoUploadModal"),
  {
    ssr: false,
    loading: () => (
      <ModalLoadingOverlay
        zIndexClassName="z-[200]"
        spinnerClassName="border-primary"
      />
    ),
  },
);

const ProgressPhotoHistoryModal = dynamic(
  () => import("./ProgressPhotoHistoryModal"),
  {
    ssr: false,
    loading: () => (
      <ModalLoadingOverlay
        zIndexClassName="z-[200]"
        spinnerClassName="border-primary"
      />
    ),
  },
);

const EMPTY_PHOTOS: ProgressPhotoItem[] = [];

const TransformationJourneySlider = ({
  goal,
  weightKg,
  initialWeightKg,
  targetWeightKg,
  goalTextMap,
  studentId,
  isPtView = false,
}: TransformationJourneyProps) => {
  const hasToken = useHasToken();
  const [sliderPosition, setSliderPosition] = useState(50); // percentage (0 - 100)
  const [isDragging, setIsDragging] = useState(false);

  const apiEndpoint =
    isPtView && studentId
      ? `/pt/students/${studentId}/photos`
      : "/progress/photos";
  const shouldFetchPhotos = hasToken && (!isPtView || Boolean(studentId));

  const { data: photosData, mutate: mutatePhotos } = useSWR<ProgressPhotoItem[]>(
    shouldFetchPhotos ? apiEndpoint : null,
    swrFetcher,
    {
      ...DEFAULT_SWR_OPTIONS,
      revalidateOnFocus: false,
      keepPreviousData: true,
      dedupingInterval: 30000,
    },
  );
  const photos = Array.isArray(photosData) ? photosData : EMPTY_PHOTOS;

  // Modals state
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);

  // Determine Before & After photos (fallback to stock images if none uploaded)
  const beforePhotoRaw = photos.find((p) => p.tag === "BEFORE");
  const beforeWeight =
    beforePhotoRaw?.weightAtTime ||
    (initialWeightKg && initialWeightKg > 0 ? initialWeightKg : null) ||
    (weightKg && weightKg > 0 ? weightKg : null);

  const beforePhoto = beforePhotoRaw
    ? {
        ...beforePhotoRaw,
        weightAtTime: beforeWeight,
      }
    : {
        id: "default-before",
        photoUrl:
          "https://images.unsplash.com/photo-1517838277536-f5f99be501cd?auto=format&fit=crop&w=1000&q=80",
        takenAt: "Ban đầu",
        weightAtTime: beforeWeight,
      };

  const afterPhotoRaw = photos.find((p) => p.tag === "AFTER");
  const afterWeight =
    afterPhotoRaw?.weightAtTime ||
    (weightKg && weightKg > 0 ? weightKg : null) ||
    (initialWeightKg && initialWeightKg > 0 ? initialWeightKg : null);

  const afterPhoto = afterPhotoRaw
    ? {
        ...afterPhotoRaw,
        weightAtTime: afterWeight,
      }
    : {
        id: "default-after",
        photoUrl:
          "https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?auto=format&fit=crop&w=1000&q=80",
        takenAt: "Hôm nay",
        weightAtTime: afterWeight,
      };

  // Cap target weight to current weight if goal is already surpassed
  const currentWeight = afterWeight || weightKg || 0;
  let effectiveTargetWeight = targetWeightKg;

  if (effectiveTargetWeight && effectiveTargetWeight > 0 && currentWeight > 0) {
    const isGain =
      goal === "GAIN_WEIGHT" ||
      goal === "GAIN_MUSCLE" ||
      Boolean(beforeWeight && beforeWeight > 0 && effectiveTargetWeight > beforeWeight);
    const isLoss =
      goal === "LOSE_WEIGHT" ||
      Boolean(beforeWeight && beforeWeight > 0 && effectiveTargetWeight < beforeWeight);

    if (isGain && currentWeight > effectiveTargetWeight) {
      effectiveTargetWeight = currentWeight;
    } else if (isLoss && currentWeight < effectiveTargetWeight) {
      effectiveTargetWeight = currentWeight;
    }
  }

  const containerRef = useRef<HTMLDivElement>(null);

  const fetchPhotos = useCallback(() => {
    if (isPtView && !studentId) return;
    void mutatePhotos();
  }, [isPtView, studentId, mutatePhotos]);

  // Handle Drag logic for Slider
  const handleMove = useCallback((clientX: number) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const x = clientX - rect.left;
    let percentage = (x / rect.width) * 100;
    if (percentage < 5) percentage = 5;
    if (percentage > 95) percentage = 95;
    setSliderPosition(percentage);
  }, []);

  const handleMouseDown = () => setIsDragging(true);

  useEffect(() => {
    const handleGlobalMouseMove = (e: MouseEvent) => {
      if (isDragging) handleMove(e.clientX);
    };
    const handleGlobalTouchMove = (e: TouchEvent) => {
      if (isDragging && e.touches[0]) handleMove(e.touches[0].clientX);
    };
    const handleGlobalUp = () => setIsDragging(false);

    if (isDragging) {
      window.addEventListener("mousemove", handleGlobalMouseMove);
      window.addEventListener("touchmove", handleGlobalTouchMove);
      window.addEventListener("mouseup", handleGlobalUp);
      window.addEventListener("touchend", handleGlobalUp);
    }
    return () => {
      window.removeEventListener("mousemove", handleGlobalMouseMove);
      window.removeEventListener("touchmove", handleGlobalTouchMove);
      window.removeEventListener("mouseup", handleGlobalUp);
      window.removeEventListener("touchend", handleGlobalUp);
    };
  }, [isDragging, handleMove]);

  const handleDeletePhoto = (photoId: string) => {
    if (photoId.startsWith("default-")) return;
    if (!confirm("Bạn có chắc chắn muốn xóa ảnh tiến trình này không?")) return;

    const deleteUrl =
      isPtView && studentId
        ? `/pt/students/${studentId}/photos/${photoId}`
        : `/progress/photos/${photoId}`;

    apiClient
      .delete(deleteUrl)
      .then(() => {
        toastStore.addToast("Đã xóa ảnh tiến trình", "success");
        fetchPhotos();
      })
      .catch((err) => {
        console.error("Error deleting photo:", err);
        toastStore.addToast("Không thể xóa ảnh", "error");
      });
  };

  return (
    <section className="bento-card rounded-2xl p-4 sm:p-6 md:p-8 flex flex-col gap-4 relative overflow-hidden border border-outline-variant/30">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <div className="flex flex-col gap-1 w-full sm:w-auto">
          <h3 className="text-lg sm:text-xl font-headline-md font-bold text-on-surface">
            {isPtView ? "Ảnh Tiến Trình Học Viên" : "Hành Trình Lột Xác"}
          </h3>
          <div className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-green-light/10 border border-green-light/30 text-green-light text-[10px] font-bold shadow-[0_0_10px_rgba(102,200,28,0.3)] w-max max-w-full truncate">
            {goalTextMap[goal] || "Mục tiêu tập luyện"}
            {beforeWeight && beforeWeight > 0 && effectiveTargetWeight && effectiveTargetWeight > 0
              ? ` (${beforeWeight}kg -> ${effectiveTargetWeight}kg)`
              : currentWeight > 0
                ? ` (${currentWeight}kg)`
                : ""}
          </div>
        </div>
        <div className="flex items-center gap-2 w-full sm:w-auto">
          {isPtView && (
            <button
              type="button"
              onClick={() => setIsUploadOpen(true)}
              className="flex-1 sm:flex-initial flex items-center justify-center px-3 py-1.5 rounded-lg bg-green-light/20 border border-green-light/40 text-green-light text-xs font-bold hover:bg-green-light/30 transition-all cursor-pointer shadow-[0_0_10px_rgba(102,200,28,0.2)]"
            >
              Thêm ảnh Body
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsHistoryOpen(true)}
            className="flex-1 sm:flex-initial flex items-center justify-center px-3 py-1.5 rounded-lg bg-surface-bright/40 border border-white/5 text-on-surface-variant text-xs font-semibold hover:bg-surface-bright/80 transition-colors cursor-pointer"
          >
            Lịch sử ({photos.length})
          </button>
        </div>
      </div>

      {/* Interactive Split Slider Container */}
      <div
        ref={containerRef}
        onMouseDown={handleMouseDown}
        onTouchStart={handleMouseDown}
        className="relative w-full h-[440px] sm:h-[520px] md:h-[580px] lg:h-[620px] rounded-2xl overflow-hidden border border-white/10 group cursor-ew-resize select-none touch-none bg-slate-900 shadow-xl"
      >
        {/* AFTER Image (Full background) */}
        <img
          alt="After"
          decoding="async"
          loading="eager"
          className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none"
          src={getMediaUrl(afterPhoto.photoUrl) || ""}
        />
        <div className="absolute bottom-3 right-3 sm:bottom-4 sm:right-4 px-2.5 py-0.5 sm:px-3 sm:py-1 bg-surface-dim/90 backdrop-blur-md border border-green-light rounded-lg text-green-light text-[11px] sm:text-xs font-bold z-20 pointer-events-none shadow-lg">
          Hiện tại{afterWeight && afterWeight > 0 ? ` • ${afterWeight} kg` : ""}
        </div>

        {/* BEFORE Image (Clipped by sliderPosition %) */}
        <div
          className="absolute inset-0 overflow-hidden border-r-2 border-green-light z-10 pointer-events-none"
          style={{ width: `${sliderPosition}%` }}
        >
          <img
            alt="Before"
            decoding="async"
            loading="eager"
            className="absolute inset-0 h-full object-cover object-center max-w-none pointer-events-none"
            style={{
              width: containerRef.current
                ? `${containerRef.current.clientWidth}px`
                : "100%",
            }}
            src={getMediaUrl(beforePhoto.photoUrl) || ""}
          />
          <div className="absolute bottom-3 left-3 sm:bottom-4 sm:left-4 px-2.5 py-0.5 sm:px-3 sm:py-1 bg-surface-dim/90 backdrop-blur-md border border-white/20 rounded-lg text-on-surface text-[11px] sm:text-xs font-bold pointer-events-none shadow-lg">
            Bắt đầu{beforeWeight && beforeWeight > 0 ? ` • ${beforeWeight} kg` : ""}
          </div>
        </div>

        {/* Draggable Handle Button */}
        <div
          className="absolute top-0 bottom-0 flex items-center justify-center z-30 pointer-events-none"
          style={{ left: `${sliderPosition}%`, transform: "translateX(-50%)" }}
        >
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-green-light shadow-[0_0_20px_rgba(102,200,28,0.8)] flex items-center justify-center text-dark-slate scale-100 group-hover:scale-110 transition-transform">
            <ChevronsLeftRight className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2.5]" />
          </div>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between text-xs text-on-surface-variant opacity-80 gap-1.5 sm:gap-2.5">
        <div className="flex items-center gap-1.5">
          <p className="text-[11px] sm:text-xs">
            Kéo thanh trượt để so sánh ảnh Trước & Sau.{" "}
            {isPtView
              ? "PT có quyền quản lý ảnh tiến trình của học viên."
              : "Ảnh bảo mật chỉ bạn và PT xem."}
          </p>
        </div>
        <span className="font-semibold text-green-light shrink-0 text-[11px] sm:text-xs">
          Tỷ lệ: {Math.round(sliderPosition)}%
        </span>
      </div>

      {/* Modal 1: Upload New Photo */}
      {isUploadOpen && (
        <ProgressPhotoUploadModal
          isPtView={isPtView}
          apiEndpoint={apiEndpoint}
          beforeWeight={beforeWeight}
          afterWeight={afterWeight}
          initialWeightKg={initialWeightKg}
          weightKg={weightKg}
          onClose={() => setIsUploadOpen(false)}
          onSuccess={fetchPhotos}
        />
      )}

      {/* Modal 2: Photo History Gallery */}
      {isHistoryOpen && (
        <ProgressPhotoHistoryModal
          photos={photos}
          onDeletePhoto={handleDeletePhoto}
          onClose={() => setIsHistoryOpen(false)}
        />
      )}
    </section>
  );
};

export default TransformationJourneySlider;
