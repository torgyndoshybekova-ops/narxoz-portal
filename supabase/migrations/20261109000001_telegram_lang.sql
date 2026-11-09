-- Уведомления Telegram на казахском и английском: у каждого подключённого чата свой язык.
-- Язык берётся из портала в момент подключения, потом его можно сменить в профиле или командой /lang в боте.

-- 1. Язык чата
alter table public.telegram_links add column if not exists lang text not null default 'ru';
do $$ begin
  alter table public.telegram_links add constraint telegram_links_lang_check check (lang in ('ru', 'kk', 'en'));
exception when duplicate_object then null; end $$;
-- пользователь может менять язык своих уведомлений (как и остальные настройки)
grant update (lang) on public.telegram_links to authenticated;

-- 2. Язык запоминается вместе с одноразовым кодом привязки
alter table public.telegram_link_codes add column if not exists lang text not null default 'ru';
do $$ begin
  alter table public.telegram_link_codes add constraint telegram_link_codes_lang_check check (lang in ('ru', 'kk', 'en'));
exception when duplicate_object then null; end $$;

-- старая версия без параметра мешала бы PostgREST выбрать функцию — заменяем
drop function if exists public.telegram_link_start();
create or replace function public.telegram_link_start(p_lang text default 'ru')
returns text language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare c text;
begin
  if auth.uid() is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  delete from telegram_link_codes where user_id = auth.uid() or expires_at < now();
  c := replace(gen_random_uuid()::text, '-', '');
  insert into telegram_link_codes (code, user_id, lang)
    values (c, auth.uid(), case when p_lang in ('ru', 'kk', 'en') then p_lang else 'ru' end);
  return c;
end $$;
revoke execute on function public.telegram_link_start(text) from public, anon;
grant execute on function public.telegram_link_start(text) to authenticated;

-- бот: код → привязка чата; язык из кода, возвращаем его боту для приветствия
create or replace function public.telegram_link_finish(p_code text, p_chat bigint, p_username text)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare uid uuid; lg text; nm text; rl text;
begin
  if coalesce(current_setting('role', true), 'none') not in ('service_role', 'none', 'postgres') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  delete from telegram_link_codes where code = p_code and expires_at > now() returning user_id, lang into uid, lg;
  if uid is null then return null; end if;
  delete from telegram_links where chat_id = p_chat and user_id <> uid;
  insert into telegram_links (user_id, chat_id, username, lang) values (uid, p_chat, left(p_username, 64), coalesce(lg, 'ru'))
    on conflict (user_id) do update set chat_id = excluded.chat_id, username = excluded.username, lang = excluded.lang, enabled = true, linked_at = now();
  select full_name, role into nm, rl from profiles where id = uid;
  return jsonb_build_object('user_id', uid, 'name', nm, 'role', rl, 'lang', coalesce(lg, 'ru'));
end $$;
revoke execute on function public.telegram_link_finish(text, bigint, text) from public, anon, authenticated;
grant execute on function public.telegram_link_finish(text, bigint, text) to service_role;

-- 3. Бот забирает очередь вместе с языком получателя
drop function if exists public.telegram_claim(int);
create or replace function public.telegram_claim(p_limit int default 20)
returns table (id bigint, chat_id bigint, title text, message text, link text, category text, detailed boolean, lang text)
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
  returning o.id, l.chat_id, o.title, o.message, o.link, o.category, l.detailed, l.lang;
end $$;
revoke execute on function public.telegram_claim(int) from public, anon, authenticated;
grant execute on function public.telegram_claim(int) to service_role;

notify pgrst, 'reload schema';
