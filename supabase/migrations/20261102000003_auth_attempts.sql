-- Защита входа и регистрации от подбора и спама.
-- Попытки хранятся на сервере (не в браузере), поэтому обновление страницы счётчик не сбрасывает.
--   вход: после 10 неверных паролей подряд аккаунт закрыт для входа на 15 минут;
--         с одного адреса — не больше 30 неудачных входов за 15 минут (по любым аккаунтам);
--   регистрация: не больше 10 попыток за 10 минут с одного адреса (перебор кодов приглашения);
--   восстановление пароля: не больше 3 писем на адрес почты и 10 с одного устройства в час.
-- Почта хранится только в виде хеша.

create table if not exists public.auth_attempts (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('login', 'register', 'reset')),
  key text not null,
  ip text not null default '',
  ok boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.auth_attempts enable row level security;
-- политик нет: таблицу читает и пишет только сервер (service role)
create index if not exists auth_attempts_key_idx on public.auth_attempts (kind, key, created_at desc);
create index if not exists auth_attempts_ip_idx on public.auth_attempts (kind, ip, created_at desc);

create or replace function public.auth_attempt_state(p_kind text, p_key text, p_ip text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  last_ok timestamptz;
  fails int := 0;
  last_fail timestamptz;
  ip_fails int := 0;
  sent int := 0;
  locked timestamptz;
begin
  -- даже если позже кто-то выдаст права всем, вызвать можно только от имени сервера
  if coalesce(current_setting('role', true), 'none') not in ('service_role', 'none', 'postgres') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_kind = 'login' then
    select max(created_at) into last_ok from auth_attempts where kind = 'login' and key = p_key and ok;
    select count(*), max(created_at) into fails, last_fail from auth_attempts
      where kind = 'login' and key = p_key and not ok and created_at > greatest(coalesce(last_ok, '-infinity'), now() - interval '15 minutes');
    select count(*) into ip_fails from auth_attempts where kind = 'login' and ip = p_ip and not ok and created_at > now() - interval '15 minutes';
    if fails >= 10 then locked := last_fail + interval '15 minutes'; end if;
  elsif p_kind = 'register' then
    select count(*) into ip_fails from auth_attempts where kind = 'register' and ip = p_ip and created_at > now() - interval '10 minutes';
  elsif p_kind = 'reset' then
    select count(*) into sent from auth_attempts where kind = 'reset' and key = p_key and created_at > now() - interval '1 hour';
    select count(*) into ip_fails from auth_attempts where kind = 'reset' and ip = p_ip and created_at > now() - interval '1 hour';
  end if;
  return jsonb_build_object('fails', fails, 'ip_count', ip_fails, 'sent', sent, 'locked_until', locked);
end $$;

create or replace function public.auth_attempt_log(p_kind text, p_key text, p_ip text, p_ok boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  -- даже если позже кто-то выдаст права всем, вызвать можно только от имени сервера
  if coalesce(current_setting('role', true), 'none') not in ('service_role', 'none', 'postgres') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  insert into auth_attempts (kind, key, ip, ok) values (p_kind, p_key, left(coalesce(p_ip, ''), 64), p_ok);
  -- старые записи не храним
  if random() < 0.02 then
    delete from auth_attempts where created_at < now() - interval '7 days';
  end if;
end $$;

-- только сервер: ни вошедшие пользователи, ни гости вызвать эти функции не могут
revoke execute on function public.auth_attempt_state(text, text, text) from public, anon, authenticated;
revoke execute on function public.auth_attempt_log(text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.auth_attempt_state(text, text, text) to service_role;
grant execute on function public.auth_attempt_log(text, text, text, boolean) to service_role;

notify pgrst, 'reload schema';
