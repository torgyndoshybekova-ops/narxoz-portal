-- Тревога, улучшения:
--   1) одновременно идёт только одна тревога; вместо второй — «Обновить тревогу» (сменить тип, место, указание)
--   2) автоматическая тревога о землетрясении по официальным сейсмологическим данным:
--      USGS (Геологическая служба США) и EMSC (Европейско-Средиземноморский сейсмологический центр).
--      Раз в минуту база сама запрашивает свежие землетрясения рядом с колледжем (pg_net + pg_cron).
--      Если землетрясение достаточно сильное и близкое — тревога запускается сама, всем приходит экран и уведомление.
-- ВАЖНО: это оповещение ПОСЛЕ землетрясения (данные приходят через 1–10 минут), а не прогноз.
--        Официальное раннее оповещение в РК — сирены и SMS МЧС; портал их не заменяет.

-- ---------- тревоги: источник и ссылка на землетрясение ----------
alter table public.emergency_alerts alter column created_by drop not null;
alter table public.emergency_alerts add column if not exists source text not null default 'manual' check (source in ('manual', 'auto'));
alter table public.emergency_alerts add column if not exists auto_ref text;
alter table public.emergency_alerts add column if not exists updated_at timestamptz;
create unique index if not exists emergency_auto_ref_key on public.emergency_alerts (auto_ref) where auto_ref is not null;

-- общая «внутренняя» функция: создать тревогу и уведомить всех (вызывают alert_start и автотревога)
create or replace function public.alert_raise(p_kind text, p_message text, p_place text, p_drill boolean, p_by uuid, p_source text, p_ref text)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare new_id uuid; t text;
begin
  insert into emergency_alerts (kind, message, place, drill, created_by, source, auto_ref)
  values (p_kind, nullif(btrim(coalesce(p_message, '')), ''), nullif(btrim(coalesce(p_place, '')), ''), coalesce(p_drill, false), p_by, p_source, p_ref)
  returning id into new_id;
  t := case when p_drill then '🧪 УЧЕБНАЯ ТРЕВОГА: ' else '🚨 ТРЕВОГА: ' end || public.alert_kind_ru(p_kind);
  insert into notifications (user_id, title, message, link)
  select id, t,
    coalesce(nullif(btrim(coalesce(p_place, '')), '') || '. ', '') || coalesce(nullif(btrim(coalesce(p_message, '')), ''), 'Откройте портал: там памятка, что делать.') || ' Отметьтесь: «Я в безопасности».',
    '/alert'
  from profiles;
  return new_id;
end $$;
revoke execute on function public.alert_raise(text, text, text, boolean, uuid, text, text) from public, anon, authenticated;

-- запуск вручную: теперь только если других активных тревог нет
create or replace function public.alert_start(p_kind text, p_message text default null, p_place text default null, p_drill boolean default false)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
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
end $$;

-- обновить идущую тревогу (например: после землетрясения начался пожар) — всем повторное уведомление
create or replace function public.alert_update(p_id uuid, p_kind text, p_message text default null, p_place text default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare a emergency_alerts;
begin
  if not public.can_raise_alert() then
    raise exception 'Запустить тревогу могут администрация и охрана' using errcode = '42501';
  end if;
  update emergency_alerts set kind = p_kind,
    message = nullif(btrim(coalesce(p_message, '')), ''), place = nullif(btrim(coalesce(p_place, '')), ''), updated_at = now()
  where id = p_id and status = 'active' returning * into a;
  if a.id is null then raise exception 'Тревога уже завершена' using errcode = 'P0001'; end if;
  insert into notifications (user_id, title, message, link)
  select id, case when a.drill then '🧪 Обновление учебной тревоги: ' else '🚨 Обновление тревоги: ' end || public.alert_kind_ru(a.kind),
    coalesce(a.place || '. ', '') || coalesce(a.message, 'Откройте портал: там памятка, что делать.'), '/alert'
  from profiles;
end $$;
revoke execute on function public.alert_update(uuid, text, text, text) from public, anon;
grant execute on function public.alert_update(uuid, text, text, text) to authenticated;

-- ---------- автоматические оповещения о землетрясениях ----------
create table if not exists public.quake_settings (
  id int primary key default 1 check (id = 1),
  enabled boolean not null default true,
  lat double precision not null default 43.2220,      -- колледж (Алматы); поменять в «Безопасность → Автотревога»
  lon double precision not null default 76.8512,
  -- пороги «скорее всего ощутимо»: (расстояние до, минимальная магнитуда)
  near_km int not null default 100, near_mag numeric not null default 4.5,
  mid_km int not null default 300, mid_mag numeric not null default 5.5,
  far_km int not null default 600, far_mag numeric not null default 6.5,
  last_poll_at timestamptz,
  last_ok_at timestamptz,
  updated_at timestamptz not null default now()
);
insert into public.quake_settings (id) values (1) on conflict (id) do nothing;
alter table public.quake_settings enable row level security;
drop policy if exists quake_settings_select on public.quake_settings;
create policy quake_settings_select on public.quake_settings for select to authenticated using (true);
drop policy if exists quake_settings_update on public.quake_settings;
create policy quake_settings_update on public.quake_settings for update to authenticated
  using ((select public.my_role()) = 'admin') with check ((select public.my_role()) = 'admin');

-- журнал замеченных землетрясений рядом (и по каким была тревога)
create table if not exists public.quake_events (
  id text primary key,                         -- 'usgs:us7000abcd' / 'emsc:20261112_0000123'
  source text not null check (source in ('usgs', 'emsc', 'test')),
  mag numeric not null,
  region text,
  lat double precision not null,
  lon double precision not null,
  depth_km numeric,
  happened_at timestamptz not null,
  distance_km int not null,
  alerted boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists quake_events_time_idx on public.quake_events (happened_at desc);
alter table public.quake_events enable row level security;
drop policy if exists quake_events_select on public.quake_events;
create policy quake_events_select on public.quake_events for select to authenticated using (true);

-- отправленные HTTP-запросы (ответы pg_net кладёт в net._http_response)
create table if not exists public.quake_requests (
  request_id bigint primary key,
  source text not null,
  created_at timestamptz not null default now()
);
alter table public.quake_requests enable row level security;   -- без политик: только для функций базы

-- расстояние по поверхности Земли, км
create or replace function public.geo_km(lat1 double precision, lon1 double precision, lat2 double precision, lon2 double precision)
returns double precision language sql immutable set search_path = pg_temp as $$
  select 2 * 6371 * asin(sqrt(power(sin(radians(lat2 - lat1) / 2), 2) + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lon2 - lon1) / 2), 2)))
$$;

-- одно землетрясение: записать в журнал и, если сильное и близкое, запустить тревогу
create or replace function public.quake_consider(p_id text, p_source text, p_mag numeric, p_region text, p_lat double precision, p_lon double precision,
  p_depth numeric, p_time timestamptz, p_drill boolean default false)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare s quake_settings; d int; hit boolean; dup boolean;
begin
  select * into s from quake_settings where id = 1;
  d := round(public.geo_km(s.lat, s.lon, p_lat, p_lon));
  if d > greatest(s.far_km, 50) * 1.2 then return false; end if;
  -- одно и то же землетрясение от двух служб: в пределах 2 минут и 60 км — считаем дублем
  select exists (select 1 from quake_events e where e.id <> p_id and abs(extract(epoch from e.happened_at - p_time)) < 120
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
  perform public.alert_raise('earthquake',
    format('Автоматически: землетрясение M%s, %s км от колледжа%s. Если трясёт — укройтесь под партой; после толчков выходите на открытое место.',
      round(p_mag, 1), d, coalesce(' (' || nullif(p_region, '') || ')', '')),
    null, p_drill, null, 'auto', p_id);
  update quake_events set alerted = true where id = p_id;
  return true;
end $$;
revoke execute on function public.quake_consider(text, text, numeric, text, double precision, double precision, numeric, timestamptz, boolean) from public, anon, authenticated;

-- раз в минуту: разобрать пришедшие ответы и отправить новые запросы
create or replace function public.quake_tick()
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare s quake_settings; r record; f jsonb; ok boolean := false; since text;
begin
  select * into s from quake_settings where id = 1;
  -- 1. ответы предыдущих запросов
  for r in
    select q.request_id, q.source, resp.status_code, resp.content
    from quake_requests q join net._http_response resp on resp.id = q.request_id
  loop
    if r.status_code = 200 and r.content is not null and left(btrim(r.content), 1) = '{' then
      ok := true;
      for f in select * from jsonb_array_elements(coalesce(r.content::jsonb -> 'features', '[]'::jsonb)) loop
        begin
          if r.source = 'usgs' then
            perform public.quake_consider('usgs:' || (f ->> 'id'), 'usgs', (f -> 'properties' ->> 'mag')::numeric, f -> 'properties' ->> 'place',
              (f -> 'geometry' -> 'coordinates' ->> 1)::double precision, (f -> 'geometry' -> 'coordinates' ->> 0)::double precision,
              (f -> 'geometry' -> 'coordinates' ->> 2)::numeric, to_timestamp((f -> 'properties' ->> 'time')::bigint / 1000.0));
          else
            perform public.quake_consider('emsc:' || coalesce(f -> 'properties' ->> 'unid', f ->> 'id'), 'emsc', (f -> 'properties' ->> 'mag')::numeric,
              f -> 'properties' ->> 'flynn_region', (f -> 'properties' ->> 'lat')::double precision, (f -> 'properties' ->> 'lon')::double precision,
              (f -> 'properties' ->> 'depth')::numeric, (f -> 'properties' ->> 'time')::timestamptz);
          end if;
        exception when others then null;   -- кривая запись не должна ломать разбор остальных
        end;
      end loop;
    end if;
    delete from quake_requests where request_id = r.request_id;
  end loop;
  delete from quake_requests where created_at < now() - interval '10 minutes';   -- без ответа — забываем
  if ok then update quake_settings set last_ok_at = now() where id = 1; end if;
  if not s.enabled then return; end if;

  -- 2. новые запросы: землетрясения за последний час в радиусе far_km
  since := to_char((now() - interval '1 hour') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS');
  insert into quake_requests (request_id, source)
  values (net.http_get(
    format('https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&latitude=%s&longitude=%s&maxradiuskm=%s&minmagnitude=%s&starttime=%s',
      s.lat, s.lon, s.far_km, least(s.near_mag, s.mid_mag, s.far_mag), since),
    timeout_milliseconds := 8000), 'usgs');
  insert into quake_requests (request_id, source)
  values (net.http_get(
    format('https://www.seismicportal.eu/fdsnws/event/1/query?format=json&lat=%s&lon=%s&maxradius=%s&minmag=%s&start=%s&nodata=404',
      s.lat, s.lon, round((s.far_km / 111.0)::numeric, 2), least(s.near_mag, s.mid_mag, s.far_mag), since),
    timeout_milliseconds := 8000), 'emsc');
  update quake_settings set last_poll_at = now() where id = 1;
end $$;
revoke execute on function public.quake_tick() from public, anon, authenticated;

-- проверка автотревоги для защиты/учений: «как будто» землетрясение M5.8 в 80 км — учебная тревога
create or replace function public.quake_test()
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare s quake_settings;
begin
  if (select public.my_role()) not in ('admin', 'director', 'deputy') then
    raise exception 'Нет прав' using errcode = '42501';
  end if;
  if exists (select 1 from emergency_alerts where status = 'active') then
    raise exception 'Уже идёт тревога. Обновите её или сначала дайте отбой' using errcode = 'P0001';
  end if;
  select * into s from quake_settings where id = 1;
  return public.quake_consider('test:' || gen_random_uuid(), 'test', 5.8, 'Проверка автотревоги', s.lat + 0.6, s.lon + 0.3, 10, now(), true);
end $$;
revoke execute on function public.quake_test() from public, anon;
grant execute on function public.quake_test() to authenticated;

-- ---------- расширения и расписание (Supabase: pg_net + pg_cron) ----------
do $$ begin
  create extension if not exists pg_net with schema extensions;
exception when others then raise notice 'pg_net недоступен: автотревога о землетрясениях выключена (%)', sqlerrm;
end $$;
do $$ begin
  create extension if not exists pg_cron with schema pg_catalog;
exception when others then raise notice 'pg_cron недоступен: автотревога о землетрясениях выключена (%)', sqlerrm;
end $$;
do $$ begin
  perform cron.unschedule('quake-tick') where exists (select 1 from cron.job where jobname = 'quake-tick');
  perform cron.schedule('quake-tick', '* * * * *', 'select public.quake_tick()');
exception when others then raise notice 'расписание quake-tick не создано (%)', sqlerrm;
end $$;

do $$ begin
  alter publication supabase_realtime add table public.quake_events;
exception when duplicate_object or undefined_object then null; end $$;

-- 2FA-шлюз на новые таблицы
select public.mfa_gate_all();
