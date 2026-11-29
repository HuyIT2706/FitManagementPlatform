"use client";

import { useState, useEffect } from "react";
import type { GeneratedMealPlanResponse } from "@repo/types";
import apiClient from "../../../../../api/axios";
import toast from "../../../../../utils/toast";

export interface UseStudentAiMealPlannerParams {
  studentId?: string;
  targetCalories: number;
  targetProtein: number;
  targetCarbs: number;
  targetFat: number;
  breakfastText: string;
  lunchText: string;
  dinnerText: string;
  snackText: string;
  onBreakfastTextChange: (val: string) => void;
  onLunchTextChange: (val: string) => void;
  onDinnerTextChange: (val: string) => void;
  onSnackTextChange: (val: string) => void;
  onNutritionNoteChange: (val: string) => void;
}

/**
 * Converts legacy "+ " meal line prefixes into the canonical "(+) " format.
 */
export const normalizeMealLines = (text: string): string => {
  if (!text || !text.includes("+ ")) return text;
  return text
    .split("\n")
    .map((line) => {
      const trimmed = line.trim();
      if (trimmed.startsWith("+ ")) {
        return trimmed.replace(/^\+\s+/, "(+) ");
      }
      return line;
    })
    .join("\n");
};

/**
 * Manages AI smart meal plan generation and legacy meal-line normalization
 * for a student's prescribed nutrition plan.
 */
export const useStudentAiMealPlanner = ({
  studentId,
  targetCalories,
  targetProtein,
  targetCarbs,
  targetFat,
  breakfastText,
  lunchText,
  dinnerText,
  snackText,
  onBreakfastTextChange,
  onLunchTextChange,
  onDinnerTextChange,
  onSnackTextChange,
  onNutritionNoteChange,
}: UseStudentAiMealPlannerParams) => {
  const [isGeneratingMealPlan, setIsGeneratingMealPlan] = useState(false);
  const [aiSummary, setAiSummary] =
    useState<GeneratedMealPlanResponse | null>(null);

  // Auto-convert any legacy "+ " food lines to "(+) " in real-time
  useEffect(() => {
    const mealEntries: Array<[string, (val: string) => void]> = [
      [breakfastText, onBreakfastTextChange],
      [lunchText, onLunchTextChange],
      [dinnerText, onDinnerTextChange],
      [snackText, onSnackTextChange],
    ];

    for (const [text, onChange] of mealEntries) {
      if (text && text.includes("+ ")) {
        const fixed = normalizeMealLines(text);
        if (fixed !== text) onChange(fixed);
      }
    }
  }, [
    breakfastText,
    lunchText,
    dinnerText,
    snackText,
    onBreakfastTextChange,
    onLunchTextChange,
    onDinnerTextChange,
    onSnackTextChange,
  ]);

  const handleGenerateSmartMealPlan = async () => {
    setIsGeneratingMealPlan(true);
    try {
      const res = await apiClient.post<GeneratedMealPlanResponse>(
        "/nutrition/generate-meal-plan",
        {
          studentId,
          targetCalories: targetCalories > 0 ? targetCalories : undefined,
          targetProtein: targetProtein > 0 ? targetProtein : undefined,
          targetCarbs: targetCarbs > 0 ? targetCarbs : undefined,
          targetFat: targetFat > 0 ? targetFat : undefined,
        },
      );

      const data = res.data;
      setAiSummary(data);

      if (data.formattedPlan) {
        onBreakfastTextChange(data.formattedPlan.breakfast || "");
        onLunchTextChange(data.formattedPlan.lunch || "");
        onDinnerTextChange(data.formattedPlan.dinner || "");
        onSnackTextChange(data.formattedPlan.snack || "");
        if (data.formattedPlan.note) {
          onNutritionNoteChange(data.formattedPlan.note);
        }
      }

      toast.success("Đã tạo gợi ý thực đơn chuẩn theo Macro & Calo mục tiêu!");
    } catch {
      toast.error("Không thể tạo thực đơn thông minh. Vui lòng thử lại!");
    } finally {
      setIsGeneratingMealPlan(false);
    }
  };

  return {
    isGeneratingMealPlan,
    aiSummary,
    handleGenerateSmartMealPlan,
  };
};
