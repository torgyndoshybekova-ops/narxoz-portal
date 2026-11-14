-- Курс группы и уроки «через неделю».
--  1) groups.course (1–4) и promote_groups() — перевод всех групп на следующий курс одной кнопкой
--     (БК-131 → БК-231: в названии меняется цифра курса сразу после дефиса, если она совпадает с курсом).
--  2) lessons.week_type: every — каждую неделю, odd — только по нечётным, even — только по чётным.
--     Неделя считается от 1 сентября: неделя, в которую попало 1 сентября, — 1-я (нечётная).
--  3) Проверка пересечений учитывает неделю: урок по нечётным и урок по чётным в одно время не мешают друг другу.
--  4) Уведомления об изменениях расписания: «урок» вместо «пары» и только если урок правда идёт сегодня/завтра.
set lock_timeout = '5s';

-- ===== 1) курс группы =====
alter table public.groups add column if not exists course smallint;
alter table public.groups drop constraint if exists groups_course_check;
alter table public.groups add constraint groups_course_check check (course is null or course between 1 and 4);

-- права проверяет RLS (security invoker): группы меняют только роли, которым это и так разрешено
create or replace function public.promote_groups()
returns jsonb language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  moved int := 0;
  renamed int := 0;
  n int;
  c int;
  last_course int;
begin
  if coalesce(public.my_role(), '') not in ('admin', 'deputy', 'registrar') then
    raise exception 'Переводить группы на следующий курс может только администрация' using errcode = '42501';
  end if;
  select count(*) into last_course from groups where course = 4;
  -- сверху вниз: сначала 3-й курс, потом 2-й и 1-й — иначе новое имя совпало бы со старым именем соседнего курса
  for c in reverse 3..1 loop
    begin
      update groups set name = regexp_replace(name, '^(.*-)' || c || '(\d+)$', '\1' || (c + 1) || '\2')
       where course = c and name ~ ('^.*-' || c || '\d+$');
      get diagnostics n = row_count;
      renamed := renamed + n;
    exception when unique_violation then
      raise exception 'Не удалось переименовать группы % курса: такое название уже есть (переименуйте выпускную группу)', c
        using errcode = '23505';
    end;
    update groups set course = c + 1 where course = c;
    get diagnostics n = row_count;
    moved := moved + n;
  end loop;
  return jsonb_build_object('moved', moved, 'renamed', renamed, 'last', last_course);
end $$;
revoke execute on function public.promote_groups() from public, anon;
grant execute on function public.promote_groups() to authenticated;

-- ===== 2) неделя урока =====
alter table public.lessons add column if not exists week_type text not null default 'every';
alter table public.lessons drop constraint if exists lessons_week_type_check;
alter table public.lessons add constraint lessons_week_type_check check (week_type in ('every', 'odd', 'even'));

-- чётность учебной недели: 1-я неделя — та, в которую попало 1 сентября
create or replace function public.week_parity(d date)
returns text language sql immutable set search_path = public, pg_temp as $$
  select case when ((d - date_trunc('week', make_date(
                      case when extract(month from d) >= 9 then extract(year from d)::int else extract(year from d)::int - 1 end, 9, 1))::date) / 7) % 2 = 0
              then 'odd' else 'even' end
$$;

create or replace function public.lesson_runs_on(p_week text, d date)
returns boolean language sql immutable set search_path = public, pg_temp as $$
  select p_week = 'every' or p_week = public.week_parity(d)
$$;

-- ===== 3) пересечения с учётом недели =====
create or replace function public.lessons_check_conflicts() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  me record;
  hit record;
begin
  if new.end_time <= new.start_time then
    raise exception 'Конец урока должен быть позже начала' using errcode = '23514';
  end if;

  select teacher_id, group_id into me from teacher_subjects where id = new.teacher_subject_id;
  if not found then
    raise exception 'Назначение преподавателя не найдено' using errcode = '23503';
  end if;

  -- преподаватель не может вести два урока одновременно (в одну и ту же неделю)
  select l.start_time into hit
  from lessons l join teacher_subjects t on t.id = l.teacher_subject_id
  where l.id is distinct from new.id
    and l.day_of_week = new.day_of_week
    and l.start_time < new.end_time and l.end_time > new.start_time
    and (l.week_type = 'every' or new.week_type = 'every' or l.week_type = new.week_type)
    and t.teacher_id = me.teacher_id
  limit 1;
  if found then
    raise exception 'У преподавателя уже есть урок в это время (с %)', to_char(hit.start_time, 'HH24:MI') using errcode = '23P01';
  end if;

  -- у группы не может быть двух уроков одновременно
  select l.start_time into hit
  from lessons l join teacher_subjects t on t.id = l.teacher_subject_id
  where l.id is distinct from new.id
    and l.day_of_week = new.day_of_week
    and l.start_time < new.end_time and l.end_time > new.start_time
    and (l.week_type = 'every' or new.week_type = 'every' or l.week_type = new.week_type)
    and t.group_id = me.group_id
  limit 1;
  if found then
    raise exception 'У группы уже есть урок в это время (с %)', to_char(hit.start_time, 'HH24:MI') using errcode = '23P01';
  end if;

  -- кабинет не может быть занят двумя уроками
  if nullif(btrim(new.room), '') is not null then
    select l.start_time into hit
    from lessons l
    where l.id is distinct from new.id
      and l.day_of_week = new.day_of_week
      and l.start_time < new.end_time and l.end_time > new.start_time
      and (l.week_type = 'every' or new.week_type = 'every' or l.week_type = new.week_type)
      and lower(btrim(l.room)) = lower(btrim(new.room))
    limit 1;
    if found then
      raise exception 'Кабинет % уже занят в это время (с %)', btrim(new.room), to_char(hit.start_time, 'HH24:MI') using errcode = '23P01';
    end if;
  end if;

  return new;
end $$;

-- ===== 4) уведомления об изменениях: «урок», с учётом недели =====
create or replace function public.lessons_change_notify()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  today date := (now() at time zone 'Asia/Almaty')::date;
  old_when text; new_when text;
  ts record;
  ttl text; msg text;
  days text[] := array['пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
begin
  -- касается ли изменение сегодня или завтра: нужный день недели и урок идёт на этой неделе
  if tg_op <> 'INSERT' then
    old_when := case
      when old.day_of_week = extract(isodow from today) and public.lesson_runs_on(old.week_type, today) then 'Сегодня'
      when old.day_of_week = extract(isodow from today + 1) and public.lesson_runs_on(old.week_type, today + 1) then 'Завтра' end;
  end if;
  if tg_op <> 'DELETE' then
    new_when := case
      when new.day_of_week = extract(isodow from today) and public.lesson_runs_on(new.week_type, today) then 'Сегодня'
      when new.day_of_week = extract(isodow from today + 1) and public.lesson_runs_on(new.week_type, today + 1) then 'Завтра' end;
  end if;
  if old_when is null and new_when is null then return null; end if;

  select t.group_id, t.teacher_id, s.name into ts
  from teacher_subjects t join subjects s on s.id = t.subject_id
  where t.id = case when tg_op = 'DELETE' then old.teacher_subject_id else new.teacher_subject_id end;
  if not found then return null; end if;

  if tg_op = 'DELETE' or (tg_op = 'UPDATE' and old_when is not null and (new_when is null or old.day_of_week <> new.day_of_week)) then
    -- удалили, перенесли на другой день или после изменения урок в этот день больше не идёт
    ttl := 'Урок отменён';
    msg := old_when || ': ' || ts.name || ' · ' || to_char(old.start_time, 'HH24:MI');
    if tg_op = 'UPDATE' and old.day_of_week <> new.day_of_week then
      ttl := 'Урок перенесён';
      msg := msg || ' — перенесён на ' || days[new.day_of_week] || ', ' || to_char(new.start_time, 'HH24:MI');
    end if;
  elsif tg_op = 'INSERT' or old_when is null then
    ttl := 'Новый урок в расписании';
    msg := new_when || ': ' || ts.name || ' · ' || to_char(new.start_time, 'HH24:MI') || coalesce(' · ауд. ' || new.room, '');
  else
    if old.start_time = new.start_time and old.end_time = new.end_time and old.room is not distinct from new.room
       and old.teacher_subject_id = new.teacher_subject_id and old.day_of_week = new.day_of_week then
      return null; -- ничего важного для студентов не поменялось
    end if;
    ttl := 'Изменение в расписании';
    msg := new_when || ': ' || ts.name || ' · ' || to_char(old.start_time, 'HH24:MI')
        || case when old.start_time <> new.start_time or old.end_time <> new.end_time
                then ' → ' || to_char(new.start_time, 'HH24:MI') || '–' || to_char(new.end_time, 'HH24:MI') else '' end
        || case when old.room is distinct from new.room then ' · ауд. ' || coalesce(new.room, '—') else '' end;
  end if;

  insert into notifications (user_id, title, message, link)
  select p.id, ttl, msg, '/schedule'
  from profiles p
  where (p.role = 'student' and p.group_id = ts.group_id)
     or p.id = ts.teacher_id
     or (p.role = 'parent' and exists (select 1 from profiles c where c.id = p.child_id and c.group_id = ts.group_id));
  return null;
end $$;
