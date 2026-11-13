-- Админы своих групп (чаты, созданные пользователями, type = 'custom').
-- Создатель назначает админов из участников. Админ может: менять название и описание, добавлять участников,
-- удалять обычных участников (не создателя и не других админов), закреплять сообщения.
-- Удалить группу и назначать/снимать админов — только создатель (и администратор портала).

set lock_timeout = '5s';

alter table public.channel_members add column if not exists is_admin boolean not null default false;

create or replace function public.is_channel_admin(p_channel uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from channels where id = p_channel and created_by = auth.uid())
      or exists (select 1 from channel_members where channel_id = p_channel and user_id = auth.uid() and is_admin)
      or public.my_role() = 'admin'
$$;
revoke execute on function public.is_channel_admin(uuid) from public, anon;
grant execute on function public.is_channel_admin(uuid) to authenticated;

-- права на строку участника: кто кого может удалить
create or replace function public.can_remove_member(p_channel uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select p_user = auth.uid()                       -- выйти сам
      or public.is_channel_creator(p_channel)      -- создатель — кого угодно
      or public.my_role() = 'admin'
      or (public.is_channel_admin(p_channel)       -- админ — только обычного участника
          and not exists (select 1 from channels where id = p_channel and created_by = p_user)
          and not exists (select 1 from channel_members where channel_id = p_channel and user_id = p_user and is_admin))
$$;
revoke execute on function public.can_remove_member(uuid, uuid) from public, anon;
grant execute on function public.can_remove_member(uuid, uuid) to authenticated;

drop policy if exists channel_members_insert_by_creator on public.channel_members;
create policy channel_members_insert_by_creator on public.channel_members for insert with check (
  public.is_channel_admin(channel_id)
  and (user_id = auth.uid() or public.can_message(auth.uid(), user_id)));

drop policy if exists channel_members_delete_own_or_creator on public.channel_members;
create policy channel_members_delete_own_or_creator on public.channel_members for delete using (
  public.can_remove_member(channel_id, user_id));

-- менять строку участника (назначить/снять админа) — создатель или администратор портала
drop policy if exists channel_members_update_admin on public.channel_members;
create policy channel_members_update_admin on public.channel_members for update using (
  public.is_channel_creator(channel_id) or public.my_role() = 'admin')
  with check (public.is_channel_creator(channel_id) or public.my_role() = 'admin');

-- нельзя: добавить сразу админом (если не создатель), поменять группу/человека у строки
create or replace function public.channel_members_guard()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then return new; end if;
  if tg_op = 'INSERT' then
    if new.is_admin and not (public.is_channel_creator(new.channel_id) or public.my_role() = 'admin') then
      new.is_admin := false;
    end if;
  elsif new.channel_id <> old.channel_id or new.user_id <> old.user_id then
    raise exception 'Можно только назначить или снять админа' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function public.channel_members_guard() from public, anon, authenticated;
drop trigger if exists channel_members_guard on public.channel_members;
create trigger channel_members_guard before insert or update on public.channel_members
  for each row execute function public.channel_members_guard();

-- название и описание — создатель или админ группы; создателя и тип группы не меняет никто, кроме администратора
drop policy if exists channels_update_own_custom on public.channels;
create policy channels_update_own_custom on public.channels for update using (
  type = 'custom' and public.is_channel_admin(id))
  with check (type = 'custom' and public.is_channel_admin(id));

create or replace function public.channels_guard()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or public.my_role() = 'admin' then return new; end if;
  if new.created_by is distinct from old.created_by or new.type is distinct from old.type or new.group_id is distinct from old.group_id then
    raise exception 'Можно менять только название и описание группы' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function public.channels_guard() from public, anon, authenticated;
drop trigger if exists channels_guard on public.channels;
create trigger channels_guard before update on public.channels
  for each row execute function public.channels_guard();

-- закреплять сообщения в своей группе — создатель и админы
create or replace function public.can_pin_channel(p_channel uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from channels c
    where c.id = p_channel
      and public.can_view_channel(c.id, auth.uid())
      and (
        (c.type = 'custom' and public.is_channel_admin(c.id))
        or (c.type <> 'custom' and public.my_role() in ('admin', 'educator', 'teacher'))
        or public.my_role() = 'admin'
      )
  )
$$;

notify pgrst, 'reload schema';
