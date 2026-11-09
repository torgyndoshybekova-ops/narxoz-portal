-- Список чатов одним запросом вместо N+1: для каждого канала и контакта —
-- последнее сообщение и число непрочитанных. SECURITY INVOKER — работают обычные RLS-политики,
-- функция видит ровно то же, что и пользователь.

create index if not exists dm_pair_time_idx on public.direct_messages (sender_id, recipient_id, created_at desc);
create index if not exists dm_unread_idx on public.direct_messages (recipient_id, sender_id) where read_at is null;

create or replace function public.get_chat_overview()
returns table (
  kind text, id uuid, name text, sub text, role text, avatar_url text, unread int,
  last_content text, last_at timestamptz, last_sender uuid, last_sender_name text,
  last_delivered timestamptz, last_read timestamptz
)
language sql stable security invoker set search_path = public as $$
  select 'group'::text, c.id, c.name, c.type::text, null::text, null::text,
    (select count(*)::int from messages m
      where m.channel_id = c.id and m.sender_id <> auth.uid()
        and m.created_at > coalesce(r.last_read_at, 'epoch'::timestamptz)),
    lm.content, lm.created_at, lm.sender_id, lm.full_name, null::timestamptz, null::timestamptz
  from channels c
  left join channel_reads r on r.channel_id = c.id and r.user_id = auth.uid()
  left join lateral (
    select m.content, m.created_at, m.sender_id, p.full_name
    from messages m left join profiles p on p.id = m.sender_id
    where m.channel_id = c.id
    order by m.created_at desc limit 1
  ) lm on true
  union all
  select 'dm'::text, k.id, coalesce(k.full_name, k.email, '—'), null::text, k.role::text, k.avatar_url,
    (select count(*)::int from direct_messages d
      where d.sender_id = k.id and d.recipient_id = auth.uid() and d.read_at is null),
    ld.content, ld.created_at, ld.sender_id, null::text, ld.delivered_at, ld.read_at
  from get_dm_contacts() k
  left join lateral (
    select d.content, d.created_at, d.sender_id, d.delivered_at, d.read_at
    from direct_messages d
    where (d.sender_id = auth.uid() and d.recipient_id = k.id)
       or (d.sender_id = k.id and d.recipient_id = auth.uid())
    order by d.created_at desc limit 1
  ) ld on true
$$;

revoke all on function public.get_chat_overview() from public, anon;
grant execute on function public.get_chat_overview() to authenticated;
