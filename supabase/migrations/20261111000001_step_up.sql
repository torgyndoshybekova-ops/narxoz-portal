-- Повторное подтверждение кодом для важных действий (step-up).
-- Даже если админ оставил открытую сессию, без свежего кода из приложения-аутентификатора база не даст:
--   • создать код приглашения на любую роль, кроме студента и родителя;
--   • поменять кому-то роль, ребёнка у родителя или снять обязательную 2FA.
-- «Свежий» = код вводили не дольше 5 минут назад (метка времени берётся из токена входа, claim amr).

create or replace function public.mfa_recent(p_secs int default 300)
returns boolean language sql stable set search_path = public, pg_temp as $$
  select exists (
    select 1
    from jsonb_array_elements(coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb -> 'amr', '[]'::jsonb)) a
    where a ->> 'method' in ('totp', 'phone', 'webauthn')
      and coalesce((a ->> 'timestamp')::bigint, 0) >= extract(epoch from now())::bigint - p_secs
  )
$$;

-- вызывается перед важным действием; серверный код тоже зовёт её (например, перед сбросом 2FA через сервисный ключ)
create or replace function public.require_recent_mfa()
returns void language plpgsql stable set search_path = public, pg_temp as $$
begin
  if auth.uid() is not null and not public.mfa_recent(300) then
    raise exception 'Подтвердите действие кодом из приложения-аутентификатора' using errcode = 'P0001', hint = 'step_up';
  end if;
end $$;
revoke execute on function public.mfa_recent(int) from public, anon;
revoke execute on function public.require_recent_mfa() from public, anon;
grant execute on function public.mfa_recent(int) to authenticated;
grant execute on function public.require_recent_mfa() to authenticated;

-- 1. коды приглашения на «сильные» роли
create or replace function public.invite_step_up()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.role not in ('student', 'parent') then
    perform public.require_recent_mfa();
  end if;
  return new;
end $$;
drop trigger if exists invite_step_up on public.invite_codes;
create trigger invite_step_up before insert on public.invite_codes
  for each row execute function public.invite_step_up();

-- о каждом таком коде узнают все администраторы (и в Telegram, если бот подключён)
create or replace function public.invite_alert()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare who text;
begin
  if new.role not in ('student', 'parent') and auth.uid() is not null then
    select coalesce(full_name, 'администратор') into who from profiles where id = auth.uid();
    perform public.notify_role('admin', 'Создан код приглашения: ' || new.role, 'Создал(а): ' || coalesce(who, '—'), '/admin/invites');
  end if;
  return new;
end $$;
drop trigger if exists invite_alert on public.invite_codes;
create trigger invite_alert after insert on public.invite_codes
  for each row execute function public.invite_alert();

-- 2. роль, ребёнок у родителя, снятие обязательной 2FA — только со свежим кодом
create or replace function public.profile_step_up()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.role is distinct from old.role
     or new.child_id is distinct from old.child_id
     or (old.mfa_forced and not new.mfa_forced) then
    perform public.require_recent_mfa();
  end if;
  if new.role is distinct from old.role and auth.uid() is not null then
    perform public.notify_role('admin', 'Изменена роль пользователя',
      coalesce(new.full_name, '—') || ': ' || coalesce(old.role, '—') || ' → ' || coalesce(new.role, '—'), '/admin/log');
  end if;
  return new;
end $$;
drop trigger if exists profile_step_up on public.profiles;
create trigger profile_step_up before update of role, child_id, mfa_forced on public.profiles
  for each row execute function public.profile_step_up();
