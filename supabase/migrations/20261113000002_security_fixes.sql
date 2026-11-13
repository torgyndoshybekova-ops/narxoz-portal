-- Исправления по аудиту безопасности (13.11.2026).

-- если таблица занята запросами сайта — быстро отказаться (можно просто запустить ещё раз), а не ждать
set lock_timeout = '5s';

-- ---------- 1. регистрация только через сервер (код приглашения) ----------
-- Публичный signUp с открытым ключом создавал «студента» без кода приглашения.
-- Сервер (admin.createUser) записывает роль в app_metadata отдельным UPDATE, но в той же транзакции,
-- поэтому проверяем в конце транзакции (отложенный триггер): нет роли — пользователя не создаём.
create or replace function public.require_invite_role()
returns trigger language plpgsql security definer set search_path = public, auth as $$
declare
  app jsonb;
begin
  select raw_app_meta_data into app from auth.users where id = new.id;
  if not found then
    return null;
  end if;
  if nullif(coalesce(app, '{}'::jsonb) ->> 'role', '') is null then
    raise exception 'Регистрация только по коду приглашения' using errcode = '42501';
  end if;
  return null;
end $$;
revoke execute on function public.require_invite_role() from public, anon, authenticated;

drop trigger if exists require_invite_role on auth.users;
create constraint trigger require_invite_role
  after insert on auth.users
  deferrable initially deferred
  for each row execute function public.require_invite_role();

-- ---------- 2. одноразовые задачки «не бот» — общий список для всех копий сервера ----------
create table if not exists public.human_used (
  salt text primary key check (salt ~ '^[0-9a-f]{24}$'),
  expires_at timestamptz not null
);
alter table public.human_used enable row level security;
-- политик нет: читать и писать может только сервер (service_role) через функцию ниже

create or replace function public.human_mark_used(p_salt text, p_expires timestamptz)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  n int;
begin
  if coalesce(current_setting('role', true), 'none') not in ('service_role', 'none', 'postgres') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if random() < 0.05 then
    delete from human_used where expires_at < now();
  end if;
  insert into human_used (salt, expires_at) values (p_salt, least(p_expires, now() + interval '1 hour'))
  on conflict (salt) do nothing;
  get diagnostics n = row_count;
  return n = 1; -- false — эту задачку уже использовали
end $$;
revoke execute on function public.human_mark_used(text, timestamptz) from public, anon, authenticated;
grant execute on function public.human_mark_used(text, timestamptz) to service_role;

-- ---------- 3. старые ссылки: проверяем и включаем ограничения полностью ----------
-- Ограничения «только http(s)» были NOT VALID: старые строки не проверялись.
-- Небезопасные старые ссылки (javascript:, data: …) обнуляем, после этого проверка действует на все строки.
update public.messages set file_url = null where file_url is not null and file_url !~* '^https?://';
update public.direct_messages set file_url = null where file_url is not null and file_url !~* '^https?://';
update public.books set pdf_url = null where pdf_url is not null and pdf_url <> '' and pdf_url !~* '^https?://';
update public.profiles set avatar_url = null
  where avatar_url is not null and avatar_url <> '' and avatar_url not like '%/storage/v1/object/public/avatars/%';
alter table public.messages validate constraint messages_file_url_http;
alter table public.direct_messages validate constraint direct_messages_file_url_http;
alter table public.books validate constraint books_pdf_url_http;
alter table public.profiles validate constraint profiles_avatar_url_storage;

-- ---------- 4. фильтр имён: разрешаем скобки — «Асель Серікова (родитель)» ----------
create or replace function public.name_problem(p_name text, p_reserved boolean default true)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  n text := btrim(regexp_replace(translate(coalesce(p_name, ''), '()', '  '), '\s+', ' ', 'g'));
  tok text;
  buf text := '';
  toks text[] := '{}';
  t_cyr text[] := '{}';
  t_lat text[] := '{}';
  all_cyr text;
  all_lat text;
  w record;
  nw text;
begin
  -- только буквы (латиница, кириллица с казахскими), пробел, дефис, точка, апостроф, скобки
  if n !~ '^[A-Za-zÀ-ɏЀ-ӿ]+([ .''’ʼ-]+[A-Za-zÀ-ɏЀ-ӿ]+)*\.?$' then
    return 'chars';
  end if;
  -- слова; подряд идущие одиночные буквы склеиваем («х у й» → «хуй»)
  foreach tok in array regexp_split_to_array(n, '[ .''’ʼ-]+') loop
    if char_length(tok) = 1 then buf := buf || tok;
    else
      if char_length(buf) > 1 then toks := toks || buf; end if;
      buf := '';
      toks := toks || tok;
    end if;
  end loop;
  if char_length(buf) > 1 then toks := toks || buf; end if;
  foreach tok in array toks loop
    t_cyr := t_cyr || public.name_norm(tok, false);
    t_lat := t_lat || public.name_norm(tok, true);
  end loop;
  all_cyr := array_to_string(t_cyr, ' ');
  all_lat := array_to_string(t_lat, ' ');

  for w in select word, kind from public.banned_words loop
    continue when w.kind = 'reserved' and not p_reserved;
    nw := public.name_norm(w.word, w.word ~ '^[a-z]+$');
    continue when nw = '';
    if w.kind = 'root' then
      if position(nw in all_cyr) > 0 or position(nw in all_lat) > 0 then return 'bad'; end if;
    elsif nw = any(t_cyr) or nw = any(t_lat) then
      return case when w.kind = 'reserved' then 'reserved' else 'bad' end;
    end if;
  end loop;
  return null;
end;
$$;
revoke execute on function public.name_problem(text, boolean) from public, anon;
grant execute on function public.name_problem(text, boolean) to authenticated, service_role;

-- правило 2FA только для новой таблицы: mfa_gate_all() пересоздаёт его на ВСЕХ таблицах и на живой базе
-- может столкнуться с запросами сайта (deadlock) — здесь это не нужно
drop policy if exists mfa_gate on public.human_used;
create policy mfa_gate on public.human_used as restrictive for all to authenticated
  using ((select public.mfa_ok())) with check ((select public.mfa_ok()));
notify pgrst, 'reload schema';
