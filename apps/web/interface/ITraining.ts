import type {
  AssignedWorkoutPlanData,
  ExerciseItem,
  MealPlanAssigned,
} from '@repo/types';
import type { UserDataHome } from './IHome';

export type {
  AssignedWorkoutExerciseItem,
  AssignedWorkoutPlanData,
  ExerciseCategoryType,
  ExerciseDetailResponse,
  ExerciseItem,
  ExercisePaginatedResponse,
  MealPlanAssigned,
} from '@repo/types';

export interface TrainingVipBannerProps {
  userData: UserDataHome | null;
  assignedMealPlan: MealPlanAssigned | null;
  assignedWorkoutPlan?: AssignedWorkoutPlanData | null;
}

export interface ExerciseLibraryGridProps {
  exercises: ExerciseItem[];
  totalExercises: number;
  selectedMuscle: string;
  searchQuery: string;
  exerciseLoading: boolean;
  currentPage: number;
  totalPages: number;
  favoriteIds?: Record<string, boolean>;
  todaySessionIds?: Record<string, boolean>;
  checkedExercises?: Record<string, boolean>;
  onMuscleSelect: (muscleId: string) => void;
  onSearchChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onClearSearch: () => void;
  onToggleFavorite?: (exercise: ExerciseItem) => void;
  onToggleTodaySession?: (exercise: ExerciseItem) => void;
  onToggleExercise?: (id: string) => void;
  onSelectExercise: (exercise: ExerciseItem) => void;
  onPageChange: (page: number) => void;
}

export interface AssignedMealPlanCardProps {
  assignedMealPlan: MealPlanAssigned | null;
  ptName: string;
  coachAvatarFallback?: string;
  onOpenAiPlanner?: () => void;
}

export interface AssignedWorkoutPlanCardProps {
  assignedWorkoutPlan: AssignedWorkoutPlanData | null;
  coachAvatarFallback?: string;
  checkedExercises?: Record<string, boolean>;
  onToggleExerciseCheck?: (id: string) => void;
  onSelectExercise?: (exercise: ExerciseItem) => void;
}
