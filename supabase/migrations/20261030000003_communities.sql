-- Сообщества (специальности, клубы, SMM-отдел): посты мероприятий от имени сообщества.
create table if not exists public.communities (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 80),
  description text check (description is null or char_length(description) <= 500),
  emoji text not null default '🎓',
  color text not null default '#C8323B' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.community_editors (
  community_id uuid not null references public.communities(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  primary key (community_id, user_id)
);

create table if not exists public.community_follows (
  community_id uuid not null references public.communities(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  primary key (community_id, user_id)
);

alter table public.events add column if not exists community_id uuid references public.communities(id) on delete cascade;
create index if not exists events_community_idx on public.events (community_id);

-- Может ли текущий пользователь публиковать от имени сообщества
create or replace function public.can_post_in(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.my_role() = 'admin'
    or exists (select 1 from public.communities c where c.id = cid and c.created_by = auth.uid())
    or exists (select 1 from public.community_editors e where e.community_id = cid and e.user_id = auth.uid());
$$;

-- Может ли управлять сообществом (редакторы, удаление): админ или создатель
create or replace function public.can_manage_community(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.my_role() = 'admin'
    or exists (select 1 from public.communities c where c.id = cid and c.created_by = auth.uid());
$$;

alter table public.communities enable row level security;
alter table public.community_editors enable row level security;
alter table public.community_follows enable row level security;

drop policy if exists communities_read on public.communities;
create policy communities_read on public.communities for select to authenticated using (true);
drop policy if exists communities_insert on public.communities;
create policy communities_insert on public.communities for insert to authenticated
  with check (created_by = auth.uid() and public.my_role() in ('admin','teacher'));
drop policy if exists communities_update on public.communities;
create policy communities_update on public.communities for update to authenticated
  using (public.can_manage_community(id)) with check (public.can_manage_community(id));
drop policy if exists communities_delete on public.communities;
create policy communities_delete on public.communities for delete to authenticated
  using (public.can_manage_community(id));

drop policy if exists community_editors_read on public.community_editors;
create policy community_editors_read on public.community_editors for select to authenticated using (true);
drop policy if exists community_editors_insert on public.community_editors;
create policy community_editors_insert on public.community_editors for insert to authenticated
  with check (public.can_manage_community(community_id));
drop policy if exists community_editors_delete on public.community_editors;
create policy community_editors_delete on public.community_editors for delete to authenticated
  using (public.can_manage_community(community_id));

drop policy if exists community_follows_read on public.community_follows;
create policy community_follows_read on public.community_follows for select to authenticated using (true);
drop policy if exists community_follows_insert on public.community_follows;
create policy community_follows_insert on public.community_follows for insert to authenticated with check (user_id = auth.uid());
drop policy if exists community_follows_delete on public.community_follows;
create policy community_follows_delete on public.community_follows for delete to authenticated using (user_id = auth.uid());

-- Публиковать: преподаватель/админ лично, либо редактор сообщества от его имени
drop policy if exists events_insert on public.events;
create policy events_insert on public.events for insert to authenticated
  with check (
    created_by = auth.uid()
    and (
      (community_id is null and public.my_role() in ('admin','teacher'))
      or (community_id is not null and public.can_post_in(community_id))
    )
  );

grant select, insert, update, delete on public.communities, public.community_editors, public.community_follows to authenticated;
grant execute on function public.can_post_in(uuid), public.can_manage_community(uuid) to authenticated;
