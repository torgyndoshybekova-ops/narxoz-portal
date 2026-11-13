-- Правила выставления оценок (проверяет база — не обойти ни интерфейсом, ни прямым запросом):
--  1) не на будущую дату; дату у оценки не меняем;
--  2) только в день, когда у группы этот предмет по расписанию (кроме СРС/СРОС — это не урок);
--  3) 7 дней после урока — свободно; позже — только с причиной (удалить — только завуч);
--  4) итоговая за семестр выставлена — журнал по предмету для этого студента закрыт: исправляет
--     только завуч/админ и только с причиной; то же для работ ВСК (СРС, СРОС, контрольная ВСК);
--  5) итоговую преподаватель может поправить в течение суток, дальше — пересдача или завуч.
-- Завуч и администратор не ограничены расписанием и окном 7 дней. Служебные загрузки (сид) — без ограничений.
-- Типы оценок (kind) — метка буквой в журнале; цвет по-прежнему показывает уровень оценки.

set lock_timeout = '5s';

alter table public.grades add column if not exists kind text not null default 'current';
alter table public.grades drop constraint if exists grades_kind_check;
alter table public.grades add constraint grades_kind_check
  check (kind in ('current', 'practical', 'lab', 'control', 'midterm', 'srs', 'sros', 'oral'));
alter table public.grades add column if not exists change_reason text;
alter table public.grades drop constraint if exists grades_change_reason_len;
alter table public.grades add constraint grades_change_reason_len check (change_reason is null or char_length(change_reason) <= 300);

alter table public.grade_history add column if not exists reason text;
alter table public.grade_history add column if not exists kind text;

-- учебный год и семестр по дате урока (границы — как у ВСК: второй семестр начинается с ВСК1 весны)
create or replace function public.grade_period(d date, out y int, out s int)
language sql stable set search_path = public as $$
  select q.yy, case when d < (select b.d0 from public.vsk_bounds(q.yy, 2, 1) b) then 1 else 2 end
  from (select case when extract(month from d) >= 9 then extract(year from d)::int else extract(year from d)::int - 1 end as yy) q
$$;

create or replace function public.final_is_set(p_student uuid, p_subject uuid, p_year int, p_sem int)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from final_grades f where f.student_id = p_student and f.subject_id = p_subject
                   and f.academic_year = p_year and f.period_type = 'semester' and f.period_number = p_sem)
$$;

create or replace function public.grades_rules()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  today date := (now() at time zone 'Asia/Almaty')::date;
  staff boolean;
  d date; st uuid; sb uuid; gp uuid;
  per record;
  no_reason boolean;
begin
  if auth.uid() is null then return coalesce(new, old); end if; -- сервер (демо-данные)
  staff := public.my_role() in ('deputy', 'admin');

  if tg_op = 'DELETE' then
    d := old.lesson_date; st := old.student_id; sb := old.subject_id; gp := old.group_id;
  else
    d := new.lesson_date; st := new.student_id; sb := new.subject_id; gp := new.group_id;
    -- поменялась только причина/служебные поля — правила не касаются
    if tg_op = 'UPDATE' and new.value is not distinct from old.value and new.kind is not distinct from old.kind
       and new.lesson_date = old.lesson_date and new.student_id = old.student_id then
      return new;
    end if;
    if tg_op = 'UPDATE' and (new.lesson_date <> old.lesson_date or new.student_id <> old.student_id) then
      raise exception 'Дату и студента у оценки менять нельзя — удалите и поставьте заново' using errcode = 'P0001';
    end if;
    if d > today then
      raise exception 'Нельзя ставить оценку на будущую дату' using errcode = 'P0001';
    end if;
    -- расписание: только если у группы вообще есть расписание по этому предмету
    if not staff and new.kind not in ('srs', 'sros')
       and exists (select 1 from lessons l join teacher_subjects ts on ts.id = l.teacher_subject_id where ts.subject_id = sb and ts.group_id = gp)
       and not exists (select 1 from lessons l join teacher_subjects ts on ts.id = l.teacher_subject_id
                       where ts.subject_id = sb and ts.group_id = gp and l.day_of_week = extract(isodow from d)::int) then
      raise exception 'В этот день у группы нет этого предмета по расписанию' using errcode = 'P0001';
    end if;
    -- причина «новая» — только если её ввели сейчас (старая причина от прошлой правки не считается)
    no_reason := new.change_reason is null or btrim(new.change_reason) = ''
                 or (tg_op = 'UPDATE' and new.change_reason is not distinct from old.change_reason);
  end if;

  -- итоговая выставлена — журнал закрыт
  per := public.grade_period(d);
  if public.final_is_set(st, sb, per.y, per.s) then
    if not staff then
      raise exception 'Итоговая за семестр уже выставлена — журнал закрыт. Исправить может завуч' using errcode = 'P0001';
    end if;
    if tg_op <> 'DELETE' and no_reason then
      raise exception 'Укажите причину исправления' using errcode = 'P0001';
    end if;
    return coalesce(new, old);
  end if;

  -- окно 7 дней
  if d < today - 7 then
    if tg_op = 'DELETE' then
      if not staff then
        raise exception 'Удалить оценку старше 7 дней может только завуч' using errcode = 'P0001';
      end if;
    elsif tg_op = 'INSERT' and new.kind in ('srs', 'sros') then
      null; -- проверка ДЗ, сданного после срока, — оценка встаёт на дату срока
    elsif no_reason then
      raise exception 'Оценке больше 7 дней — укажите причину исправления' using errcode = 'P0001';
    end if;
  end if;
  return coalesce(new, old);
end $$;
revoke execute on function public.grades_rules() from public, anon, authenticated;
drop trigger if exists grades_rules on public.grades;
create trigger grades_rules before insert or update or delete on public.grades
  for each row execute function public.grades_rules();

-- история: с типом и причиной
create or replace function public.log_grade_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into public.grade_history (student_id, subject_id, group_id, lesson_date, old_value, new_value, action, changed_by, reason, kind)
    values (new.student_id, new.subject_id, new.group_id, new.lesson_date, null, new.value, 'insert', auth.uid(), nullif(btrim(coalesce(new.change_reason, '')), ''), new.kind);
    return new;
  elsif tg_op = 'UPDATE' then
    if new.value is distinct from old.value or new.kind is distinct from old.kind then
      insert into public.grade_history (student_id, subject_id, group_id, lesson_date, old_value, new_value, action, changed_by, reason, kind)
      values (new.student_id, new.subject_id, new.group_id, new.lesson_date, old.value, new.value, 'update', auth.uid(),
              case when new.change_reason is distinct from old.change_reason then nullif(btrim(coalesce(new.change_reason, '')), '') end, new.kind);
    end if;
    return new;
  else
    insert into public.grade_history (student_id, subject_id, group_id, lesson_date, old_value, new_value, action, changed_by, kind)
    values (old.student_id, old.subject_id, old.group_id, old.lesson_date, old.value, null, 'delete', auth.uid(), old.kind);
    return old;
  end if;
end $$;

-- работы ВСК (СРС, СРОС, контрольная ВСК): после итоговой — только завуч/админ
create or replace function public.assessment_scores_lock()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare a record;
begin
  if auth.uid() is null or public.my_role() in ('deputy', 'admin') then return coalesce(new, old); end if;
  select subject_id, academic_year, semester into a from assessments where id = coalesce(new.assessment_id, old.assessment_id);
  if found and public.final_is_set(coalesce(new.student_id, old.student_id), a.subject_id, a.academic_year, a.semester) then
    raise exception 'Итоговая за семестр уже выставлена — журнал закрыт. Исправить может завуч' using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end $$;
revoke execute on function public.assessment_scores_lock() from public, anon, authenticated;
drop trigger if exists assessment_scores_lock on public.assessment_scores;
create trigger assessment_scores_lock before insert or update or delete on public.assessment_scores
  for each row execute function public.assessment_scores_lock();

-- итоговая и экзамен: преподаватель исправляет в течение суток, дальше — пересдача (retake_result) или завуч
create or replace function public.final_grades_lock()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or current_setting('app.retake', true) = 'on' or public.my_role() in ('deputy', 'admin') then
    return coalesce(new, old);
  end if;
  if tg_op = 'UPDATE' and new.value is not distinct from old.value then return new; end if; -- повторное сохранение того же
  if old.period_type in ('semester', 'exam') and old.created_at < now() - interval '24 hours'
     and (old.period_type = 'semester' or public.final_is_set(old.student_id, old.subject_id, old.academic_year, old.period_number)) then
    raise exception 'Итоговая уже выставлена — изменить можно через пересдачу или у завуча' using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end $$;
revoke execute on function public.final_grades_lock() from public, anon, authenticated;
drop trigger if exists final_grades_lock on public.final_grades;
create trigger final_grades_lock before update or delete on public.final_grades
  for each row execute function public.final_grades_lock();

-- результат пересдачи меняет итоговую — это законный путь, помечаем его для final_grades_lock
create or replace function public.retake_result(p_id uuid, p_value int)
returns text language plpgsql security definer set search_path = public as $$
declare
  r record;
  st text;
  subj text;
begin
  select * into r from retakes where id = p_id for update;
  if not found then
    raise exception 'Пересдача не найдена' using errcode = 'P0001';
  end if;
  if not ((r.examiner_id = auth.uid() and public.mfa_ok()) or public.teaches(r.subject_id, r.group_id)) then
    raise exception 'Результат ставит экзаменатор, преподаватель предмета или учебная часть' using errcode = '42501';
  end if;
  if r.status <> 'assigned' then
    raise exception 'Пересдача уже закрыта' using errcode = 'P0001';
  end if;
  if p_value is null or p_value < 0 or p_value > 100 then
    raise exception 'Оценка — от 0 до 100' using errcode = 'P0001';
  end if;
  st := case when p_value >= public.pass_min() then 'passed' else 'failed' end;
  update retakes set status = st, result_value = p_value, closed_by = auth.uid(), closed_at = now() where id = p_id;
  if st = 'passed' then
    perform set_config('app.retake', 'on', true);
    update final_grades set value = p_value, updated_at = now()
      where student_id = r.student_id and subject_id = r.subject_id and academic_year = r.academic_year
        and period_type = 'semester' and period_number = r.semester;
    perform set_config('app.retake', 'off', true);
  end if;
  select name into subj from subjects where id = r.subject_id;
  perform notify_student_and_parents(r.student_id,
    case when st = 'passed' then 'Пересдача сдана' else 'Пересдача не сдана' end,
    coalesce(subj, 'Предмет') || ' · ' || p_value || ' б.'
      || case when st = 'failed' and r.attempt < 3 then ' · осталось попыток: ' || (3 - r.attempt) else '' end,
    '/grades/record');
  return st;
end $$;

revoke execute on function public.grade_period(date) from public, anon;
revoke execute on function public.final_is_set(uuid, uuid, int, int) from public, anon;
grant execute on function public.grade_period(date) to authenticated;
grant execute on function public.final_is_set(uuid, uuid, int, int) to authenticated;

notify pgrst, 'reload schema';
