-- Аудит ИИ: лимиты запросов нельзя обойти параллельными запросами,
-- добавлены поминутный лимит на человека и общий часовой лимит на весь портал.

-- 1. Общая проверка лимитов: блокировка по (таблица, пользователь) до конца транзакции,
--    чтобы 30 одновременных вставок не увидели одинаковый счётчик.
create or replace function public.enforce_rate_limit()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  uid uuid := (to_jsonb(new) ->> TG_ARGV[0])::uuid;
  n int;
begin
  if auth.uid() is null then return new; end if;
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

-- 2. ИИ: не больше 8 запросов в минуту на человека (кроме 80 в час)
drop trigger if exists ai_requests_rate_minute on public.ai_requests;
create trigger ai_requests_rate_minute before insert on public.ai_requests
  for each row execute function public.enforce_rate_limit('user_id', '60', '8', 'Слишком часто. Подождите минуту.');

-- 3. Общий лимит на весь портал: 1500 запросов к ИИ в час
create or replace function public.ai_requests_global_limit()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  if auth.uid() is null then return new; end if;
  perform pg_advisory_xact_lock(hashtext('rl:ai_requests:global'));
  select count(*) into n from public.ai_requests where created_at > now() - interval '1 hour';
  if n >= 1500 then
    raise exception 'ИИ сейчас перегружен запросами всего колледжа. Попробуйте позже.' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function public.ai_requests_global_limit() from public, anon, authenticated;

drop trigger if exists ai_requests_rate_global on public.ai_requests;
create trigger ai_requests_rate_global before insert on public.ai_requests
  for each row execute function public.ai_requests_global_limit();

create index if not exists ai_requests_created_idx on public.ai_requests (created_at);
