-- Двухфакторная защита: управление из админки.
-- Администратор может сделать 2FA обязательной для любого пользователя (например, для преподавателя)
-- и снять это требование. Для ролей, где 2FA обязательна всегда (администрация), снять нельзя.

alter table public.profiles add column if not exists mfa_forced boolean not null default false;

-- нужен ли второй фактор конкретному пользователю: по роли или по решению администратора
create or replace function public.mfa_user_required(uid uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select public.mfa_required_role(p.role) or p.mfa_forced from public.profiles p where p.id = uid), false)
$$;
revoke execute on function public.mfa_user_required(uuid) from public, anon;
grant execute on function public.mfa_user_required(uuid) to authenticated, service_role;

create or replace function public.mfa_ok()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'aal', '') = 'aal2'
      or not public.mfa_user_required(auth.uid())
$$;

create or replace function public.mfa_my_required()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select public.mfa_user_required(auth.uid())
$$;

-- своё требование 2FA пользователь снять не может
create or replace function public.protect_profile_fields()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare
  k text;
  allowed text[] := '{}';
  me text := public.my_role();
begin
  if auth.uid() is null or me = 'admin' then
    return new;
  end if;
  -- завуч и регистратор у студента могут менять только группу и признак старосты — больше ничего
  if old.id <> auth.uid() then
    if me in ('deputy', 'registrar') and old.role = 'student' then
      if (to_jsonb(new) - 'group_id' - 'is_group_monitor') is distinct from (to_jsonb(old) - 'group_id' - 'is_group_monitor') then
        raise exception 'Можно изменить только группу и признак старосты' using errcode = '42501';
      end if;
      return new;
    end if;
    raise exception 'Нельзя менять чужой профиль' using errcode = '42501';
  end if;
  if current_setting('app.bump_streak', true) = 'on' then
    allowed := array['streak_count', 'longest_streak', 'last_active_date'];
  end if;
  foreach k in array array['role','group_id','is_group_monitor','child_id','email','streak_count','longest_streak','last_active_date','mfa_forced'] loop
    if not (k = any(allowed)) and (to_jsonb(new) -> k) is distinct from (to_jsonb(old) -> k) then
      raise exception 'Нельзя менять поле % в своём профиле', k;
    end if;
  end loop;
  return new;
end;
$$;

-- список для админки: роль, обязательность, включена ли 2FA (подтверждённый фактор)
create or replace function public.admin_mfa_users(p_search text default null)
returns table (id uuid, full_name text, email text, role text, by_role boolean, forced boolean, enabled boolean)
language plpgsql stable security definer set search_path = public, auth, pg_temp as $$
begin
  if coalesce(public.my_role(), '') <> 'admin' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
  select p.id, p.full_name, p.email, p.role,
         public.mfa_required_role(p.role), p.mfa_forced,
         exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified')
  from public.profiles p
  where p.role not in ('student', 'parent')
     or p.mfa_forced
     or exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified')
     or (p_search is not null and p_search <> '' and (p.full_name ilike '%' || p_search || '%' or p.email ilike '%' || p_search || '%'))
  order by public.mfa_required_role(p.role) desc, p.full_name nulls last
  limit 300;
end $$;
revoke execute on function public.admin_mfa_users(text) from public, anon;
grant execute on function public.admin_mfa_users(text) to authenticated;

-- сделать 2FA обязательной / необязательной; для обязательных по роли — только «обязательна»
create or replace function public.admin_set_mfa_forced(p_user uuid, p_forced boolean)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare r text;
begin
  if coalesce(public.my_role(), '') <> 'admin' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select role into r from public.profiles where id = p_user;
  if r is null then raise exception 'Пользователь не найден' using errcode = 'P0002'; end if;
  if not p_forced and public.mfa_required_role(r) then
    raise exception 'Для этой роли двухфакторная защита обязательна' using errcode = 'P0001';
  end if;
  update public.profiles set mfa_forced = p_forced where id = p_user;
  insert into public.notifications (user_id, title, message, link)
  values (p_user,
    case when p_forced then 'Двухфакторная защита обязательна' else 'Двухфакторная защита — по желанию' end,
    case when p_forced then 'Администратор включил для вас обязательный вход с кодом из приложения-аутентификатора. При следующем входе настройте его.'
         else 'Администратор снял обязательный вход с кодом. Отключить или оставить защиту можно в профиле.' end,
    '/profile#security');
end $$;
revoke execute on function public.admin_set_mfa_forced(uuid, boolean) from public, anon;
grant execute on function public.admin_set_mfa_forced(uuid, boolean) to authenticated;

notify pgrst, 'reload schema';
