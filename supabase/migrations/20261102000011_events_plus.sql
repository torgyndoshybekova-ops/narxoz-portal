-- Мероприятия: типы, лимит мест и лист ожидания, оценки после мероприятия,
-- идеи студентов с голосованием, рейтинг групп, достижения.

-- ---------- тип и лимит мест ----------
alter table public.events add column if not exists kind text not null default 'other';
alter table public.events drop constraint if exists events_kind_check;
alter table public.events add constraint events_kind_check
  check (kind in ('sport', 'culture', 'science', 'workshop', 'volunteer', 'debate', 'cinema', 'career', 'other'));
alter table public.events add column if not exists capacity int;
alter table public.events drop constraint if exists events_capacity_check;
alter table public.events add constraint events_capacity_check check (capacity is null or capacity between 1 and 5000);

-- ---------- лист ожидания ----------
alter table public.event_going add column if not exists waitlist boolean not null default false;
create index if not exists event_going_wait_idx on public.event_going (event_id, waitlist, created_at);

-- при записи: если мест нет — в очередь (значение из запроса не учитывается)
create or replace function public.event_going_capacity()
returns trigger language plpgsql security definer set search_path = public as $$
declare cap int; taken int;
begin
  -- блокируем строку мероприятия: две записи одновременно не займут одно место
  select capacity into cap from events where id = new.event_id for update;
  if cap is null then new.waitlist := false; return new; end if;
  select count(*) into taken from event_going where event_id = new.event_id and not waitlist;
  new.waitlist := taken >= cap;
  return new;
end $$;
drop trigger if exists event_going_capacity_trg on public.event_going;
create trigger event_going_capacity_trg before insert on public.event_going
  for each row execute function public.event_going_capacity();

-- освободилось место (или лимит увеличили) — первые из очереди становятся участниками
create or replace function public.event_promote_waitlist(p_event uuid)
returns void language plpgsql security definer set search_path = public as $$
declare cap int; ttl text; taken int; nxt uuid;
begin
  select capacity, title into cap, ttl from events where id = p_event for update;
  loop
    select count(*) into taken from event_going where event_id = p_event and not waitlist;
    exit when cap is not null and taken >= cap;
    select user_id into nxt from event_going where event_id = p_event and waitlist order by created_at limit 1;
    exit when nxt is null;
    update event_going set waitlist = false where event_id = p_event and user_id = nxt;
    perform notify_user(nxt, 'Место освободилось', 'Вы в списке участников: ' || ttl, '/events#event-' || p_event);
  end loop;
end $$;

create or replace function public.event_going_after_delete()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not old.waitlist then perform public.event_promote_waitlist(old.event_id); end if;
  return old;
end $$;
drop trigger if exists event_going_promote_trg on public.event_going;
create trigger event_going_promote_trg after delete on public.event_going
  for each row execute function public.event_going_after_delete();

create or replace function public.events_capacity_changed()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.capacity is distinct from old.capacity then perform public.event_promote_waitlist(new.id); end if;
  return new;
end $$;
drop trigger if exists events_capacity_trg on public.events;
create trigger events_capacity_trg after update of capacity on public.events
  for each row execute function public.events_capacity_changed();

-- ---------- оценки после мероприятия ----------
create table if not exists public.event_ratings (
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  stars int not null check (stars between 1 and 5),
  comment text check (comment is null or char_length(comment) <= 500),
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);
alter table public.event_ratings enable row level security;

-- оценить можно после начала и только если был записан или отметился
create or replace function public.can_rate_event(p_event uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from events e where e.id = p_event and e.starts_at <= now())
     and (exists (select 1 from event_going where event_id = p_event and user_id = auth.uid() and not waitlist)
          or exists (select 1 from event_checkins where event_id = p_event and user_id = auth.uid()))
$$;
-- кто видит отзывы целиком: автор мероприятия и воспитательная работа / руководство
create or replace function public.can_manage_event_stats(p_event uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.my_role() in ('admin', 'educator', 'director', 'deputy')
      or exists (select 1 from events where id = p_event and created_by = auth.uid())
$$;

drop policy if exists event_ratings_select on public.event_ratings;
create policy event_ratings_select on public.event_ratings for select to authenticated
  using (user_id = auth.uid() or public.can_manage_event_stats(event_id));
drop policy if exists event_ratings_insert on public.event_ratings;
create policy event_ratings_insert on public.event_ratings for insert to authenticated
  with check (user_id = auth.uid() and public.can_rate_event(event_id));
drop policy if exists event_ratings_update on public.event_ratings;
create policy event_ratings_update on public.event_ratings for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public.can_rate_event(event_id));
drop policy if exists event_ratings_delete on public.event_ratings;
create policy event_ratings_delete on public.event_ratings for delete to authenticated using (user_id = auth.uid());
grant select, insert, update, delete on public.event_ratings to authenticated;

-- ---------- сводка по мероприятиям (числа без личных данных — видна всем) ----------
create or replace function public.event_stats(p_ids uuid[])
returns table (event_id uuid, going int, waitlist int, checkins int, rating numeric, ratings int)
language sql stable security definer set search_path = public as $$
  select e.id,
    (select count(*) from event_going g where g.event_id = e.id and not g.waitlist)::int,
    (select count(*) from event_going g where g.event_id = e.id and g.waitlist)::int,
    (select count(*) from event_checkins c where c.event_id = e.id)::int,
    (select round(avg(stars)::numeric, 1) from event_ratings r where r.event_id = e.id),
    (select count(*) from event_ratings r where r.event_id = e.id)::int
  from events e where e.id = any(p_ids[1:200])
$$;

-- ---------- идеи мероприятий от студентов ----------
create table if not exists public.event_ideas (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 3 and 120),
  description text check (description is null or char_length(description) <= 1000),
  kind text not null default 'other' check (kind in ('sport', 'culture', 'science', 'workshop', 'volunteer', 'debate', 'cinema', 'career', 'other')),
  status text not null default 'new' check (status in ('new', 'approved', 'rejected', 'done')),
  reply text check (reply is null or char_length(reply) <= 500),
  created_at timestamptz not null default now()
);
create table if not exists public.event_idea_votes (
  idea_id uuid not null references public.event_ideas(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (idea_id, user_id)
);
alter table public.event_ideas enable row level security;
alter table public.event_idea_votes enable row level security;

create or replace function public.can_moderate_ideas()
returns boolean language sql stable security definer set search_path = public as $$
  select public.my_role() in ('admin', 'educator')
$$;

drop policy if exists event_ideas_select on public.event_ideas;
create policy event_ideas_select on public.event_ideas for select to authenticated using (true);
drop policy if exists event_ideas_insert on public.event_ideas;
create policy event_ideas_insert on public.event_ideas for insert to authenticated
  with check (author_id = auth.uid() and status = 'new' and reply is null);
drop policy if exists event_ideas_update on public.event_ideas;
create policy event_ideas_update on public.event_ideas for update to authenticated
  using (author_id = auth.uid() or public.can_moderate_ideas())
  with check (author_id = auth.uid() or public.can_moderate_ideas());
drop policy if exists event_ideas_delete on public.event_ideas;
create policy event_ideas_delete on public.event_ideas for delete to authenticated
  using ((author_id = auth.uid() and status = 'new') or public.can_moderate_ideas());
grant select, insert, update, delete on public.event_ideas to authenticated;

drop policy if exists event_idea_votes_select on public.event_idea_votes;
create policy event_idea_votes_select on public.event_idea_votes for select to authenticated using (true);
drop policy if exists event_idea_votes_insert on public.event_idea_votes;
create policy event_idea_votes_insert on public.event_idea_votes for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from event_ideas i where i.id = idea_id and i.status in ('new', 'approved')));
drop policy if exists event_idea_votes_delete on public.event_idea_votes;
create policy event_idea_votes_delete on public.event_idea_votes for delete to authenticated using (user_id = auth.uid());
grant select, insert, delete on public.event_idea_votes to authenticated;

-- автор правит только свою новую идею; статус и ответ ставит модератор
create or replace function public.event_ideas_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.author_id <> old.author_id then
    raise exception 'Нельзя менять автора идеи' using errcode = '42501';
  end if;
  if not public.can_moderate_ideas() then
    if new.status <> old.status or new.reply is distinct from old.reply then
      raise exception 'Статус идеи меняет воспитательная работа' using errcode = '42501';
    end if;
    if old.status <> 'new' then
      raise exception 'Идею уже рассмотрели — изменить нельзя' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists event_ideas_guard_trg on public.event_ideas;
create trigger event_ideas_guard_trg before update on public.event_ideas
  for each row execute function public.event_ideas_guard();

create or replace function public.notify_event_idea()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status and new.status in ('approved', 'rejected', 'done') then
    perform notify_user(new.author_id, 'Ваша идея мероприятия',
      case new.status when 'approved' then 'Одобрена: ' when 'rejected' then 'Отклонена: ' else 'Проведена: ' end || new.title,
      '/events?tab=ideas');
  end if;
  return new;
end $$;
drop trigger if exists event_ideas_notify on public.event_ideas;
create trigger event_ideas_notify after update of status on public.event_ideas
  for each row execute function public.notify_event_idea();

drop trigger if exists event_ideas_rate_limit on public.event_ideas;
create trigger event_ideas_rate_limit before insert on public.event_ideas
  for each row execute function public.enforce_rate_limit('author_id', '3600', '5', 'Слишком много идей за час. Подождите немного.');
drop trigger if exists event_idea_votes_rate_limit on public.event_idea_votes;
create trigger event_idea_votes_rate_limit before insert on public.event_idea_votes
  for each row execute function public.enforce_rate_limit('user_id', '60', '30', 'Слишком часто. Подождите немного.');

-- ---------- рейтинг групп (только суммы по группам — доступен всем) ----------
create or replace function public.group_leaderboard(p_days int default 30)
returns table (group_id uuid, name text, points int, events int, active int, students int)
language sql stable security definer set search_path = public as $$
  with d as (select now() - make_interval(days => greatest(7, least(coalesce(p_days, 30), 365))) as d0),
  ck as (
    select p.group_id, c.user_id, c.event_id, e.points
    from event_checkins c join events e on e.id = c.event_id join profiles p on p.id = c.user_id, d
    where e.starts_at > d.d0 and p.role = 'student' and p.group_id is not null
  )
  select g.id, g.name,
    coalesce((select sum(points) from ck where ck.group_id = g.id), 0)::int,
    coalesce((select count(*) from ck where ck.group_id = g.id), 0)::int,
    coalesce((select count(distinct user_id) from ck where ck.group_id = g.id), 0)::int,
    (select count(*) from profiles s where s.group_id = g.id and s.role = 'student')::int
  from groups g
  order by 3 desc, 4 desc, g.name
$$;

-- ---------- достижения (счётчики для значков) ----------
create or replace function public.user_achievements(p_user uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'events', (select count(*) from event_checkins where user_id = p_user),
    'points', (select coalesce(sum(e.points), 0) from event_checkins c join events e on e.id = c.event_id where c.user_id = p_user),
    'kinds', coalesce((select jsonb_object_agg(kind, n) from (
               select e.kind, count(*) as n from event_checkins c join events e on e.id = c.event_id
               where c.user_id = p_user group by e.kind) k), '{}'::jsonb),
    'ratings', (select count(*) from event_ratings where user_id = p_user),
    'ideas', (select count(*) from event_ideas where author_id = p_user),
    'ideas_ok', (select count(*) from event_ideas where author_id = p_user and status in ('approved', 'done'))
  )
$$;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
revoke execute on function public.auth_attempt_state(text, text, text) from authenticated;
revoke execute on function public.auth_attempt_log(text, text, text, boolean) from authenticated;
revoke execute on function public.auth_attempt_begin(text, text) from authenticated;
revoke execute on function public.auth_attempt_finish(bigint, boolean) from authenticated;
revoke execute on function public.notify_user(uuid, text, text, text) from authenticated;
revoke execute on function public.notify_student_and_parents(uuid, text, text, text) from authenticated;
-- служебные: вызываются только триггерами
revoke execute on function public.event_promote_waitlist(uuid) from authenticated;

notify pgrst, 'reload schema';
