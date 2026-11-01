-- Ещё две роли администрации.
--  educator  — заместитель по воспитательной работе: мероприятия, сообщества, похвалы, модерация каналов, аналитика без оценок по предметам.
--  registrar — регистратор (офис приёма): коды приглашений для студентов, группы и перевод студентов, заявки.
-- У администратора остаются роли сотрудников, журнал действий и техническое управление.

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('admin', 'teacher', 'student', 'parent', 'guard', 'library', 'director', 'deputy', 'educator', 'registrar'));
alter table public.invite_codes drop constraint if exists invite_codes_role_check;
alter table public.invite_codes add constraint invite_codes_role_check
  check (role in ('admin', 'teacher', 'student', 'parent', 'guard', 'library', 'director', 'deputy', 'educator', 'registrar'));

-- ===================== воспитательная часть =====================
drop policy if exists events_insert on public.events;
create policy events_insert on public.events for insert to authenticated
  with check (
    created_by = auth.uid() and (
      (community_id is null and public.my_role() in ('admin', 'teacher', 'educator'))
      or (community_id is not null and public.can_post_in(community_id))
    )
  );
drop policy if exists events_delete on public.events;
create policy events_delete on public.events for delete to authenticated
  using (created_by = auth.uid() or public.my_role() in ('admin', 'educator'));
drop policy if exists events_update_pin on public.events;
create policy events_update_pin on public.events for update to authenticated
  using (created_by = auth.uid() or public.my_role() in ('admin', 'educator') or (community_id is not null and public.can_manage_community(community_id)))
  with check (created_by = auth.uid() or public.my_role() in ('admin', 'educator') or (community_id is not null and public.can_manage_community(community_id)));
drop policy if exists event_comments_delete on public.event_comments;
create policy event_comments_delete on public.event_comments for delete to authenticated
  using (user_id = auth.uid() or public.my_role() in ('admin', 'educator'));

drop policy if exists communities_insert on public.communities;
create policy communities_insert on public.communities for insert to authenticated
  with check (created_by = auth.uid() and public.my_role() in ('admin', 'teacher', 'educator'));
create or replace function public.can_manage_community(cid uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select public.my_role() in ('admin', 'educator')
    or exists (select 1 from public.communities c where c.id = cid and c.created_by = auth.uid());
$$;
create or replace function public.can_post_in(cid uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select public.my_role() in ('admin', 'educator')
    or exists (select 1 from public.communities c where c.id = cid and c.created_by = auth.uid())
    or exists (select 1 from public.community_editors e where e.community_id = cid and e.user_id = auth.uid());
$$;

-- похвалы: может хвалить любого студента, видит и удаляет все
create or replace function public.praise_can_send(target_student uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (
    select 1 from public.profiles st
    where st.id = target_student and st.role = 'student' and (
      public.my_role() in ('admin', 'educator')
      or exists (select 1 from public.teacher_subjects ts where ts.teacher_id = auth.uid() and ts.group_id = st.group_id)
      or exists (select 1 from public.groups g where g.id = st.group_id and g.homeroom_teacher_id = auth.uid())
    )
  );
$$;
drop policy if exists praises_select_educator on public.praises;
create policy praises_select_educator on public.praises for select to authenticated using (public.my_role() = 'educator');
drop policy if exists praises_delete on public.praises;
create policy praises_delete on public.praises for delete to authenticated
  using (sender_id = auth.uid() or public.my_role() in ('admin', 'educator'));

-- модерация групповых каналов: видит все каналы и может удалить неуместное сообщение
create or replace function public.can_view_channel(p_channel_id uuid, p_user_id uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (
    select 1 from channels c
    where c.id = p_channel_id
      and (
        (select role from profiles where id = p_user_id) in ('admin', 'educator')
        or (c.type = 'teachers_only' and (select role from profiles where id = p_user_id) = 'teacher')
        or (c.type = 'students_only' and (select role from profiles where id = p_user_id) = 'student')
        or (
          c.type = 'parents_only' and (
            ((select role from profiles where id = p_user_id) = 'parent'
              and c.group_id = (select group_id from profiles where id = (select child_id from profiles where id = p_user_id)))
            or ((select role from profiles where id = p_user_id) = 'teacher'
              and exists (select 1 from teacher_subjects ts where ts.teacher_id = p_user_id and ts.group_id = c.group_id))
            or ((select role from profiles where id = p_user_id) = 'student'
              and c.group_id = (select group_id from profiles where id = p_user_id))
          )
        )
        or (c.type = 'custom' and exists (select 1 from channel_members cm where cm.channel_id = c.id and cm.user_id = p_user_id))
      )
  );
$$;
drop policy if exists channels_select_educator on public.channels;
create policy channels_select_educator on public.channels for select to authenticated using (public.my_role() = 'educator');
drop policy if exists messages_delete_moderator on public.messages;
create policy messages_delete_moderator on public.messages for delete to authenticated using (public.my_role() = 'educator');

-- ===================== регистратор =====================
-- коды приглашений: только для студентов и родителей
drop policy if exists invite_codes_registrar on public.invite_codes;
create policy invite_codes_registrar on public.invite_codes for all to authenticated
  using (public.my_role() = 'registrar' and role in ('student', 'parent'))
  with check (public.my_role() = 'registrar' and role in ('student', 'parent'));

-- группы: создаёт новые группы набора, переводит студентов, назначает старост
drop policy if exists groups_registrar_write on public.groups;
create policy groups_registrar_write on public.groups for all to authenticated
  using (public.my_role() = 'registrar') with check (public.my_role() = 'registrar');
drop policy if exists profiles_update_registrar on public.profiles;
create policy profiles_update_registrar on public.profiles for update to authenticated
  using (public.my_role() = 'registrar' and role = 'student')
  with check (public.my_role() = 'registrar' and role = 'student');

-- заявки студентов и родителей
drop policy if exists admin_requests_select on public.admin_requests;
create policy admin_requests_select on public.admin_requests for select to authenticated
  using (user_id = auth.uid() or public.my_role() in ('admin', 'registrar'));
drop policy if exists admin_requests_update_admin on public.admin_requests;
create policy admin_requests_update_admin on public.admin_requests for update to authenticated
  using (public.my_role() in ('admin', 'registrar')) with check (public.my_role() in ('admin', 'registrar'));

-- email студентов и родителей видят те, кто с ними работает
create or replace function public.can_see_email(target uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select auth.uid() = target
      or public.my_role() in ('admin', 'teacher', 'registrar', 'educator')
      or exists (select 1 from profiles where id = target and role in ('teacher', 'admin', 'library', 'guard', 'director', 'deputy', 'educator', 'registrar'))
$$;

-- изменения профилей студентов: завуч и регистратор — только группа и староста
create or replace function public.protect_profile_fields()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare
  k text;
  allowed text[] := '{}';
begin
  if auth.uid() is null or public.my_role() = 'admin' then
    return new;
  end if;
  if public.my_role() in ('deputy', 'registrar') and old.role = 'student' and old.id <> auth.uid() then
    allowed := array['group_id', 'is_group_monitor'];
  end if;
  if current_setting('app.bump_streak', true) = 'on' then
    allowed := allowed || array['streak_count', 'longest_streak', 'last_active_date'];
  end if;
  foreach k in array array['role','group_id','is_group_monitor','child_id','email','streak_count','longest_streak','last_active_date'] loop
    if not (k = any(allowed)) and (to_jsonb(new) -> k) is distinct from (to_jsonb(old) -> k) then
      raise exception 'Нельзя менять поле % в своём профиле', k;
    end if;
  end loop;
  return new;
end;
$$;

-- ===================== общее =====================
create or replace function public.can_message(a uuid, b uuid) returns boolean
language sql stable as $$
  with pa as (
    select role, group_id, child_id, coalesce(is_group_monitor, false) as is_monitor
    from profiles where id = a
  ),
  pb as (
    select role, group_id, child_id from profiles where id = b
  )
  select
    -- администратор пишет всем
    (select role from pa) = 'admin'
    -- директор и администратор, директор и преподаватели — в обе стороны
    or ((select role from pa) = 'director' and (select role from pb) in ('admin', 'teacher', 'director'))
    or ((select role from pb) = 'director' and (select role from pa) in ('admin', 'teacher', 'deputy'))
    -- завуч: с администратором, директором и преподавателями — в обе стороны
    or ((select role from pa) = 'deputy' and (select role from pb) in ('admin', 'director', 'teacher', 'deputy'))
    or ((select role from pb) = 'deputy' and (select role from pa) in ('admin', 'teacher'))
    -- воспитательная часть и регистратор: с администрацией и преподавателями — в обе стороны,
    -- со студентами и родителями — тоже (по воспитательным вопросам и вопросам приёма)
    or ((select role from pa) in ('educator', 'registrar') and (select role from pb) in ('admin', 'director', 'deputy', 'teacher', 'educator', 'registrar', 'student', 'parent'))
    or ((select role from pb) in ('educator', 'registrar') and (select role from pa) in ('admin', 'director', 'deputy', 'teacher', 'student', 'parent'))
    -- сотрудники пишут администратору сами
    or ((select role from pb) = 'admin' and (select role from pa) in ('teacher', 'library', 'guard'))
    -- студент и родитель отвечают, только если админ написал первым
    or ((select role from pb) = 'admin' and (select role from pa) in ('student', 'parent')
        and admin_wrote_first(b, a))
    or ((select role from pa) = 'library' and (select role from pb) in ('teacher', 'student'))
    or ((select role from pb) = 'library' and (select role from pa) in ('teacher', 'student'))
    or ((select role from pa) = 'teacher' and (select role from pb) = 'teacher')
    or (
      (select role from pa) = 'teacher' and (select role from pb) = 'student'
      and exists (
        select 1 from teacher_subjects ts
        where ts.teacher_id = a and ts.group_id = (select group_id from pb)
      )
    )
    or (
      (select role from pa) = 'student' and (select role from pb) = 'teacher'
      and (
        exists (
          select 1 from teacher_subjects ts
          where ts.teacher_id = b and ts.group_id = (select group_id from pa)
        )
        or (select is_monitor from pa)
      )
    )
    or (
      (select role from pa) = 'student' and (select role from pb) = 'student'
      and a <> b
      and (select group_id from pa) = (select group_id from pb)
    )
    or (
      (select role from pa) = 'parent' and (select role from pb) = 'student'
      and (select child_id from pa) = b
    )
    or (
      (select role from pa) = 'student' and (select role from pb) = 'parent'
      and (select child_id from pb) = a
    )
    or is_allowed_parent_contact(a, b)
    or is_allowed_parent_contact(b, a)
$$;

create or replace function public.director_overview(p_days int default 30)
returns jsonb
language plpgsql stable security definer
set search_path = public
as $$
declare
  v_role text := public.my_role();
  d1 date := (now() at time zone 'Asia/Almaty')::date;
  d0 date;
  p0 date;
  res jsonb;
begin
  if v_role not in ('director', 'admin', 'deputy', 'educator') then
    raise exception 'Нет доступа к аналитике' using errcode = '42501';
  end if;
  p_days := greatest(7, least(coalesce(p_days, 30), 365));
  d0 := d1 - p_days;
  p0 := d0 - p_days;

  with
  st as (select id, full_name, group_id from profiles where role = 'student'),
  g as (select id, name from groups),
  gr as (select student_id, group_id, subject_id, value, lesson_date from grades where lesson_date > d0 and lesson_date <= d1),
  gr_prev as (select group_id, value from grades where lesson_date > p0 and lesson_date <= d0),
  att as (select student_id, group_id, status, lesson_date from attendance where lesson_date > d0 and lesson_date <= d1),
  att_prev as (select group_id, status from attendance where lesson_date > p0 and lesson_date <= d0),
  hw as (select id, group_id, due_at from homework where due_at > (d0::timestamp at time zone 'Asia/Almaty') and due_at <= now()),
  sub as (select homework_id, student_id from homework_submissions),
  -- просроченные ДЗ: срок прошёл, работы нет
  debts as (
    select st.id as student_id, st.group_id, count(*) as n
    from hw join st on st.group_id = hw.group_id
    where not exists (select 1 from sub where sub.homework_id = hw.id and sub.student_id = st.id)
    group by st.id, st.group_id
  ),
  per_student as (
    select st.id, st.full_name, st.group_id,
      (select round(avg(value)::numeric, 1) from gr where gr.student_id = st.id) as avg,
      (select round(100.0 * count(*) filter (where status in ('present', 'late')) / nullif(count(*), 0), 0) from att where att.student_id = st.id) as att,
      (select count(*) from att where att.student_id = st.id and status = 'absent') as absences,
      coalesce((select n from debts where debts.student_id = st.id), 0) as debts
    from st
  ),
  risk as (
    select ps.*, g.name as group_name,
      (case when ps.avg < 50 then 2 when ps.avg < 65 then 1 else 0 end)
      + (case when ps.att < 70 then 2 when ps.att < 85 then 1 else 0 end)
      + (case when ps.debts >= 3 then 2 when ps.debts >= 1 then 1 else 0 end) as score
    from per_student ps left join g on g.id = ps.group_id
  )
  select jsonb_build_object(
    'days', p_days,
    'totals', jsonb_build_object(
      'students', (select count(*) from st),
      'teachers', (select count(*) from profiles where role = 'teacher'),
      'groups', (select count(*) from g),
      'parents', (select count(*) from profiles where role = 'parent')
    ),
    'kpi', jsonb_build_object(
      'avg', (select round(avg(value)::numeric, 1) from gr),
      'avg_prev', (select round(avg(value)::numeric, 1) from gr_prev),
      'att', (select round(100.0 * count(*) filter (where status in ('present', 'late')) / nullif(count(*), 0), 1) from att),
      'att_prev', (select round(100.0 * count(*) filter (where status in ('present', 'late')) / nullif(count(*), 0), 1) from att_prev),
      'grades', (select count(*) from gr),
      'debts', (select coalesce(sum(n), 0) from debts),
      'hw_rate', (
        select round(100.0 * count(sub.homework_id) / nullif(count(*), 0), 0)
        from hw join st on st.group_id = hw.group_id
        left join sub on sub.homework_id = hw.id and sub.student_id = st.id
      ),
      'at_risk', (select count(*) from risk where score >= 2)
    ),
    'groups', coalesce((
      select jsonb_agg(x order by x->>'name') from (
        select jsonb_build_object(
          'id', g.id, 'name', g.name,
          'students', (select count(*) from st where st.group_id = g.id),
          'avg', (select round(avg(value)::numeric, 1) from gr where gr.group_id = g.id),
          'avg_prev', (select round(avg(value)::numeric, 1) from gr_prev where gr_prev.group_id = g.id),
          'att', (select round(100.0 * count(*) filter (where status in ('present', 'late')) / nullif(count(*), 0), 0) from att where att.group_id = g.id),
          'att_prev', (select round(100.0 * count(*) filter (where status in ('present', 'late')) / nullif(count(*), 0), 0) from att_prev where att_prev.group_id = g.id),
          'debts', (select coalesce(sum(n), 0) from debts where debts.group_id = g.id),
          'at_risk', (select count(*) from risk where risk.group_id = g.id and score >= 2)
        ) as x from g
      ) q
    ), '[]'::jsonb),
    'risk', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', id, 'name', full_name, 'group', group_name, 'avg', avg, 'att', att,
        'absences', absences, 'debts', debts, 'score', score
      ) order by score desc, avg nulls last)
      from (select * from risk where score >= 2 order by score desc, avg nulls last limit 25) r
    ), '[]'::jsonb),
    'subjects', coalesce((
      select jsonb_agg(jsonb_build_object('name', s.name, 'avg', a.avg, 'n', a.n) order by a.avg)
      from (select subject_id, round(avg(value)::numeric, 1) as avg, count(*) as n from gr group by subject_id) a
      join subjects s on s.id = a.subject_id
    ), '[]'::jsonb),
    'weeks', coalesce((
      select jsonb_agg(jsonb_build_object('week', w.wk, 'avg', w.avg, 'att', w.att) order by w.wk)
      from (
        select wk,
          (select round(avg(value)::numeric, 1) from grades where date_trunc('week', lesson_date)::date = wk) as avg,
          (select round(100.0 * count(*) filter (where status in ('present', 'late')) / nullif(count(*), 0), 1) from attendance where date_trunc('week', lesson_date)::date = wk) as att
        from generate_series(date_trunc('week', d1 - 7 * 9)::date, date_trunc('week', d1)::date, interval '7 days') as gs(wkts)
        cross join lateral (select gs.wkts::date as wk) z
      ) w
    ), '[]'::jsonb),
    'teachers', coalesce((
      select jsonb_agg(t order by (t->>'grades')::int desc) from (
        select jsonb_build_object(
          'id', p.id, 'name', p.full_name,
          'groups', (select count(distinct ts.group_id) from teacher_subjects ts where ts.teacher_id = p.id),
          'grades', (select count(*) from grades x where x.teacher_id = p.id and x.lesson_date > d0),
          'att_marks', (select count(*) from attendance x where x.teacher_id = p.id and x.lesson_date > d0),
          'homework', (select count(*) from homework x where x.teacher_id = p.id and x.created_at > (d0::timestamp at time zone 'Asia/Almaty')),
          'to_check', (select count(*) from homework_submissions s join homework h on h.id = s.homework_id where h.teacher_id = p.id and s.status = 'submitted'),
          'last', greatest(
            (select max(updated_at) from grades x where x.teacher_id = p.id),
            (select max(updated_at) from attendance x where x.teacher_id = p.id)
          )
        ) as t
        from profiles p where p.role = 'teacher'
      ) q
    ), '[]'::jsonb),
    'activity', jsonb_build_object(
      'events', (select count(*) from events where starts_at > now()),
      'praises', (select count(*) from praises where created_at > (d0::timestamp at time zone 'Asia/Almaty')),
      'ai_lessons', (select count(*) from ai_lessons where done and finished_at > (d0::timestamp at time zone 'Asia/Almaty')),
      'messages', (select count(*) from direct_messages where created_at > (d0::timestamp at time zone 'Asia/Almaty'))
        + (select count(*) from messages where created_at > (d0::timestamp at time zone 'Asia/Almaty'))
    )
  ) into res;

  -- воспитательной части — без разбивки по предметам и без активности преподавателей
  if v_role = 'educator' then
    res := res - 'subjects' - 'teachers';
  end if;

  return res;
end;
$$;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;

notify pgrst, 'reload schema';
