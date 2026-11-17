-- Аудит №9 (17.11): закрываем найденное.
--  1) Антиспам обходили, передав старый created_at: общий ограничитель теперь сам ставит created_at = now()
--     для запросов пользователя (служебные загрузки — демо-данные — не трогает). Действует сразу на все таблицы
--     с ограничителем: заявки уборщику, портфолио, практика, вопросы по оценкам, подписки и т. д.
--  2) Web Push: адрес подписки — только настоящие push-сервисы браузеров (Google, Mozilla, Apple, Microsoft);
--     иначе бот отправлял бы запросы на любой адрес (SSRF). Неподходящие старые подписки удаляются.
--  3) Web Push: «забрать» подписку этого браузера себе (общий компьютер: после выхода прошлого пользователя
--     его подписка не должна получать уведомления нового) — push_subscribe(); удалить при выходе — push_unsubscribe().
--  4) ИИ-уроки: правильные ответы (steps) студент больше не читает напрямую из базы — только через сервер,
--     который скрывает их до ответа.
set lock_timeout = '5s';

-- ===== 1) ограничитель: время записи ставит база =====
create or replace function public.enforce_rate_limit()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  uid uuid := (to_jsonb(new) ->> TG_ARGV[0])::uuid;
  n int;
begin
  if auth.uid() is null then return new; end if;
  -- старый created_at из запроса не принимаем: иначе запись «из прошлого» не попадала бы в подсчёт
  if to_jsonb(new) ? 'created_at' then
    new := jsonb_populate_record(new, jsonb_build_object('created_at', now()));
  end if;
  perform pg_advisory_xact_lock(hashtext('rl:' || TG_TABLE_NAME || ':' || TG_ARGV[0]), hashtext(coalesce(uid::text, '')));
  execute format(
    'select count(*) from %I.%I where %I = $1 and created_at > now() - make_interval(secs => $2)',
    TG_TABLE_SCHEMA, TG_TABLE_NAME, TG_ARGV[0]
  ) into n using uid, TG_ARGV[1]::int;
  if n >= TG_ARGV[2]::int then
    raise exception '%', TG_ARGV[3] using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function public.enforce_rate_limit() from public, anon;

-- заявки уборщику: дата — серверная и при вставке (на случай, если ограничитель когда-нибудь снимут)
create or replace function public.cleaning_reports_created_now()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if auth.uid() is not null then new.created_at := now(); end if;
  return new;
end $$;
revoke execute on function public.cleaning_reports_created_now() from public, anon, authenticated;
drop trigger if exists cleaning_reports_created_now on public.cleaning_reports;
create trigger cleaning_reports_created_now before insert on public.cleaning_reports
  for each row execute function public.cleaning_reports_created_now();

-- ===== 2) push: только адреса push-сервисов браузеров =====
delete from public.push_subscriptions
 where endpoint !~ '^https://(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)/';
alter table public.push_subscriptions drop constraint if exists push_subscriptions_endpoint_host;
alter table public.push_subscriptions add constraint push_subscriptions_endpoint_host
  check (endpoint ~ '^https://(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)/');

-- ===== 3) push: подписка этого браузера — текущему пользователю; удаление при выходе =====
create or replace function public.push_subscribe(p_endpoint text, p_p256dh text, p_auth text, p_ua text default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'forbidden' using errcode = '42501'; end if;
  if not public.mfa_ok() then raise exception 'forbidden' using errcode = '42501'; end if;
  -- адрес подписки знает только сам браузер: кто его прислал, тот и сидит за этим браузером
  delete from push_subscriptions where endpoint = p_endpoint;
  insert into push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_ua, 300));
end $$;
revoke execute on function public.push_subscribe(text, text, text, text) from public, anon;
grant execute on function public.push_subscribe(text, text, text, text) to authenticated;

create or replace function public.push_unsubscribe(p_endpoint text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then return; end if;
  delete from push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
end $$;
revoke execute on function public.push_unsubscribe(text) from public, anon;
grant execute on function public.push_unsubscribe(text) to authenticated;

-- ===== 4) ИИ-уроки: столбец с ответами — только серверу =====
revoke select on public.ai_lessons from authenticated;
grant select (id, user_id, assignment_id, subject, topic, plan, current, score, mistakes, done, created_at, updated_at, finished_at)
  on public.ai_lessons to authenticated;
