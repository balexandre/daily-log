-- Training: the plan is a suggestion. Run once in Supabase's SQL Editor, before the site that needs it goes live.

alter table public.training
  add column swaps jsonb not null default '{}' check (jsonb_typeof(swaps) = 'object'),  -- { "2027-01-02": "row" }: what you picked instead for a day
  add column rower boolean not null default false;                                      -- a rowing machine at home: some rides become rowing
