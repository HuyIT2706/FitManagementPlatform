'use client';

import { Camera, Image as ImageIcon, Search, Sparkles } from 'lucide-react';
import { AiAnalyzingOverlay } from './AiAnalyzingOverlay';

interface CameraFoodInputPanelProps {
  selectedImagePreview: string | null;
  isAnalyzing: boolean;
  isCompressing: boolean;
  onOpenCameraCapture: () => void;
  onOpenFileLibrary: () => void;
  onReanalyzeImage: () => void;
  onManualSearch: () => void;
}

/**
 * Camera/gallery meal capture panel, including image preview with AI scanning
 * overlay, retake/re-analyze actions, and capture tips.
 */
export function CameraFoodInputPanel({
  selectedImagePreview,
  isAnalyzing,
  isCompressing,
  onOpenCameraCapture,
  onOpenFileLibrary,
  onReanalyzeImage,
  onManualSearch,
}: CameraFoodInputPanelProps) {
  return (
    <div className="w-full flex flex-col items-center">
      {selectedImagePreview ? (
        /* Image Preview & Scanning Card */
        <div className="w-full flex flex-col items-center">
          <div className="relative w-full aspect-4/3 rounded-3xl overflow-hidden border border-slate-200 dark:border-white/15 bg-slate-900 shadow-2xl mb-6 group">
            {/* The captured meal image */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={selectedImagePreview}
              alt="Bữa ăn của bạn"
              className="w-full h-full object-cover"
            />

            <AiAnalyzingOverlay
              isAnalyzing={isAnalyzing}
              isCompressing={isCompressing}
            />
          </div>

          {/* Retake / Re-analyze buttons */}
          {!isAnalyzing && (
            <div className="w-full flex flex-col gap-2.5 mb-6">
              <button
                type="button"
                onClick={onReanalyzeImage}
                className="w-full py-3.5 rounded-2xl bg-primary text-black font-extrabold text-sm hover:opacity-90 active:scale-95 transition-all shadow-[0_0_15px_rgba(102,200,28,0.4)] flex items-center justify-center gap-2 cursor-pointer"
              >
                <Sparkles size={18} />
                <span>Phân tích lại ảnh này</span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={onOpenCameraCapture}
                  className="py-3 px-4 rounded-2xl bg-white dark:bg-white/10 border border-slate-200 dark:border-white/10 text-slate-800 dark:text-white font-bold text-xs sm:text-sm hover:bg-slate-50 dark:hover:bg-white/15 transition-all flex items-center justify-center gap-2 cursor-pointer shadow-xs"
                >
                  <Camera size={16} className="text-[#82c91e]" />
                  <span>Chụp lại</span>
                </button>

                <button
                  type="button"
                  onClick={onOpenFileLibrary}
                  className="py-3 px-4 rounded-2xl bg-white dark:bg-white/10 border border-slate-200 dark:border-white/10 text-slate-800 dark:text-white font-bold text-xs sm:text-sm hover:bg-slate-50 dark:hover:bg-white/15 transition-all flex items-center justify-center gap-2 cursor-pointer shadow-xs"
                >
                  <ImageIcon size={16} className="text-blue-500" />
                  <span>Chọn ảnh khác</span>
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Initial State: Prompt user to snap photo or pick from gallery */
        <div className="w-full flex flex-col items-center">
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight leading-snug mb-2">
            Chụp ảnh bữa ăn để phân tích
          </h1>

          {/* Main Action Cards */}
          <div className="w-full flex flex-col gap-3.5 mb-8">
            {/* Button 1: Snap Photo Immediately */}
            <button
              type="button"
              onClick={onOpenCameraCapture}
              className="w-full p-4 sm:p-5 rounded-3xl bg-gradient-to-br from-emerald-500/10 via-emerald-500/5 to-transparent dark:from-emerald-500/20 dark:via-emerald-500/5 dark:to-transparent border-2 border-emerald-500/30 dark:border-[#82c91e]/40 hover:border-[#82c91e] active:scale-[0.98] transition-all flex items-center gap-4 cursor-pointer text-left shadow-lg group"
            >
              <div className="w-14 h-14 rounded-2xl bg-[#82c91e] text-black flex items-center justify-center shrink-0 shadow-[0_0_20px_rgba(130,201,30,0.4)] group-hover:scale-110 transition-transform">
                <Camera size={26} />
              </div>
              <div>
                <div className="font-black text-base sm:text-lg text-slate-900 dark:text-white flex items-center gap-2">
                  <span>Chụp ảnh ngay</span>
                  <span className="px-2 py-0.5 rounded-full bg-[#82c91e]/20 text-[#82c91e] text-[10px] font-extrabold uppercase">
                    Khuyên dùng
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-white/60 mt-0.5">
                  Mở camera chụp đĩa đồ ăn trước mặt bạn
                </p>
              </div>
            </button>

            {/* Button 2: Pick from Library */}
            <button
              type="button"
              onClick={onOpenFileLibrary}
              className="w-full p-4 rounded-3xl bg-white dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/20 active:scale-[0.98] transition-all flex items-center gap-4 cursor-pointer text-left shadow-xs group"
            >
              <div className="w-12 h-12 rounded-2xl bg-blue-500/15 text-blue-500 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                <ImageIcon size={22} />
              </div>
              <div>
                <div className="font-extrabold text-sm sm:text-base text-slate-900 dark:text-white">
                  Chọn ảnh từ thư viện
                </div>
                <p className="text-xs text-slate-500 dark:text-white/60 mt-0.5">
                  Tải ảnh chụp bữa ăn có sẵn trong máy
                </p>
              </div>
            </button>
          </div>

          {/* Pro-tip Card */}
          <div className="w-full p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-left mb-6">
            <p className="text-xs text-amber-700 dark:text-amber-300 font-medium leading-relaxed">
              <strong className="font-bold">Mẹo chụp chuẩn:</strong> Đặt góc máy từ trên cao nhìn xuống bao trọn toàn bộ đĩa thức ăn trong điều kiện đủ sáng để nhận diện chính xác nhất.
            </p>
          </div>
        </div>
      )}

      {/* Manual Search Button */}
      <button
        type="button"
        onClick={onManualSearch}
        className="flex items-center gap-2 px-5 py-2.5 rounded-full border border-slate-300 dark:border-white/20 bg-white dark:bg-white/5 text-slate-700 dark:text-white/80 hover:bg-slate-50 dark:hover:bg-white/10 text-xs sm:text-sm font-bold transition-all shadow-xs cursor-pointer mt-2"
      >
        <Search size={15} className="text-slate-400" />
        <span>Tìm kiếm thủ công</span>
      </button>
    </div>
  );
}
