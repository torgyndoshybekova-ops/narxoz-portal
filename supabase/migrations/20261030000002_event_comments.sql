-- Комментарии под мероприятиями (как в соцсети).
create table if not exists public.event_comments (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  content text not null check (char_length(content) between 1 and 500),
  created_at timestamptz not null default now()
);
create index if not exists event_comments_event_idx on public.event_comments (event_id, created_at);

alter table public.event_comments enable row level security;

drop policy if exists event_comments_read on public.event_comments;
create policy event_comments_read on public.event_comments for select to authenticated using (true);
drop policy if exists event_comments_insert on public.event_comments;
create policy event_comments_insert on public.event_comments for insert to authenticated with check (user_id = auth.uid());
drop policy if exists event_comments_delete on public.event_comments;
create policy event_comments_delete on public.event_comments for delete to authenticated
  using (user_id = auth.uid() or public.my_role() = 'admin');

grant select, insert, delete on public.event_comments to authenticated;
