-- Звонки внутри портала (голос и видео, один на один).
--  1) calls — журнал звонков. Звонить можно только тому, кому можно писать в личку (can_message).
--     Видят звонок только двое его участников. Удалять нельзя, менять — только статус по правилам (триггер).
--  2) Голос и видео идут напрямую между устройствами (WebRTC); через базу — только служебные сигналы
--     в закрытом канале Realtime call:<id>, войти в который могут только участники идущего звонка.
--  3) Уведомление (и push) «Вам звонят» — тому, кому звонят.
set lock_timeout = '5s';

-- ===== 1) таблица =====
create table if not exists public.calls (
  id uuid primary key default gen_random_uuid(),
  caller_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  callee_id uuid not null references public.profiles(id) on delete cascade,
  video boolean not null default false,
  status text not null default 'ringing'
    check (status in ('ringing', 'accepted', 'declined', 'busy', 'missed', 'cancelled', 'ended')),
  created_at timestamptz not null default now(),
  answered_at timestamptz,
  ended_at timestamptz,
  constraint calls_not_self check (caller_id <> callee_id)
);
alter table public.calls enable row level security;
create index if not exists calls_callee_idx on public.calls (callee_id, created_at desc);
create index if not exists calls_caller_idx on public.calls (caller_id, created_at desc);

revoke all on public.calls from anon;
revoke delete, truncate on public.calls from authenticated;

drop policy if exists calls_select on public.calls;
create policy calls_select on public.calls for select to authenticated
  using ((select auth.uid()) in (caller_id, callee_id));
-- позвонить: только от своего имени и только тому, кому можно писать
drop policy if exists calls_insert on public.calls;
create policy calls_insert on public.calls for insert to authenticated
  with check (caller_id = (select auth.uid()) and public.can_message(caller_id, callee_id));
-- менять (что именно — проверяет триггер): только участники
drop policy if exists calls_update on public.calls;
create policy calls_update on public.calls for update to authenticated
  using ((select auth.uid()) in (caller_id, callee_id))
  with check ((select auth.uid()) in (caller_id, callee_id));
drop policy if exists mfa_gate on public.calls;
create policy mfa_gate on public.calls as restrictive for all to authenticated
  using ((select public.mfa_ok())) with check ((select public.mfa_ok()));

-- ===== правила статусов =====
--  ringing  → accepted / declined / busy — только тот, кому звонят (и пока звонок свежий, до 90 секунд)
--  ringing  → cancelled — только звонящий; ringing → missed — любой из двоих (никто не ответил)
--  accepted → ended — любой из двоих
create or replace function public.calls_guard()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  me uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    new.status := 'ringing';
    new.created_at := now();
    new.answered_at := null;
    new.ended_at := null;
    return new;
  end if;
  if me is null then return new; end if; -- служебные операции
  if new.caller_id <> old.caller_id or new.callee_id <> old.callee_id
     or new.video <> old.video or new.created_at <> old.created_at then
    raise exception 'Звонок изменить нельзя' using errcode = 'P0001';
  end if;
  if new.status = old.status then
    new.answered_at := old.answered_at;
    new.ended_at := old.ended_at;
    return new;
  end if;
  if old.status = 'ringing' and new.status in ('accepted', 'declined', 'busy') and me = old.callee_id then
    if new.status = 'accepted' and old.created_at < now() - interval '90 seconds' then
      raise exception 'Звонок уже завершён' using errcode = 'P0001';
    end if;
  elsif old.status = 'ringing' and new.status = 'cancelled' and me = old.caller_id then
    null;
  elsif old.status = 'ringing' and new.status = 'missed' then
    null;
  elsif old.status = 'accepted' and new.status = 'ended' then
    null;
  else
    raise exception 'Недопустимое изменение звонка' using errcode = 'P0001';
  end if;
  new.answered_at := case when new.status = 'accepted' then now() else old.answered_at end;
  new.ended_at := case when new.status = 'accepted' then null else now() end;
  return new;
end $$;
revoke execute on function public.calls_guard() from public, anon, authenticated;
drop trigger if exists calls_guard on public.calls;
create trigger calls_guard before insert or update on public.calls
  for each row execute function public.calls_guard();

-- защита от «звонков-спама»: не больше 10 вызовов за 10 минут от одного человека
drop trigger if exists calls_rate on public.calls;
create trigger calls_rate before insert on public.calls
  for each row execute function public.enforce_rate_limit('caller_id', '600', '10', 'Слишком много звонков. Подождите несколько минут.');

-- ===== 3) уведомление «Вам звонят» (отсюда же уходит push) =====
create or replace function public.calls_notify()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  who text;
begin
  select coalesce(nullif(btrim(full_name), ''), 'Пользователь') into who from profiles where id = new.caller_id;
  insert into notifications (user_id, title, message, link)
  values (new.callee_id,
          case when new.video then 'Видеозвонок' else 'Звонок' end,
          coalesce(who, 'Пользователь') || ' звонит вам',
          '/messages/dm/' || new.caller_id::text);
  return new;
end $$;
revoke execute on function public.calls_notify() from public, anon, authenticated;
drop trigger if exists calls_notify on public.calls;
create trigger calls_notify after insert on public.calls
  for each row execute function public.calls_notify();

-- изменения звонков приходят участникам через Realtime (правила чтения — те же, что выше)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'calls') then
    execute 'alter publication supabase_realtime add table public.calls';
  end if;
end $$;

-- ===== 2) закрытый канал сигналов call:<id> =====
-- войти можно только участнику звонка, который ещё идёт (ждёт ответа или принят) и начат не больше 6 часов назад
create or replace function public.call_topic_ok(p_topic text)
returns boolean language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  cid uuid;
begin
  if p_topic is null or p_topic !~ '^call:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  cid := substr(p_topic, 6)::uuid;
  return exists (
    select 1 from calls c
    where c.id = cid
      and auth.uid() in (c.caller_id, c.callee_id)
      and c.status in ('ringing', 'accepted')
      and c.created_at > now() - interval '6 hours'
  );
end $$;
revoke execute on function public.call_topic_ok(text) from public, anon;
grant execute on function public.call_topic_ok(text) to authenticated;

do $$
begin
  if to_regclass('realtime.messages') is null then
    raise notice 'realtime.messages нет — правила канала звонков пропущены';
    return;
  end if;
  execute 'drop policy if exists call_rtc_read on realtime.messages';
  execute $p$create policy call_rtc_read on realtime.messages for select to authenticated
    using ((select realtime.topic()) like 'call:%' and realtime.messages.extension = 'broadcast'
           and public.call_topic_ok((select realtime.topic())))$p$;
  execute 'drop policy if exists call_rtc_send on realtime.messages';
  execute $p$create policy call_rtc_send on realtime.messages for insert to authenticated
    with check ((select realtime.topic()) like 'call:%' and realtime.messages.extension = 'broadcast'
                and public.call_topic_ok((select realtime.topic())))$p$;
end $$;
