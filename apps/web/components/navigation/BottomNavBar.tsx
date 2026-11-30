'use client';

import React, { useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { BookOpen, Dumbbell, History, User, Plus } from "lucide-react";
import type { BottomNavBarProps } from "../../interface";
import { prefetchRouteData } from "../../utils/routePrefetch";

const QuickActionBottomSheet = dynamic(
  () => import("./ModelBottomTab").then((m) => m.QuickActionBottomSheet),
  { ssr: false, loading: () => null },
);

const BottomNavBar = ({ activeTab }: BottomNavBarProps) => {
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const [hasOpenedSheet, setHasOpenedSheet] = useState(false);

  return (
    <>
      <div className="md:hidden fixed bottom-10 left-1/2 -translate-x-1/2 w-[92%] max-w-md z-50 flex items-center justify-center gap-3">
        <nav className="flex items-center justify-between rounded-full p-2 shadow-2xl bg-white/95 dark:bg-[#121926]/90 backdrop-blur-xl border border-slate-200 dark:border-white/20">
          
          <Link href="/home" prefetch={true} onMouseEnter={() => prefetchRouteData('/home')} onTouchStart={() => prefetchRouteData('/home')} className={`flex items-center gap-2 rounded-full transition-colors ${activeTab === 'diary' ? 'bg-green-light/15 text-green-light font-bold px-4 py-2' : 'w-10 h-10 shrink-0 justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-bright/50'}`}>
            <BookOpen className="w-5 h-5 shrink-0" />
            {activeTab === 'diary' && <span className="font-headline-md text-sm">Nhật ký</span>}
          </Link>

          <div className="flex items-center">
            <Link href="/training" prefetch={true} onMouseEnter={() => prefetchRouteData('/training')} onTouchStart={() => prefetchRouteData('/training')} className={`flex items-center gap-2 rounded-full transition-colors ${activeTab === 'workout' ? 'bg-green-light/15 text-green-light font-bold px-4 py-2' : 'w-10 h-10 justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-bright/50'}`}>
              <Dumbbell className="w-5 h-5 shrink-0" />
              {activeTab === 'workout' && <span className="font-headline-md text-sm">Tập luyện</span>}
            </Link>
            
            <Link href="/history" prefetch={true} onMouseEnter={() => prefetchRouteData('/history')} onTouchStart={() => prefetchRouteData('/history')} className={`flex items-center gap-2 rounded-full transition-colors ${activeTab === 'history' ? 'bg-green-light/15 text-green-light font-bold px-4 py-2' : 'w-10 h-10 justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-bright/50'}`}>
              <History className="w-5 h-5 shrink-0" />
              {activeTab === 'history' && <span className="font-headline-md text-sm">Lịch sử</span>}
            </Link>
            
            <Link href="/profile" prefetch={true} onMouseEnter={() => prefetchRouteData('/profile')} onTouchStart={() => prefetchRouteData('/profile')} className={`flex items-center gap-2 rounded-full transition-colors ${activeTab === 'profile' ? 'bg-green-light/15 text-green-light font-bold px-4 py-2' : 'w-10 h-10 justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-bright/50'}`}>
              <User className="w-5 h-5 shrink-0" />
              {activeTab === 'profile' && <span className="font-headline-md text-sm">Tôi</span>}
            </Link>
          </div>
        </nav>
        
        <button
          type="button"
          onClick={() => {
            setHasOpenedSheet(true);
            setIsSheetOpen(true);
          }}
          aria-label="Thêm bữa ăn nhanh"
          className="w-14 h-14 shrink-0 rounded-full bg-primary text-white flex items-center justify-center shadow-[0_0_15px_rgba(102,200,28,0.4)] active:scale-95 transition-transform cursor-pointer"
        >
          <Plus className="w-7 h-7 font-bold" />
        </button>
      </div>

      {hasOpenedSheet && (
        <QuickActionBottomSheet
          isOpen={isSheetOpen}
          onClose={() => setIsSheetOpen(false)}
        />
      )}
      {/* Add space for fixed bottom nav on mobile */}
      <div className="h-32 md:hidden"></div>
    </>
  );
};

export default BottomNavBar;
