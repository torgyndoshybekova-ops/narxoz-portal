-- Двухфакторная защита (код из приложения-аутентификатора, TOTP встроен в Supabase).
-- Обязательна для администратора, директора, заместителей и регистратора; остальным — по желанию.
-- Проверяет сама база: сессия важной роли без второго фактора (aal1) не читает и не меняет
-- ни одной таблицы портала, даже если обратиться к базе в обход страниц.

create or replace function public.mfa_required_role(r text)
returns boolean language sql immutable set search_path = pg_temp as $$
  select coalesce(r, '') in ('admin', 'director', 'deputy', 'educator', 'registrar')
$$;

-- true — можно работать: вход подтверждён кодом (aal2) или роль не требует второго фактора
create or replace function public.mfa_ok()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'aal', '') = 'aal2'
      or not public.mfa_required_role((select role from public.profiles where id = auth.uid()))
$$;
-- нужен ли второй фактор текущему пользователю (для страницы входа и перенаправления: профиль при aal1 закрыт)
create or replace function public.mfa_my_required()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select public.mfa_required_role((select role from public.profiles where id = auth.uid()))
$$;
revoke execute on function public.mfa_my_required() from public, anon;
grant execute on function public.mfa_my_required() to authenticated;

revoke execute on function public.mfa_ok() from public, anon;
grant execute on function public.mfa_ok() to authenticated, service_role;
grant execute on function public.mfa_required_role(text) to authenticated, service_role;

-- «Шлагбаум» на все таблицы портала с RLS: ограничивающее (restrictive) правило складывается
-- с обычными — для студентов и преподавателей ничего не меняется, mfa_ok() у них всегда true.
-- (select …) — чтобы функция считалась один раз на запрос, а не на каждую строку.
do $$
declare r record;
begin
  for r in select tablename from pg_tables where schemaname = 'public' and rowsecurity loop
    execute format('drop policy if exists mfa_gate on public.%I', r.tablename);
    execute format(
      'create policy mfa_gate on public.%I as restrictive for all to authenticated using ((select public.mfa_ok())) with check ((select public.mfa_ok()))',
      r.tablename);
  end loop;
end $$;

-- Новые таблицы, созданные позже, получают шлагбаум этой же функцией:
--   select public.mfa_gate_all();
create or replace function public.mfa_gate_all()
returns int language plpgsql security definer set search_path = public, pg_temp as $$
declare r record; n int := 0;
begin
  for r in select tablename from pg_tables where schemaname = 'public' and rowsecurity loop
    execute format('drop policy if exists mfa_gate on public.%I', r.tablename);
    execute format(
      'create policy mfa_gate on public.%I as restrictive for all to authenticated using ((select public.mfa_ok())) with check ((select public.mfa_ok()))',
      r.tablename);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.mfa_gate_all() from public, anon, authenticated;

notify pgrst, 'reload schema';
