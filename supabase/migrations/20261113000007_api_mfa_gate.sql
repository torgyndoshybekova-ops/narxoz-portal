-- 2FA на уровне всего API (аудит №3).
--  1) api_gate — проверка перед КАЖДЫМ запросом к Data API (pgrst.db_pre_request): если для пользователя
--     нужна 2FA, а вход без кода (aal1), вызвать можно только mfa_my_required (нужна странице /mfa).
--     Так закрыты все функции сразу — и нынешние (help_call_create, poll_vote, message_soft_delete, …), и будущие.
--     Таблицы и раньше закрывала политика mfa_gate.
--  2) Добровольная 2FA тоже считается: кто сам включил второй фактор, тому без кода данные не отдаются.
--  3) can_call_help / can_call_tech / can_view_channel — роль через my_role() (учитывает 2FA);
--     can_view_channel и user_achievements — только для себя (не узнать про чужие доступы и баллы).
--  4) Файлы обращений и заявок технику: свой «осиротевший» файл (не попавший в запись) можно удалить.

set lock_timeout = '5s';

-- ---------- 2FA обязательна: по роли, по решению администратора или потому что человек сам её включил ----------
create or replace function public.mfa_user_required(uid uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select public.mfa_required_role(p.role) or p.mfa_forced from public.profiles p where p.id = uid), false)
      or exists (select 1 from auth.mfa_factors f where f.user_id = uid and f.status = 'verified')
$$;

create or replace function public.my_role()
returns text language sql stable security definer set search_path = public, pg_temp as $$
  select case
    when coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'aal', '') = 'aal2'
      or not (public.mfa_required_role(p.role) or coalesce(p.mfa_forced, false)
              or exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified'))
    then p.role else 'mfa_pending' end
  from profiles p
  where p.id = auth.uid()
$$;

-- ---------- проверка перед каждым запросом к API ----------
create or replace function public.api_gate()
returns void language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  path text := coalesce(current_setting('request.path', true), '');
begin
  if auth.uid() is null or path not like '/rpc/%' then return; end if; -- гость; таблицы закрывает mfa_gate
  if path = '/rpc/mfa_my_required' then return; end if;                -- нужна странице ввода кода
  if not public.mfa_ok() then
    raise exception 'Подтвердите вход кодом из приложения-аутентификатора' using errcode = '42501', hint = 'mfa_required';
  end if;
end $$;
revoke execute on function public.api_gate() from public;
grant execute on function public.api_gate() to anon, authenticated, service_role;

do $$
begin
  execute 'alter role authenticator set pgrst.db_pre_request = ''public.api_gate''';
exception when insufficient_privilege or undefined_object then
  raise notice 'Не удалось включить api_gate для роли authenticator: %', sqlerrm;
end $$;
notify pgrst, 'reload config';

-- ---------- роль через my_role() ----------
create or replace function public.can_call_help()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select public.my_role() in ('teacher', 'admin') or (public.my_role() = 'student' and p.is_group_monitor)
                   from profiles p where p.id = auth.uid()), false)
$$;
create or replace function public.can_call_tech()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select public.my_role() in ('teacher', 'admin') or (public.my_role() = 'student' and p.is_group_monitor)
                   from profiles p where p.id = auth.uid()), false)
$$;

-- доступ к каналу — только про себя (все вызовы в политиках передают auth.uid()); служебный вызов без пользователя — как раньше
create or replace function public.can_view_channel(p_channel_id uuid, p_user_id uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  with who as (
    select case when auth.uid() is null then (select role from profiles where id = p_user_id) else public.my_role() end as role
    where auth.uid() is null or p_user_id = auth.uid()
  )
  select exists (
    select 1 from channels c, who
    where c.id = p_channel_id
      and (
        who.role = 'admin'
        or (who.role = 'educator' and c.type <> 'custom')
        or (c.type = 'teachers_only' and who.role = 'teacher')
        or (c.type = 'students_only' and who.role = 'student')
        or (
          c.type = 'parents_only' and (
            (who.role = 'parent'
              and c.group_id = (select group_id from profiles where id = (select child_id from profiles where id = p_user_id)))
            or (who.role = 'teacher'
              and exists (select 1 from teacher_subjects ts where ts.teacher_id = p_user_id and ts.group_id = c.group_id))
            or (who.role = 'student'
              and c.group_id = (select group_id from profiles where id = p_user_id))
          )
        )
        or (c.type = 'custom' and exists (select 1 from channel_members cm where cm.channel_id = c.id and cm.user_id = p_user_id))
      )
  );
$$;

-- достижения — только свои
create or replace function public.user_achievements(p_user uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when p_user = auth.uid() then jsonb_build_object(
    'events', (select count(*) from event_checkins where user_id = p_user),
    'points', (select coalesce(sum(e.points), 0) from event_checkins c join events e on e.id = c.event_id where c.user_id = p_user),
    'kinds', coalesce((select jsonb_object_agg(kind, n) from (
               select e.kind, count(*) as n from event_checkins c join events e on e.id = c.event_id
               where c.user_id = p_user group by e.kind) k), '{}'::jsonb),
    'ratings', (select count(*) from event_ratings where user_id = p_user),
    'ideas', (select count(*) from event_ideas where author_id = p_user),
    'ideas_ok', (select count(*) from event_ideas where author_id = p_user and status in ('approved', 'done'))
  ) end
$$;

revoke execute on function public.can_pin_channel(uuid) from public, anon;
grant execute on function public.can_pin_channel(uuid) to authenticated;
revoke execute on function public.can_view_channel(uuid, uuid) from public, anon;
grant execute on function public.can_view_channel(uuid, uuid) to authenticated, service_role;
revoke execute on function public.user_achievements(uuid) from public, anon;
grant execute on function public.user_achievements(uuid) to authenticated;
revoke execute on function public.can_call_help() from public, anon;
grant execute on function public.can_call_help() to authenticated;
revoke execute on function public.can_call_tech() from public, anon;
grant execute on function public.can_call_tech() to authenticated;

-- ---------- файл загрузился, а запись в базу не прошла — свой лишний файл можно удалить ----------
drop policy if exists feedback_files_delete_orphan on storage.objects;
create policy feedback_files_delete_orphan on storage.objects for delete to authenticated using (
  bucket_id = 'feedback' and (storage.foldername(name))[1] = auth.uid()::text
  and not exists (select 1 from public.feedback_reports r where r.screenshot_path = storage.objects.name)
);
drop policy if exists tech_files_delete_orphan on storage.objects;
create policy tech_files_delete_orphan on storage.objects for delete to authenticated using (
  bucket_id = 'tech' and (storage.foldername(name))[1] = auth.uid()::text
  and not exists (select 1 from public.tech_tickets t where t.photo_path = storage.objects.name)
);

notify pgrst, 'reload schema';
