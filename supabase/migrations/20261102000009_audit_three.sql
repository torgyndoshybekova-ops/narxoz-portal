-- Третий аудит: правка оценок при смене преподавателя, безопасные вложения чатов, лимит регистрации.

-- 1. Оценки: исправить или удалить может автор, текущий преподаватель предмета в группе,
--    завуч и администратор (teaches() учитывает все три случая). Студент — только из этой группы.
drop policy if exists grades_update_teacher on public.grades;
create policy grades_update_teacher on public.grades for update to authenticated
  using (teacher_id = auth.uid() or public.teaches(subject_id, group_id))
  with check (public.teaches(subject_id, group_id) and public.student_in_group(student_id, group_id));
-- новый преподаватель группы видит в журнале и прежние оценки по своему предмету
drop policy if exists grades_select_teaching on public.grades;
create policy grades_select_teaching on public.grades for select to authenticated
  using (public.teaches(subject_id, group_id));
drop policy if exists grades_delete_teacher on public.grades;
create policy grades_delete_teacher on public.grades for delete to authenticated
  using (teacher_id = auth.uid() or public.teaches(subject_id, group_id));

-- 2. Вложения чатов: только безопасные типы (без html/svg/js), до 10 МБ
update storage.buckets set public = false, file_size_limit = 10485760, allowed_mime_types = array[
  'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic',
  'application/pdf', 'text/plain', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/zip', 'audio/mpeg', 'audio/mp4', 'video/mp4', 'video/quicktime']
where id = 'chat-attachments';

-- 3. Регистрация: лимит считает только неудачные попытки
create or replace function public.auth_attempt_state(p_kind text, p_key text, p_ip text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  last_ok timestamptz;
  fails int := 0;
  last_fail timestamptz;
  ip_fails int := 0;
  sent int := 0;
  locked timestamptz;
begin
  -- даже если позже кто-то выдаст права всем, вызвать можно только от имени сервера
  if coalesce(current_setting('role', true), 'none') not in ('service_role', 'none', 'postgres') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_kind = 'login' then
    select max(created_at) into last_ok from auth_attempts where kind = 'login' and key = p_key and ok;
    select count(*), max(created_at) into fails, last_fail from auth_attempts
      where kind = 'login' and key = p_key and not ok and created_at > greatest(coalesce(last_ok, '-infinity'), now() - interval '15 minutes');
    select count(*) into ip_fails from auth_attempts where kind = 'login' and ip = p_ip and not ok and created_at > now() - interval '15 minutes';
    if fails >= 10 then locked := last_fail + interval '15 minutes'; end if;
  elsif p_kind = 'register' then
    -- только неудачные (неверный код): удачные регистрации группы за одним Wi-Fi не мешают
    select count(*) into ip_fails from auth_attempts where kind = 'register' and ip = p_ip and not ok and created_at > now() - interval '10 minutes';
  elsif p_kind = 'reset' then
    select count(*) into sent from auth_attempts where kind = 'reset' and key = p_key and created_at > now() - interval '1 hour';
    select count(*) into ip_fails from auth_attempts where kind = 'reset' and ip = p_ip and created_at > now() - interval '1 hour';
  end if;
  return jsonb_build_object('fails', fails, 'ip_count', ip_fails, 'sent', sent, 'locked_until', locked);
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
