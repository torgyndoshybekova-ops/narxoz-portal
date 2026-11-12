-- Тревога: землетрясение, пожар, эвакуация, угроза («закрыться в кабинете»), утечка газа и т.д.
-- Запускают: администратор, директор, завуч, охрана. Все пользователи сразу получают:
--   • красный экран поверх портала с памяткой «что делать» (Realtime), звук и вибрацию;
--   • уведомление в колокольчике и срочное сообщение в Telegram (приходит и в тихие часы);
-- и отмечаются «Я в безопасности» / «Нужна помощь». Руководство видит сводку, куратор — свою группу.
-- Есть «учебная тревога» для тренировок. Портал не заменяет пожарную сигнализацию и звонок 112.

create table if not exists public.emergency_alerts (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('earthquake', 'fire', 'evacuation', 'lockdown', 'gas', 'other')),
  message text check (message is null or char_length(message) <= 500),
  place text check (place is null or char_length(place) <= 100),
  drill boolean not null default false,
  status text not null default 'active' check (status in ('active', 'resolved')),
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  resolved_by uuid references public.profiles(id) on delete set null,
  resolved_at timestamptz,
  resolved_note text check (resolved_note is null or char_length(resolved_note) <= 300)
);
create index if not exists emergency_active_idx on public.emergency_alerts (status, created_at desc);
alter table public.emergency_alerts enable row level security;
-- видят все вошедшие; писать напрямую нельзя — только alert_start / alert_resolve
drop policy if exists emergency_select on public.emergency_alerts;
create policy emergency_select on public.emergency_alerts for select to authenticated using (true);

create table if not exists public.alert_checkins (
  alert_id uuid not null references public.emergency_alerts(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  status text not null check (status in ('safe', 'need_help')),
  note text check (note is null or char_length(note) <= 200),
  updated_at timestamptz not null default now(),
  primary key (alert_id, user_id)
);
alter table public.alert_checkins enable row level security;
drop policy if exists alert_checkins_select on public.alert_checkins;
create policy alert_checkins_select on public.alert_checkins for select to authenticated using (user_id = auth.uid());
-- отметиться можно только своей отметкой и только пока тревога активна
drop policy if exists alert_checkins_write on public.alert_checkins;
create policy alert_checkins_write on public.alert_checkins for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (select 1 from public.emergency_alerts a where a.id = alert_checkins.alert_id and a.status = 'active'));

create or replace function public.alert_checkin_touch()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists alert_checkin_touch on public.alert_checkins;
create trigger alert_checkin_touch before insert or update on public.alert_checkins
  for each row execute function public.alert_checkin_touch();

-- «Нужна помощь» — сразу тем, кто запустил тревогу, и охране
create or replace function public.alert_help_notify()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare who text; grp text; a emergency_alerts;
begin
  if new.status = 'need_help' and (tg_op = 'INSERT' or old.status is distinct from 'need_help') then
    select * into a from emergency_alerts where id = new.alert_id;
    select p.full_name, g.name into who, grp from profiles p left join groups g on g.id = p.group_id where p.id = new.user_id;
    insert into notifications (user_id, title, message, link)
    select distinct u, '🆘 Нужна помощь', coalesce(who, '—') || coalesce(' (' || grp || ')', '') || coalesce(' — ' || new.note, ''), '/alert'
    from (select a.created_by as u union select id from profiles where role in ('guard', 'admin')) x where u is not null;
  end if;
  return new;
end $$;
drop trigger if exists alert_help_notify on public.alert_checkins;
create trigger alert_help_notify after insert or update of status on public.alert_checkins
  for each row execute function public.alert_help_notify();

create or replace function public.can_raise_alert()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(public.my_role() in ('admin', 'director', 'deputy', 'guard'), false)
$$;
revoke execute on function public.can_raise_alert() from public, anon;
grant execute on function public.can_raise_alert() to authenticated;

create or replace function public.alert_kind_ru(k text)
returns text language sql immutable set search_path = pg_temp as $$
  select case k when 'earthquake' then 'Землетрясение' when 'fire' then 'Пожар' when 'evacuation' then 'Эвакуация'
    when 'lockdown' then 'Угроза: оставайтесь в кабинете' when 'gas' then 'Утечка газа' else 'Чрезвычайная ситуация' end
$$;

-- Telegram: тревога — срочная категория (нельзя заглушить, приходит и в тихие часы)
create or replace function public.telegram_category(p_link text)
returns text language sql immutable set search_path = pg_temp as $$
  select case
    when p_link ~ '^/nurse/calls' then 'urgent'
    when p_link ~ '^/alert($|[/?])' then 'urgent'
    when p_link ~ '^/tech($|[/?])' then 'tech'
    when p_link ~ '^/(grades|attendance|coursework|thesis|vsk)' then 'study'
    when p_link ~ '^/(homework|ai)' then 'homework'
    when p_link ~ '^/messages' then 'messages'
    when p_link ~ '^/(events|educator|communities|praise)' then 'events'
    when p_link ~ '^/(library|canteen)' then 'services'
    else 'other' end
$$;

-- запустить тревогу: уведомление всем пользователям портала
create or replace function public.alert_start(p_kind text, p_message text default null, p_place text default null, p_drill boolean default false)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare new_id uuid; n int; t text;
begin
  if not public.can_raise_alert() then
    raise exception 'Запустить тревогу могут администрация и охрана' using errcode = '42501';
  end if;
  if exists (select 1 from emergency_alerts where status = 'active' and kind = p_kind) then
    raise exception 'Такая тревога уже идёт' using errcode = 'P0001';
  end if;
  select count(*) into n from emergency_alerts where created_by = auth.uid() and created_at > now() - interval '1 hour';
  if n >= 5 then
    raise exception 'Слишком много тревог за час' using errcode = 'P0001';
  end if;
  insert into emergency_alerts (kind, message, place, drill, created_by)
  values (p_kind, nullif(btrim(coalesce(p_message, '')), ''), nullif(btrim(coalesce(p_place, '')), ''), coalesce(p_drill, false), auth.uid())
  returning id into new_id;
  t := case when p_drill then '🧪 УЧЕБНАЯ ТРЕВОГА: ' else '🚨 ТРЕВОГА: ' end || public.alert_kind_ru(p_kind);
  insert into notifications (user_id, title, message, link)
  select id, t,
    coalesce(nullif(btrim(coalesce(p_place, '')), '') || '. ', '') || coalesce(nullif(btrim(coalesce(p_message, '')), ''), 'Откройте портал: там памятка, что делать.') || ' Отметьтесь: «Я в безопасности».',
    '/alert'
  from profiles;
  return new_id;
end $$;

-- отбой тревоги
create or replace function public.alert_resolve(p_id uuid, p_note text default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare a emergency_alerts;
begin
  if not public.can_raise_alert() then
    raise exception 'Дать отбой могут администрация и охрана' using errcode = '42501';
  end if;
  update emergency_alerts set status = 'resolved', resolved_by = auth.uid(), resolved_at = now(),
    resolved_note = nullif(btrim(coalesce(p_note, '')), '')
  where id = p_id and status = 'active' returning * into a;
  if a.id is null then raise exception 'Тревога уже завершена' using errcode = 'P0001'; end if;
  insert into notifications (user_id, title, message, link)
  select id, '✅ Отбой: ' || public.alert_kind_ru(a.kind) || case when a.drill then ' (учебная)' else '' end,
    coalesce(a.resolved_note, 'Опасность миновала. Следуйте указаниям кураторов.'), '/alert'
  from profiles;
end $$;

-- сводка для руководства и охраны: сколько отметились, кому нужна помощь, по группам
create or replace function public.alert_summary(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare res jsonb;
begin
  if (select public.my_role()) not in ('admin', 'director', 'deputy', 'guard', 'educator') then
    raise exception 'Нет прав' using errcode = '42501';
  end if;
  with people as (
    select p.id, p.full_name, p.role, p.group_id, g.name as grp, c.status, c.note, c.updated_at
    from profiles p
    left join groups g on g.id = p.group_id
    left join alert_checkins c on c.alert_id = p_id and c.user_id = p.id
    where p.role <> 'parent'                          -- родители не в здании
  )
  select jsonb_build_object(
    'total', (select count(*) from people),
    'safe', (select count(*) from people where status = 'safe'),
    'need_help', (select count(*) from people where status = 'need_help'),
    'silent', (select count(*) from people where status is null),
    'help', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', full_name, 'role', role, 'group', grp, 'note', note, 'at', updated_at) order by updated_at)
                      from people where status = 'need_help'), '[]'::jsonb),
    'groups', coalesce((select jsonb_agg(jsonb_build_object('group', grp, 'total', total, 'safe', safe, 'help', help) order by grp)
                        from (select grp, count(*) total, count(*) filter (where status = 'safe') safe, count(*) filter (where status = 'need_help') help
                              from people where role = 'student' and grp is not null group by grp) x), '[]'::jsonb),
    'staff', jsonb_build_object(
      'total', (select count(*) from people where role <> 'student'),
      'safe', (select count(*) from people where role <> 'student' and status = 'safe'))
  ) into res;
  return res;
end $$;
revoke execute on function public.alert_summary(uuid) from public, anon;
grant execute on function public.alert_summary(uuid) to authenticated;

-- куратор: кто из его группы отметился (по именам — чтобы найти не ответивших)
create or replace function public.alert_my_group(p_id uuid)
returns table (id uuid, full_name text, status text, note text, updated_at timestamptz, grp text)
language sql stable security definer set search_path = public, pg_temp as $$
  select p.id, p.full_name, c.status, c.note, c.updated_at, g.name
  from groups g
  join profiles p on p.group_id = g.id and p.role = 'student'
  left join alert_checkins c on c.alert_id = p_id and c.user_id = p.id
  where g.homeroom_teacher_id = auth.uid()
  order by (c.status is null) desc, (c.status = 'need_help') desc, p.full_name
$$;
revoke execute on function public.alert_my_group(uuid) from public, anon;
grant execute on function public.alert_my_group(uuid) to authenticated;

revoke execute on function public.alert_start(text, text, text, boolean) from public, anon;
revoke execute on function public.alert_resolve(uuid, text) from public, anon;
grant execute on function public.alert_start(text, text, text, boolean) to authenticated;
grant execute on function public.alert_resolve(uuid, text) to authenticated;

-- экран тревоги у всех появляется сразу; сводка обновляется по отметкам
do $$ begin
  alter publication supabase_realtime add table public.emergency_alerts;
exception when duplicate_object or undefined_object then null; end $$;

-- 2FA-шлюз на новые таблицы
select public.mfa_gate_all();
