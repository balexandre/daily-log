-- Training: what you can train with. Run once in Supabase's SQL Editor, before the site that needs it goes live.
-- Empty (null) until you answer; the plan then goes by the older `rower` answer.

alter table public.training
  add column gear text[] check (gear <@ array['bike', 'road', 'rower', 'shoes', 'dumbbells', 'band', 'box']);
