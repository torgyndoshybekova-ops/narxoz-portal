-- Повторный аудит раздела «Воспитательная работа».

-- 1) Модерация чатов: воспитательная работа видит и чистит только официальные чаты групп,
--    а не личные группы, которые пользователи создают сами (type = 'custom').
create or replace function public.can_view_channel(p_channel_id uuid, p_user_id uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (
    select 1 from channels c
    where c.id = p_channel_id
      and (
        (select role from profiles where id = p_user_id) = 'admin'
        or ((select role from profiles where id = p_user_id) = 'educator' and c.type <> 'custom')
        or (c.type = 'teachers_only' and (select role from profiles where id = p_user_id) = 'teacher')
        or (c.type = 'students_only' and (select role from profiles where id = p_user_id) = 'student')
        or (
          c.type = 'parents_only' and (
            ((select role from profiles where id = p_user_id) = 'parent'
              and c.group_id = (select group_id from profiles where id = (select child_id from profiles where id = p_user_id)))
            or ((select role from profiles where id = p_user_id) = 'teacher'
              and exists (select 1 from teacher_subjects ts where ts.teacher_id = p_user_id and ts.group_id = c.group_id))
            or ((select role from profiles where id = p_user_id) = 'student'
              and c.group_id = (select group_id from profiles where id = p_user_id))
          )
        )
        or (c.type = 'custom' and exists (select 1 from channel_members cm where cm.channel_id = c.id and cm.user_id = p_user_id))
      )
  );
$$;

drop policy if exists channels_select_educator on public.channels;
create policy channels_select_educator on public.channels for select to authenticated
  using (public.my_role() = 'educator' and type <> 'custom');

drop policy if exists messages_delete_moderator on public.messages;
create policy messages_delete_moderator on public.messages for delete to authenticated
  using (public.my_role() = 'educator' and exists (select 1 from channels c where c.id = channel_id and c.type <> 'custom'));

-- 2) Отчёт куратора нельзя «перенести» в чужую группу через UPDATE
drop policy if exists curator_hours_update on public.curator_hours;
create policy curator_hours_update on public.curator_hours for update to authenticated
  using (curator_id = auth.uid() or public.my_role() in ('educator', 'admin'))
  with check (
    public.my_role() in ('educator', 'admin')
    or (curator_id = auth.uid() and exists (select 1 from groups g where g.id = group_id and g.homeroom_teacher_id = auth.uid()))
  );

-- 3) Бывший куратор (группу передали другому) больше не может удалять записи по чужому теперь студенту
drop policy if exists support_actions_delete on public.support_actions;
create policy support_actions_delete on public.support_actions for delete to authenticated
  using (
    public.my_role() in ('educator', 'admin')
    or (author_id = auth.uid() and exists (select 1 from support_cases c where c.id = case_id and public.can_support(c.student_id)))
  );

-- 4) В карточке нельзя подменить студента, автора и дату открытия
create or replace function public.support_cases_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.student_id <> old.student_id then
    raise exception 'Нельзя менять студента в карточке' using errcode = 'P0001';
  end if;
  new.opened_by := old.opened_by;
  new.created_at := old.created_at;
  if new.status = 'closed' and old.status = 'open' then new.closed_at := now(); end if;
  if new.status = 'open' then new.closed_at := null; end if;
  return new;
end $$;

-- 5) Меняющийся QR: код обновляется каждые 30 секунд, фото QR, отправленное другу, быстро перестаёт работать.
--    Предыдущий код действует ещё 20 секунд, чтобы не подвести тех, кто сканировал в момент смены.
alter table public.event_checkin_keys add column if not exists prev_code text;
alter table public.event_checkin_keys add column if not exists prev_until timestamptz;

create or replace function public.open_event_checkin(p_event uuid, p_minutes int default 30)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_code text := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  v_until timestamptz := now() + make_interval(mins => greatest(5, least(coalesce(p_minutes, 30), 240)));
begin
  if not public.can_manage_event(p_event) then
    raise exception 'Нет доступа к отметке этого мероприятия' using errcode = '42501';
  end if;
  insert into event_checkin_keys (event_id, code, open_until, created_by)
  values (p_event, v_code, v_until, auth.uid())
  on conflict (event_id) do update set code = excluded.code, open_until = excluded.open_until, created_by = excluded.created_by,
    created_at = now(), prev_code = null, prev_until = null;
  return jsonb_build_object('code', v_code, 'open_until', v_until);
end $$;

create or replace function public.rotate_event_checkin(p_event uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_code text := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  k record;
begin
  if not public.can_manage_event(p_event) then
    raise exception 'Нет доступа к отметке этого мероприятия' using errcode = '42501';
  end if;
  update event_checkin_keys
     set prev_code = code, prev_until = now() + interval '20 seconds', code = v_code
   where event_id = p_event and open_until > now()
  returning code, open_until into k;
  if k is null then
    raise exception 'Отметка на это мероприятие уже закрыта' using errcode = 'P0001';
  end if;
  return jsonb_build_object('code', k.code, 'open_until', k.open_until);
end $$;

create or replace function public.event_checkin(p_event uuid, p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  k record;
  ev record;
  n int;
  c text := upper(trim(coalesce(p_code, '')));
begin
  if public.my_role() is distinct from 'student' then
    raise exception 'Отметиться на мероприятии может только студент' using errcode = '42501';
  end if;
  select count(*) into n from event_checkin_attempts where user_id = auth.uid() and created_at > now() - interval '10 minutes';
  if n >= 20 then
    raise exception 'Слишком много попыток. Подождите несколько минут.' using errcode = 'P0001';
  end if;
  insert into event_checkin_attempts (user_id) values (auth.uid());
  -- старые попытки не нужны
  delete from event_checkin_attempts where created_at < now() - interval '1 day';

  select title, points into ev from events where id = p_event;
  if not found then
    raise exception 'Мероприятие не найдено' using errcode = 'P0001';
  end if;
  select * into k from event_checkin_keys where event_id = p_event;
  if k is null or not (k.code = c or (k.prev_code = c and k.prev_until > now())) then
    raise exception 'Неверный код отметки' using errcode = 'P0001';
  end if;
  if k.open_until < now() then
    raise exception 'Отметка на это мероприятие уже закрыта' using errcode = 'P0001';
  end if;
  insert into event_checkins (event_id, user_id, method) values (p_event, auth.uid(), 'qr')
  on conflict (event_id, user_id) do nothing;
  get diagnostics n = row_count;
  return jsonb_build_object('title', ev.title, 'points', ev.points, 'already', n = 0);
end $$;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;

notify pgrst, 'reload schema';
