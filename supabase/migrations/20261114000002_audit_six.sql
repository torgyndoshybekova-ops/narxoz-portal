-- Аудит №6.
--  1) Вход/регистрация/сброс без известного IP (LAN по HTTP): общая «корзина» адресов с повышенным порогом
--     вместо полного отключения лимита.
--  2) Фильтр имён: язык слова из словаря определяется надёжно; фразы из нескольких слов тоже ловятся.
--  3) Хранилище: удалить файл дипломной/курсовой может тот, кто его загрузил (или учебная часть);
--     файл подтверждённого достижения портфолио удалить нельзя.
--  4) ВСК: работу с баллами за закрытый семестр нельзя удалить или перенести (кроме завуча/админа).
--  5) Журнал: события EXPORT/VIEW пишет только сервер портала (из браузера подделать нельзя).
--  6) Тревоги: одна активная тревога (уникальный индекс), лимит частоты обновлений, проверки настроек
--     автосейсмики, дубль землетрясения считается только по уже поднявшим тревогу событиям.
--  7) Столовая: одна позиция — одна строка в корзине; статусы только вперёд.
--  8) Заявка технику: под замком пользователя, оборудование должно быть из этого кабинета.
--  9) Библиотека: одна активная заявка на книгу у читателя — правило базы.
-- 10) Чаты: директор ↔ завуч, столовая ↔ администрация.
-- 11) Telegram: при принудительном включении 2FA привязка бота снимается.
set lock_timeout = '5s';

-- 1) лимиты без IP
CREATE OR REPLACE FUNCTION public.auth_attempt_state(p_kind text, p_key text, p_ip text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
    -- без известного адреса — общая «корзина» (ip = ''), порог в 4 раза выше (делим счёт)
    select count(*) into ip_fails from auth_attempts where kind = 'login' and ip = coalesce(p_ip, '') and not ok and created_at > now() - interval '15 minutes';
    if not has_ip then ip_fails := ip_fails / 4; end if;
    if fails >= 10 then locked := last_fail + interval '15 minutes'; end if;
  elsif p_kind = 'register' then
    select count(*) into ip_fails from auth_attempts where kind = 'register' and ip = coalesce(p_ip, '') and created_at > now() - interval '10 minutes';
    if not has_ip then ip_fails := ip_fails / 4; end if;
  elsif p_kind = 'reset' then
    select count(*) into sent from auth_attempts where kind = 'reset' and key = p_key and created_at > now() - interval '1 hour';
    select count(*) into ip_fails from auth_attempts where kind = 'reset' and ip = coalesce(p_ip, '') and created_at > now() - interval '1 hour';
    if not has_ip then ip_fails := ip_fails / 4; end if;
  end if;
  return jsonb_build_object('fails', fails, 'ip_count', ip_fails, 'sent', sent, 'locked_until', locked);
end $function$;

-- 2) фильтр имён
CREATE OR REPLACE FUNCTION public.name_problem(p_name text, p_reserved boolean DEFAULT true)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    -- латиница — если в слове есть латинские буквы и нет кириллицы (регистр, пробелы, дефисы не мешают)
    nw := public.name_norm(w.word, lower(w.word) ~ '[a-z]' and lower(w.word) !~ '[а-яёәғқңөұүһі]');
    continue when nw = '';
    -- фраза из нескольких слов: сравниваем со всем именем без пробелов
    if w.word ~ '[\s-]' then
      if position(nw in replace(all_cyr, ' ', '')) > 0 or position(nw in replace(all_lat, ' ', '')) > 0 then
        return case when w.kind = 'reserved' then 'reserved' else 'bad' end;
      end if;
      continue;
    end if;
    if w.kind = 'root' then
      if position(nw in all_cyr) > 0 or position(nw in all_lat) > 0 then return 'bad'; end if;
    elsif nw = any(t_cyr) or nw = any(t_lat) then
      return case when w.kind = 'reserved' then 'reserved' else 'bad' end;
    end if;
  end loop;
  return null;
end;
$function$;

-- 3) хранилище: удаление — владельцем файла или учебной частью; подтверждённое достижение — нельзя
drop policy if exists theses_storage_delete on storage.objects;
create policy theses_storage_delete on storage.objects for delete to authenticated using (
  bucket_id = 'theses' and public.thesis_can_write(public.path_thesis_id(name))
  and (owner_id = (select auth.uid())::text or public.my_role() in ('admin', 'deputy'))
);
drop policy if exists coursework_delete on storage.objects;
create policy coursework_delete on storage.objects for delete to authenticated using (
  bucket_id = 'coursework' and public.cw_role(public.path_course_work(name)) = any (array['student', 'supervisor', 'staff'])
  and (owner_id = (select auth.uid())::text or public.cw_role(public.path_course_work(name)) = 'staff')
);
drop policy if exists portfolio_files_delete on storage.objects;
create policy portfolio_files_delete on storage.objects for delete to authenticated using (
  bucket_id = 'portfolio' and (storage.foldername(name))[1] = (select auth.uid())::text
  and not exists (select 1 from public.portfolio_items i where i.file_path = name and i.verified_at is not null)
);

-- 4) ВСК: работу с баллами закрытого семестра не удалить и не перенести
create or replace function public.assessments_lock()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or public.my_role() in ('deputy', 'admin') then return coalesce(new, old); end if;
  if tg_op = 'UPDATE' and new.subject_id = old.subject_id and new.group_id = old.group_id
     and new.academic_year = old.academic_year and new.semester = old.semester then
    return new; -- название, описание, срок — можно
  end if;
  if exists (select 1 from assessment_scores s where s.assessment_id = old.id
             and public.final_is_set(s.student_id, old.subject_id, old.academic_year, old.semester)) then
    raise exception 'Итоговая за семестр уже выставлена — журнал закрыт. Исправить может завуч' using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists assessments_lock on public.assessments;
create trigger assessments_lock before update or delete on public.assessments
  for each row execute function public.assessments_lock();

-- 5) журнал: EXPORT/VIEW пишет только сервер портала от имени пользователя (ключ service_role)
revoke execute on function public.audit_event(text, text, uuid, jsonb) from authenticated;
create or replace function public.audit_event_server(p_actor uuid, p_action text, p_table text, p_row uuid default null, p_details jsonb default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare r text;
begin
  if coalesce(current_setting('role', true), 'none') not in ('service_role', 'none', 'postgres') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not ((p_action = 'EXPORT' and p_table = 'grades') or (p_action = 'VIEW' and p_table = 'med_certificates')) then
    raise exception 'Неизвестное событие журнала' using errcode = 'P0001';
  end if;
  select role into r from profiles where id = p_actor;
  insert into audit_log (actor_id, actor_role, table_name, action, row_id, details)
  values (p_actor, r, p_table, p_action, p_row,
          case when length(coalesce(p_details, '{}'::jsonb)::text) > 4000 then jsonb_build_object('truncated', true) else coalesce(p_details, '{}'::jsonb) end);
end $$;
revoke execute on function public.audit_event_server(uuid, text, text, uuid, jsonb) from public, anon, authenticated;

-- 6) тревоги: одна активная
do $$ begin
  if (select count(*) from public.emergency_alerts where status = 'active') <= 1 then
    create unique index if not exists emergency_one_active on public.emergency_alerts ((true)) where status = 'active';
  else
    raise notice 'Активных тревог больше одной — индекс не создан. Дайте отбой лишним и запустите миграцию снова.';
  end if;
end $$;
CREATE OR REPLACE FUNCTION public.alert_start(p_kind text, p_message text DEFAULT NULL::text, p_place text DEFAULT NULL::text, p_drill boolean DEFAULT false)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare n int;
begin
  if not public.can_raise_alert() then
    raise exception 'Запустить тревогу могут администрация и охрана' using errcode = '42501';
  end if;
  if exists (select 1 from emergency_alerts where status = 'active') then
    raise exception 'Уже идёт тревога. Обновите её или сначала дайте отбой' using errcode = 'P0001';
  end if;
  select count(*) into n from emergency_alerts where created_by = auth.uid() and created_at > now() - interval '1 hour';
  if n >= 5 then
    raise exception 'Слишком много тревог за час' using errcode = 'P0001';
  end if;
  return public.alert_raise(p_kind, p_message, p_place, p_drill, auth.uid(), 'manual', null);
exception when unique_violation then
  -- две тревоги одновременно (кнопка и автосейсмика) — вторая не создаётся
  raise exception 'Уже идёт тревога. Обновите её или сначала дайте отбой' using errcode = 'P0001';
end $function$;

CREATE OR REPLACE FUNCTION public.alert_update(p_id uuid, p_kind text, p_message text DEFAULT NULL::text, p_place text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare a emergency_alerts;
begin
  if not public.can_raise_alert() then
    raise exception 'Запустить тревогу могут администрация и охрана' using errcode = '42501';
  end if;
  -- не чаще раза в 20 секунд: каждое обновление — срочное уведомление всем
  if exists (select 1 from emergency_alerts where id = p_id and updated_at > now() - interval '20 seconds') then
    raise exception 'Обновлять тревогу можно не чаще раза в 20 секунд' using errcode = 'P0001';
  end if;
  update emergency_alerts set kind = p_kind,
    message = nullif(btrim(coalesce(p_message, '')), ''), place = nullif(btrim(coalesce(p_place, '')), ''), updated_at = now()
  where id = p_id and status = 'active' returning * into a;
  if a.id is null then raise exception 'Тревога уже завершена' using errcode = 'P0001'; end if;
  insert into notifications (user_id, title, message, link)
  select id, case when a.drill then '🧪 Обновление учебной тревоги: ' else '🚨 Обновление тревоги: ' end || public.alert_kind_ru(a.kind),
    coalesce(a.place || '. ', '') || coalesce(a.message, 'Откройте портал: там памятка, что делать.'), '/alert'
  from profiles;
end $function$;

CREATE OR REPLACE FUNCTION public.quake_consider(p_id text, p_source text, p_mag numeric, p_region text, p_lat double precision, p_lon double precision, p_depth numeric, p_time timestamp with time zone, p_drill boolean DEFAULT false)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare s quake_settings; d int; hit boolean; dup boolean;
begin
  select * into s from quake_settings where id = 1;
  d := round(public.geo_km(s.lat, s.lon, p_lat, p_lon));
  if d > greatest(s.far_km, 50) * 1.2 then return false; end if;
  -- одно и то же землетрясение от двух служб: в пределах 2 минут и 60 км — считаем дублем
  -- дубль — только если по этому толчку уже поднималась настоящая (не учебная) тревога;
  -- сообщение другой службы с меньшей магнитудой не должно глушить автотревогу
  select exists (select 1 from quake_events e join emergency_alerts a on a.auto_ref = e.id and not a.drill
                 where e.id <> p_id and e.alerted and e.source <> 'test'
                   and abs(extract(epoch from e.happened_at - p_time)) < 120
                   and public.geo_km(e.lat, e.lon, p_lat, p_lon) < 60) into dup;
  hit := (d <= s.near_km and p_mag >= s.near_mag) or (d <= s.mid_km and p_mag >= s.mid_mag) or (d <= s.far_km and p_mag >= s.far_mag);
  insert into quake_events (id, source, mag, region, lat, lon, depth_km, happened_at, distance_km)
  values (p_id, p_source, round(p_mag, 1), left(p_region, 120), p_lat, p_lon, p_depth, p_time, d)
  on conflict (id) do nothing;
  if not found or dup or not hit or (not p_drill and p_time < now() - interval '30 minutes') then
    return false;
  end if;
  -- уже идёт тревога — не дублируем (люди и так на экране тревоги)
  if exists (select 1 from emergency_alerts where status = 'active') then return false; end if;
  begin
  perform public.alert_raise('earthquake',
    format('Автоматически: землетрясение M%s, %s км от колледжа%s. Если трясёт — укройтесь под партой; после толчков выходите на открытое место.',
      round(p_mag, 1), d, coalesce(' (' || nullif(p_region, '') || ')', '')),
    null, p_drill, null, 'auto', p_id);
  exception when unique_violation then
    return false; -- одновременно уже подняли тревогу вручную
  end;
  update quake_events set alerted = true where id = p_id;
  return true;
end $function$;

-- настройки автосейсмики: разумные границы (порог 0 вызвал бы ложные тревоги)
do $$ begin
  alter table public.quake_settings drop constraint if exists quake_settings_sane;
  alter table public.quake_settings add constraint quake_settings_sane check (
    lat between -90 and 90 and lon between -180 and 180
    and near_km between 10 and 2000 and mid_km between 10 and 2000 and far_km between 10 and 3000
    and near_km <= mid_km and mid_km <= far_km
    and near_mag between 3 and 9.5 and mid_mag between 3 and 9.5 and far_mag between 3 and 9.5
  ) not valid;
  begin
    alter table public.quake_settings validate constraint quake_settings_sane;
  exception when check_violation then
    raise notice 'Текущие настройки автосейсмики вне границ — проверка будет действовать для новых изменений.';
  end;
end $$;

-- 7) столовая
CREATE OR REPLACE FUNCTION public.place_canteen_order(p_items jsonb, p_pickup timestamp with time zone, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  me uuid := auth.uid();
  s record;
  today date := (now() at time zone 'Asia/Almaty')::date;
  lines jsonb := '[]'::jsonb;
  tot int := 0;
  n int;
  e jsonb;
  it record;
  q int;
  num int;
  wd int;
  pmin int;
  res record;
begin
  if me is null or public.my_role() is null or public.my_role() = 'canteen' then
    raise exception 'Предзаказ недоступен для этой роли' using errcode = '42501';
  end if;
  -- один заказ пользователя за раз: параллельные запросы ждут друг друга, лимиты не обойти
  perform pg_advisory_xact_lock(hashtext('canteen_user:' || me::text));
  select * into s from canteen_settings where id = 1;
  -- столовая работает сейчас и в момент получения
  wd := extract(isodow from (p_pickup at time zone 'Asia/Almaty'))::int;
  pmin := extract(hour from (p_pickup at time zone 'Asia/Almaty'))::int * 60 + extract(minute from (p_pickup at time zone 'Asia/Almaty'))::int;
  if s.mode = 'closed' then
    raise exception 'Столовая сейчас закрыта' using errcode = 'P0001';
  end if;
  if p_pickup < now() + interval '5 minutes' or p_pickup > now() + interval '8 hours'
     or (p_pickup at time zone 'Asia/Almaty')::date <> today then
    raise exception 'Время получения — сегодня, не раньше чем через 5 минут' using errcode = 'P0001';
  end if;
  if s.mode = 'auto' and (not (wd = any (s.days))
       or pmin < extract(hour from s.open_time)::int * 60 + extract(minute from s.open_time)::int
       or pmin >= extract(hour from s.close_time)::int * 60 + extract(minute from s.close_time)::int) then
    raise exception 'В это время столовая не работает' using errcode = 'P0001';
  end if;

  -- лимиты проверяем под замком этого пользователя: два параллельных запроса не обойдут их
  perform pg_advisory_xact_lock(hashtext('canteen_user:' || me::text));
  -- не больше двух активных заказов и не больше 10 заказов в час
  select count(*) into n from canteen_orders where user_id = me and status in ('new', 'preparing', 'ready');
  if n >= 2 then
    raise exception 'У вас уже есть два активных заказа' using errcode = 'P0001';
  end if;
  select count(*) into n from canteen_orders where user_id = me and created_at > now() - interval '1 hour';
  if n >= 10 then
    raise exception 'Слишком много заказов за час. Подождите.' using errcode = 'P0001';
  end if;
  -- кто трижды не пришёл за заказом за 30 дней — предзаказ временно закрыт
  select count(*) into n from canteen_orders where user_id = me and status = 'no_show' and created_at > now() - interval '30 days';
  if n >= 3 then
    raise exception 'Предзаказ временно недоступен: три заказа не были забраны' using errcode = 'P0001';
  end if;

  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 10 then
    raise exception 'Корзина пуста или слишком большая' using errcode = 'P0001';
  end if;
  -- одна позиция — одна строка: иначе лимит «до 5 штук» обходился бы повтором позиции
  if (select count(*) from jsonb_array_elements(p_items) x) <> (select count(distinct x ->> 'id') from jsonb_array_elements(p_items) x) then
    raise exception 'Позиция повторяется в корзине' using errcode = 'P0001';
  end if;
  for e in select * from jsonb_array_elements(p_items) loop
    q := coalesce((e ->> 'qty')::int, 0);
    if q < 1 or q > 5 then
      raise exception 'Количество — от 1 до 5' using errcode = 'P0001';
    end if;
    select id, name, price, emoji, category, status, on_menu into it from canteen_items where id = (e ->> 'id')::uuid;
    if it is null or not it.on_menu or it.status = 'out' then
      raise exception 'Позиция закончилась или убрана из меню' using errcode = 'P0001';
    end if;
    if not public.canteen_preorder_category(it.category) then
      raise exception 'Заранее можно заказать только кофе, напитки, выпечку и десерты' using errcode = 'P0001';
    end if;
    lines := lines || jsonb_build_object('id', it.id, 'name', it.name, 'emoji', it.emoji, 'price', it.price, 'qty', q);
    tot := tot + it.price * q;
  end loop;

  -- номер на день: последовательно, без гонок
  perform pg_advisory_xact_lock(hashtext('canteen_orders:' || today::text));
  select coalesce(max(number), 0) + 1 into num from canteen_orders where day = today;

  insert into canteen_orders (user_id, day, number, items, total, pickup_at, note)
  values (me, today, num, lines, tot, p_pickup, nullif(left(trim(coalesce(p_note, '')), 200), ''))
  returning id, number, total, pickup_at into res;
  return jsonb_build_object('id', res.id, 'number', res.number, 'total', res.total, 'pickup_at', res.pickup_at);
end $function$;

CREATE OR REPLACE FUNCTION public.canteen_orders_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
  if auth.uid() is not null and (
     new.user_id <> old.user_id or new.items <> old.items or new.total <> old.total or new.number <> old.number
     or new.day <> old.day or new.pickup_at <> old.pickup_at or new.note is distinct from old.note) then
    raise exception 'Можно менять только статус заказа' using errcode = 'P0001';
  end if;
  if auth.uid() is not null and new.status is distinct from old.status
     and old.status in ('done', 'cancelled', 'no_show') then
    raise exception 'Заказ уже закрыт' using errcode = 'P0001';
  end if;
  -- статусы только вперёд: новый → готовится → готов → выдан / не забран; отменить — пока не готов
  if auth.uid() is not null and new.status is distinct from old.status and not (
       (old.status = 'new' and new.status in ('preparing', 'ready', 'cancelled'))
    or (old.status = 'preparing' and new.status in ('ready', 'cancelled'))
    or (old.status = 'ready' and new.status in ('done', 'no_show'))
  ) then
    raise exception 'Недопустимая смена статуса заказа' using errcode = 'P0001';
  end if;
  new.updated_at := now();
  return new;
end $function$;

-- 8) заявка технику
CREATE OR REPLACE FUNCTION public.tech_ticket_create(p_room text, p_kind text, p_urgent boolean DEFAULT false, p_note text DEFAULT NULL::text, p_photo text DEFAULT NULL::text, p_equipment uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare me profiles; new_id uuid; n int;
begin
  if not public.can_call_tech() then
    raise exception 'Вызвать техника могут преподаватель или староста группы' using errcode = '42501';
  end if;
  select * into me from profiles where id = auth.uid();
  -- лимиты — под замком этого пользователя: параллельные запросы их не обойдут
  perform pg_advisory_xact_lock(hashtext('tech_ticket:' || me.id::text));
  -- оборудование — существующее, не списанное и из этого же кабинета
  if p_equipment is not null and not exists (
    select 1 from equipment q join rooms r on r.id = q.room_id
    where q.id = p_equipment and q.status <> 'written_off' and lower(btrim(r.name)) = lower(btrim(p_room))
  ) then
    raise exception 'Это оборудование не из выбранного кабинета' using errcode = 'P0001';
  end if;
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
end $function$;

-- 9) библиотека: одна активная заявка на книгу у читателя
do $$ begin
  if not exists (select 1 from public.book_loans where status in ('requested', 'approved', 'issued')
                 group by student_id, book_id having count(*) > 1) then
    create unique index if not exists book_loans_one_active on public.book_loans (student_id, book_id)
      where status in ('requested', 'approved', 'issued');
  else
    raise notice 'Есть повторные активные заявки на одну книгу — индекс не создан. Закройте лишние и запустите снова.';
  end if;
end $$;

-- 10) чаты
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
    or ((select role from pa) = 'director' and (select role from pb) in ('admin', 'teacher', 'director', 'deputy'))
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
    -- столовая: с администрацией — в обе стороны
    or ((select role from pa) = 'canteen' and (select role from pb) in ('admin', 'director', 'deputy'))
    or ((select role from pb) = 'canteen' and (select role from pa) in ('admin', 'director', 'deputy'))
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

-- 11) Telegram: 2FA включили принудительно — бот (он работает сервисным ключом) больше не отвечает этому чату,
--     пока человек не войдёт с кодом и не привяжет Telegram заново
create or replace function public.mfa_forced_unlink_telegram()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.mfa_forced and not coalesce(old.mfa_forced, false) then
    delete from telegram_links where user_id = new.id;
  end if;
  return new;
end $$;
drop trigger if exists mfa_forced_unlink_telegram on public.profiles;
create trigger mfa_forced_unlink_telegram after update of mfa_forced on public.profiles
  for each row execute function public.mfa_forced_unlink_telegram();
