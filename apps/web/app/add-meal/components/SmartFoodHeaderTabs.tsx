'use client';

import { ArrowLeft, Camera, FileText, Mic } from 'lucide-react';
import type { SmartFoodTab } from './useSmartFoodInput';

interface SmartFoodHeaderTabsProps {
  activeTab: SmartFoodTab;
  onSelectTab: (tab: SmartFoodTab) => void;
  onBack: () => void;
}

/**
 * Sticky top header with back navigation and the 3-mode segmented switcher
 * (Camera, Voice, Text) for smart meal input.
 */
export function SmartFoodHeaderTabs({
  activeTab,
  onSelectTab,
  onBack,
}: SmartFoodHeaderTabsProps) {
  return (
    <header className="sticky top-0 z-40 w-full bg-white/90 dark:bg-background/90 backdrop-blur-xl border-b border-slate-200 dark:border-white/10 px-2.5 sm:px-4 py-2.5 sm:py-3 flex items-center justify-between gap-2">
      <button
        type="button"
        onClick={onBack}
        className="p-2 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 text-slate-800 dark:text-white transition-colors cursor-pointer shrink-0"
        aria-label="Quay lại"
      >
        <ArrowLeft size={20} />
      </button>

      {/* 3-Tab Segmented Control */}
      <div className="flex items-center bg-slate-100 dark:bg-white/10 p-1 rounded-full border border-slate-200/80 dark:border-white/10 min-w-0 max-w-full overflow-x-auto no-scrollbar">
        {/* 1. Chụp ảnh */}
        <button
          type="button"
          onClick={() => onSelectTab('camera')}
          className={`flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full text-[11px] sm:text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
            activeTab === 'camera'
              ? 'bg-white dark:bg-white/20 text-[#82c91e] dark:text-[#82c91e] shadow-xs'
              : 'text-slate-500 dark:text-white/60 hover:text-slate-800 dark:hover:text-white'
          }`}
        >
          <Camera size={13} className="shrink-0" />
          <span>Chụp ảnh</span>
        </button>

        {/* 2. Nhập nói */}
        <button
          type="button"
          onClick={() => onSelectTab('voice')}
          className={`flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full text-[11px] sm:text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
            activeTab === 'voice'
              ? 'bg-white dark:bg-white/20 text-blue-600 dark:text-blue-400 shadow-xs'
              : 'text-slate-500 dark:text-white/60 hover:text-slate-800 dark:hover:text-white'
          }`}
        >
          <Mic size={13} className="shrink-0" />
          <span>Giọng nói</span>
        </button>

        {/* 3. Văn bản */}
        <button
          type="button"
          onClick={() => onSelectTab('text')}
          className={`flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full text-[11px] sm:text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
            activeTab === 'text'
              ? 'bg-white dark:bg-white/20 text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-500 dark:text-white/60 hover:text-slate-800 dark:hover:text-white'
          }`}
        >
          <FileText size={13} className="shrink-0" />
          <span>Văn bản</span>
        </button>
      </div>

      <div className="hidden sm:block w-9 shrink-0" />
    </header>
  );
}
