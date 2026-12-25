export type CategoryClassification =
  | "productive"
  | "recovery"
  | "leisure"
  | "distraction"
  | "neutral";

export type Category = {
  id: string;
  user_id: string;
  name: string;
  color: string;
  classification: CategoryClassification;
  sort_order: number;
  is_active: boolean;
};

export type TimeBlock = {
  id?: string;
  activity_date: string;
  start_minute: number;
  end_minute: number;
  category_id: string;
  title: string | null;
  note: string | null;
  source?: string;
};

export type Habit = {
  id: string;
  user_id: string;
  name: string;
  color: string;
  completion_mode: "manual" | "automatic" | "hybrid";
  weekly_target: number | null;
  monthly_target: number | null;
  sort_order: number;
  is_active: boolean;
};

export type HabitCheck = {
  id?: string;
  habit_id: string;
  check_date: string;
  checked: boolean;
  source: "manual";
  note?: string | null;
};

/** Suggests ticking a habit once a Timeline category reaches this many minutes. */
export type HabitRule = {
  habit_id: string;
  category_id: string;
  threshold_minutes: number;
};

/** Applies from `effective_from`, always a Monday, until the next one. */
export type DailyTarget = {
  effective_from: string;
  minutes: number;
};

export type UserSettings = {
  user_id: string;
  timezone: string;
  day_cutoff: string;
  gamification_enabled: boolean;
};

export type MilestoneUnlock = {
  id: string;
  user_id: string;
  milestone_key: string;
  unlocked_at: string;
  metadata: Record<string, unknown>;
};
