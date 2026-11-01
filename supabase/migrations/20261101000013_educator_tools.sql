-- Инструменты воспитательной работы:
--   1) отметка на мероприятиях по QR-коду, баллы активности и рейтинг;
--   2) индивидуальная работа со студентами (карточки сопровождения);
--   3) кураторские часы: план тем и отчёты кураторов.
-- Куратор группы — groups.homeroom_teacher_id.

-- ================= общие помощники =================

-- куратор ли текущий пользователь группы этого студента
create or replace function public.is_curator_of(p_student uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profiles s join groups g on g.id = s.group_id
    where s.id = p_student and g.homeroom_teacher_id = auth.uid()
  )
$$;

-- ================= 1. Активность: отметка и баллы =================

alter table public.events add column if not exists points int not null default 0;
alter table public.events drop constraint if exists events_points_range;
alter table public.events add constraint events_points_range check (points between 0 and 20);

-- коды отметки лежат отдельно: события читают все, а код должен видеть только организатор
create table if not exists public.event_checkin_keys (
  event_id uuid primary key references public.events(id) on delete cascade,
  code text not null,
  open_until timestamptz not null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.event_checkin_keys enable row level security;

create table if not exists public.event_checkins (
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  method text not null default 'qr' check (method in ('qr', 'manual')),
  marked_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);
alter table public.event_checkins enable row level security;
create index if not exists event_checkins_user_idx on public.event_checkins (user_id);

-- кто управляет отметкой мероприятия: организатор, воспитательная работа, админ
create or replace function public.can_manage_event(p_event uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.my_role() in ('admin', 'educator')
      or (public.my_role() = 'teacher' and exists (select 1 from events e where e.id = p_event and e.created_by = auth.uid()))
$$;

-- баллы за участие ставит только персонал (иначе редактор сообщества мог бы «накрутить» баллы)
create or replace function public.events_points_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.points is distinct from (case when tg_op = 'UPDATE' then old.points else 0 end)
     and auth.uid() is not null
     and coalesce(public.my_role(), '') not in ('admin', 'educator', 'teacher') then
    raise exception 'Баллы за участие может ставить только преподаватель или воспитательная работа' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists events_points_guard_trg on public.events;
create trigger events_points_guard_trg before insert or update of points on public.events
  for each row execute function public.events_points_guard();

drop policy if exists checkin_keys_manage on public.event_checkin_keys;
create policy checkin_keys_manage on public.event_checkin_keys for select to authenticated
  using (public.can_manage_event(event_id));
-- запись ключей — только через open_event_checkin()

drop policy if exists checkins_select on public.event_checkins;
create policy checkins_select on public.event_checkins for select to authenticated
  using (
    user_id = auth.uid()
    or public.my_role() in ('admin', 'educator', 'director', 'deputy')
    or public.can_manage_event(event_id)
    or public.is_curator_of(user_id)
  );
drop policy if exists checkins_manual_insert on public.event_checkins;
create policy checkins_manual_insert on public.event_checkins for insert to authenticated
  with check (
    method = 'manual' and marked_by = auth.uid() and public.can_manage_event(event_id)
    and exists (select 1 from profiles p where p.id = user_id and p.role = 'student')
  );
drop policy if exists checkins_delete on public.event_checkins;
create policy checkins_delete on public.event_checkins for delete to authenticated
  using (public.can_manage_event(event_id));

-- открыть отметку на N минут: возвращает новый код
create or replace function public.open_event_checkin(p_event uuid, p_minutes int default 30)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_code text := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  v_until timestamptz := now() + make_interval(mins => greatest(5, least(coalesce(p_minutes, 30), 240)));
begin
  if not public.can_manage_event(p_event) then
    raise exception 'Нет доступа к отметке этого мероприятия' using errcode = '42501';
  end if;
  insert into event_checkin_keys (event_id, code, open_until, created_by)
  values (p_event, v_code, v_until, auth.uid())
  on conflict (event_id) do update set code = excluded.code, open_until = excluded.open_until, created_by = excluded.created_by, created_at = now();
  return jsonb_build_object('code', v_code, 'open_until', v_until);
end $$;

create or replace function public.close_event_checkin(p_event uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.can_manage_event(p_event) then
    raise exception 'Нет доступа к отметке этого мероприятия' using errcode = '42501';
  end if;
  update event_checkin_keys set open_until = now() where event_id = p_event;
end $$;

create table if not exists public.event_checkin_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  created_at timestamptz not null default now()
);
alter table public.event_checkin_attempts enable row level security;
-- политик нет: пишет только функция event_checkin
create index if not exists event_checkin_attempts_idx on public.event_checkin_attempts (user_id, created_at desc);

-- студент отмечается по коду (из QR или вручную)
create or replace function public.event_checkin(p_event uuid, p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  k record;
  ev record;
  n int;
begin
  if public.my_role() is distinct from 'student' then
    raise exception 'Отметиться на мероприятии может только студент' using errcode = '42501';
  end if;
  -- защита от подбора кода: не больше 20 попыток в 10 минут
  select count(*) into n from event_checkin_attempts where user_id = auth.uid() and created_at > now() - interval '10 minutes';
  if n >= 20 then
    raise exception 'Слишком много попыток. Подождите несколько минут.' using errcode = 'P0001';
  end if;
  insert into event_checkin_attempts (user_id) values (auth.uid());

  select title, points into ev from events where id = p_event;
  if not found then
    raise exception 'Мероприятие не найдено' using errcode = 'P0001';
  end if;
  select * into k from event_checkin_keys where event_id = p_event;
  if k is null or k.code <> upper(trim(coalesce(p_code, ''))) then
    raise exception 'Неверный код отметки' using errcode = 'P0001';
  end if;
  if k.open_until < now() then
    raise exception 'Отметка на это мероприятие уже закрыта' using errcode = 'P0001';
  end if;
  insert into event_checkins (event_id, user_id, method) values (p_event, auth.uid(), 'qr')
  on conflict (event_id, user_id) do nothing;
  get diagnostics n = row_count;
  return jsonb_build_object('title', ev.title, 'points', ev.points, 'already', n = 0);
end $$;


-- рейтинг активности за период
create or replace function public.activity_rating(p_days int default 30)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  d0 timestamptz;
  res jsonb;
begin
  if public.my_role() not in ('educator', 'admin', 'director', 'deputy') then
    raise exception 'Нет доступа к рейтингу активности' using errcode = '42501';
  end if;
  d0 := now() - make_interval(days => greatest(7, least(coalesce(p_days, 30), 365)));
  with
  ev as (select id, title, starts_at, points from events where starts_at > d0 and starts_at <= now() + interval '1 day'),
  ck as (select c.event_id, c.user_id, e.points from event_checkins c join ev e on e.id = c.event_id),
  st as (select p.id, p.full_name, p.group_id, g.name as grp from profiles p left join groups g on g.id = p.group_id where p.role = 'student'),
  per as (
    select st.id, st.full_name, st.grp, st.group_id,
      coalesce(sum(ck.points), 0) as points, count(ck.event_id) as events
    from st left join ck on ck.user_id = st.id
    group by st.id, st.full_name, st.grp, st.group_id
  )
  select jsonb_build_object(
    'days', extract(day from now() - d0)::int,
    'totals', jsonb_build_object(
      'events', (select count(*) from ev),
      'checkins', (select count(*) from ck),
      'active', (select count(*) from per where events > 0),
      'students', (select count(*) from st)
    ),
    'students', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', full_name, 'group', grp, 'points', points, 'events', events) order by points desc, events desc, full_name)
                          from (select * from per where events > 0 order by points desc, events desc limit 50) x), '[]'::jsonb),
    'groups', coalesce((select jsonb_agg(x order by (x->>'points')::numeric desc) from (
        select jsonb_build_object('id', g.id, 'name', g.name,
          'students', count(per.id),
          'points', coalesce(sum(per.points), 0),
          'per_student', round(coalesce(sum(per.points), 0)::numeric / greatest(count(per.id), 1), 1),
          'active_pct', round(100.0 * count(per.id) filter (where per.events > 0) / greatest(count(per.id), 1))) as x
        from groups g left join per on per.group_id = g.id
        group by g.id, g.name
      ) q), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'title', e.title, 'starts_at', e.starts_at, 'points', e.points,
          'checkins', (select count(*) from event_checkins c where c.event_id = e.id),
          'going', (select count(*) from event_going g where g.event_id = e.id)) order by e.starts_at desc) from ev e), '[]'::jsonb)
  ) into res;
  return res;
end $$;

-- ================= 2. Индивидуальная работа =================

create table if not exists public.support_cases (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  opened_by uuid references public.profiles(id) on delete set null,
  reason text not null check (char_length(reason) between 3 and 1000),
  status text not null default 'open' check (status in ('open', 'closed')),
  result text check (result is null or char_length(result) <= 1000),
  created_at timestamptz not null default now(),
  closed_at timestamptz
);
alter table public.support_cases enable row level security;
create index if not exists support_cases_student_idx on public.support_cases (student_id);
-- у студента не больше одной открытой карточки
create unique index if not exists support_cases_one_open on public.support_cases (student_id) where status = 'open';

create table if not exists public.support_actions (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.support_cases(id) on delete cascade,
  kind text not null check (kind in ('talk', 'parents', 'psychologist', 'plan', 'note')),
  note text not null check (char_length(note) between 1 and 2000),
  action_date date not null default (now() at time zone 'Asia/Almaty')::date,
  author_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.support_actions enable row level security;
create index if not exists support_actions_case_idx on public.support_actions (case_id, action_date desc);

-- доступ: воспитательная работа, админ и куратор группы студента. Ни студент, ни родители, ни другие преподаватели.
create or replace function public.can_support(p_student uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.my_role() in ('educator', 'admin')
      or (public.my_role() = 'teacher' and public.is_curator_of(p_student))
$$;

drop policy if exists support_cases_select on public.support_cases;
create policy support_cases_select on public.support_cases for select to authenticated
  using (public.can_support(student_id));
drop policy if exists support_cases_insert on public.support_cases;
create policy support_cases_insert on public.support_cases for insert to authenticated
  with check (
    opened_by = auth.uid() and public.can_support(student_id)
    and exists (select 1 from profiles p where p.id = student_id and p.role = 'student')
  );
drop policy if exists support_cases_update on public.support_cases;
create policy support_cases_update on public.support_cases for update to authenticated
  using (public.can_support(student_id)) with check (public.can_support(student_id));
drop policy if exists support_cases_delete on public.support_cases;
create policy support_cases_delete on public.support_cases for delete to authenticated
  using (public.my_role() in ('educator', 'admin'));

drop policy if exists support_actions_select on public.support_actions;
create policy support_actions_select on public.support_actions for select to authenticated
  using (exists (select 1 from support_cases c where c.id = case_id and public.can_support(c.student_id)));
drop policy if exists support_actions_insert on public.support_actions;
create policy support_actions_insert on public.support_actions for insert to authenticated
  with check (author_id = auth.uid() and exists (select 1 from support_cases c where c.id = case_id and public.can_support(c.student_id)));
drop policy if exists support_actions_delete on public.support_actions;
create policy support_actions_delete on public.support_actions for delete to authenticated
  using (author_id = auth.uid() or public.my_role() in ('educator', 'admin'));

-- нельзя «перекинуть» карточку на другого студента; закрытие ставит дату
create or replace function public.support_cases_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.student_id <> old.student_id then
    raise exception 'Нельзя менять студента в карточке' using errcode = 'P0001';
  end if;
  if new.status = 'closed' and old.status = 'open' then new.closed_at := now(); end if;
  if new.status = 'open' then new.closed_at := null; end if;
  return new;
end $$;
drop trigger if exists support_cases_guard_trg on public.support_cases;
create trigger support_cases_guard_trg before update on public.support_cases
  for each row execute function public.support_cases_guard();

-- куратору — уведомление, когда по его студенту открыли карточку
create or replace function public.notify_support_case()
returns trigger language plpgsql security definer set search_path = public as $$
declare cur uuid; who text;
begin
  select g.homeroom_teacher_id, s.full_name into cur, who
  from profiles s left join groups g on g.id = s.group_id where s.id = new.student_id;
  if cur is not null and cur <> coalesce(new.opened_by, '00000000-0000-0000-0000-000000000000'::uuid) then
    insert into notifications (user_id, title, message, link)
    values (cur, 'Индивидуальная работа', 'Открыта карточка сопровождения: ' || coalesce(who, 'студент'), '/educator/cases/' || new.id);
  end if;
  return new;
end $$;
drop trigger if exists support_cases_notify on public.support_cases;
create trigger support_cases_notify after insert on public.support_cases
  for each row execute function public.notify_support_case();

-- журнал изменений (личные данные — каждое действие оставляет след)
drop trigger if exists audit_support_cases on public.support_cases;
create trigger audit_support_cases after insert or update or delete on public.support_cases
  for each row execute function public.audit_row();
drop trigger if exists audit_support_actions on public.support_actions;
create trigger audit_support_actions after insert or update or delete on public.support_actions
  for each row execute function public.audit_row();

drop trigger if exists support_actions_rate_limit on public.support_actions;
create trigger support_actions_rate_limit before insert on public.support_actions
  for each row execute function public.enforce_rate_limit('author_id', '3600', '60', 'Слишком много записей за час. Подождите.');
drop trigger if exists support_cases_rate_limit on public.support_cases;
create trigger support_cases_rate_limit before insert on public.support_cases
  for each row execute function public.enforce_rate_limit('opened_by', '3600', '30', 'Слишком много карточек за час. Подождите.');

-- ================= 3. Кураторские часы =================

create table if not exists public.curator_topics (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 2 and 200),
  description text check (description is null or char_length(description) <= 1000),
  planned_on date not null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.curator_topics enable row level security;

create table if not exists public.curator_hours (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid references public.curator_topics(id) on delete set null,
  group_id uuid not null references public.groups(id) on delete cascade,
  curator_id uuid references public.profiles(id) on delete set null,
  held_on date not null,
  title text not null check (char_length(title) between 2 and 200),
  attended int check (attended is null or attended between 0 and 100),
  report text check (report is null or char_length(report) <= 2000),
  created_at timestamptz not null default now()
);
alter table public.curator_hours enable row level security;
create unique index if not exists curator_hours_topic_group on public.curator_hours (topic_id, group_id) where topic_id is not null;
create index if not exists curator_hours_group_idx on public.curator_hours (group_id, held_on desc);

drop policy if exists curator_topics_read on public.curator_topics;
create policy curator_topics_read on public.curator_topics for select to authenticated
  using (public.my_role() in ('educator', 'admin', 'teacher', 'director', 'deputy'));
drop policy if exists curator_topics_write on public.curator_topics;
create policy curator_topics_write on public.curator_topics for all to authenticated
  using (public.my_role() in ('educator', 'admin'))
  with check (public.my_role() in ('educator', 'admin'));

drop policy if exists curator_hours_select on public.curator_hours;
create policy curator_hours_select on public.curator_hours for select to authenticated
  using (
    public.my_role() in ('educator', 'admin', 'director', 'deputy')
    or exists (select 1 from groups g where g.id = group_id and g.homeroom_teacher_id = auth.uid())
  );
drop policy if exists curator_hours_insert on public.curator_hours;
create policy curator_hours_insert on public.curator_hours for insert to authenticated
  with check (
    curator_id = auth.uid()
    and (public.my_role() in ('educator', 'admin')
         or exists (select 1 from groups g where g.id = group_id and g.homeroom_teacher_id = auth.uid()))
  );
drop policy if exists curator_hours_update on public.curator_hours;
create policy curator_hours_update on public.curator_hours for update to authenticated
  using (curator_id = auth.uid() or public.my_role() in ('educator', 'admin'))
  with check (curator_id = auth.uid() or public.my_role() in ('educator', 'admin'));
drop policy if exists curator_hours_delete on public.curator_hours;
create policy curator_hours_delete on public.curator_hours for delete to authenticated
  using (curator_id = auth.uid() or public.my_role() in ('educator', 'admin'));

drop trigger if exists curator_hours_rate_limit on public.curator_hours;
create trigger curator_hours_rate_limit before insert on public.curator_hours
  for each row execute function public.enforce_rate_limit('curator_id', '3600', '30', 'Слишком много отчётов за час. Подождите.');
drop trigger if exists curator_topics_rate_limit on public.curator_topics;
create trigger curator_topics_rate_limit before insert on public.curator_topics
  for each row execute function public.enforce_rate_limit('created_by', '3600', '60', 'Слишком много тем за час. Подождите.');

-- контроль: по каждой группе — сколько тем уже должно быть проведено и сколько проведено
create or replace function public.curator_control()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  today date := (now() at time zone 'Asia/Almaty')::date;
  res jsonb;
begin
  if public.my_role() not in ('educator', 'admin', 'director', 'deputy') then
    raise exception 'Нет доступа к контролю кураторских часов' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'topics_due', (select count(*) from curator_topics where planned_on <= today),
    'groups', coalesce((select jsonb_agg(x order by (x->>'missing')::int desc, x->>'group') from (
      select jsonb_build_object(
        'group_id', g.id, 'group', g.name,
        'curator', p.full_name, 'curator_id', g.homeroom_teacher_id,
        'due', (select count(*) from curator_topics t where t.planned_on <= today),
        'done', (select count(*) from curator_hours h join curator_topics t on t.id = h.topic_id where h.group_id = g.id and t.planned_on <= today),
        'extra', (select count(*) from curator_hours h where h.group_id = g.id and h.topic_id is null),
        'missing', (select count(*) from curator_topics t where t.planned_on <= today
                    and not exists (select 1 from curator_hours h where h.group_id = g.id and h.topic_id = t.id)),
        'missing_titles', coalesce((select jsonb_agg(t.title order by t.planned_on) from curator_topics t where t.planned_on <= today
                    and not exists (select 1 from curator_hours h where h.group_id = g.id and h.topic_id = t.id)), '[]'::jsonb),
        'last', (select max(held_on) from curator_hours h where h.group_id = g.id)
      ) as x
      from groups g left join profiles p on p.id = g.homeroom_teacher_id
    ) q), '[]'::jsonb)
  ) into res;
  return res;
end $$;

-- права на функции: только вошедшим
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;

notify pgrst, 'reload schema';
