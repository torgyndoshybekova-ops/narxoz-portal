-- Telegram-бот: уведомления портала приходят в Telegram (вместо пуш-уведомлений).
-- Привязка — одноразовым кодом из профиля, без ввода пароля в Telegram.
-- Отправляет сообщения отдельный процесс (scripts/telegram-bot.mjs) с ключом сервера.

-- 1. Привязанные чаты и настройки
create table if not exists public.telegram_links (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  chat_id bigint not null unique,
  username text,
  enabled boolean not null default true,
  detailed boolean not null default false,  -- false: «Новая оценка — откройте портал», без баллов и имён
  morning boolean not null default true,    -- утром: расписание на день
  reminders boolean not null default true,  -- накануне срока ДЗ
  quiet_from time default '22:00',           -- тихие часы по Алматы (null — без них)
  quiet_to time default '07:00',
  muted text[] not null default '{}',        -- выключенные разделы: study, homework, messages, events, services, other
  linked_at timestamptz not null default now(),
  constraint telegram_links_muted_check check (muted <@ array['study','homework','messages','events','services','other']::text[])
);
alter table public.telegram_links enable row level security;

drop policy if exists telegram_links_own_read on public.telegram_links;
create policy telegram_links_own_read on public.telegram_links for select to authenticated using (user_id = auth.uid());
drop policy if exists telegram_links_own_update on public.telegram_links;
create policy telegram_links_own_update on public.telegram_links for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists telegram_links_own_delete on public.telegram_links;
create policy telegram_links_own_delete on public.telegram_links for delete to authenticated using (user_id = auth.uid());
-- сам пользователь меняет только настройки; чат привязывает только бот
revoke all on public.telegram_links from anon, authenticated;
grant select, delete on public.telegram_links to authenticated;
grant update (enabled, detailed, morning, reminders, quiet_from, quiet_to, muted) on public.telegram_links to authenticated;

-- 2. Одноразовые коды привязки (10 минут)
create table if not exists public.telegram_link_codes (
  code text primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  expires_at timestamptz not null default now() + interval '10 minutes'
);
alter table public.telegram_link_codes enable row level security;
revoke all on public.telegram_link_codes from anon, authenticated;

create or replace function public.telegram_link_start()
returns text language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare c text;
begin
  if auth.uid() is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  delete from telegram_link_codes where user_id = auth.uid() or expires_at < now();
  c := replace(gen_random_uuid()::text, '-', ''); -- 122 случайных бита, только [0-9a-f] — подходит для ссылки t.me/…?start=
  insert into telegram_link_codes (code, user_id) values (c, auth.uid());
  return c;
end $$;

-- бот: код → привязка чата (только с ключом сервера)
create or replace function public.telegram_link_finish(p_code text, p_chat bigint, p_username text)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare uid uuid; nm text; rl text;
begin
  if coalesce(current_setting('role', true), 'none') not in ('service_role', 'none', 'postgres') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  delete from telegram_link_codes where code = p_code and expires_at > now() returning user_id into uid;
  if uid is null then return null; end if;
  delete from telegram_links where chat_id = p_chat and user_id <> uid; -- чат переходит к новому аккаунту
  insert into telegram_links (user_id, chat_id, username) values (uid, p_chat, left(p_username, 64))
    on conflict (user_id) do update set chat_id = excluded.chat_id, username = excluded.username, enabled = true, linked_at = now();
  select full_name, role into nm, rl from profiles where id = uid;
  return jsonb_build_object('user_id', uid, 'name', nm, 'role', rl);
end $$;

-- 3. Очередь отправки: каждое уведомление портала → строка здесь (если человек подключил Telegram)
create table if not exists public.telegram_outbox (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  message text,
  link text,
  category text not null default 'other',
  created_at timestamptz not null default now(),
  locked_until timestamptz,
  attempts int not null default 0,
  sent_at timestamptz,
  error text
);
create index if not exists telegram_outbox_pending_idx on public.telegram_outbox (created_at) where sent_at is null;
alter table public.telegram_outbox enable row level security;
revoke all on public.telegram_outbox from anon, authenticated;

-- раздел уведомления — по ссылке, на которую оно ведёт
create or replace function public.telegram_category(p_link text)
returns text language sql immutable set search_path = pg_temp as $$
  select case
    when p_link ~ '^/(grades|attendance|coursework|thesis|vsk)' then 'study'
    when p_link ~ '^/(homework|ai)' then 'homework'
    when p_link ~ '^/messages' then 'messages'
    when p_link ~ '^/(events|educator|communities|praise)' then 'events'
    when p_link ~ '^/(library|canteen)' then 'services'
    else 'other' end
$$;

create or replace function public.telegram_enqueue()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare cat text := public.telegram_category(coalesce(new.link, ''));
begin
  insert into telegram_outbox (user_id, title, message, link, category)
  select new.user_id, left(new.title, 200), left(new.message, 1000), new.link, cat
  from telegram_links l
  where l.user_id = new.user_id and l.enabled and not (cat = any (l.muted));
  return new;
end $$;
drop trigger if exists notifications_to_telegram on public.notifications;
create trigger notifications_to_telegram after insert on public.notifications
  for each row execute function public.telegram_enqueue();

drop function if exists public.telegram_claim(int);
-- бот забирает пачку к отправке; в тихие часы сообщения ждут их окончания
create or replace function public.telegram_claim(p_limit int default 20)
returns table (id bigint, chat_id bigint, title text, message text, link text, category text, detailed boolean)
language plpgsql volatile security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare t time := (now() at time zone 'Asia/Almaty')::time;
begin
  if coalesce(current_setting('role', true), 'none') not in ('service_role', 'none', 'postgres') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
  with c as (
    select o.id from telegram_outbox o join telegram_links l on l.user_id = o.user_id
    where o.sent_at is null and o.attempts < 5 and (o.locked_until is null or o.locked_until < now())
      and o.created_at > now() - interval '2 days'
      and l.enabled
      and not (l.quiet_from is not null and l.quiet_to is not null and (
        case when l.quiet_from <= l.quiet_to then t >= l.quiet_from and t < l.quiet_to
             else t >= l.quiet_from or t < l.quiet_to end))
    order by o.id limit p_limit
    for update of o skip locked
  )
  update telegram_outbox o set locked_until = now() + interval '1 minute', attempts = o.attempts + 1
  from c, telegram_links l
  where o.id = c.id and l.user_id = o.user_id
  returning o.id, l.chat_id, o.title, o.message, o.link, o.category, l.detailed;
end $$;

-- напоминания и утренние сводки отправляем один раз
create table if not exists public.telegram_sent_once (
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null,
  ref text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, kind, ref)
);
alter table public.telegram_sent_once enable row level security;
revoke all on public.telegram_sent_once from anon, authenticated;

revoke execute on function public.telegram_link_finish(text, bigint, text) from public, anon, authenticated;
revoke execute on function public.telegram_claim(int) from public, anon, authenticated;
revoke execute on function public.telegram_enqueue() from public, anon, authenticated;
revoke execute on function public.telegram_link_start() from public, anon;
grant execute on function public.telegram_link_start() to authenticated;
grant execute on function public.telegram_link_finish(text, bigint, text), public.telegram_claim(int) to service_role;

-- старые отправленные строки чистим (бот вызывает раз в сутки)
create or replace function public.telegram_cleanup()
returns void language sql security definer set search_path = public, pg_temp as $$
  delete from telegram_outbox where created_at < now() - interval '7 days';
  delete from telegram_sent_once where created_at < now() - interval '30 days';
  delete from telegram_link_codes where expires_at < now();
$$;
revoke execute on function public.telegram_cleanup() from public, anon, authenticated;
grant execute on function public.telegram_cleanup() to service_role;

notify pgrst, 'reload schema';
