-- V6: dated daily targets and a restore that only fills what is missing.
-- Adds one table and one function. No existing row is changed or deleted.

create table if not exists public.daily_targets (
  user_id uuid not null references auth.users(id) on delete cascade,
  -- Always a Monday: a target counts for whole weeks.
  effective_from date not null check (extract(isodow from effective_from) = 1),
  minutes smallint not null check (minutes between 60 and 720 and minutes % 30 = 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, effective_from)
);
alter table public.daily_targets enable row level security;
revoke all on public.daily_targets from anon;
grant select, insert, update, delete on public.daily_targets to authenticated;

drop policy if exists "daily_targets_select_own" on public.daily_targets;
drop policy if exists "daily_targets_insert_own" on public.daily_targets;
drop policy if exists "daily_targets_update_own" on public.daily_targets;
drop policy if exists "daily_targets_delete_own" on public.daily_targets;
create policy "daily_targets_select_own" on public.daily_targets for select to authenticated using ((select auth.uid()) = user_id);
create policy "daily_targets_insert_own" on public.daily_targets for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "daily_targets_update_own" on public.daily_targets for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "daily_targets_delete_own" on public.daily_targets for delete to authenticated using ((select auth.uid()) = user_id);

drop trigger if exists daily_targets_set_updated_at on public.daily_targets;
create trigger daily_targets_set_updated_at before update on public.daily_targets for each row execute function public.set_updated_at();

-- p_data is the "data" object of a backup file. With p_dry_run the same work is
-- done and then rolled back, so the preview always matches the real result.
create or replace function public.restore_backup(p_data jsonb, p_dry_run boolean default true)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := (select auth.uid());
  v_key text;
  v_item jsonb;
  v_id uuid;
  v_categories jsonb := '{}'::jsonb;
  v_habits jsonb := '{}'::jsonb;
  v_new_habits uuid[] := '{}';
  v_filled_days date[];
  v_checked_days date[];
  v_added_days date[];
  v_categories_added integer := 0;
  v_days_added integer := 0;
  v_days_skipped integer := 0;
  v_blocks_added integer := 0;
  v_checks_added integer := 0;
  v_others_added integer := 0;
  v_count integer;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' then raise exception 'Backup data must be a JSON object'; end if;
  foreach v_key in array array['categories','time_blocks','habits','habit_checks'] loop
    if jsonb_typeof(p_data->v_key) is distinct from 'array' then raise exception 'Backup is missing %', v_key; end if;
  end loop;
  foreach v_key in array array['user_settings','habit_rules','daily_targets','milestone_unlocks'] loop
    if p_data ? v_key and jsonb_typeof(p_data->v_key) <> 'array' then raise exception 'Backup has an invalid %', v_key; end if;
  end loop;

  begin
    -- Same id first, because the name may have changed since the backup.
    for v_item in select value from jsonb_array_elements(p_data->'categories') loop
      select id into v_id from public.categories
      where user_id = v_uid and (id = (v_item->>'id')::uuid or name = v_item->>'name')
      order by (id = (v_item->>'id')::uuid) desc limit 1;
      if v_id is null then
        insert into public.categories(user_id,name,color,classification,sort_order,is_active)
        values (v_uid, v_item->>'name', v_item->>'color', v_item->>'classification',
          coalesce((v_item->>'sort_order')::integer, 0), coalesce((v_item->>'is_active')::boolean, true))
        returning id into v_id;
        v_categories_added := v_categories_added + 1;
      end if;
      v_categories := v_categories || jsonb_build_object(v_item->>'id', v_id);
    end loop;

    for v_item in select value from jsonb_array_elements(p_data->'habits') loop
      select id into v_id from public.habits
      where user_id = v_uid and (id = (v_item->>'id')::uuid or name = v_item->>'name')
      order by (id = (v_item->>'id')::uuid) desc limit 1;
      if v_id is null then
        insert into public.habits(user_id,name,color,completion_mode,weekly_target,monthly_target,sort_order,is_active,archived_at)
        values (v_uid, v_item->>'name', v_item->>'color', 'manual',
          (v_item->>'weekly_target')::smallint, (v_item->>'monthly_target')::smallint,
          coalesce((v_item->>'sort_order')::integer, 0), coalesce((v_item->>'is_active')::boolean, true),
          (v_item->>'archived_at')::timestamptz)
        returning id into v_id;
        v_new_habits := v_new_habits || v_id;
      end if;
      v_habits := v_habits || jsonb_build_object(v_item->>'id', v_id);
    end loop;

    if exists (select 1 from jsonb_array_elements(p_data->'time_blocks') item where not v_categories ? coalesce(item->>'category_id', ''))
      or exists (select 1 from jsonb_array_elements(p_data->'habit_checks') item where not v_habits ? coalesce(item->>'habit_id', '')) then
      raise exception 'Backup refers to a category or habit it does not contain';
    end if;

    -- Read once up front: looking these up per backup row is slow for years of data.
    select coalesce(array_agg(distinct activity_date), '{}') into v_filled_days from public.time_blocks where user_id = v_uid;
    select coalesce(array_agg(distinct check_date), '{}') into v_checked_days from public.habit_checks where user_id = v_uid and checked;

    select count(distinct activity_date) into v_days_skipped
    from jsonb_to_recordset(p_data->'time_blocks') as item(activity_date date)
    where activity_date = any(v_filled_days);

    -- Backups made before V6 can hold the same row twice, hence distinct on id.
    with added as (
      insert into public.time_blocks(user_id,activity_date,start_minute,end_minute,category_id,title,note,source)
      select distinct on (item.id) v_uid, item.activity_date, item.start_minute, item.end_minute,
        c.id, coalesce(nullif(btrim(item.title), ''), c.name), nullif(item.note, ''), 'manual'
      from jsonb_to_recordset(p_data->'time_blocks')
        as item(id text, activity_date date, start_minute smallint, end_minute smallint, category_id text, title text, note text)
      join public.categories c on c.id = (v_categories->>item.category_id)::uuid and c.user_id = v_uid
      where item.activity_date <> all(v_filled_days)
      order by item.id
      returning activity_date
    )
    select count(*), coalesce(array_agg(distinct activity_date), '{}') into v_blocks_added, v_added_days from added;
    v_days_added := cardinality(v_added_days);

    if exists (
      select 1 from public.time_blocks b, generate_series(b.start_minute::integer, b.end_minute - 15, 15) minute_mark
      where b.user_id = v_uid and b.activity_date = any(v_added_days)
      group by b.activity_date, minute_mark having count(*) > 2
    ) then
      raise exception 'A 15-minute slot cannot contain more than two activities';
    end if;

    -- A date with any check was already filled in; an unticked habit there is a choice, not a gap.
    insert into public.habit_checks(user_id,habit_id,check_date,checked,source,note)
    select v_uid, h.id, item.check_date, true, 'manual', nullif(item.note, '')
    from jsonb_to_recordset(p_data->'habit_checks') as item(habit_id text, check_date date, checked boolean, note text)
    join public.habits h on h.id = (v_habits->>item.habit_id)::uuid and h.user_id = v_uid
    where item.checked and (h.id = any(v_new_habits) or item.check_date <> all(v_checked_days))
    on conflict (habit_id, check_date) do nothing;
    get diagnostics v_checks_added = row_count;

    insert into public.habit_rules(user_id,habit_id,source,operator,threshold_minutes,category_id,is_active)
    select v_uid, (v_habits->>(item->>'habit_id'))::uuid, 'time_tracker', 'gte', (item->>'threshold_minutes')::integer,
      (v_categories->>(item->>'category_id'))::uuid, true
    from jsonb_array_elements(coalesce(p_data->'habit_rules', '[]'::jsonb)) item
    where item->>'source' = 'time_tracker' and item->>'operator' = 'gte' and (item->>'is_active')::boolean
      and v_habits ? (item->>'habit_id') and v_categories ? (item->>'category_id')
    on conflict (habit_id) do nothing;
    get diagnostics v_count = row_count;
    v_others_added := v_others_added + v_count;

    insert into public.daily_targets(user_id,effective_from,minutes)
    select v_uid, (item->>'effective_from')::date, (item->>'minutes')::smallint
    from jsonb_array_elements(coalesce(p_data->'daily_targets', '[]'::jsonb)) item
    on conflict (user_id, effective_from) do nothing;
    get diagnostics v_count = row_count;
    v_others_added := v_others_added + v_count;

    insert into public.milestone_unlocks(user_id,milestone_key,unlocked_at,metadata)
    select v_uid, item->>'milestone_key', (item->>'unlocked_at')::timestamptz, coalesce(item->'metadata', '{}'::jsonb)
    from jsonb_array_elements(coalesce(p_data->'milestone_unlocks', '[]'::jsonb)) item
    on conflict (user_id, milestone_key) do nothing;
    get diagnostics v_count = row_count;
    v_others_added := v_others_added + v_count;

    -- Only for an account without preferences; existing ones are never changed.
    insert into public.user_settings(user_id,timezone,gamification_enabled)
    select v_uid, item->>'timezone', coalesce((item->>'gamification_enabled')::boolean, true)
    from jsonb_array_elements(coalesce(p_data->'user_settings', '[]'::jsonb)) item limit 1
    on conflict (user_id) do nothing;

    if p_dry_run then raise exception using errcode = 'FLDRY'; end if;
    perform public.refresh_milestones();
  exception when sqlstate 'FLDRY' then
    null; -- Undoes everything above; the counts are kept.
  end;

  return jsonb_build_object(
    'days_added', v_days_added,
    'days_skipped', v_days_skipped,
    'blocks_added', v_blocks_added,
    'categories_added', v_categories_added,
    'habits_added', cardinality(v_new_habits),
    'checks_added', v_checks_added,
    'others_added', v_others_added
  );
end;
$$;

revoke all on function public.restore_backup(jsonb, boolean) from public;
revoke all on function public.restore_backup(jsonb, boolean) from anon;
grant execute on function public.restore_backup(jsonb, boolean) to authenticated;
