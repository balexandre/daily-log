-- Training: choose how many days a week, and connect Strava. Run once in Supabase's SQL Editor,
-- before the site that needs it goes live.

alter table public.training
  add column days_history jsonb not null default '[]' check (jsonb_typeof(days_history) = 'array'),  -- [{ "from": Monday, "days": 2-5 }]: a change leaves past weeks alone
  add column strava_ignored text[] not null default '{}';                                            -- activities you deleted here, so they don't come back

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

-- One activity is one entry, also when two devices look at Strava at the same time.
create unique index entries_strava on public.entries (user_id, (details -> 'strava' ->> 'id')) where details -> 'strava' ->> 'id' is not null;
