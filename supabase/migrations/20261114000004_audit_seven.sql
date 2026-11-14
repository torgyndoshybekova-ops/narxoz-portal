-- Аудит №7.
--  1) «Печатает…» в групповых чатах — закрытый канал typing-group:<id>, слушать и писать могут только участники
--     (can_view_channel); typing-dm — строгий формат темы и 2FA.
--  2) Куратором группы может быть только преподаватель.
--  3) Файл оценённой домашней работы студент удалить не может.
--  4) Курсовая после сдачи/защиты: студент не удаляет файлы и не снимает галочки этапов.
--  5) Дипломная после защиты: студент ничего не меняет, руководитель — только итог защиты.
--  6) Смены охраны и журнал ключей: время начала, ключ, кто взял — неизменны; закрытую смену не открыть заново.
--  7) Заказ книг — только студент или преподаватель; при отмене заявки служебные поля не меняются.
--  8) is_channel_member / is_group_member / can_message — только про себя.
set lock_timeout = '5s';

-- 1) Realtime
do $$
begin
  execute 'drop policy if exists typing_group_read on realtime.messages';
  execute $p$create policy typing_group_read on realtime.messages for select to authenticated
    using ((select realtime.topic()) like 'typing-group:%' and realtime.messages.extension = 'broadcast'
           and (select public.mfa_ok())
           and public.can_view_channel(public.try_uuid(substr((select realtime.topic()), 14)), (select auth.uid())))$p$;
  execute 'drop policy if exists typing_group_send on realtime.messages';
  execute $p$create policy typing_group_send on realtime.messages for insert to authenticated
    with check ((select realtime.topic()) like 'typing-group:%' and realtime.messages.extension = 'broadcast'
                and (select public.mfa_ok())
                and public.can_view_channel(public.try_uuid(substr((select realtime.topic()), 14)), (select auth.uid())))$p$;
  -- личка: тема ровно typing-dm:<uuid>-<uuid>, и один из двух — я
  execute 'drop policy if exists typing_dm_read on realtime.messages';
  execute $p$create policy typing_dm_read on realtime.messages for select to authenticated
    using ((select realtime.topic()) ~ '^typing-dm:[0-9a-f-]{36}-[0-9a-f-]{36}$' and realtime.messages.extension = 'broadcast'
           and (select public.mfa_ok())
           and (substr((select realtime.topic()), 11, 36) = (select auth.uid())::text or substr((select realtime.topic()), 48, 36) = (select auth.uid())::text))$p$;
  execute 'drop policy if exists typing_dm_send on realtime.messages';
  execute $p$create policy typing_dm_send on realtime.messages for insert to authenticated
    with check ((select realtime.topic()) ~ '^typing-dm:[0-9a-f-]{36}-[0-9a-f-]{36}$' and realtime.messages.extension = 'broadcast'
                and (select public.mfa_ok())
                and (substr((select realtime.topic()), 11, 36) = (select auth.uid())::text or substr((select realtime.topic()), 48, 36) = (select auth.uid())::text))$p$;
exception when undefined_table or insufficient_privilege then
  raise notice 'realtime.messages недоступна — правила каналов пропущены';
end $$;

-- 2) куратор — только преподаватель
create or replace function public.groups_homeroom_guard()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.homeroom_teacher_id is not null and new.homeroom_teacher_id is distinct from old.homeroom_teacher_id
     and not exists (select 1 from profiles p where p.id = new.homeroom_teacher_id and p.role = 'teacher') then
    raise exception 'Куратором группы может быть только преподаватель' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists groups_homeroom_guard on public.groups;
create trigger groups_homeroom_guard before insert or update of homeroom_teacher_id on public.groups
  for each row execute function public.groups_homeroom_guard();

-- 3) файл оценённой домашней работы
create or replace function public.path_homework_can_delete(p text)
returns boolean language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if public.my_role() = 'admin' then return true; end if;
  return split_part(p, '/', 2)::uuid = auth.uid()
    and not exists (select 1 from homework_submissions s where s.storage_path = p and s.status = 'graded');
exception when others then
  return false;
end $$;

-- 4) курсовая: после сдачи/защиты студент ничего не удаляет и не снимает этапы
create or replace function public.cw_student_locked(p_work uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select w.status in ('submitted', 'defended') from course_works w where w.id = p_work), false)
$$;
drop policy if exists cws_student_done on public.course_work_stages;
create policy cws_student_done on public.course_work_stages for update to authenticated
  using (public.cw_role(work_id) = 'student' and not public.cw_student_locked(work_id))
  with check (public.cw_role(work_id) = 'student' and not public.cw_student_locked(work_id));
drop policy if exists cwf_delete on public.course_work_files;
create policy cwf_delete on public.course_work_files for delete to authenticated using (
  public.cw_role(work_id) = any (array['supervisor', 'staff'])
  or (uploaded_by = auth.uid() and not public.cw_student_locked(work_id))
);
drop policy if exists coursework_delete on storage.objects;
create policy coursework_delete on storage.objects for delete to authenticated using (
  bucket_id = 'coursework' and (
    public.cw_role(public.path_course_work(name)) = any (array['supervisor', 'staff'])
    or (public.cw_role(public.path_course_work(name)) = 'student' and owner_id = (select auth.uid())::text
        and not public.cw_student_locked(public.path_course_work(name)))
  )
);

-- 5) дипломная после защиты
create or replace function public.thesis_can_write(t uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.theses th
    where th.id = t and (
      public.my_role() = 'admin'
      or (th.student_id = auth.uid() and th.status <> 'defended')
      or th.supervisor_id = auth.uid()
    )
  );
$$;
create or replace function public.theses_guard()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.student_id is distinct from old.student_id then
    raise exception 'student_id cannot be changed';
  end if;
  if auth.uid() is not null and public.my_role() <> 'admin' and old.status = 'defended' then
    if old.student_id = auth.uid() then
      raise exception 'Дипломная уже защищена — изменить её нельзя' using errcode = 'P0001';
    end if;
    -- руководитель после защиты правит только итог: оценку/дату (defended ↔ approved)
    if new.status not in ('approved', 'defended') or new.title is distinct from old.title then
      raise exception 'Дипломная уже защищена — можно поправить только итог защиты' using errcode = 'P0001';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;

-- 6) охрана
create or replace function public.shifts_guard()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or public.my_role() = 'admin' then return new; end if;
  if new.guard_id <> old.guard_id or new.started_at <> old.started_at then
    raise exception 'Начало смены и охранника менять нельзя' using errcode = 'P0001';
  end if;
  if old.ended_at is not null and (new.ended_at is distinct from old.ended_at or new.notes is distinct from old.notes) then
    raise exception 'Смена уже закрыта' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists shifts_guard on public.shifts;
create trigger shifts_guard before update on public.shifts for each row execute function public.shifts_guard();

create or replace function public.key_logs_guard()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or public.my_role() = 'admin' then return new; end if;
  if new.key_id <> old.key_id or new.taken_by is distinct from old.taken_by or new.taken_by_name is distinct from old.taken_by_name
     or new.guard_id <> old.guard_id or new.issued_at <> old.issued_at then
    raise exception 'Запись о выдаче ключа менять нельзя — можно только отметить возврат' using errcode = 'P0001';
  end if;
  if old.returned_at is not null and new.returned_at is distinct from old.returned_at then
    raise exception 'Возврат ключа уже отмечен' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists key_logs_guard on public.key_logs;
create trigger key_logs_guard before update on public.key_logs for each row execute function public.key_logs_guard();

-- 7) библиотека
drop policy if exists book_loans_insert on public.book_loans;
create policy book_loans_insert on public.book_loans for insert to authenticated
  with check (student_id = auth.uid() and status = 'requested' and public.my_role() in ('student', 'teacher'));
create or replace function public.book_loans_cancel_guard()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  -- читатель отменяет заявку: меняется только статус
  if auth.uid() is not null and old.student_id = auth.uid() and public.my_role() not in ('library', 'admin')
     and (new.librarian_id is distinct from old.librarian_id or new.due_date is distinct from old.due_date
          or new.reject_reason is distinct from old.reject_reason or new.issued_at is distinct from old.issued_at
          or new.approved_at is distinct from old.approved_at or new.returned_at is distinct from old.returned_at) then
    raise exception 'При отмене заявки можно изменить только статус' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists book_loans_cancel_guard on public.book_loans;
create trigger book_loans_cancel_guard before update on public.book_loans for each row execute function public.book_loans_cancel_guard();

-- 8) только про себя
create or replace function public.is_channel_member(p_channel_id uuid, p_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select (auth.uid() is null or p_user_id = auth.uid())
     and exists (select 1 from channel_members where channel_id = p_channel_id and user_id = p_user_id);
$$;
create or replace function public.is_group_member(p_channel_id uuid, p_user_id uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select (auth.uid() is null or p_user_id = auth.uid()) and (
    exists (select 1 from public.channel_members where channel_id = p_channel_id and user_id = p_user_id)
    or exists (select 1 from public.channels where id = p_channel_id and type in ('public', 'general'))
  );
$$;
CREATE OR REPLACE FUNCTION public.can_message(a uuid, b uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY INVOKER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- спрашивать можно только про себя (или сервер без пользователя): иначе это «оракул» чужих связей
  select (auth.uid() is null or a = auth.uid() or b = auth.uid()) and coalesce((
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
    or ((select role from pa) = 'director' and (select role from pb) in ('admin', 'teacher', 'director', 'deputy'))
    or ((select role from pb) = 'director' and (select role from pa) in ('admin', 'teacher', 'deputy'))
    -- завуч: с администратором, директором и преподавателями — в обе стороны
    or ((select role from pa) = 'deputy' and (select role from pb) in ('admin', 'director', 'teacher', 'deputy'))
    or ((select role from pb) = 'deputy' and (select role from pa) in ('admin', 'teacher'))
    -- воспитательная часть и регистратор: с администрацией и преподавателями — в обе стороны,
    -- со студентами и родителями — тоже (по воспитательным вопросам и вопросам приёма)
    or ((select role from pa) in ('educator', 'registrar') and (select role from pb) in ('admin', 'director', 'deputy', 'teacher', 'educator', 'registrar', 'student', 'parent'))
    or ((select role from pb) in ('educator', 'registrar') and (select role from pa) in ('admin', 'director', 'deputy', 'teacher', 'student', 'parent'))
    -- медпункт, психолог, соцпедагог: с администрацией, преподавателями, студентами и родителями — в обе стороны
    or ((select role from pa) in ('nurse', 'psychologist', 'social_ped') and (select role from pb) in ('admin', 'director', 'deputy', 'educator', 'teacher', 'student', 'parent', 'nurse', 'psychologist', 'social_ped'))
    or ((select role from pb) in ('nurse', 'psychologist', 'social_ped') and (select role from pa) in ('admin', 'director', 'deputy', 'educator', 'teacher', 'student', 'parent'))
    -- IT-техник: с администрацией, преподавателями и старостами (по заявкам) — в обе стороны
    or ((select role from pa) = 'tech' and ((select role from pb) in ('admin', 'director', 'deputy', 'educator', 'teacher', 'tech')
        or ((select role from pb) = 'student' and exists (select 1 from profiles x where x.id = b and x.is_group_monitor))))
    or ((select role from pb) = 'tech' and ((select role from pa) in ('admin', 'director', 'deputy', 'educator', 'teacher')
        or ((select role from pa) = 'student' and (select is_monitor from pa))))
    -- SMM: с администрацией, воспитательной частью и преподавателями — в обе стороны
    or ((select role from pa) = 'smm' and (select role from pb) in ('admin', 'director', 'deputy', 'educator', 'teacher', 'smm'))
    or ((select role from pb) = 'smm' and (select role from pa) in ('admin', 'director', 'deputy', 'educator', 'teacher'))
    -- столовая: с администрацией — в обе стороны
    or ((select role from pa) = 'canteen' and (select role from pb) in ('admin', 'director', 'deputy'))
    or ((select role from pb) = 'canteen' and (select role from pa) in ('admin', 'director', 'deputy'))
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
  ), false)
$function$;
