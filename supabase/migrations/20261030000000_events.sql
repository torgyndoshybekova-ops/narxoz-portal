-- Мероприятия: лента, «лайки» и «иду». Делиться можно в чат (токен [[event:uuid]] в сообщении).
create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 3 and 120),
  description text check (description is null or char_length(description) <= 2000),
  location text check (location is null or char_length(location) <= 120),
  starts_at timestamptz not null,
  emoji text not null default '🎉',
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.event_likes (
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

create table if not exists public.event_going (
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

create index if not exists events_starts_idx on public.events (starts_at);

alter table public.events enable row level security;
alter table public.event_likes enable row level security;
alter table public.event_going enable row level security;

drop policy if exists events_read on public.events;
create policy events_read on public.events for select to authenticated using (true);
drop policy if exists events_insert on public.events;
create policy events_insert on public.events for insert to authenticated
  with check (created_by = auth.uid() and public.my_role() in ('admin','teacher'));
drop policy if exists events_delete on public.events;
create policy events_delete on public.events for delete to authenticated
  using (created_by = auth.uid() or public.my_role() = 'admin');

drop policy if exists event_likes_read on public.event_likes;
create policy event_likes_read on public.event_likes for select to authenticated using (true);
drop policy if exists event_likes_insert on public.event_likes;
create policy event_likes_insert on public.event_likes for insert to authenticated with check (user_id = auth.uid());
drop policy if exists event_likes_delete on public.event_likes;
create policy event_likes_delete on public.event_likes for delete to authenticated using (user_id = auth.uid());

drop policy if exists event_going_read on public.event_going;
create policy event_going_read on public.event_going for select to authenticated using (true);
drop policy if exists event_going_insert on public.event_going;
create policy event_going_insert on public.event_going for insert to authenticated with check (user_id = auth.uid());
drop policy if exists event_going_delete on public.event_going;
create policy event_going_delete on public.event_going for delete to authenticated using (user_id = auth.uid());

grant select, insert, delete on public.events, public.event_likes, public.event_going to authenticated;
