'use client';

import type { FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import type { ParsedFoodToken } from '../../../utils/smartFoodParser';
import { RecognizedFoodTokens } from './RecognizedFoodTokens';

interface TextFoodInputPanelProps {
  textInput: string;
  onTextInputChange: (value: string) => void;
  recognizedTokens: ParsedFoodToken[];
  isAnalyzing: boolean;
  onSubmit: (e: FormEvent) => void;
  onManualSearch: () => void;
}

/**
 * Free-form text meal entry panel with live parsed token preview,
 * AI parse trigger, and fallback manual search action.
 */
export function TextFoodInputPanel({
  textInput,
  onTextInputChange,
  recognizedTokens,
  isAnalyzing,
  onSubmit,
  onManualSearch,
}: TextFoodInputPanelProps) {
  return (
    <div className="w-full text-left">
      <h2 className="text-xl font-black text-slate-900 dark:text-white mb-2 text-center">
        Nhập nhiều món ăn cùng lúc
      </h2>
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="relative">
          <textarea
            rows={4}
            value={textInput}
            onChange={(e) => onTextInputChange(e.target.value)}
            placeholder="Nhập món ăn, ví dụ: cơm trắng 180g ức gà sống 180g, 1 quả trứng..."
            className="w-full p-4 bg-white dark:bg-white/5 border border-slate-200 dark:border-white/15 rounded-2xl text-slate-900 dark:text-white text-sm font-medium focus:outline-hidden focus:border-primary resize-none placeholder:text-slate-400 dark:placeholder:text-white/30"
          />
        </div>

        {/* Tokens Preview */}
        <RecognizedFoodTokens tokens={recognizedTokens} variant="text" />

        <button
          type="submit"
          disabled={!textInput.trim() || isAnalyzing}
          className="w-full py-3.5 rounded-2xl bg-primary text-black font-extrabold text-sm hover:opacity-90 active:scale-95 transition-all shadow-[0_0_15px_rgba(102,200,28,0.4)] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40"
        >
          {isAnalyzing ? (
            <>
              <Loader2 size={18} className="animate-spin" />
              <span>Đang tìm món...</span>
            </>
          ) : (
            <span>Phân tích & Tìm món</span>
          )}
        </button>

        <button
          type="button"
          onClick={onManualSearch}
          className="w-full py-2.5 rounded-2xl text-xs font-bold text-slate-500 dark:text-white/60 hover:text-slate-800 dark:hover:text-white transition-colors text-center cursor-pointer"
        >
          Hoặc tìm kiếm thủ công từng món
        </button>
      </form>
    </div>
  );
}
