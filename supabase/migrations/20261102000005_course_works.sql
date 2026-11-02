-- Курсовые работы: тема по предмету, руководитель (преподаватель предмета в группе), этапы со сроками,
-- файлы черновиков, замечания руководителя, защита и оценка.

create table if not exists public.course_works (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  supervisor_id uuid references public.profiles(id) on delete set null,
  academic_year int not null,
  semester int not null check (semester in (1, 2)),
  title text not null check (char_length(title) between 5 and 300),
  status text not null default 'proposed' check (status in ('proposed', 'approved', 'rejected', 'submitted', 'defended')),
  reject_reason text check (reject_reason is null or char_length(reject_reason) <= 1000),
  supervisor_note text check (supervisor_note is null or char_length(supervisor_note) <= 2000),
  defense_date date,
  grade int check (grade is null or grade between 0 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (student_id, subject_id, academic_year, semester)
);
alter table public.course_works enable row level security;

create table if not exists public.course_work_stages (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.course_works(id) on delete cascade,
  title text not null check (char_length(title) between 2 and 120),
  due_date date,
  sort int not null default 0,
  done boolean not null default false,
  done_at timestamptz
);
alter table public.course_work_stages enable row level security;

create table if not exists public.course_work_files (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.course_works(id) on delete cascade,
  path text not null check (char_length(path) <= 400),
  name text not null check (char_length(name) <= 200),
  size int,
  uploaded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.course_work_files enable row level security;

create or replace function public.cw_role(p_work uuid)
returns text language sql stable security definer set search_path = public as $$
  select case
    when w.student_id = auth.uid() then 'student'
    when w.supervisor_id = auth.uid() then 'supervisor'
    when public.my_role() in ('admin', 'deputy') then 'staff'
    when public.my_role() = 'parent' and w.student_id = (select child_id from profiles where id = auth.uid()) then 'parent'
    else null end
  from course_works w where w.id = p_work
$$;

drop policy if exists cw_select on public.course_works;
create policy cw_select on public.course_works for select to authenticated using (public.cw_role(id) is not null);
-- студент предлагает тему по предмету своей группы; руководитель — тот, кто ведёт предмет в группе
drop policy if exists cw_insert on public.course_works;
create policy cw_insert on public.course_works for insert to authenticated
  with check (
    student_id = auth.uid() and status = 'proposed' and grade is null
    and exists (select 1 from profiles p join teacher_subjects ts on ts.group_id = p.group_id and ts.subject_id = course_works.subject_id
                where p.id = auth.uid() and p.role = 'student' and ts.teacher_id = course_works.supervisor_id)
  );
drop policy if exists cw_update on public.course_works;
create policy cw_update on public.course_works for update to authenticated
  using (public.cw_role(id) in ('student', 'supervisor', 'staff')) with check (public.cw_role(id) in ('student', 'supervisor', 'staff'));
drop policy if exists cw_delete on public.course_works;
create policy cw_delete on public.course_works for delete to authenticated
  using ((student_id = auth.uid() and status in ('proposed', 'rejected')) or public.my_role() in ('admin', 'deputy'));

-- кто что может менять
create or replace function public.course_works_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare r text := public.cw_role(old.id);
begin
  if new.student_id <> old.student_id or new.subject_id <> old.subject_id or new.academic_year <> old.academic_year or new.semester <> old.semester then
    raise exception 'Нельзя менять студента, предмет и семестр' using errcode = 'P0001';
  end if;
  if r = 'student' then
    -- студент: правит тему, пока она не утверждена, и сдаёт работу
    if new.grade is distinct from old.grade or new.defense_date is distinct from old.defense_date
       or new.supervisor_note is distinct from old.supervisor_note or new.reject_reason is distinct from old.reject_reason
       or new.supervisor_id is distinct from old.supervisor_id then
      raise exception 'Эти поля заполняет руководитель' using errcode = '42501';
    end if;
    if new.title <> old.title and old.status not in ('proposed', 'rejected') then
      raise exception 'Тема уже утверждена' using errcode = 'P0001';
    end if;
    if new.status <> old.status and not (
         (old.status = 'rejected' and new.status = 'proposed') or (old.status = 'approved' and new.status = 'submitted')) then
      raise exception 'Недопустимое изменение статуса' using errcode = '42501';
    end if;
  end if;
  if new.status = 'defended' and new.grade is null then
    raise exception 'Укажите оценку за защиту' using errcode = 'P0001';
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists course_works_guard_trg on public.course_works;
create trigger course_works_guard_trg before update on public.course_works
  for each row execute function public.course_works_guard();

-- после утверждения темы — стандартные этапы со сроками
create or replace function public.course_works_stages_auto()
returns trigger language plpgsql security definer set search_path = public as $$
declare d0 date := (now() at time zone 'Asia/Almaty')::date;
begin
  if new.status = 'approved' and old.status is distinct from 'approved' and not exists (select 1 from course_work_stages where work_id = new.id) then
    insert into course_work_stages (work_id, title, due_date, sort) values
      (new.id, 'План и список литературы', d0 + 7, 1),
      (new.id, 'Введение и теоретическая глава', d0 + 21, 2),
      (new.id, 'Практическая глава', d0 + 42, 3),
      (new.id, 'Заключение и оформление', d0 + 56, 4),
      (new.id, 'Сдача на проверку', d0 + 63, 5);
  end if;
  return new;
end $$;
drop trigger if exists course_works_stages_trg on public.course_works;
create trigger course_works_stages_trg after update of status on public.course_works
  for each row execute function public.course_works_stages_auto();

-- уведомления: руководителю — о новой теме и сдаче; студенту и родителям — об утверждении, отказе, оценке
create or replace function public.notify_course_work()
returns trigger language plpgsql security definer set search_path = public as $$
declare who text;
begin
  select full_name into who from profiles where id = new.student_id;
  if tg_op = 'INSERT' then
    insert into notifications (user_id, title, message, link) values (new.supervisor_id, 'Курсовая: новая тема', coalesce(who, 'Студент') || ': ' || new.title, '/coursework/' || new.id);
  elsif new.status <> old.status then
    if new.status in ('submitted', 'proposed') then
      insert into notifications (user_id, title, message, link) values (new.supervisor_id, 'Курсовая', coalesce(who, 'Студент') || (case new.status when 'submitted' then ' сдал(а) работу на проверку' else ' предложил(а) тему снова' end), '/coursework/' || new.id);
    else
      perform notify_student_and_parents(new.student_id, 'Курсовая',
        case new.status when 'approved' then 'Тема утверждена: ' || new.title when 'rejected' then 'Тема отклонена: ' || coalesce(new.reject_reason, '')
             when 'defended' then 'Защита: ' || new.grade || ' баллов' else new.status end, '/coursework/' || new.id);
    end if;
  end if;
  return new;
end $$;
drop trigger if exists course_works_notify on public.course_works;
create trigger course_works_notify after insert or update of status on public.course_works
  for each row execute function public.notify_course_work();

drop trigger if exists course_works_rate_limit on public.course_works;
create trigger course_works_rate_limit before insert on public.course_works
  for each row execute function public.enforce_rate_limit('student_id', '3600', '10', 'Слишком много действий. Подождите минуту.');
drop trigger if exists audit_course_works on public.course_works;
create trigger audit_course_works after insert or update of grade, status or delete on public.course_works
  for each row execute function public.audit_row();

-- этапы: видят участники; отмечать выполненным может студент; менять — руководитель и учебная часть
drop policy if exists cws_select on public.course_work_stages;
create policy cws_select on public.course_work_stages for select to authenticated using (public.cw_role(work_id) is not null);
drop policy if exists cws_write on public.course_work_stages;
create policy cws_write on public.course_work_stages for all to authenticated
  using (public.cw_role(work_id) in ('supervisor', 'staff')) with check (public.cw_role(work_id) in ('supervisor', 'staff'));
drop policy if exists cws_student_done on public.course_work_stages;
create policy cws_student_done on public.course_work_stages for update to authenticated
  using (public.cw_role(work_id) = 'student') with check (public.cw_role(work_id) = 'student');
create or replace function public.course_work_stages_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if public.cw_role(old.work_id) = 'student' and (new.title <> old.title or new.due_date is distinct from old.due_date or new.sort <> old.sort or new.work_id <> old.work_id) then
    raise exception 'Студент может только отметить этап выполненным' using errcode = '42501';
  end if;
  new.done_at := case when new.done then coalesce(old.done_at, now()) else null end;
  return new;
end $$;
drop trigger if exists course_work_stages_guard_trg on public.course_work_stages;
create trigger course_work_stages_guard_trg before update on public.course_work_stages
  for each row execute function public.course_work_stages_guard();

drop policy if exists cwf_select on public.course_work_files;
create policy cwf_select on public.course_work_files for select to authenticated using (public.cw_role(work_id) is not null);
drop policy if exists cwf_insert on public.course_work_files;
create policy cwf_insert on public.course_work_files for insert to authenticated
  with check (uploaded_by = auth.uid() and public.cw_role(work_id) in ('student', 'supervisor', 'staff') and path like work_id::text || '/%');
drop policy if exists cwf_delete on public.course_work_files;
create policy cwf_delete on public.course_work_files for delete to authenticated
  using (uploaded_by = auth.uid() or public.cw_role(work_id) in ('supervisor', 'staff'));
drop trigger if exists course_work_files_rate_limit on public.course_work_files;
create trigger course_work_files_rate_limit before insert on public.course_work_files
  for each row execute function public.enforce_rate_limit('uploaded_by', '3600', '30', 'Слишком много действий. Подождите минуту.');

-- хранилище файлов: закрытое, путь <id работы>/<файл>, до 20 МБ, документы
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('coursework', 'coursework', false, 20971520, array[
  'application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'application/zip'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.path_course_work(p text)
returns uuid language sql immutable as $$
  select case when split_part(p, '/', 1) ~* '^[0-9a-f-]{36}$' then split_part(p, '/', 1)::uuid else null end
$$;
drop policy if exists coursework_read on storage.objects;
create policy coursework_read on storage.objects for select to authenticated
  using (bucket_id = 'coursework' and public.cw_role(public.path_course_work(name)) is not null);
drop policy if exists coursework_write on storage.objects;
create policy coursework_write on storage.objects for insert to authenticated
  with check (bucket_id = 'coursework' and public.cw_role(public.path_course_work(name)) in ('student', 'supervisor', 'staff'));
drop policy if exists coursework_delete on storage.objects;
create policy coursework_delete on storage.objects for delete to authenticated
  using (bucket_id = 'coursework' and public.cw_role(public.path_course_work(name)) in ('student', 'supervisor', 'staff'));

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
revoke execute on function public.auth_attempt_state(text, text, text) from authenticated;
revoke execute on function public.auth_attempt_log(text, text, text, boolean) from authenticated;
revoke execute on function public.notify_user(uuid, text, text, text) from authenticated;
revoke execute on function public.notify_student_and_parents(uuid, text, text, text) from authenticated;

notify pgrst, 'reload schema';
