-- Аудит безопасности: закрываем найденные дыры.
-- 1) Временные политики «для realtime» с условием true открывали ВСЕ личные и групповые сообщения
--    любому вошедшему пользователю (а групповые — даже без входа). Realtime учитывает обычные политики RLS,
--    поэтому широкие политики не нужны.

-- ---------- личные сообщения ----------
drop policy if exists "Allow read realtime direct_messages" on public.direct_messages;
-- остаётся direct_messages_select_own: читать может только отправитель или получатель

-- ---------- групповые сообщения ----------
drop policy if exists "Allow read realtime messages" on public.messages;
drop policy if exists messages_select_unified on public.messages;
drop policy if exists "Allow select for channel members" on public.messages;
drop policy if exists messages_select_access on public.messages;
create policy messages_select_access on public.messages for select to authenticated
  using (
    public.can_view_channel(channel_id, auth.uid())
    or exists (select 1 from public.channels c where c.id = messages.channel_id and c.created_by = auth.uid())
  );

-- ---------- реакции в группах ----------
drop policy if exists "Enable all for message_reactions" on public.message_reactions;
drop policy if exists "Allow read realtime message_reactions" on public.message_reactions;
drop policy if exists message_reactions_select on public.message_reactions;
drop policy if exists message_reactions_write on public.message_reactions;
create policy message_reactions_select on public.message_reactions for select to authenticated
  using (exists (select 1 from public.messages m where m.id = message_reactions.message_id and public.can_view_channel(m.channel_id, auth.uid())));
create policy message_reactions_write on public.message_reactions for all to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.messages m where m.id = message_reactions.message_id and public.can_view_channel(m.channel_id, auth.uid()))
  );

-- ---------- реакции в личке ----------
drop policy if exists "Enable all for direct_message_reactions" on public.direct_message_reactions;
drop policy if exists "Allow read realtime direct_message_reactions" on public.direct_message_reactions;
drop policy if exists dm_reactions_select on public.direct_message_reactions;
drop policy if exists dm_reactions_write on public.direct_message_reactions;
create policy dm_reactions_select on public.direct_message_reactions for select to authenticated
  using (exists (
    select 1 from public.direct_messages d
    where d.id = direct_message_reactions.message_id and auth.uid() in (d.sender_id, d.recipient_id)
  ));
create policy dm_reactions_write on public.direct_message_reactions for all to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.direct_messages d
      where d.id = direct_message_reactions.message_id and auth.uid() in (d.sender_id, d.recipient_id)
    )
  );

-- ---------- «печатает» ----------
-- раньше любой пользователь видел все строки (и по ним — кто с кем переписывается) и мог писать за других
drop policy if exists "Allow all on typing_status" on public.typing_status;
drop policy if exists typing_status_select on public.typing_status;
create policy typing_status_select on public.typing_status for select to authenticated
  using (
    (scope = 'dm' and strpos(scope_id, auth.uid()::text) > 0)
    or (scope = 'channel' and scope_id ~* '^[0-9a-f-]{36}$' and public.can_view_channel(scope_id::uuid, auth.uid()))
  );
-- запись: typing_status_write (только свои строки) остаётся

-- ---------- вложения в чатах ----------
-- файлы личной переписки — только участникам, групп — только тем, кто видит канал
create or replace function public.chat_attachment_allowed(p text)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when split_part(p, '/', 1) like 'dm-%' then strpos(split_part(p, '/', 1), auth.uid()::text) > 0
    when split_part(p, '/', 1) ~* '^group-[0-9a-f-]{36}$' then public.can_view_channel(substr(split_part(p, '/', 1), 7)::uuid, auth.uid())
    else false
  end
$$;
drop policy if exists chat_attachments_insert on storage.objects;
create policy chat_attachments_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-attachments' and public.chat_attachment_allowed(name));
drop policy if exists chat_attachments_read on storage.objects;
create policy chat_attachments_read on storage.objects for select to authenticated
  using (bucket_id = 'chat-attachments' and public.chat_attachment_allowed(name));

-- ---------- профиль: стрик нельзя «накрутить» себе вручную ----------
create or replace function public.protect_profile_fields()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare
  k text;
  allowed text[] := '{}';
begin
  if auth.uid() is null or public.my_role() = 'admin' then
    return new;
  end if;
  -- завуч может менять у студентов только группу и признак старосты
  if public.my_role() = 'deputy' and old.role = 'student' and old.id <> auth.uid() then
    allowed := array['group_id', 'is_group_monitor'];
  end if;
  -- стрик меняет только функция bump_streak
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

create or replace function public.bump_streak()
returns table(streak_count integer, longest_streak integer, is_new_day boolean)
language plpgsql security definer set search_path = public as $$
declare
  v_last date;
  v_streak int;
  v_longest int;
  v_today date := (now() at time zone 'Asia/Almaty')::date;
begin
  if auth.uid() is null then
    return;
  end if;
  select p.last_active_date, p.streak_count, p.longest_streak
    into v_last, v_streak, v_longest
  from profiles p where p.id = auth.uid();

  if v_last = v_today then
    return query select v_streak, v_longest, false;
    return;
  elsif v_last = v_today - 1 then
    v_streak := coalesce(v_streak, 0) + 1;
  else
    v_streak := 1;
  end if;
  v_longest := greatest(coalesce(v_longest, 0), v_streak);

  perform set_config('app.bump_streak', 'on', true);
  update profiles p
    set streak_count = v_streak, longest_streak = v_longest, last_active_date = v_today
    where p.id = auth.uid();
  perform set_config('app.bump_streak', 'off', true);

  return query select v_streak, v_longest, true;
end;
$$;

-- ---------- сданное ДЗ: студент правит только свой ответ ----------
create or replace function public.homework_sub_student_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and auth.uid() = old.student_id
     and coalesce(public.my_role(), '') not in ('admin', 'teacher', 'deputy') then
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
end;
$$;
drop trigger if exists homework_sub_student_guard on public.homework_submissions;
create trigger homework_sub_student_guard before update on public.homework_submissions
  for each row execute function public.homework_sub_student_guard();

-- ---------- функции: без входа вызвать нельзя ----------
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
alter default privileges in schema public revoke execute on functions from public, anon;

notify pgrst, 'reload schema';

-- ---------- ссылки на файлы: только http(s), чтобы нельзя было подсунуть javascript:-ссылку ----------
alter table public.messages drop constraint if exists messages_file_url_http;
alter table public.messages add constraint messages_file_url_http check (file_url is null or file_url ~* '^https?://') not valid;
alter table public.direct_messages drop constraint if exists direct_messages_file_url_http;
alter table public.direct_messages add constraint direct_messages_file_url_http check (file_url is null or file_url ~* '^https?://') not valid;
alter table public.books drop constraint if exists books_pdf_url_http;
alter table public.books add constraint books_pdf_url_http check (pdf_url is null or pdf_url = '' or pdf_url ~* '^https?://') not valid;

notify pgrst, 'reload schema';
