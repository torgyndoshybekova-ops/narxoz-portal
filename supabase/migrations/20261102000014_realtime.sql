-- Аудит Realtime: «печатает» в личке больше не пишет в базу (broadcast вместо таблицы),
-- каналы «в сети» и «печатает» закрыты: войти могут только вошедшие в портал,
-- а в канал переписки — только двое её участников.

-- 1. typing_status больше не используется: убираем из рассылки изменений и закрываем запись
do $$
begin
  if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'typing_status') then
    alter publication supabase_realtime drop table public.typing_status;
  end if;
end $$;
drop policy if exists typing_status_write on public.typing_status;
revoke insert, update, delete on public.typing_status from anon, authenticated;

-- 2. Правила закрытых каналов Realtime (таблица realtime.messages есть в Supabase; в чистом Postgres пропускаем)
do $$
begin
  if to_regclass('realtime.messages') is null then
    raise notice 'realtime.messages нет — правила каналов пропущены';
    return;
  end if;

  -- в Supabase правила доступа на realtime.messages уже включены, а владелец таблицы — сам Realtime;
  -- включаем только если вдруг выключены (иначе «must be owner of table messages»)
  if not (select relrowsecurity from pg_class where oid = 'realtime.messages'::regclass) then
    execute 'alter table realtime.messages enable row level security';
  end if;

  -- «в сети»: общий канал, только для вошедших
  execute 'drop policy if exists portal_presence_read on realtime.messages';
  execute $p$create policy portal_presence_read on realtime.messages for select to authenticated
    using ((select realtime.topic()) = 'portal-presence' and realtime.messages.extension = 'presence')$p$;
  execute 'drop policy if exists portal_presence_track on realtime.messages';
  execute $p$create policy portal_presence_track on realtime.messages for insert to authenticated
    with check ((select realtime.topic()) = 'portal-presence' and realtime.messages.extension = 'presence')$p$;

  -- «печатает» в личке: канал typing-dm:<id1>-<id2>, только для этих двоих
  execute 'drop policy if exists typing_dm_read on realtime.messages';
  execute $p$create policy typing_dm_read on realtime.messages for select to authenticated
    using ((select realtime.topic()) like 'typing-dm:%' and realtime.messages.extension = 'broadcast'
           and strpos((select realtime.topic()), (select auth.uid())::text) > 0)$p$;
  execute 'drop policy if exists typing_dm_send on realtime.messages';
  execute $p$create policy typing_dm_send on realtime.messages for insert to authenticated
    with check ((select realtime.topic()) like 'typing-dm:%' and realtime.messages.extension = 'broadcast'
                and strpos((select realtime.topic()), (select auth.uid())::text) > 0)$p$;
end $$;
