"use client";

import { CheckCircle2, ShieldCheck } from "lucide-react";
import type { GeneratedMealPlanResponse } from "@repo/types";

export interface AiMealSummaryCardProps {
  aiSummary: GeneratedMealPlanResponse;
}

/**
 * Banner summarizing AI-generated meal macros, coach advice, and allergy filters.
 */
const AiMealSummaryCard = ({ aiSummary }: AiMealSummaryCardProps) => {
  return (
    <div className="p-3.5 sm:p-4 rounded-xl sm:rounded-2xl bg-emerald-500/10 border border-emerald-500/30 space-y-2">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
          <CheckCircle2 size={16} />
          Thực đơn đề xuất ({aiSummary.calculatedCalories} kcal / Target{" "}
          {aiSummary.targetCalories} kcal)
        </span>
        <span className="text-[11px] font-semibold text-on-surface-variant">
          P: {aiSummary.calculatedProtein}g | C: {aiSummary.calculatedCarbs}g | F:{" "}
          {aiSummary.calculatedFat}g
        </span>
      </div>
      <p className="text-[11px] text-on-surface-variant leading-relaxed">
        {aiSummary.coachAdvice}
      </p>
      {aiSummary.allergiesFiltered && aiSummary.allergiesFiltered.length > 0 && (
        <div className="flex items-center gap-1.5 text-[11px] text-amber-700 dark:text-amber-400 font-medium">
          <ShieldCheck size={14} className="shrink-0" />
          <span>
            Đã kích hoạt bộ lọc loại trừ dị ứng:{" "}
            {aiSummary.allergiesFiltered.slice(0, 8).join(", ")}...
          </span>
        </div>
      )}
    </div>
  );
};

export default AiMealSummaryCard;
