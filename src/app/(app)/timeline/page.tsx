import { TimelineEditor } from "@/components/timeline-editor";
import { dateKeyInTimeZone, shiftDateKey, sundayWeekRange } from "@/lib/date";
import { createClient } from "@/lib/supabase/server";
import type { Category, TimeBlock } from "@/lib/types";

export default async function TimelinePage() {
  const supabase = await createClient();
  const [{ data: settings, error: settingsError }, { data: categories, error: categoriesError }] = await Promise.all([
    supabase.from("user_settings").select("timezone").maybeSingle(),
    supabase.from("categories").select("id,user_id,name,color,classification,sort_order,is_active").order("sort_order"),
  ]);

  if (settingsError ?? categoriesError) throw new Error((settingsError ?? categoriesError)?.message);

  const timezone = settings?.timezone ?? "Asia/Makassar";
  const today = dateKeyInTimeZone(new Date(), timezone);
  const range = sundayWeekRange(today);
  const [{ data: blocks, error }, { data: recent }] = await Promise.all([
    supabase
      .from("time_blocks")
      .select("id,activity_date,start_minute,end_minute,category_id,title,note,source")
      // One day more on each side: an activity past midnight is stored on both days.
      .gte("activity_date", shiftDateKey(range.start, -1))
      .lte("activity_date", shiftDateKey(range.end, 1))
      .order("activity_date")
      .order("start_minute"),
    // Only for the usual length and order of categories: without it every category takes an hour.
    supabase
      .from("time_blocks")
      .select("activity_date,category_id,start_minute,end_minute,title")
      .gte("activity_date", shiftDateKey(today, -60))
      .order("activity_date", { ascending: false })
      .limit(1000),
  ]);

  // An empty calendar after a failed read would let the next edit overwrite the day.
  if (error) throw new Error(error.message);

  return (
    <div className="h-full min-h-0 overflow-hidden">
      <TimelineEditor
        initialDate={today}
        initialRangeStart={range.start}
        timezone={timezone}
        initialCategories={(categories ?? []) as Category[]}
        initialBlocks={(blocks ?? []) as TimeBlock[]}
        recentBlocks={recent ?? []}
      />
    </div>
  );
}