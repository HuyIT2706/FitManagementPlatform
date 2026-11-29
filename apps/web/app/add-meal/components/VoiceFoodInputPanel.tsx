'use client';

import { Loader2, Mic, MicOff, Search } from 'lucide-react';
import type { ParsedFoodToken } from '../../../utils/smartFoodParser';
import { RecognizedFoodTokens } from './RecognizedFoodTokens';

interface VoiceFoodInputPanelProps {
  speechTranscript: string;
  exampleSample: string;
  recognizedTokens: ParsedFoodToken[];
  isAnalyzing: boolean;
  micPermissionDenied: boolean;
  isRequestingPermission: boolean;
  isListening: boolean;
  onAnalyzeVoiceSample: () => void;
  onManualSearch: () => void;
  onRequestMicPermission: () => void;
  onSwitchToText: () => void;
  onMicToggle: () => void;
}

/**
 * Voice meal recognition panel with spoken transcript preview,
 * microphone permission instructions, and animated mic toggle button.
 */
export function VoiceFoodInputPanel({
  speechTranscript,
  exampleSample,
  recognizedTokens,
  isAnalyzing,
  micPermissionDenied,
  isRequestingPermission,
  isListening,
  onAnalyzeVoiceSample,
  onManualSearch,
  onRequestMicPermission,
  onSwitchToText,
  onMicToggle,
}: VoiceFoodInputPanelProps) {
  return (
    <>
      {/* Voice Mode Instructions */}
      <h1 className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight leading-snug mb-4 sm:mb-5 px-1">
        Hãy đọc chậm và rõ ràng, Nhấn mic để nói nhé.
      </h1>

      {/* Spoken Quote / Example */}
      <div
        onClick={onAnalyzeVoiceSample}
        className="mb-5 px-4 py-2.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 w-full max-w-sm transition-all cursor-pointer hover:bg-emerald-500/15 overflow-hidden"
        title="Nhấn để phân tích câu này ngay"
      >
        <p className="text-emerald-600 dark:text-primary font-bold text-sm sm:text-base leading-relaxed break-words">
          &ldquo;{speechTranscript || exampleSample}&rdquo;
        </p>
      </div>

      {/* Live Token Preview if detected */}
      <RecognizedFoodTokens tokens={recognizedTokens} variant="voice" />

      {/* Manual Search Button */}
      <button
        type="button"
        onClick={onManualSearch}
        className="flex items-center gap-2 px-5 py-2.5 rounded-full border border-slate-300 dark:border-white/20 bg-white dark:bg-white/5 text-slate-700 dark:text-white/80 hover:bg-slate-50 dark:hover:bg-white/10 text-xs sm:text-sm font-bold transition-all shadow-xs cursor-pointer mb-6 max-w-full"
      >
        <Search size={15} className="text-slate-400 shrink-0" />
        <span>Tìm kiếm thủ công</span>
      </button>

      {/* Auto-analyzing indicator */}
      {isAnalyzing && (
        <div className="mb-5 flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-primary text-xs sm:text-sm font-extrabold animate-pulse shadow-sm max-w-full">
          <Loader2 size={16} className="animate-spin shrink-0" />
          <span>Đang phân tích món ăn giúp bạn...</span>
        </div>
      )}

      {/* Large Glowing Microphone Button Area or Permission Prompt */}
      {micPermissionDenied ? (
        <div className="my-auto py-4 flex flex-col items-center max-w-sm mx-auto w-full animate-in fade-in duration-300">
          <div className="w-16 h-16 rounded-3xl bg-amber-500/15 border border-amber-500/30 text-amber-500 flex items-center justify-center mb-4 shadow-[0_0_20px_rgba(245,158,11,0.2)] animate-pulse">
            <MicOff size={32} />
          </div>

          <h3 className="font-extrabold text-base sm:text-lg text-slate-900 dark:text-white mb-2">
            Chưa Cấp Quyền Truy Cập Micro
          </h3>

          <p className="text-xs text-slate-600 dark:text-white/70 leading-relaxed text-center mb-4">
            NutriCore cần quyền Microphone trên trình duyệt web để nghe tên món ăn và nhận diện dinh dưỡng tự động tương tự như quyền máy ảnh.
          </p>

          <div className="w-full p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-left mb-5 space-y-1.5 text-xs text-amber-800 dark:text-amber-300">
            <p className="font-bold flex items-center gap-1.5">
              <span>💡 Hướng dẫn cấp quyền trên Web / Trình duyệt:</span>
            </p>
            <ul className="list-disc list-inside space-y-1 text-[11px] opacity-90">
              <li>Nhấn vào biểu tượng <strong>Ổ khóa 🔒 / Cài đặt trang web</strong> bên trái thanh địa chỉ URL.</li>
              <li>Tại mục <strong>Microphone (Micro)</strong>, chọn <strong>Cho phép (Allow)</strong>.</li>
              <li>Sau đó bấm nút <strong>Cấp Quyền Ngay</strong> bên dưới hoặc nhấn F5 để tải lại.</li>
            </ul>
          </div>

          <div className="w-full flex flex-col gap-2">
            <button
              type="button"
              onClick={onRequestMicPermission}
              disabled={isRequestingPermission}
              className="w-full py-3 px-4 rounded-xl bg-primary text-black font-extrabold text-xs sm:text-sm hover:opacity-90 active:scale-95 transition-all shadow-[0_0_15px_rgba(102,200,28,0.4)] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {isRequestingPermission ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  <span>Đang yêu cầu quyền...</span>
                </>
              ) : (
                <>
                  <Mic size={16} />
                  <span>Cấp Quyền Ngay</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onSwitchToText}
              className="w-full py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/15 text-slate-700 dark:text-white font-semibold text-xs transition-all cursor-pointer"
            >
              Chuyển sang Nhập bằng văn bản
            </button>
          </div>
        </div>
      ) : (
        <div className="w-full overflow-hidden my-auto py-8 sm:py-10 flex flex-col items-center justify-center relative">
          {/* Outer Pulsing Aura Circles (clipped cleanly inside container) */}
          <div
            className={`absolute w-36 h-36 sm:w-44 sm:h-44 rounded-full pointer-events-none transition-all duration-700 ${
              isListening
                ? 'bg-emerald-500/15 dark:bg-primary/15 animate-ping opacity-75'
                : 'bg-emerald-500/5 dark:bg-primary/5 opacity-40'
            }`}
          />
          <div
            className={`absolute w-36 h-36 sm:w-44 sm:h-44 rounded-full pointer-events-none transition-all duration-500 ${
              isListening
                ? 'bg-emerald-500/20 dark:bg-primary/20 animate-pulse'
                : 'bg-emerald-500/10 dark:bg-primary/10'
            }`}
          />

          {/* Main Circular Mic Button */}
          <button
            type="button"
            onClick={onMicToggle}
            className={`relative z-10 w-24 h-24 sm:w-28 sm:h-28 rounded-full flex flex-col items-center justify-center transition-all duration-300 cursor-pointer shadow-xl ${
              isListening
                ? 'bg-emerald-100 dark:bg-emerald-950/80 border-4 border-emerald-500 dark:border-primary scale-105'
                : 'bg-slate-100 dark:bg-white/10 hover:bg-emerald-50 dark:hover:bg-white/15 border-2 border-slate-200 dark:border-white/10'
            }`}
            title={isListening ? 'Nhấn để dừng nghe' : 'Nhấn để nói'}
          >
            {isListening ? (
              <div className="flex items-center gap-1">
                <span className="w-1.5 h-6 bg-emerald-600 dark:bg-primary rounded-full animate-bounce [animation-delay:-0.3s]" />
                <span className="w-1.5 h-10 bg-emerald-600 dark:bg-primary rounded-full animate-bounce [animation-delay:-0.15s]" />
                <span className="w-1.5 h-7 bg-emerald-600 dark:bg-primary rounded-full animate-bounce" />
                <span className="w-1.5 h-4 bg-emerald-600 dark:bg-primary rounded-full animate-bounce [animation-delay:-0.2s]" />
              </div>
            ) : (
              <Mic size={32} className="text-slate-600 dark:text-white/80" />
            )}
          </button>

          <span className="relative z-10 mt-4 text-xs font-bold text-slate-500 dark:text-white/60">
            {isListening ? 'Đang lắng nghe...' : 'Nhấn vào micro để nói'}
          </span>
        </div>
      )}
    </>
  );
}
