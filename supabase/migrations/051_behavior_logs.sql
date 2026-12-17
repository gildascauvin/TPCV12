-- Comportements notés sur le moment (15/12/2026, POC « Récupération × trajectoire » écran 3) : un tap sur la pilule
-- « Noter un comportement » garde le comportement ET son heure. for_date = le point forme qu'il nourrit (aujourd'hui
-- si le point forme du jour n'est pas encore fait, sinon demain) : ce point forme le pré-coche, et le pronostic du
-- lendemain le compte dès maintenant. RLS = propriétaire uniquement.
create table if not exists public.behavior_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  key text not null,
  logged_at timestamptz not null default now(),
  for_date date not null,
  created_at timestamptz not null default now()
);
create index if not exists behavior_logs_user_for_date_idx on public.behavior_logs(user_id, for_date);
alter table public.behavior_logs enable row level security;
create policy "behavior_logs: proprietaire lecture" on public.behavior_logs for select using ((select auth.uid()) = user_id);
create policy "behavior_logs: proprietaire ajout" on public.behavior_logs for insert with check ((select auth.uid()) = user_id);
create policy "behavior_logs: proprietaire modif" on public.behavior_logs for update using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "behavior_logs: proprietaire suppression" on public.behavior_logs for delete using ((select auth.uid()) = user_id);
