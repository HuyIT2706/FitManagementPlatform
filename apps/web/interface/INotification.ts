export type { NotificationType, NotificationItem } from '@repo/types';

export interface NotificationBellDropdownProps {
  buttonClassName?: string;
}

export interface NotificationOptions {
  mealReminders: boolean;
  waterReminders: boolean;
  workoutSchedule: boolean;
  ptReviews: boolean;
  weeklyReport: boolean;
}

export interface NotificationSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}
