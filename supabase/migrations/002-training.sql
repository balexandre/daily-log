-- The optional Training part. Run once in Supabase's SQL Editor, before the site that needs it goes live.
-- Nobody sees Training until they turn it on in Setup.

-- One row per person who has ever turned it on.
create table public.training (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  enabled boolean not null default false,
  start_day date not null,                                                      -- the first day; weeks still run Monday to Sunday
  weeks int not null default 12 check (weeks between 1 and 12),                 -- how long the plan is
  paused_weeks date[] not null default '{}',                                    -- Mondays of weeks off: the plan moves along
  midweek text not null default 'lift' check (midweek in ('lift', 'ride')),     -- what Wednesday is: weights or an easy ride
  created_at timestamptz not null default now()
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

alter table public.days add column weight_kg numeric(4, 1) check (weight_kg between 20 and 400);

alter table public.training enable row level security;
alter table public.training_checkins enable row level security;

create policy "Own training" on public.training for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "Own training check-ins" on public.training_checkins for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select, insert, update, delete on public.training, public.training_checkins to authenticated;
