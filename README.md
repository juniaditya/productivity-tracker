# Focus Ledger / Productivity Tracker

Personal manual productivity database built with Next.js 16, Supabase, and Vercel.

## Product modules

- **Insight** (`/`) — productive score, time composition, category detail, year map, time patterns, and weekly rewards for a week, month, year, or custom range.
- **Timeline** — 15-minute manual planning/tracking with up to 2 overlapping activities.
- **Habits** — daily checklist with weekly progress, plus a monthly matrix; no streak pressure.
- **Settings** — categories, timezone, theme, milestones, and JSON backup.

Google Calendar and StayFree are intentionally not part of the active product workflow as of V4.

## Git workflow

```bash
git add .
git commit -m "feat: improve tracker"
git push
```

Vercel watches `main` and deploys automatically.

## Local setup

```bash
npm install
cp .env.example .env.local
npm run dev
```

Required environment variables:

```env
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

## Database

The active manual workflow uses:

- `user_settings`
- `categories`
- `time_blocks`
- `habits`
- `habit_checks`
- `milestone_unlocks`

Legacy external-integration tables remain in hosted Supabase for non-destructive history compatibility, but V4 does not query or expose them.

## Timeline semantics

- 96 slots per day.
- Each slot is 15 minutes.
- At most 2 activities may overlap.
- Clock coverage counts each wall-clock slot once.
- Category totals count each selected activity.
- Autosave runs after about 600 ms of inactivity.
- Date changes and app navigation flush pending Timeline changes before leaving.
- Every edit saves by itself. A failed save retries every 15 seconds and when the connection returns.
- Before saving, the day is read again and merged, so another device's changes are kept. If more than two activities would overlap, nothing is overwritten and the page asks to reload.
- A failed load shows an error instead of an empty calendar.
- An activity past midnight is stored as two blocks, one per day.
- The whole day (00:00–24:00) fits the screen. On phones the calendar zooms in while an activity is open.
- Tapping or dragging an empty part opens a popup with an unsaved activity; choosing a category saves it and moves on to the next empty time.
- Touching activities share their boundary: moving it changes both.
- The usual length and the five most used categories come from the last 60 days.

## Habit semantics

- All checks are manual.
- Empty days are neutral, not failures.
- Weekly/monthly target is the denominator for completion.
- Habit rows follow `sort_order`, changed with Naik/Turun; color no longer moves a row.
- Future dates cannot be checked. Archived habits can be restored.
- A habit can name a Timeline category and a minimum duration. Reaching it shows a suggestion; the check itself stays manual.

## Targets and backup

- The daily target starts on the Monday of the week it is set. Earlier weeks keep the target they had, 5 hours before the first one.
- Backups are built in the browser and include every manual table, read in a fixed order.
- Restoring only fills dates without any record and adds missing categories and habits. Existing records, names, and preferences stay as they are. It runs as one transaction.
- V6 needs `supabase/migrations/20261225073003_daily_targets_and_restore_v6.sql` applied before the app is deployed.

## V4

See `REAL_DATA_V4.md` for the manual-only, navigation-performance, Timeline-reliability, and habit-ordering revision.

## Timeline V5

Timeline now uses draggable calendar-style activity blocks. Desktop defaults to a 7-day week, mobile to one day. Blocks support title/category/date/time/note editing, drag move, resize, duplicate/delete, 15-minute snapping, and atomic multi-day saves.
