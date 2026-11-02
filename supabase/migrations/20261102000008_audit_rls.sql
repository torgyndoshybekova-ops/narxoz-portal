-- Повторный аудит: права на изменение строк, периоды ВСК, атомарный учёт попыток входа.

-- ---------- 1. личные сообщения: получатель меняет только отметки «доставлено/прочитано» ----------
create or replace function public.direct_messages_update_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null and public.my_role() is distinct from 'admin'
     and (to_jsonb(new) - array['read_at', 'delivered_at']) <> (to_jsonb(old) - array['read_at', 'delivered_at']) then
    raise exception 'Можно только отметить сообщение прочитанным' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists direct_messages_update_guard_trg on public.direct_messages;
create trigger direct_messages_update_guard_trg before update on public.direct_messages
  for each row execute function public.direct_messages_update_guard();

-- ---------- 2. оценки, посещаемость, итоговые: студент обязан быть в группе назначения ----------
create or replace function public.student_in_group(p_student uuid, p_group uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = p_student and group_id = p_group and role = 'student')
$$;

drop policy if exists grades_update_teacher on public.grades;
create policy grades_update_teacher on public.grades for update to authenticated
  using (teacher_id = auth.uid())
  with check (teacher_id = auth.uid()
    and exists (select 1 from teacher_subjects ts where ts.teacher_id = auth.uid() and ts.subject_id = grades.subject_id and ts.group_id = grades.group_id)
    and public.student_in_group(student_id, group_id));

drop policy if exists attendance_insert on public.attendance;
create policy attendance_insert on public.attendance for insert to authenticated
  with check (public.my_role() = 'admin' or (teacher_id = auth.uid()
    and exists (select 1 from teacher_subjects ts where ts.teacher_id = auth.uid() and ts.subject_id = attendance.subject_id and ts.group_id = attendance.group_id)
    and public.student_in_group(student_id, group_id)));
drop policy if exists attendance_update on public.attendance;
create policy attendance_update on public.attendance for update to authenticated
  using (public.my_role() = 'admin' or exists (select 1 from teacher_subjects ts where ts.teacher_id = auth.uid() and ts.subject_id = attendance.subject_id and ts.group_id = attendance.group_id))
  with check (public.my_role() = 'admin' or (exists (select 1 from teacher_subjects ts where ts.teacher_id = auth.uid() and ts.subject_id = attendance.subject_id and ts.group_id = attendance.group_id)
    and public.student_in_group(student_id, group_id)));

drop policy if exists final_grades_insert on public.final_grades;
create policy final_grades_insert on public.final_grades for insert to authenticated
  with check (public.my_role() = 'admin' or (teacher_id = auth.uid()
    and exists (select 1 from teacher_subjects ts where ts.teacher_id = auth.uid() and ts.subject_id = final_grades.subject_id and ts.group_id = final_grades.group_id)
    and public.student_in_group(student_id, group_id)));
drop policy if exists final_grades_update on public.final_grades;
create policy final_grades_update on public.final_grades for update to authenticated
  using (public.my_role() = 'admin' or exists (select 1 from teacher_subjects ts where ts.teacher_id = auth.uid() and ts.subject_id = final_grades.subject_id and ts.group_id = final_grades.group_id))
  with check (public.my_role() = 'admin' or (exists (select 1 from teacher_subjects ts where ts.teacher_id = auth.uid() and ts.subject_id = final_grades.subject_id and ts.group_id = final_grades.group_id)
    and public.student_in_group(student_id, group_id)));

-- учебная часть: те же правила о группе студента
create or replace function public.row_student_group_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null and public.my_role() = 'deputy' and not public.student_in_group(new.student_id, new.group_id) then
    raise exception 'Студент не из этой группы' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists attendance_student_group on public.attendance;
create trigger attendance_student_group before insert or update of student_id, group_id on public.attendance
  for each row execute function public.row_student_group_guard();
drop trigger if exists final_grades_student_group on public.final_grades;
create trigger final_grades_student_group before insert or update of student_id, group_id on public.final_grades
  for each row execute function public.row_student_group_guard();

-- ---------- 3. периоды ВСК не пересекаются и идут по порядку ----------
create or replace function public.vsk_periods_check()
returns trigger language plpgsql set search_path = public as $$
begin
  if exists (
    select 1 from vsk_periods a join vsk_periods b
      on a.academic_year = b.academic_year and (a.semester, a.vsk) < (b.semester, b.vsk)
    where a.end_date >= b.start_date
  ) then
    raise exception 'Периоды ВСК пересекаются или идут не по порядку' using errcode = 'P0001';
  end if;
  return null;
end $$;
drop trigger if exists vsk_periods_check_trg on public.vsk_periods;
create trigger vsk_periods_check_trg after insert or update on public.vsk_periods
  for each statement execute function public.vsk_periods_check();

-- ---------- 4. попытка входа: проверка и запись одним шагом под блокировкой ----------
-- Параллельные запросы к одному аккаунту выстраиваются в очередь, каждая попытка сразу
-- считается неудачной и становится удачной только после верного пароля.
create or replace function public.auth_attempt_begin(p_key text, p_ip text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare st jsonb; new_id bigint;
begin
  if coalesce(current_setting('role', true), 'none') not in ('service_role', 'none', 'postgres') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('auth_login:' || p_key));
  st := public.auth_attempt_state('login', p_key, p_ip);
  if (st ->> 'locked_until') is not null and (st ->> 'locked_until')::timestamptz > now() then return st; end if;
  if (st ->> 'ip_count')::int >= 30 then return st; end if;
  insert into auth_attempts (kind, key, ip, ok) values ('login', p_key, left(coalesce(p_ip, ''), 64), false) returning id into new_id;
  return st || jsonb_build_object('id', new_id);
end $$;

-- итог попытки: true — вход удался, null — попытка не считается (сбой на стороне Supabase)
create or replace function public.auth_attempt_finish(p_id bigint, p_ok boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('role', true), 'none') not in ('service_role', 'none', 'postgres') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_ok is null then
    delete from auth_attempts where id = p_id;
  elsif p_ok then
    update auth_attempts set ok = true where id = p_id;
  end if;
end $$;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
revoke execute on function public.auth_attempt_state(text, text, text) from authenticated;
revoke execute on function public.auth_attempt_log(text, text, text, boolean) from authenticated;
revoke execute on function public.auth_attempt_begin(text, text) from authenticated;
revoke execute on function public.auth_attempt_finish(bigint, boolean) from authenticated;
revoke execute on function public.notify_user(uuid, text, text, text) from authenticated;
revoke execute on function public.notify_student_and_parents(uuid, text, text, text) from authenticated;

notify pgrst, 'reload schema';
