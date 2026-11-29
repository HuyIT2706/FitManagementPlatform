export type PtApplicationStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
export type AdminFilterStatus = 'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED';
export type AdminUserRole = 'USER' | 'PT' | 'ADMIN';
export type AdminUserRoleFilter = 'ALL' | 'USER' | 'PT' | 'ADMIN';

export interface AdminPtApplication {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  phone?: string;
  avatarUrl?: string;
  experienceYears: number;
  specialties: string[];
  certificateUrl?: string;
  bio?: string;
  status: PtApplicationStatus;
  adminNote?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface AdminStats {
  totalUsers: number;
  totalPts: number;
  totalAdmins?: number;
  pendingApps: number;
  approvedApps: number;
  rejectedApps: number;
  totalExercises?: number;
  totalFoods?: number;
}

export interface AnalyticsOverviewData {
  totalUsers: number;
  totalPts: number;
  totalAdmins: number;
  totalAccounts: number;
  totalExercises: number;
  totalFoods: number;
  totalMealLogs: number;
  totalWorkouts: number;
}

export interface AnalyticsPtPerformanceItem {
  ptId: string;
  fullName: string;
  email: string;
  avatarUrl?: string;
  activeStudentsCount: number;
  workoutCount: number;
}

export interface AnalyticsGoalDistributionItem {
  goal: string;
  count: number;
}

export interface AnalyticsRecentUser {
  id: string;
  fullName: string;
  email: string;
  role: string;
  avatarUrl?: string;
  createdAt: string;
}

export interface AnalyticsRecentApplication {
  id: string;
  fullName: string;
  email: string;
  status: string;
  createdAt: string;
}

export interface AdminAnalyticsData {
  overview: AnalyticsOverviewData;
  ptPerformance?: AnalyticsPtPerformanceItem[];
  goalDistribution: AnalyticsGoalDistributionItem[];
  recentUsers: AnalyticsRecentUser[];
  recentApplications: AnalyticsRecentApplication[];
}

export interface AdminExerciseItem {
  id: string;
  name: string;
  category?: string;
  equipment?: string;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  instructions: string[];
  setupImageUrl?: string;
  startImageUrl?: string;
}

export interface AdminFoodItem {
  id: string;
  name: string;
  caloriesPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  fiberPer100g?: number;
  category?: string;
  imageUrl?: string;
}

export interface AdminUserItem {
  id: string;
  fullName: string;
  email: string;
  phone?: string;
  avatarUrl?: string;
  role: AdminUserRole;
  goal?: string;
  gender?: string;
  createdAt: string;
  coachName?: string;
  activePackage?: {
    title: string;
    remainingSessions: number;
    totalSessions: number;
  };
}

export interface AdminUsersResponse {
  data: AdminUserItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
