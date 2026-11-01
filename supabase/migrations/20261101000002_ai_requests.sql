-- ИИ-учитель: учёт запросов к нейросети и ограничение частоты (ключ API хранится только на сервере).
create table if not exists public.ai_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('chat', 'review')),
  created_at timestamptz not null default now()
);
alter table public.ai_requests enable row level security;
create index if not exists ai_requests_user_time_idx on public.ai_requests (user_id, created_at desc);

drop policy if exists ai_requests_insert on public.ai_requests;
create policy ai_requests_insert on public.ai_requests for insert to authenticated
  with check (user_id = auth.uid());
drop policy if exists ai_requests_select on public.ai_requests;
create policy ai_requests_select on public.ai_requests for select to authenticated
  using (user_id = auth.uid() or public.my_role() = 'admin');

drop trigger if exists ai_requests_rate_limit on public.ai_requests;
create trigger ai_requests_rate_limit before insert on public.ai_requests
  for each row execute function public.enforce_rate_limit('user_id', '3600', '40', 'Слишком много запросов к ИИ. Попробуйте через час.');

notify pgrst, 'reload schema';
