import { InsightView } from "@/components/insight/insight-view";
import { dateKeyInTimeZone } from "@/lib/date";
import type { InsightBlock } from "@/lib/insight";
import { readPages } from "@/lib/supabase/read-pages";
import { createClient } from "@/lib/supabase/server";
import type { Category, DailyTarget, MilestoneUnlock, TimeBlock } from "@/lib/types";

export default async function InsightPage() {
  const supabase = await createClient();
  const [settings, categoryRows, milestones, targets] = await Promise.all([
    supabase.from("user_settings").select("timezone,gamification_enabled").maybeSingle(),
    // Archived categories stay in: old records still belong to them.
    supabase.from("categories").select("id,name,color,classification").order("sort_order"),
    supabase.from("milestone_unlocks").select("milestone_key"),
    supabase.from("daily_targets").select("effective_from,minutes"),
  ]);
  const failed = settings.error ?? categoryRows.error ?? milestones.error ?? targets.error;
  if (failed) throw new Error(failed.message);

  const today = dateKeyInTimeZone(new Date(), settings.data?.timezone ?? "Asia/Makassar");
  const minDate = `${Number(today.slice(0, 4)) - 1}-01-01`;
  // shortcut: pages are read one after another, move totals into a database function if this gets slow
  const rows = await readPages<Pick<TimeBlock, "activity_date" | "start_minute" | "end_minute" | "category_id">>((from, to) =>
    supabase
      .from("time_blocks")
      .select("activity_date,start_minute,end_minute,category_id")
      .gte("activity_date", minDate)
      .lte("activity_date", today)
      .order("activity_date")
      .order("start_minute")
      .order("id")
      .range(from, to),
  );

  const categories = (categoryRows.data ?? []) as Array<Pick<Category, "id" | "name" | "color" | "classification">>;
  const position = new Map(categories.map((category, index) => [category.id, index]));
  const blocks: InsightBlock[] = rows.flatMap((row) => {
    const cat = position.get(row.category_id);
    return cat === undefined ? [] : [{ date: row.activity_date, start: row.start_minute, end: row.end_minute, cat }];
  });

  return (
    <InsightView
      today={today}
      minDate={minDate}
      categories={categories}
      blocks={blocks}
      targets={(targets.data ?? []) as DailyTarget[]}
      rewards={settings.data?.gamification_enabled ?? true}
      unlocked={((milestones.data ?? []) as Array<Pick<MilestoneUnlock, "milestone_key">>).map((item) => item.milestone_key)}
    />
  );
}
