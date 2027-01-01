-- Daily Log database.
-- Run this once in Supabase: Dashboard → SQL Editor → New query → paste → Run.
--
-- Every table has a user_id column and row-level security, so each signed-in
-- person can only ever read and change their own rows. That is what keeps the
-- data private even though the publishable key is visible in the website.

-- The things you track ------------------------------------------------------

create table public.symptoms (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  rating text not null default 'scale' check (rating in ('scale', 'yesno')),  -- 1–10, or just "it happened"
  locations text[] not null default '{}',                                       -- e.g. Temples, Forehead
  show_on_today boolean not null default false,                                 -- one-tap button + month grid column
  ask_in_checkin boolean not null default false,                                -- "Any bloating today?" in the evening
  position int not null default 0,
  archived boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,                                                           -- a column in the month grid
  position int not null default 0,
  archived boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.meal_tags (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,                                                           -- Dairy, Gluten, or one you made
  position int not null default 0,
  archived boolean not null default false,                                      -- hidden from the meal panel
  created_at timestamptz not null default now(),
  unique (user_id, name)
);

-- What happened ---------------------------------------------------------------

-- One row per thing logged during the day: a symptom, a meal, a coffee…
create table public.entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null check (kind in ('symptom', 'meal', 'coffee', 'water', 'drink', 'stress', 'exercise', 'meds')),
  at timestamptz not null default now(),
  day date not null,                                                            -- the local calendar day, set by the app
  symptom_id uuid references public.symptoms on delete set null,
  severity int check (severity between 1 and 10),
  details jsonb not null default '{}',                                          -- meal name, tags, location, note…
  created_at timestamptz not null default now()
);

create index entries_user_day on public.entries (user_id, day);

-- One activity is one entry, also when two devices look at Strava at the same time.
create unique index entries_strava on public.entries (user_id, (details -> 'strava' ->> 'id')) where details -> 'strava' ->> 'id' is not null;

-- One row per day: the evening check-in and the "memorable moment" note.
create table public.days (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  day date not null,
  note text,
  sleep_hours numeric(4, 2),                                                    -- the night before this day
  sleep_quality text check (sleep_quality in ('poor', 'ok', 'good')),
  water_glasses int check (water_glasses >= 0),
  stress text check (stress in ('low', 'medium', 'high')),
  screen_time text check (screen_time in ('under4', '4to8', 'over8')),
  exercise text check (exercise in ('none', 'walk', 'workout')),
  weight_kg numeric(4, 1) check (weight_kg between 20 and 400),                 -- only used by Training
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);

-- An × in the month grid: this habit was done on this day.
create table public.habit_marks (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  habit_id uuid not null references public.habits on delete cascade,
  day date not null,
  primary key (habit_id, day)
);

create index habit_marks_user_day on public.habit_marks (user_id, day);

-- The optional Training part (off until someone turns it on in Setup) ----------

-- One row per person who has ever turned it on.
create table public.training (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  enabled boolean not null default false,
  start_day date not null,                                                      -- the first day; weeks still run Monday to Sunday
  weeks int not null default 12 check (weeks between 1 and 12),                 -- how long the plan is
  paused_weeks date[] not null default '{}',                                    -- Mondays of weeks off: the plan moves along
  midweek text not null default 'lift' check (midweek in ('lift', 'ride')),     -- weights, or a ride instead
  created_at timestamptz not null default now(),
  days_history jsonb not null default '[]' check (jsonb_typeof(days_history) = 'array'),  -- [{ "from": Monday, "days": 2-5 }]: a change leaves past weeks alone
  strava_ignored text[] not null default '{}',                                  -- activities you deleted here, so they don't come back
  swaps jsonb not null default '{}' check (jsonb_typeof(swaps) = 'object'),     -- { "2027-01-02": "row" }: what you picked instead for a day
  rower boolean not null default false,                                         -- only used while gear is null
  gear text[] check (gear <@ array['bike', 'road', 'rower', 'shoes', 'dumbbells', 'band', 'box'])  -- what you can train with; null until you answer
);

-- The Sunday check-in, one per week.
create table public.training_checkins (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  week date not null,                                                           -- that week's Monday
  energy int check (energy between 1 and 5),
  pain int check (pain between 0 and 10),
  blocker text,                                                                 -- what got in the way
  next text not null default 'same' check (next in ('easier', 'same', 'harder')),
  primary key (user_id, week)
);

-- Your Strava connection. The tokens are only for the "strava" Edge Function: signed-in people can
-- see that they are connected (the columns granted below), never the tokens, not even their own.
create table public.strava_accounts (
  user_id uuid primary key references auth.users on delete cascade,
  athlete_name text,
  scope text not null,
  access_token text not null,
  refresh_token text not null,
  expires_at timestamptz not null,
  connected_at timestamptz not null default now()
);

alter table public.strava_accounts enable row level security;

create policy "Own Strava connection" on public.strava_accounts for select to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.strava_accounts from anon, authenticated;
grant select (user_id, athlete_name, scope, connected_at) on public.strava_accounts to authenticated;
grant select, insert, update, delete on public.strava_accounts to service_role;

-- Privacy: you only see your own rows -----------------------------------------

alter table public.symptoms enable row level security;
alter table public.habits enable row level security;
alter table public.meal_tags enable row level security;
alter table public.entries enable row level security;
alter table public.days enable row level security;
alter table public.habit_marks enable row level security;
alter table public.training enable row level security;
alter table public.training_checkins enable row level security;

create policy "Own symptoms" on public.symptoms for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "Own habits" on public.habits for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "Own meal tags" on public.meal_tags for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "Own entries" on public.entries for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "Own days" on public.days for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "Own habit marks" on public.habit_marks for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.habits h where h.id = habit_id and h.user_id = (select auth.uid()))
  );

create policy "Own training" on public.training for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "Own training check-ins" on public.training_checkins for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select, insert, update, delete on public.symptoms, public.habits, public.meal_tags, public.entries, public.days, public.habit_marks, public.training, public.training_checkins to authenticated;
