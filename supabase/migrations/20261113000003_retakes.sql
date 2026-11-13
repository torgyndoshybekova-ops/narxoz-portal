-- Зачётка, академические долги, пересдачи и отработки пропусков.
-- Зачётка строится из уже существующих итоговых оценок (final_grades: semester + exam).
-- Долг — итоговая за семестр ниже порога «сдал» (grading_settings.pass_min).
-- Пересдача: «направление» (дата, кабинет, экзаменатор) → результат. Максимум 3 попытки (3-я — комиссия).
-- Сдал — итоговая в зачётке заменяется новой, исходная остаётся в истории пересдачи.
-- Отработка: пропуск без уважительной причины преподаватель отмечает «отработано» (статус «н» не меняется).

set lock_timeout = '5s';

-- ---------- пересдачи ----------
create table if not exists public.retakes (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  group_id uuid not null references public.groups(id) on delete cascade,
  academic_year int not null,
  semester int not null check (semester in (1, 2)),
  attempt int not null check (attempt between 1 and 3),
  original_value int not null check (original_value between 0 and 100),
  status text not null default 'assigned' check (status in ('assigned', 'passed', 'failed', 'cancelled')),
  scheduled_at timestamptz,
  room text check (room is null or char_length(room) <= 50),
  examiner_id uuid references public.profiles(id) on delete set null,
  note text check (note is null or char_length(note) <= 500),
  result_value int check (result_value is null or result_value between 0 and 100),
  issued_by uuid references public.profiles(id) on delete set null,
  closed_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  closed_at timestamptz
);
alter table public.retakes enable row level security;
-- одно открытое направление на предмет за семестр
create unique index if not exists retakes_one_open on public.retakes (student_id, subject_id, academic_year, semester) where status = 'assigned';
create index if not exists retakes_student_idx on public.retakes (student_id);
create index if not exists retakes_group_idx on public.retakes (group_id, status);
create index if not exists retakes_examiner_idx on public.retakes (examiner_id) where status = 'assigned';

-- кто видит: сам студент, его родитель, кто ведёт предмет в группе, экзаменатор, куратор группы, учебная часть, директор
drop policy if exists retakes_select on public.retakes;
create policy retakes_select on public.retakes for select to authenticated using (
  student_id = auth.uid()
  or student_id = (select child_id from public.profiles where id = auth.uid() and role = 'parent')
  or examiner_id = auth.uid()
  or public.teaches(subject_id, group_id)
  or public.is_curator_of(student_id)
  or public.my_role() in ('admin', 'deputy', 'director')
);
-- писать напрямую нельзя никому: только через функции ниже (там проверки и уведомления)
drop policy if exists mfa_gate on public.retakes;
create policy mfa_gate on public.retakes as restrictive for all to authenticated
  using ((select public.mfa_ok())) with check ((select public.mfa_ok()));

create or replace function public.pass_min()
returns int language sql stable security definer set search_path = public as $$
  select coalesce((select pass_min from grading_settings where id = 1), 50)
$$;

-- выдать направление на пересдачу
create or replace function public.retake_issue(
  p_student uuid, p_subject uuid, p_year int, p_sem int,
  p_at timestamptz default null, p_room text default null, p_examiner uuid default null, p_note text default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  fg record;
  used int;
  ex uuid;
  ex_role text;
  rid uuid;
  subj text;
begin
  select * into fg from final_grades
    where student_id = p_student and subject_id = p_subject and academic_year = p_year
      and period_type = 'semester' and period_number = p_sem
    order by updated_at desc limit 1;
  if not found then
    raise exception 'Нет итоговой оценки за этот семестр' using errcode = 'P0001';
  end if;
  if not public.teaches(p_subject, fg.group_id) then
    raise exception 'Направление выдаёт преподаватель предмета или учебная часть' using errcode = '42501';
  end if;
  if fg.value >= public.pass_min() then
    raise exception 'Долга нет — итоговая оценка положительная' using errcode = 'P0001';
  end if;
  if p_at is not null and p_at < now() - interval '1 day' then
    raise exception 'Дата пересдачи уже прошла' using errcode = 'P0001';
  end if;
  select count(*) into used from retakes
    where student_id = p_student and subject_id = p_subject and academic_year = p_year and semester = p_sem and status in ('passed', 'failed');
  if used >= 3 then
    raise exception 'Попытки пересдачи исчерпаны (3)' using errcode = 'P0001';
  end if;
  if exists (select 1 from retakes where student_id = p_student and subject_id = p_subject and academic_year = p_year and semester = p_sem and status = 'assigned') then
    raise exception 'Направление на эту пересдачу уже выдано' using errcode = 'P0001';
  end if;

  ex := coalesce(p_examiner, case when public.my_role() = 'teacher' then auth.uid() else fg.teacher_id end);
  if ex is not null then
    select role into ex_role from profiles where id = ex;
    if ex_role is null or ex_role not in ('teacher', 'deputy', 'admin') then
      raise exception 'Экзаменатором может быть только преподаватель' using errcode = 'P0001';
    end if;
  end if;

  insert into retakes (student_id, subject_id, group_id, academic_year, semester, attempt, original_value,
                       scheduled_at, room, examiner_id, note, issued_by)
  values (p_student, p_subject, fg.group_id, p_year, p_sem, used + 1, fg.value,
          p_at, nullif(btrim(coalesce(p_room, '')), ''), ex, nullif(btrim(coalesce(p_note, '')), ''), auth.uid())
  returning id into rid;

  select name into subj from subjects where id = p_subject;
  perform notify_student_and_parents(p_student,
    case when used + 1 = 3 then 'Пересдача комиссии' else 'Направление на пересдачу' end,
    coalesce(subj, 'Предмет')
      || coalesce(' · ' || to_char(p_at at time zone 'Asia/Almaty', 'DD.MM HH24:MI'), '')
      || coalesce(' · каб. ' || nullif(btrim(coalesce(p_room, '')), ''), ''),
    '/grades/record');
  if ex is not null and ex is distinct from auth.uid() then
    perform notify_user(ex, 'Вы назначены на пересдачу', coalesce(subj, 'Предмет')
      || coalesce(' · ' || to_char(p_at at time zone 'Asia/Almaty', 'DD.MM HH24:MI'), ''), '/grades/record?tab=debts');
  end if;
  return rid;
end $$;

-- результат пересдачи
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
    -- в зачётке — новая итоговая; исходная остаётся в retakes.original_value
    update final_grades set value = p_value, updated_at = now()
      where student_id = r.student_id and subject_id = r.subject_id and academic_year = r.academic_year
        and period_type = 'semester' and period_number = r.semester;
  end if;
  select name into subj from subjects where id = r.subject_id;
  perform notify_student_and_parents(r.student_id,
    case when st = 'passed' then 'Пересдача сдана' else 'Пересдача не сдана' end,
    coalesce(subj, 'Предмет') || ' · ' || p_value || ' б.'
      || case when st = 'failed' and r.attempt < 3 then ' · осталось попыток: ' || (3 - r.attempt) else '' end,
    '/grades/record');
  return st;
end $$;

-- отменить направление (ошибка, перенос)
create or replace function public.retake_cancel(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare r record;
begin
  select * into r from retakes where id = p_id for update;
  if not found then
    raise exception 'Пересдача не найдена' using errcode = 'P0001';
  end if;
  if not ((r.issued_by = auth.uid() and public.mfa_ok()) or public.teaches(r.subject_id, r.group_id)) then
    raise exception 'Отменить может тот, кто выдал направление, или учебная часть' using errcode = '42501';
  end if;
  if r.status <> 'assigned' then
    raise exception 'Пересдача уже закрыта' using errcode = 'P0001';
  end if;
  update retakes set status = 'cancelled', closed_by = auth.uid(), closed_at = now() where id = p_id;
  perform notify_student_and_parents(r.student_id, 'Направление на пересдачу отменено',
    coalesce((select name from subjects where id = r.subject_id), 'Предмет'), '/grades/record');
end $$;

-- список долгов: итоговая ниже порога и пересдача ещё не сдана.
-- Видимость — как у retakes: свои, ребёнок, свои предметы, своя группа (куратор), учебная часть и директор.
create or replace function public.academic_debts(p_group uuid default null)
returns table (
  student_id uuid, student_name text, group_id uuid, group_name text,
  subject_id uuid, subject_name text, academic_year int, semester int, value int,
  attempts_used int, open_retake uuid, scheduled_at timestamptz, room text, examiner_id uuid, examiner_name text,
  can_manage boolean
) language sql stable security definer set search_path = public as $$
  with me as (select auth.uid() as id, public.my_role() as role,
                     (select child_id from profiles where id = auth.uid() and role = 'parent') as child)
  select fg.student_id, s.full_name, fg.group_id, g.name, fg.subject_id, sub.name, fg.academic_year, fg.period_number, fg.value,
    (select count(*)::int from retakes r where r.student_id = fg.student_id and r.subject_id = fg.subject_id
       and r.academic_year = fg.academic_year and r.semester = fg.period_number and r.status in ('passed', 'failed')),
    o.id, o.scheduled_at, o.room, o.examiner_id, e.full_name,
    public.teaches(fg.subject_id, fg.group_id) or o.examiner_id = (select id from me)
  from final_grades fg
  join profiles s on s.id = fg.student_id
  join groups g on g.id = fg.group_id
  join subjects sub on sub.id = fg.subject_id
  left join retakes o on o.student_id = fg.student_id and o.subject_id = fg.subject_id
    and o.academic_year = fg.academic_year and o.semester = fg.period_number and o.status = 'assigned'
  left join profiles e on e.id = o.examiner_id
  cross join me
  where public.mfa_ok()
    and fg.period_type = 'semester'
    and fg.value < public.pass_min()
    and (p_group is null or fg.group_id = p_group)
    and (fg.student_id = me.id or fg.student_id = me.child
      or me.role in ('admin', 'deputy', 'director')
      or public.teaches(fg.subject_id, fg.group_id)
      or g.homeroom_teacher_id = me.id
      or o.examiner_id = me.id)
  order by g.name, s.full_name, fg.academic_year, fg.period_number, sub.name
  limit 1000
$$;

-- ---------- отработки пропусков ----------
alter table public.attendance add column if not exists made_up_at timestamptz;
alter table public.attendance add column if not exists made_up_by uuid references public.profiles(id) on delete set null;
alter table public.attendance add column if not exists makeup_note text;
alter table public.attendance drop constraint if exists attendance_makeup_note_len;
alter table public.attendance add constraint attendance_makeup_note_len check (makeup_note is null or char_length(makeup_note) <= 300);

-- отметку «отработано» нельзя подделать прямым UPDATE: кто и когда — ставит база;
-- статус сменили с «н» — отметка снимается
create or replace function public.attendance_makeup_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status <> 'absent' then
    new.made_up_at := null; new.made_up_by := null; new.makeup_note := null;
  elsif new.made_up_at is distinct from old.made_up_at then
    if new.made_up_at is not null then
      -- пользователь портала: время и автор — только его и сейчас; сервер (сид, без входа) может задать сам
      if auth.uid() is not null then
        new.made_up_at := now();
        new.made_up_by := auth.uid();
      end if;
    else
      new.made_up_by := null; new.makeup_note := null;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists attendance_makeup_guard on public.attendance;
create trigger attendance_makeup_guard before update on public.attendance
  for each row execute function public.attendance_makeup_guard();

create or replace function public.attendance_makeup(p_id uuid, p_done boolean default true, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare a record;
begin
  select * into a from attendance where id = p_id for update;
  if not found then
    raise exception 'Отметка не найдена' using errcode = 'P0001';
  end if;
  if not public.teaches(a.subject_id, a.group_id) then
    raise exception 'Отработку принимает преподаватель предмета' using errcode = '42501';
  end if;
  if a.status <> 'absent' then
    raise exception 'Отработать можно только пропуск без уважительной причины' using errcode = 'P0001';
  end if;
  update attendance
    set made_up_at = case when p_done then now() else null end,
        makeup_note = case when p_done then nullif(left(btrim(coalesce(p_note, '')), 300), '') else null end
    where id = p_id;
  if p_done then
    perform notify_student_and_parents(a.student_id, 'Пропуск отработан',
      coalesce((select name from subjects where id = a.subject_id), 'Предмет') || ' · ' || to_char(a.lesson_date, 'DD.MM'),
      '/grades/record?tab=makeups');
  end if;
end $$;

-- пропуски для отработки (и уже отработанные — p_all)
create or replace function public.makeups_list(p_from date default null, p_all boolean default false, p_group uuid default null)
returns table (
  id uuid, student_id uuid, student_name text, group_id uuid, group_name text, subject_id uuid, subject_name text,
  lesson_date date, made_up_at timestamptz, makeup_note text, made_up_by_name text, can_manage boolean
) language sql stable security definer set search_path = public as $$
  with me as (select auth.uid() as id, public.my_role() as role,
                     (select child_id from profiles where id = auth.uid() and role = 'parent') as child)
  select a.id, a.student_id, s.full_name, a.group_id, g.name, a.subject_id, sub.name, a.lesson_date,
         a.made_up_at, a.makeup_note, mb.full_name, public.teaches(a.subject_id, a.group_id)
  from attendance a
  join profiles s on s.id = a.student_id
  join groups g on g.id = a.group_id
  join subjects sub on sub.id = a.subject_id
  left join profiles mb on mb.id = a.made_up_by
  cross join me
  where public.mfa_ok()
    and a.status = 'absent'
    and a.lesson_date >= coalesce(p_from, current_date - 60)
    and (p_all or a.made_up_at is null)
    and (p_group is null or a.group_id = p_group)
    and (a.student_id = me.id or a.student_id = me.child
      or me.role in ('admin', 'deputy', 'director')
      or public.teaches(a.subject_id, a.group_id)
      or g.homeroom_teacher_id = me.id)
  order by a.lesson_date desc, g.name, s.full_name
  limit 500
$$;

revoke execute on function public.retake_issue(uuid, uuid, int, int, timestamptz, text, uuid, text) from public, anon;
revoke execute on function public.retake_result(uuid, int) from public, anon;
revoke execute on function public.retake_cancel(uuid) from public, anon;
revoke execute on function public.academic_debts(uuid) from public, anon;
revoke execute on function public.attendance_makeup(uuid, boolean, text) from public, anon;
revoke execute on function public.makeups_list(date, boolean, uuid) from public, anon;
revoke execute on function public.pass_min() from public, anon;
revoke execute on function public.attendance_makeup_guard() from public, anon, authenticated;
grant execute on function public.retake_issue(uuid, uuid, int, int, timestamptz, text, uuid, text) to authenticated;
grant execute on function public.retake_result(uuid, int) to authenticated;
grant execute on function public.retake_cancel(uuid) to authenticated;
grant execute on function public.academic_debts(uuid) to authenticated;
grant execute on function public.attendance_makeup(uuid, boolean, text) to authenticated;
grant execute on function public.makeups_list(date, boolean, uuid) to authenticated;
grant execute on function public.pass_min() to authenticated;

notify pgrst, 'reload schema';
