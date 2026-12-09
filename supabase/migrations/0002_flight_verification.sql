-- Layover migration 0002: real flight data, verification levels, report and block.
-- Run in the Supabase SQL editor AFTER schema.sql. Safe to run more than once.

-- ---------- Legs: no PNR required, track where the data came from ----------
alter table public.legs alter column pnr_hash drop not null;

alter table public.legs
  add column if not exists verification text not null default 'self_reported',
  add column if not exists data_source text not null default 'manual',
  add column if not exists flight_date date,           -- local departure date, used to re-check the flight
  add column if not exists status text,
  add column if not exists last_checked_at timestamptz;

-- Members see each other's verification level, so it is copied onto the membership row.
alter table public.pool_members
  add column if not exists verification text not null default 'self_reported';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'pool_members_verification_check') then
    alter table public.pool_members
      add constraint pool_members_verification_check check (verification in ('self_reported', 'boarding_pass'));
  end if;
end $$;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'legs_verification_check') then
    alter table public.legs
      add constraint legs_verification_check check (verification in ('self_reported', 'boarding_pass'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'legs_data_source_check') then
    alter table public.legs
      add constraint legs_data_source_check check (data_source in ('api', 'manual'));
  end if;
end $$;

-- A journey is "boarding_pass" verified only when every leg was.
alter table public.journeys
  add column if not exists verification text not null default 'self_reported';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'journeys_verification_check') then
    alter table public.journeys
      add constraint journeys_verification_check check (verification in ('self_reported', 'boarding_pass'));
  end if;
end $$;

create index if not exists legs_journey_idx on public.legs (journey_id);

-- ---------- Blocks and reports ----------
create table if not exists public.blocks (
  blocker_id uuid not null references auth.users(id) on delete cascade,
  blocked_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create table if not exists public.reports (
  id bigint generated always as identity primary key,
  reporter_id uuid not null references auth.users(id) on delete cascade,
  reported_id uuid not null references auth.users(id) on delete cascade,
  pool_id uuid references public.pools(id) on delete set null,
  message_id bigint references public.messages(id) on delete set null,
  reason text not null check (reason in ('harassment', 'spam', 'unsafe', 'fake_profile', 'other')),
  details text check (details is null or char_length(details) <= 1000),
  created_at timestamptz not null default now(),
  check (reporter_id <> reported_id)
);

alter table public.blocks enable row level security;
alter table public.reports enable row level security;

drop policy if exists "blocks_select_own" on public.blocks;
create policy "blocks_select_own" on public.blocks
  for select using (blocker_id = auth.uid());

drop policy if exists "blocks_insert_own" on public.blocks;
create policy "blocks_insert_own" on public.blocks
  for insert with check (blocker_id = auth.uid());

drop policy if exists "blocks_delete_own" on public.blocks;
create policy "blocks_delete_own" on public.blocks
  for delete using (blocker_id = auth.uid());

-- Reports are write-only for users. Review them in the Supabase dashboard (service role).
drop policy if exists "reports_insert_own" on public.reports;
create policy "reports_insert_own" on public.reports
  for insert with check (
    reporter_id = auth.uid()
    and (pool_id is null or public.is_pool_member(pool_id))
  );

-- ---------- Helper: is there a block between these two users, in either direction? ----------
create or replace function public.is_blocked_pair(a uuid, b uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.blocks
    where (blocker_id = a and blocked_id = b)
       or (blocker_id = b and blocked_id = a)
  );
$$;

-- ---------- Blocked users disappear for each other: profiles and messages ----------
drop policy if exists "profiles_select_self_or_pool_mates" on public.profiles;
create policy "profiles_select_self_or_pool_mates" on public.profiles
  for select using (
    id = auth.uid()
    or (
      not public.is_blocked_pair(auth.uid(), id)
      and exists (
        select 1
        from public.pool_members me
        join public.pool_members them on them.pool_id = me.pool_id
        where me.user_id = auth.uid() and them.user_id = profiles.id
      )
    )
  );

drop policy if exists "messages_select_member" on public.messages;
create policy "messages_select_member" on public.messages
  for select using (
    public.is_pool_member(pool_id)
    and (user_id = auth.uid() or not public.is_blocked_pair(auth.uid(), user_id))
  );
