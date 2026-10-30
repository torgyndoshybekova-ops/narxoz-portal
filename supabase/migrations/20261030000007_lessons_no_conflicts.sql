-- Защита расписания на уровне базы: один преподаватель, одна группа и один кабинет
-- не могут иметь два пересекающихся урока, конец урока всегда позже начала.
-- Проверка в триггере, поэтому её нельзя обойти ни из интерфейса, ни напрямую через API.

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

  -- преподаватель не может вести два урока одновременно
  select l.start_time into hit
  from lessons l join teacher_subjects t on t.id = l.teacher_subject_id
  where l.id is distinct from new.id
    and l.day_of_week = new.day_of_week
    and l.start_time < new.end_time and l.end_time > new.start_time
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
      and lower(btrim(l.room)) = lower(btrim(new.room))
    limit 1;
    if found then
      raise exception 'Кабинет % уже занят в это время (с %)', btrim(new.room), to_char(hit.start_time, 'HH24:MI') using errcode = '23P01';
    end if;
  end if;

  return new;
end $$;

drop trigger if exists lessons_no_conflicts on public.lessons;
create trigger lessons_no_conflicts before insert or update on public.lessons
  for each row execute function public.lessons_check_conflicts();
