-- 1) Основа группы: после 9 или после 11 класса (после 11-го поступают сразу на 2 курс по своей программе,
--    группы не смешиваются). Поле необязательное — портал не завязан на номер курса.
-- 2) Самый активный чат за сутки для страницы /brief — одним запросом (раньше выгружалось до 1000 сообщений).
set lock_timeout = '5s';

alter table public.groups add column if not exists entry_base text;
alter table public.groups drop constraint if exists groups_entry_base_check;
alter table public.groups add constraint groups_entry_base_check check (entry_base is null or entry_base in ('9', '11'));

-- права обычного пользователя (RLS): считаются только сообщения чатов, которые он и так видит
create or replace function public.brief_top_channel(p_since timestamptz)
returns table (id uuid, name text, n int)
language sql stable security invoker set search_path = public, pg_temp as $$
  select c.id, c.name, count(*)::int as n
  from messages m join channels c on c.id = m.channel_id
  where m.created_at >= p_since and m.deleted_at is null
  group by c.id, c.name
  order by n desc
  limit 1
$$;
revoke execute on function public.brief_top_channel(timestamptz) from public, anon;
grant execute on function public.brief_top_channel(timestamptz) to authenticated;
