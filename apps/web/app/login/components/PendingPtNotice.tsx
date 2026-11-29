"use client";

import { Info } from "lucide-react";

interface PendingPtNoticeProps {
  notice: string | null;
}

/** Displays PT registration pending/rejected approval status banner. */
export function PendingPtNotice({ notice }: PendingPtNoticeProps) {
  if (!notice) return null;

  return (
    <div className="w-full p-4 text-xs text-amber-300 bg-amber-500/15 border border-amber-500/30 rounded-2xl text-center space-y-2">
      <Info size={24} className="mx-auto text-amber-400" />
      <p className="font-bold leading-relaxed">{notice}</p>
    </div>
  );
}
