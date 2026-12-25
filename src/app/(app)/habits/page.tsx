import { HabitPlanner } from "@/components/habit-planner";
import { dateKeyInTimeZone, monthRange, weekRange } from "@/lib/date";
import { createClient } from "@/lib/supabase/server";
import type { Habit, HabitCheck } from "@/lib/types";

export default async function HabitsPage() {
  const supabase = await createClient();
  const [{ data: userData }, { data: settings, error: settingsError }, { data: habits, error: habitsError }] = await Promise.all([
    supabase.auth.getUser(),
    supabase.from("user_settings").select("timezone").maybeSingle(),
    supabase.from("habits").select("id,user_id,name,color,completion_mode,weekly_target,monthly_target,sort_order,is_active").order("sort_order").order("name"),
  ]);

  const timezone = settings?.timezone ?? "Asia/Makassar";
  const today = dateKeyInTimeZone(new Date(), timezone);
  const [year, month] = today.split("-").map(Number);
  const monthStart = monthRange(year, month - 1).start;
  const weekStart = weekRange(today).start;
  const { data: checks, error: checksError } = await supabase
    .from("habit_checks")
    .select("habit_id,check_date,checked")
    .gte("check_date", weekStart < monthStart ? weekStart : monthStart)
    .lte("check_date", today);

  const error = settingsError ?? habitsError ?? checksError;
  if (error) throw new Error(error.message);

  return (
    <div className="mx-auto max-w-[1500px] px-3 py-4 sm:px-6 sm:py-6 lg:px-8">
      <h1 className="mb-4 text-2xl font-semibold tracking-tight">Habits</h1>
      <HabitPlanner
        userId={userData.user?.id ?? ""}
        timezone={timezone}
        initialToday={today}
        initialHabits={(habits ?? []) as Habit[]}
        initialChecks={(checks ?? []) as HabitCheck[]}
      />
    </div>
  );
}
