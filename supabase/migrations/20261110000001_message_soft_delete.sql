-- Удаление сообщения как в WhatsApp: сообщение не исчезает, а остаётся заглушкой
-- «Вы удалили это сообщение» (у автора) / «Это сообщение удалено» (у остальных).
-- Текст и файл стираются, реакции, закрепы и избранное по нему снимаются. Удалить может только автор.

alter table public.messages add column if not exists deleted_at timestamptz;
alter table public.direct_messages add column if not exists deleted_at timestamptz;

-- охрана личных сообщений пропускает только «мягкое удаление» из функции ниже (флаг app.msg_delete)
create or replace function public.direct_messages_update_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_setting('app.msg_delete', true) = 'on' then
    return new;
  end if;
  if auth.uid() is not null and public.my_role() is distinct from 'admin'
     and (to_jsonb(new) - array['read_at', 'delivered_at']) <> (to_jsonb(old) - array['read_at', 'delivered_at']) then
    raise exception 'Можно только отметить сообщение прочитанным' using errcode = '42501';
  end if;
  return new;
end $$;

create or replace function public.message_soft_delete(p_kind text, p_id uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  perform set_config('app.msg_delete', 'on', true);
  if p_kind = 'dm' then
    update direct_messages set deleted_at = now(), content = '', file_url = null, file_type = null, file_name = null
    where id = p_id and sender_id = auth.uid() and deleted_at is null;
    get diagnostics n = row_count;
    if n > 0 then
      delete from direct_message_reactions where message_id = p_id;
      delete from message_pins where dm_id = p_id;
      delete from message_stars where dm_id = p_id;
    end if;
  elsif p_kind = 'group' then
    update messages set deleted_at = now(), content = '', file_url = null, file_type = null, file_name = null
    where id = p_id and sender_id = auth.uid() and deleted_at is null;
    get diagnostics n = row_count;
    if n > 0 then
      delete from message_reactions where message_id = p_id;
      delete from message_pins where msg_id = p_id;
      delete from message_stars where msg_id = p_id;
    end if;
  else
    raise exception 'Неверный тип чата' using errcode = 'P0001';
  end if;
  perform set_config('app.msg_delete', 'off', true);
  if n = 0 then
    raise exception 'Удалить можно только своё сообщение' using errcode = '42501';
  end if;
end $$;
revoke execute on function public.message_soft_delete(text, uuid) from public, anon;
grant execute on function public.message_soft_delete(text, uuid) to authenticated;

-- на удалённое сообщение нельзя поставить реакцию
create or replace function public.reaction_not_deleted()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if (tg_table_name = 'direct_message_reactions' and exists (select 1 from direct_messages where id = new.message_id and deleted_at is not null))
     or (tg_table_name = 'message_reactions' and exists (select 1 from messages where id = new.message_id and deleted_at is not null)) then
    raise exception 'Сообщение удалено' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function public.reaction_not_deleted() from public, anon, authenticated;
drop trigger if exists dm_reaction_not_deleted on public.direct_message_reactions;
create trigger dm_reaction_not_deleted before insert on public.direct_message_reactions for each row execute function public.reaction_not_deleted();
drop trigger if exists msg_reaction_not_deleted on public.message_reactions;
create trigger msg_reaction_not_deleted before insert on public.message_reactions for each row execute function public.reaction_not_deleted();

-- список чатов: последнее удалённое сообщение — метка [[deleted]] (интерфейс покажет «Сообщение удалено»),
-- удалённые не считаются непрочитанными
create or replace function public.get_chat_overview()
returns table (
  kind text, id uuid, name text, sub text, role text, avatar_url text, unread int,
  last_content text, last_at timestamptz, last_sender uuid, last_sender_name text,
  last_delivered timestamptz, last_read timestamptz
)
language sql stable security invoker set search_path = public as $$
  select 'group'::text, c.id, c.name, c.type::text, null::text, null::text,
    (select count(*)::int from messages m
      where m.channel_id = c.id and m.sender_id <> auth.uid() and m.deleted_at is null
        and m.created_at > coalesce(r.last_read_at, 'epoch'::timestamptz)),
    case when lm.deleted_at is not null then '[[deleted]]' else lm.content end, lm.created_at, lm.sender_id, lm.full_name, null::timestamptz, null::timestamptz
  from channels c
  left join channel_reads r on r.channel_id = c.id and r.user_id = auth.uid()
  left join lateral (
    select m.content, m.created_at, m.sender_id, m.deleted_at, p.full_name
    from messages m left join profiles p on p.id = m.sender_id
    where m.channel_id = c.id
    order by m.created_at desc limit 1
  ) lm on true
  union all
  select 'dm'::text, k.id, coalesce(k.full_name, k.email, '—'), null::text, k.role::text, k.avatar_url,
    (select count(*)::int from direct_messages d
      where d.sender_id = k.id and d.recipient_id = auth.uid() and d.read_at is null and d.deleted_at is null),
    case when ld.deleted_at is not null then '[[deleted]]' else ld.content end, ld.created_at, ld.sender_id, null::text, ld.delivered_at, ld.read_at
  from get_dm_contacts() k
  left join lateral (
    select d.content, d.created_at, d.sender_id, d.delivered_at, d.read_at, d.deleted_at
    from direct_messages d
    where (d.sender_id = auth.uid() and d.recipient_id = k.id)
       or (d.sender_id = k.id and d.recipient_id = auth.uid())
    order by d.created_at desc limit 1
  ) ld on true
$$;
revoke all on function public.get_chat_overview() from public, anon;
grant execute on function public.get_chat_overview() to authenticated;

notify pgrst, 'reload schema';
