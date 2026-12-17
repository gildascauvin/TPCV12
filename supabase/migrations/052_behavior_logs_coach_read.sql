-- Le coach lit les comportements notés par ses sportifs (15/12/2026, parité coach du pronostic), comme wellness_daily.
create policy "behavior_logs: coach lecture" on public.behavior_logs for select using (
  (select auth.uid()) in (select ca.coach_id from public.coach_athletes ca where ca.user_id = behavior_logs.user_id and ca.user_id is not null)
);
