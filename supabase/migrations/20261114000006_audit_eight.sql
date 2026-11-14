-- Аудит №8.
--  1) Домашка: студент не может вставить работу сразу с оценкой и не может удалить уже оценённую работу.
--  2) Вложения личных сообщений: папка строго dm-<uuid>-<uuid>, я — один из двух, и нам можно переписываться.
--  3) Курсовая после сдачи/защиты: студент не загружает новые файлы (раньше было закрыто только удаление).
--  4) Файл домашки может удалить и преподаватель этого задания (иначе оставались «сироты» в хранилище).
--  5) Дипломная: запись о файле удаляется по тем же правилам, что и сам файл (после защиты студент не удаляет).
--  6) Портфолио: подтверждённое достижение студент не удаляет (сначала куратор снимает подтверждение).
--  7) Код приглашения родителя от студента — максимум на 7 дней.
--  8) «В сети» (presence) — только после 2FA.
set lock_timeout = '5s';

-- 1) домашка
create or replace function public.homework_sub_student_guard()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or coalesce(public.my_role(), '') in ('admin', 'teacher', 'deputy') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    -- новая работа — только «сдана», без оценки и отзыва
    new.status := 'submitted';
    new.grade := null;
    new.feedback := null;
    new.graded_at := null;
    new.submitted_at := now();
    return new;
  end if;
  if auth.uid() = old.student_id then
    if new.homework_id is distinct from old.homework_id
       or new.student_id is distinct from old.student_id
       or new.grade is distinct from old.grade
       or new.feedback is distinct from old.feedback
       or new.graded_at is distinct from old.graded_at
       or new.status is distinct from old.status then
      raise exception 'Студент может менять только текст и файл своего ответа' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists homework_sub_student_guard on public.homework_submissions;
create trigger homework_sub_student_guard before insert or update on public.homework_submissions
  for each row execute function public.homework_sub_student_guard();

drop policy if exists homework_sub_delete on public.homework_submissions;
create policy homework_sub_delete on public.homework_submissions for delete to authenticated using (
  (student_id = auth.uid() and status <> 'graded') or public.my_role() = 'admin' or public.homework_is_mine(homework_id)
);

-- 2) вложения личных сообщений
create or replace function public.chat_attachment_allowed(p text)
returns boolean language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  folder text := split_part(p, '/', 1);
  a uuid; b uuid; me uuid := auth.uid();
begin
  if folder ~* '^group-[0-9a-f-]{36}$' then
    return public.can_view_channel(substr(folder, 7)::uuid, me);
  end if;
  if folder !~* '^dm-[0-9a-f-]{36}-[0-9a-f-]{36}$' then return false; end if;
  a := substr(folder, 4, 36)::uuid;
  b := substr(folder, 41, 36)::uuid;
  if me is null or (me <> a and me <> b) then return false; end if;
  -- переписываться можно (в любую сторону) или переписка уже есть
  return public.can_message(me, case when me = a then b else a end)
      or public.can_message(case when me = a then b else a end, me)
      or exists (select 1 from direct_messages d
                 where (d.sender_id = a and d.recipient_id = b) or (d.sender_id = b and d.recipient_id = a));
exception when others then
  return false;
end $$;

-- 3) курсовая: загрузка после сдачи/защиты
drop policy if exists cwf_insert on public.course_work_files;
create policy cwf_insert on public.course_work_files for insert to authenticated with check (
  uploaded_by = auth.uid() and path like (work_id::text || '/%')
  and (public.cw_role(work_id) = any (array['supervisor', 'staff'])
       or (public.cw_role(work_id) = 'student' and not public.cw_student_locked(work_id)))
);
drop policy if exists coursework_write on storage.objects;
create policy coursework_write on storage.objects for insert to authenticated with check (
  bucket_id = 'coursework' and (
    public.cw_role(public.path_course_work(name)) = any (array['supervisor', 'staff'])
    or (public.cw_role(public.path_course_work(name)) = 'student' and not public.cw_student_locked(public.path_course_work(name)))
  )
);

-- 4) файл домашки: и преподаватель задания
create or replace function public.path_homework_can_delete(p text)
returns boolean language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if public.my_role() = 'admin' then return true; end if;
  if public.homework_is_mine(split_part(p, '/', 1)::uuid) then return true; end if;
  return split_part(p, '/', 2)::uuid = auth.uid()
    and not exists (select 1 from homework_submissions s where s.storage_path = p and s.status = 'graded');
exception when others then
  return false;
end $$;

-- 5) дипломная: запись о файле
drop policy if exists thesis_files_delete on public.thesis_files;
create policy thesis_files_delete on public.thesis_files for delete to authenticated using (
  public.my_role() = 'admin' or (uploaded_by = auth.uid() and public.thesis_can_write(thesis_id))
);

-- 6) портфолио: подтверждённое достижение
drop policy if exists portfolio_items_delete on public.portfolio_items;
create policy portfolio_items_delete on public.portfolio_items for delete to authenticated using (
  public.my_role() = 'admin' or (student_id = auth.uid() and verified_at is null)
);

-- 7) код родителя — не бессрочный
create or replace function public.invite_parent_limit()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.role <> 'parent' or new.student_id is null or auth.uid() is null or public.my_role() <> 'student' then
    return new;
  end if;
  if new.expires_at is null or new.expires_at > now() + interval '7 days' then
    new.expires_at := now() + interval '7 days';
  end if;
  if (select count(*) from profiles p where p.role = 'parent' and p.child_id = new.student_id) >= 2 then
    raise exception 'У студента уже два родителя' using errcode = 'P0001';
  end if;
  if exists (select 1 from invite_codes i where i.student_id = new.student_id and i.role = 'parent'
             and i.used_by is null and (i.expires_at is null or i.expires_at > now())) then
    raise exception 'Код для родителя уже создан' using errcode = 'P0001';
  end if;
  return new;
end $$;

-- 8) «в сети» — после 2FA
do $$
begin
  execute 'drop policy if exists portal_presence_read on realtime.messages';
  execute $p$create policy portal_presence_read on realtime.messages for select to authenticated
    using ((select realtime.topic()) = 'portal-presence' and realtime.messages.extension = 'presence' and (select public.mfa_ok()))$p$;
  execute 'drop policy if exists portal_presence_track on realtime.messages';
  execute $p$create policy portal_presence_track on realtime.messages for insert to authenticated
    with check ((select realtime.topic()) = 'portal-presence' and realtime.messages.extension = 'presence' and (select public.mfa_ok()))$p$;
exception when undefined_table or insufficient_privilege then
  raise notice 'realtime.messages недоступна — правила «в сети» пропущены';
end $$;

-- 9) баллы мероприятия: кнопка «Сохранить баллы» в отметке на мероприятии падала — колонка была закрыта.
--    Кто может ставить баллы, по-прежнему решают правило events_update_pin (автор/воспитательная/админ)
--    и триггер events_points_guard (преподаватель, воспитательная, админ).
grant update (points) on public.events to authenticated;
