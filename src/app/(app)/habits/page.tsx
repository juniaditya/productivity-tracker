import { HabitPlanner } from "@/components/habit-planner";
import { dateKeyInTimeZone, monthRange, weekRange } from "@/lib/date";
import { readPages } from "@/lib/supabase/read-pages";
import { createClient } from "@/lib/supabase/server";
import type { Category, Habit, HabitCheck, HabitRule, TimeBlock } from "@/lib/types";

export default async function HabitsPage() {
  const supabase = await createClient();
  const [{ data: userData }, { data: settings, error: settingsError }, { data: habits, error: habitsError }, { data: rules, error: rulesError }, { data: categories, error: categoriesError }] = await Promise.all([
    supabase.auth.getUser(),
    supabase.from("user_settings").select("timezone").maybeSingle(),
    supabase.from("habits").select("id,user_id,name,color,completion_mode,weekly_target,monthly_target,sort_order,is_active").order("sort_order").order("name"),
    supabase.from("habit_rules").select("habit_id,category_id,threshold_minutes").eq("source", "time_tracker").eq("is_active", true),
    supabase.from("categories").select("id,name,is_active").order("sort_order"),
  ]);

  const timezone = settings?.timezone ?? "Asia/Makassar";
  const today = dateKeyInTimeZone(new Date(), timezone);
  const [year, month] = today.split("-").map(Number);
  const monthStart = monthRange(year, month - 1).start;
  const weekStart = weekRange(today).start;
  const from = weekStart < monthStart ? weekStart : monthStart;
  const [{ data: checks, error: checksError }, blocks] = await Promise.all([
    supabase.from("habit_checks").select("habit_id,check_date,checked").gte("check_date", from).lte("check_date", today),
    readPages<Pick<TimeBlock, "activity_date" | "start_minute" | "end_minute" | "category_id">>((first, last) =>
      supabase.from("time_blocks").select("activity_date,start_minute,end_minute,category_id").gte("activity_date", from).lte("activity_date", today).order("id").range(first, last),
    ),
  ]);

  const error = settingsError ?? habitsError ?? rulesError ?? categoriesError ?? checksError;
  if (error) throw new Error(error.message);

  return (
    <div className="mx-auto max-w-[1500px] px-3 py-4 sm:px-6 sm:py-6 lg:px-8">
      <h1 className="mb-4 text-2xl font-semibold tracking-tight">Habits</h1>
      <HabitPlanner
        userId={userData.user?.id ?? ""}
        timezone={timezone}
        initialToday={today}
        initialHabits={(habits ?? []) as Habit[]}
        initialRules={(rules ?? []) as HabitRule[]}
        categories={(categories ?? []) as Array<Pick<Category, "id" | "name" | "is_active">>}
        initialBlocks={blocks}
        initialChecks={(checks ?? []) as HabitCheck[]}
      />
    </div>
  );
}
