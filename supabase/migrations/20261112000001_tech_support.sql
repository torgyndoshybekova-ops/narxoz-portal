-- IT-техник: вызов на техническую проблему (проектор, компьютер, Wi-Fi, принтер), как вызов медсестры.
--   • заявки: преподаватель или староста → техник «Принял → На месте → Починил»; срочные (идёт урок) — первыми
--   • кабинеты и оборудование: что где стоит, в каком состоянии, где ломается чаще
--   • «Известная проблема»: объявление-баннер у всех («Wi-Fi в корпусе Б не работает до 14:00»)
--   • оценка после ремонта 👍/👎 и сводка для руководства
-- Писать в заявки напрямую нельзя — только через функции ниже (там проверка прав и ограничения).

-- ---------- роль ----------
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('admin', 'teacher', 'student', 'parent', 'guard', 'library', 'director', 'deputy', 'educator', 'registrar', 'canteen', 'smm', 'nurse', 'psychologist', 'social_ped', 'tech'));
alter table public.invite_codes drop constraint if exists invite_codes_role_check;
alter table public.invite_codes add constraint invite_codes_role_check
  check (role in ('admin', 'teacher', 'student', 'parent', 'guard', 'library', 'director', 'deputy', 'educator', 'registrar', 'canteen', 'smm', 'nurse', 'psychologist', 'social_ped', 'tech'));

-- Telegram: заявки технику — своя категория (её нельзя заглушить; тихие часы соблюдаются)
create or replace function public.telegram_category(p_link text)
returns text language sql immutable set search_path = pg_temp as $$
  select case
    when p_link ~ '^/nurse/calls' then 'urgent'
    when p_link ~ '^/tech($|[/?])' then 'tech'
    when p_link ~ '^/(grades|attendance|coursework|thesis|vsk)' then 'study'
    when p_link ~ '^/(homework|ai)' then 'homework'
    when p_link ~ '^/messages' then 'messages'
    when p_link ~ '^/(events|educator|communities|praise)' then 'events'
    when p_link ~ '^/(library|canteen)' then 'services'
    else 'other' end
$$;

-- ---------- личные сообщения: техник ----------
CREATE OR REPLACE FUNCTION public.can_message(a uuid, b uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
AS $function$
  with pa as (
    select role, group_id, child_id, coalesce(is_group_monitor, false) as is_monitor
    from profiles where id = a
  ),
  pb as (
    select role, group_id, child_id from profiles where id = b
  )
  select
    -- администратор пишет всем
    (select role from pa) = 'admin'
    -- директор и администратор, директор и преподаватели — в обе стороны
    or ((select role from pa) = 'director' and (select role from pb) in ('admin', 'teacher', 'director'))
    or ((select role from pb) = 'director' and (select role from pa) in ('admin', 'teacher', 'deputy'))
    -- завуч: с администратором, директором и преподавателями — в обе стороны
    or ((select role from pa) = 'deputy' and (select role from pb) in ('admin', 'director', 'teacher', 'deputy'))
    or ((select role from pb) = 'deputy' and (select role from pa) in ('admin', 'teacher'))
    -- воспитательная часть и регистратор: с администрацией и преподавателями — в обе стороны,
    -- со студентами и родителями — тоже (по воспитательным вопросам и вопросам приёма)
    or ((select role from pa) in ('educator', 'registrar') and (select role from pb) in ('admin', 'director', 'deputy', 'teacher', 'educator', 'registrar', 'student', 'parent'))
    or ((select role from pb) in ('educator', 'registrar') and (select role from pa) in ('admin', 'director', 'deputy', 'teacher', 'student', 'parent'))
    -- медпункт, психолог, соцпедагог: с администрацией, преподавателями, студентами и родителями — в обе стороны
    or ((select role from pa) in ('nurse', 'psychologist', 'social_ped') and (select role from pb) in ('admin', 'director', 'deputy', 'educator', 'teacher', 'student', 'parent', 'nurse', 'psychologist', 'social_ped'))
    or ((select role from pb) in ('nurse', 'psychologist', 'social_ped') and (select role from pa) in ('admin', 'director', 'deputy', 'educator', 'teacher', 'student', 'parent'))
    -- IT-техник: с администрацией, преподавателями и старостами (по заявкам) — в обе стороны
    or ((select role from pa) = 'tech' and ((select role from pb) in ('admin', 'director', 'deputy', 'educator', 'teacher', 'tech')
        or ((select role from pb) = 'student' and exists (select 1 from profiles x where x.id = b and x.is_group_monitor))))
    or ((select role from pb) = 'tech' and ((select role from pa) in ('admin', 'director', 'deputy', 'educator', 'teacher')
        or ((select role from pa) = 'student' and (select is_monitor from pa))))
    -- SMM: с администрацией, воспитательной частью и преподавателями — в обе стороны
    or ((select role from pa) = 'smm' and (select role from pb) in ('admin', 'director', 'deputy', 'educator', 'teacher', 'smm'))
    or ((select role from pb) = 'smm' and (select role from pa) in ('admin', 'director', 'deputy', 'educator', 'teacher'))
    -- сотрудники пишут администратору сами
    or ((select role from pb) = 'admin' and (select role from pa) in ('teacher', 'library', 'guard'))
    -- студент и родитель отвечают, только если админ написал первым
    or ((select role from pb) = 'admin' and (select role from pa) in ('student', 'parent')
        and admin_wrote_first(b, a))
    or ((select role from pa) = 'library' and (select role from pb) in ('teacher', 'student'))
    or ((select role from pb) = 'library' and (select role from pa) in ('teacher', 'student'))
    or ((select role from pa) = 'teacher' and (select role from pb) = 'teacher')
    or (
      (select role from pa) = 'teacher' and (select role from pb) = 'student'
      and exists (
        select 1 from teacher_subjects ts
        where ts.teacher_id = a and ts.group_id = (select group_id from pb)
      )
    )
    or (
      (select role from pa) = 'student' and (select role from pb) = 'teacher'
      and (
        exists (
          select 1 from teacher_subjects ts
          where ts.teacher_id = b and ts.group_id = (select group_id from pa)
        )
        or (select is_monitor from pa)
      )
    )
    or (
      (select role from pa) = 'student' and (select role from pb) = 'student'
      and a <> b
      and (select group_id from pa) = (select group_id from pb)
    )
    or (
      (select role from pa) = 'parent' and (select role from pb) = 'student'
      and (select child_id from pa) = b
    )
    or (
      (select role from pa) = 'student' and (select role from pb) = 'parent'
      and (select child_id from pb) = a
    )
    or is_allowed_parent_contact(a, b)
    or is_allowed_parent_contact(b, a)
$function$;

-- =====================================================================
-- 1. Кабинеты и оборудование
-- =====================================================================
create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(btrim(name)) between 1 and 40),
  building text check (building is null or char_length(building) <= 60),
  note text check (note is null or char_length(note) <= 300),
  created_at timestamptz not null default now()
);
alter table public.rooms enable row level security;
-- список кабинетов нужен всем, кто вызывает техника; менять — техник и админ
drop policy if exists rooms_select on public.rooms;
create policy rooms_select on public.rooms for select to authenticated using (true);
drop policy if exists rooms_write on public.rooms;
create policy rooms_write on public.rooms for all to authenticated
  using ((select public.my_role()) in ('tech', 'admin')) with check ((select public.my_role()) in ('tech', 'admin'));

create table if not exists public.equipment (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  kind text not null check (kind in ('projector', 'pc', 'laptop', 'printer', 'tv', 'network', 'audio', 'other')),
  name text not null check (char_length(btrim(name)) between 1 and 100),
  inv_number text check (inv_number is null or char_length(inv_number) <= 40),
  status text not null default 'ok' check (status in ('ok', 'broken', 'repair', 'written_off')),
  note text check (note is null or char_length(note) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists equipment_room_idx on public.equipment (room_id);
alter table public.equipment enable row level security;
-- видят: те, кто может вызвать техника (выбрать, что сломалось), техник и руководство
drop policy if exists equipment_select on public.equipment;
create policy equipment_select on public.equipment for select to authenticated
  using ((select public.my_role()) in ('tech', 'admin', 'director', 'deputy', 'teacher')
         or exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'student' and p.is_group_monitor));
drop policy if exists equipment_write on public.equipment;
create policy equipment_write on public.equipment for all to authenticated
  using ((select public.my_role()) in ('tech', 'admin')) with check ((select public.my_role()) in ('tech', 'admin'));

create or replace function public.equipment_touch()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists equipment_touch on public.equipment;
create trigger equipment_touch before update on public.equipment
  for each row execute function public.equipment_touch();

-- кабинеты из расписания сразу попадают в список (чтобы технику не вбивать их руками)
insert into public.rooms (name)
select distinct btrim(room) from public.lessons where nullif(btrim(room), '') is not null
on conflict (name) do nothing;

-- =====================================================================
-- 2. Заявки технику
-- =====================================================================
create table if not exists public.tech_tickets (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references public.profiles(id) on delete cascade,
  group_id uuid references public.groups(id) on delete set null,
  room text not null check (char_length(btrim(room)) between 1 and 40),
  equipment_id uuid references public.equipment(id) on delete set null,
  kind text not null check (kind in ('projector', 'pc', 'network', 'printer', 'audio', 'software', 'other')),
  urgent boolean not null default false,      -- идёт урок, нужно сейчас
  note text check (note is null or char_length(note) <= 300),
  photo_path text check (photo_path is null or char_length(photo_path) <= 300),
  status text not null default 'new' check (status in ('new', 'accepted', 'arrived', 'fixed', 'cannot_fix', 'cancelled')),
  accepted_by uuid references public.profiles(id) on delete set null,
  accepted_at timestamptz,
  arrived_at timestamptz,
  closed_at timestamptz,
  outcome text check (outcome is null or char_length(outcome) <= 500),
  rating smallint check (rating in (-1, 1)),
  rating_note text check (rating_note is null or char_length(rating_note) <= 300),
  rated_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists tech_tickets_status_idx on public.tech_tickets (status, created_at desc);
create index if not exists tech_tickets_creator_idx on public.tech_tickets (created_by, created_at desc);
create index if not exists tech_tickets_room_idx on public.tech_tickets (room, created_at desc);
alter table public.tech_tickets enable row level security;
-- читать: кто вызвал, техник, админ и руководство (для сводки). Писать напрямую — никому
drop policy if exists tech_tickets_select on public.tech_tickets;
create policy tech_tickets_select on public.tech_tickets for select to authenticated
  using (created_by = auth.uid() or (select public.my_role()) in ('tech', 'admin', 'director', 'deputy'));

create or replace function public.can_call_tech()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select p.role in ('teacher', 'admin') or (p.role = 'student' and p.is_group_monitor)
                   from profiles p where p.id = auth.uid()), false)
$$;
revoke execute on function public.can_call_tech() from public, anon;
grant execute on function public.can_call_tech() to authenticated;

create or replace function public.tech_kind_ru(k text)
returns text language sql immutable set search_path = pg_temp as $$
  select case k when 'projector' then 'Проектор / экран' when 'pc' then 'Компьютер' when 'network' then 'Интернет / Wi-Fi'
    when 'printer' then 'Принтер' when 'audio' then 'Звук / микрофон' when 'software' then 'Программа / доступ' else 'Другое' end
$$;

create or replace function public.tech_ticket_create(p_room text, p_kind text, p_urgent boolean default false,
  p_note text default null, p_photo text default null, p_equipment uuid default null)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare me profiles; new_id uuid; n int;
begin
  if not public.can_call_tech() then
    raise exception 'Вызвать техника могут преподаватель или староста группы' using errcode = '42501';
  end if;
  select * into me from profiles where id = auth.uid();
  select count(*) into n from tech_tickets where created_by = me.id and status in ('new', 'accepted', 'arrived');
  if n >= 3 then
    raise exception 'У вас уже 3 открытые заявки — дождитесь техника' using errcode = 'P0001';
  end if;
  select count(*) into n from tech_tickets where created_by = me.id and created_at > now() - interval '10 minutes';
  if n >= 5 then
    raise exception 'Слишком много заявок. Подождите немного' using errcode = 'P0001';
  end if;
  if p_photo is not null and split_part(p_photo, '/', 1) <> me.id::text then
    raise exception 'Фото должно быть из вашей папки' using errcode = '42501';
  end if;
  insert into tech_tickets (created_by, group_id, room, equipment_id, kind, urgent, note, photo_path)
  values (me.id, case when me.role = 'student' then me.group_id end, btrim(p_room), p_equipment, p_kind, coalesce(p_urgent, false),
          nullif(btrim(coalesce(p_note, '')), ''), p_photo)
  returning id into new_id;
  perform public.notify_role('tech',
    case when p_urgent then '🔴 Срочно: кабинет ' else '🛠 Заявка: кабинет ' end || btrim(p_room),
    public.tech_kind_ru(p_kind) || coalesce(' — ' || nullif(btrim(coalesce(p_note, '')), ''), '') || ' · ' || coalesce(me.full_name, 'сотрудник'),
    '/tech');
  return new_id;
end $$;

-- техник: принять → на месте → починил / не получилось (с итогом)
create or replace function public.tech_ticket_update(p_id uuid, p_status text, p_outcome text default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare c tech_tickets;
begin
  if (select public.my_role()) not in ('tech', 'admin') then
    raise exception 'Нет прав' using errcode = '42501';
  end if;
  select * into c from tech_tickets where id = p_id for update;
  if c.id is null then raise exception 'Заявка не найдена' using errcode = 'P0002'; end if;
  if not ((c.status = 'new' and p_status in ('accepted', 'fixed', 'cannot_fix'))
       or (c.status = 'accepted' and p_status in ('arrived', 'fixed', 'cannot_fix'))
       or (c.status = 'arrived' and p_status in ('fixed', 'cannot_fix'))) then
    raise exception 'Этот шаг уже выполнен' using errcode = 'P0001';
  end if;
  update tech_tickets set
    status = p_status,
    accepted_by = case when accepted_by is null then auth.uid() else accepted_by end,
    accepted_at = coalesce(accepted_at, now()),
    arrived_at = case when p_status = 'arrived' then now() else arrived_at end,
    closed_at = case when p_status in ('fixed', 'cannot_fix') then now() else closed_at end,
    outcome = case when p_status in ('fixed', 'cannot_fix') then nullif(btrim(coalesce(p_outcome, '')), '') else outcome end
  where id = p_id;
  if p_status = 'accepted' then
    insert into notifications (user_id, title, message, link)
    values (c.created_by, '🛠 Техник идёт', 'Заявка в кабинет ' || c.room || ' принята', '/tech/call');
  elsif p_status in ('fixed', 'cannot_fix') then
    insert into notifications (user_id, title, message, link)
    values (c.created_by,
      case when p_status = 'fixed' then '✅ Починили — оцените работу' else 'Техник не смог починить на месте' end,
      'Кабинет ' || c.room || coalesce(' — ' || nullif(btrim(coalesce(p_outcome, '')), ''), ''), '/tech/call');
  end if;
end $$;

-- кто вызвал — может отменить, пока техник не на месте
create or replace function public.tech_ticket_cancel(p_id uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare c tech_tickets;
begin
  update tech_tickets set status = 'cancelled', closed_at = now()
  where id = p_id and created_by = auth.uid() and status in ('new', 'accepted')
  returning * into c;
  if c.id is null then raise exception 'Отменить уже нельзя' using errcode = 'P0001'; end if;
  if c.accepted_by is not null then
    insert into notifications (user_id, title, message, link) values (c.accepted_by, 'Заявка отменена', 'Кабинет ' || c.room, '/tech');
  end if;
end $$;

-- оценка после ремонта: один раз, только своя закрытая заявка
create or replace function public.tech_ticket_rate(p_id uuid, p_good boolean, p_note text default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare c tech_tickets;
begin
  update tech_tickets set rating = case when p_good then 1 else -1 end,
    rating_note = nullif(btrim(coalesce(p_note, '')), ''), rated_at = now()
  where id = p_id and created_by = auth.uid() and status in ('fixed', 'cannot_fix') and rating is null
  returning * into c;
  if c.id is null then raise exception 'Оценить можно только свою закрытую заявку, один раз' using errcode = 'P0001'; end if;
  if c.accepted_by is not null and not p_good then
    insert into notifications (user_id, title, message, link)
    values (c.accepted_by, '👎 Ремонт оценили плохо', 'Кабинет ' || c.room || coalesce(' — ' || c.rating_note, ''), '/tech');
  end if;
end $$;

revoke execute on function public.tech_ticket_create(text, text, boolean, text, text, uuid) from public, anon;
revoke execute on function public.tech_ticket_update(uuid, text, text) from public, anon;
revoke execute on function public.tech_ticket_cancel(uuid) from public, anon;
revoke execute on function public.tech_ticket_rate(uuid, boolean, text) from public, anon;
grant execute on function public.tech_ticket_create(text, text, boolean, text, text, uuid) to authenticated;
grant execute on function public.tech_ticket_update(uuid, text, text) to authenticated;
grant execute on function public.tech_ticket_cancel(uuid) to authenticated;
grant execute on function public.tech_ticket_rate(uuid, boolean, text) to authenticated;

-- фото проблемы: закрытое хранилище; загрузить — в свою папку, смотреть — автор, техник, админ
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('tech', 'tech', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do nothing;
drop policy if exists tech_files_insert on storage.objects;
create policy tech_files_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'tech' and (storage.foldername(name))[1] = auth.uid()::text and public.can_call_tech()
);
drop policy if exists tech_files_select on storage.objects;
create policy tech_files_select on storage.objects for select to authenticated using (
  bucket_id = 'tech' and ((storage.foldername(name))[1] = auth.uid()::text or (select public.my_role()) in ('tech', 'admin'))
);

-- очередь у техника и статус у вызвавшего обновляются сами
do $$ begin
  alter publication supabase_realtime add table public.tech_tickets;
exception when duplicate_object or undefined_object then null; end $$;

-- =====================================================================
-- 3. «Известная проблема» — баннер у всех
-- =====================================================================
create table if not exists public.tech_notices (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 3 and 120),
  body text check (body is null or char_length(body) <= 500),
  area text check (area is null or char_length(area) <= 60),        -- где: «корпус Б», «каб. 205»
  severity text not null default 'warning' check (severity in ('info', 'warning', 'outage')),
  until_at timestamptz,                                               -- ориентировочно починим к
  active boolean not null default true,
  created_by uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index if not exists tech_notices_active_idx on public.tech_notices (active, created_at desc);
alter table public.tech_notices enable row level security;
drop policy if exists tech_notices_select on public.tech_notices;
create policy tech_notices_select on public.tech_notices for select to authenticated
  using (active or (select public.my_role()) in ('tech', 'admin'));
drop policy if exists tech_notices_write on public.tech_notices;
create policy tech_notices_write on public.tech_notices for all to authenticated
  using ((select public.my_role()) in ('tech', 'admin')) with check ((select public.my_role()) in ('tech', 'admin'));

create or replace function public.tech_notice_touch()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'UPDATE' and old.active and not new.active then new.resolved_at := now(); end if;
  if tg_op = 'UPDATE' and not old.active and new.active then new.resolved_at := null; end if;
  return new;
end $$;
drop trigger if exists tech_notice_touch on public.tech_notices;
create trigger tech_notice_touch before update on public.tech_notices
  for each row execute function public.tech_notice_touch();

drop trigger if exists tech_notices_rate_limit on public.tech_notices;
create trigger tech_notices_rate_limit before insert on public.tech_notices
  for each row execute function public.enforce_rate_limit('created_by', '3600', '20', 'Слишком много объявлений. Подождите немного.');

do $$ begin
  alter publication supabase_realtime add table public.tech_notices;
exception when duplicate_object or undefined_object then null; end $$;

-- =====================================================================
-- 4. Сводка: сколько заявок, как быстро, где ломается чаще, оценки
-- =====================================================================
create or replace function public.tech_summary(p_days int default 30)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare since timestamptz := now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 365)));
        res jsonb;
begin
  if (select public.my_role()) not in ('tech', 'admin', 'director', 'deputy') then
    raise exception 'Нет прав' using errcode = '42501';
  end if;
  with t as (select * from tech_tickets where created_at >= since and status <> 'cancelled')
  select jsonb_build_object(
    'total', (select count(*) from t),
    'open', (select count(*) from t where status in ('new', 'accepted', 'arrived')),
    'fixed', (select count(*) from t where status = 'fixed'),
    'cannot_fix', (select count(*) from t where status = 'cannot_fix'),
    'urgent', (select count(*) from t where urgent),
    'avg_accept_min', (select round(avg(extract(epoch from accepted_at - created_at) / 60)::numeric, 0) from t where accepted_at is not null),
    'avg_fix_min', (select round(avg(extract(epoch from closed_at - created_at) / 60)::numeric, 0) from t where status = 'fixed'),
    'good', (select count(*) from t where rating = 1),
    'bad', (select count(*) from t where rating = -1),
    'by_kind', coalesce((select jsonb_agg(jsonb_build_object('kind', kind, 'n', n) order by n desc)
                         from (select kind, count(*) n from t group by kind) k), '[]'::jsonb),
    'top_rooms', coalesce((select jsonb_agg(jsonb_build_object('room', room, 'n', n) order by n desc)
                           from (select room, count(*) n from t group by room order by count(*) desc limit 5) r), '[]'::jsonb),
    'broken_equipment', (select count(*) from equipment where status in ('broken', 'repair'))
  ) into res;
  return res;
end $$;
revoke execute on function public.tech_summary(int) from public, anon;
grant execute on function public.tech_summary(int) to authenticated;

-- 2FA-шлюз на новые таблицы
select public.mfa_gate_all();
