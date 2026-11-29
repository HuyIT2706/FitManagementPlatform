import type { AssignedPtInfo } from '@repo/types';
import type { UserDataHome } from './IHome';

export type { AssignedPtInfo } from '@repo/types';

export interface ProfileHeaderCardProps {
  userData: UserDataHome | null;
  fallbackCoachName?: string | null;
  onEditProfile?: () => void;
}

export interface PtCoachBindCardProps {
  assignedPt?: AssignedPtInfo | null;
  fallbackCoachName?: string | null;
  onBindSuccess?: () => void;
}

export interface ProfileBiometricsGridProps {
  ageYears: number;
  heightCm: number;
  weightKg: number;
  targetWeightKg: number;
  bmi: number;
  bmr: number;
  tdee: number;
  activityLabel?: string;
}

export interface TransformationJourneyProps {
  goal: string;
  weightKg: number;
  initialWeightKg?: number;
  targetWeightKg: number;
  goalTextMap: Record<string, string>;
  studentId?: string;
  isPtView?: boolean;
}

export interface DailyMacroTargetMasterProps {
  targetCalo: number;
  targetProtein: number;
  targetCarbs: number;
  targetFat: number;
  suggestedOffset: number;
}

export interface ProfileSettingsListProps {
  onLogout: () => void;
  onEditProfile?: () => void;
}

export interface EditProfileModalProps {
  isOpen: boolean;
  userData: UserDataHome | null;
  onClose: () => void;
  onSuccess: () => void;
}

export interface ChangePasswordModalProps {
  isOpen: boolean;
  onClose: () => void;
}
