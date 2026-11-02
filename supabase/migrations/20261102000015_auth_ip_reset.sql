-- Аудит входа №2: неизвестный адрес клиента ('') не попадает в общий «адресный» лимит,
-- а резерв письма сброса пароля — одной операцией под блокировкой.

-- 1. Пустой адрес = посредника нет, адрес неизвестен. Раньше все такие запросы считались «одним адресом»,
--    и 30 чужих ошибок закрыли бы вход всем. Лимит на аккаунт работает как прежде.
create or replace function public.auth_attempt_state(p_kind text, p_key text, p_ip text)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  last_ok timestamptz;
  fails int := 0;
  last_fail timestamptz;
  ip_fails int := 0;
  sent int := 0;
  locked timestamptz;
  has_ip boolean := coalesce(p_ip, '') <> '';
begin
  if coalesce(current_setting('role', true), 'none') not in ('service_role', 'none', 'postgres') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_kind = 'login' then
    select max(created_at) into last_ok from auth_attempts where kind = 'login' and key = p_key and ok;
    select count(*), max(created_at) into fails, last_fail from auth_attempts
      where kind = 'login' and key = p_key and not ok and created_at > greatest(coalesce(last_ok, '-infinity'), now() - interval '15 minutes');
    if has_ip then
      select count(*) into ip_fails from auth_attempts where kind = 'login' and ip = p_ip and not ok and created_at > now() - interval '15 minutes';
    end if;
    if fails >= 10 then locked := last_fail + interval '15 minutes'; end if;
  elsif p_kind = 'register' then
    if has_ip then
      select count(*) into ip_fails from auth_attempts where kind = 'register' and ip = p_ip and created_at > now() - interval '10 minutes';
    end if;
  elsif p_kind = 'reset' then
    select count(*) into sent from auth_attempts where kind = 'reset' and key = p_key and created_at > now() - interval '1 hour';
    if has_ip then
      select count(*) into ip_fails from auth_attempts where kind = 'reset' and ip = p_ip and created_at > now() - interval '1 hour';
    end if;
  end if;
  return jsonb_build_object('fails', fails, 'ip_count', ip_fails, 'sent', sent, 'locked_until', locked);
end $$;

-- 2. Письмо сброса: проверить лимит (3 на почту, 10 с адреса в час) и записать попытку — атомарно
create or replace function public.auth_reset_reserve(p_key text, p_ip text)
returns boolean language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare st jsonb;
begin
  if coalesce(current_setting('role', true), 'none') not in ('service_role', 'none', 'postgres') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('auth_reset:' || p_key));
  if coalesce(p_ip, '') <> '' then perform pg_advisory_xact_lock(hashtext('auth_reset_ip:' || p_ip)); end if;
  st := public.auth_attempt_state('reset', p_key, p_ip);
  if (st ->> 'sent')::int >= 3 or (st ->> 'ip_count')::int >= 10 then return false; end if;
  insert into auth_attempts (kind, key, ip, ok) values ('reset', p_key, left(coalesce(p_ip, ''), 64), true);
  return true;
end $$;

revoke execute on function public.auth_attempt_state(text, text, text) from public, anon, authenticated;
revoke execute on function public.auth_reset_reserve(text, text) from public, anon, authenticated;
grant execute on function public.auth_attempt_state(text, text, text) to service_role;
grant execute on function public.auth_reset_reserve(text, text) to service_role;

notify pgrst, 'reload schema';
