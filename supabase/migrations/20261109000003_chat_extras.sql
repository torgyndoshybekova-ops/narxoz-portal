-- Чаты как в WhatsApp: «Переслать», «Закрепить», «В избранное», «Данные», «Выбрать».
-- «Данные» и «Выбрать» работают на существующих полях; здесь — пересылка, закрепы и избранное.
-- Доступ проверяет база: закрепить и отметить можно только сообщение из чата, который тебе виден.

-- 1. Отметка «Пересланное» (вставку по-прежнему проверяют старые политики INSERT)
alter table public.direct_messages add column if not exists forwarded boolean not null default false;
alter table public.messages add column if not exists forwarded boolean not null default false;

-- кто может закреплять в групповом канале: создатель своей группы, администрация, воспитательная
-- часть и преподаватели (если канал им виден); студенты — только в личных чатах
create or replace function public.can_pin_channel(p_channel uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from channels c
    where c.id = p_channel
      and public.can_view_channel(c.id, auth.uid())
      and (
        (c.type = 'custom' and c.created_by = auth.uid())
        or (c.type <> 'custom' and public.my_role() in ('admin', 'educator', 'teacher'))
        or public.my_role() = 'admin'
      )
  )
$$;
revoke execute on function public.can_pin_channel(uuid) from public, anon;
grant execute on function public.can_pin_channel(uuid) to authenticated;

-- участник личного сообщения
create or replace function public.dm_is_participant(p_dm uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from direct_messages d where d.id = p_dm and auth.uid() in (d.sender_id, d.recipient_id))
$$;
revoke execute on function public.dm_is_participant(uuid) from public, anon;
grant execute on function public.dm_is_participant(uuid) to authenticated;

-- 2. Избранное — личное: видит и меняет только владелец
create table if not exists public.message_stars (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  dm_id uuid references public.direct_messages(id) on delete cascade,
  msg_id uuid references public.messages(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint message_stars_one check (num_nonnulls(dm_id, msg_id) = 1),
  constraint message_stars_dm_uniq unique (user_id, dm_id),
  constraint message_stars_msg_uniq unique (user_id, msg_id)
);
create index if not exists message_stars_dm_idx on public.message_stars (dm_id) where dm_id is not null;
create index if not exists message_stars_msg_idx on public.message_stars (msg_id) where msg_id is not null;
alter table public.message_stars enable row level security;
drop policy if exists message_stars_own_read on public.message_stars;
create policy message_stars_own_read on public.message_stars for select to authenticated using (user_id = auth.uid());
drop policy if exists message_stars_own_insert on public.message_stars;
create policy message_stars_own_insert on public.message_stars for insert to authenticated with check (
  user_id = auth.uid() and (
    (dm_id is not null and public.dm_is_participant(dm_id))
    or (msg_id is not null and exists (select 1 from messages m where m.id = msg_id and public.can_view_channel(m.channel_id, auth.uid())))
  ));
drop policy if exists message_stars_own_delete on public.message_stars;
create policy message_stars_own_delete on public.message_stars for delete to authenticated using (user_id = auth.uid());
revoke all on public.message_stars from anon;
grant select, insert, delete on public.message_stars to authenticated;

-- 3. Закреплённые — общие для чата (до трёх на чат, как в WhatsApp: четвёртый вытесняет самый старый)
create table if not exists public.message_pins (
  id bigint generated always as identity primary key,
  dm_id uuid unique references public.direct_messages(id) on delete cascade,
  msg_id uuid unique references public.messages(id) on delete cascade,
  channel_id uuid references public.channels(id) on delete cascade, -- заполняет триггер
  dm_pair text,                                                     -- «меньший:больший» id собеседников, заполняет триггер
  pinned_by uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint message_pins_one check (num_nonnulls(dm_id, msg_id) = 1)
);
create index if not exists message_pins_channel_idx on public.message_pins (channel_id, created_at desc);
create index if not exists message_pins_pair_idx on public.message_pins (dm_pair, created_at desc);
alter table public.message_pins enable row level security;

create or replace function public.message_pins_fill()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare a uuid; b uuid;
begin
  -- канал и пару берём из самого сообщения, а не от клиента
  if new.msg_id is not null then
    select channel_id into new.channel_id from messages where id = new.msg_id;
    new.dm_pair := null;
    delete from message_pins where id in (
      select id from message_pins where channel_id = new.channel_id order by created_at desc offset 2);
  else
    select sender_id, recipient_id into a, b from direct_messages where id = new.dm_id;
    new.dm_pair := least(a::text, b::text) || ':' || greatest(a::text, b::text);
    new.channel_id := null;
    delete from message_pins where id in (
      select id from message_pins where dm_pair = new.dm_pair order by created_at desc offset 2);
  end if;
  new.pinned_by := auth.uid();
  new.created_at := now();
  return new;
end $$;
revoke execute on function public.message_pins_fill() from public, anon, authenticated;
drop trigger if exists message_pins_fill on public.message_pins;
create trigger message_pins_fill before insert on public.message_pins for each row execute function public.message_pins_fill();

drop policy if exists message_pins_read on public.message_pins;
create policy message_pins_read on public.message_pins for select to authenticated using (
  (dm_id is not null and public.dm_is_participant(dm_id))
  or (channel_id is not null and public.can_view_channel(channel_id, auth.uid())));
drop policy if exists message_pins_insert on public.message_pins;
create policy message_pins_insert on public.message_pins for insert to authenticated with check (
  (dm_id is not null and public.dm_is_participant(dm_id))
  or (msg_id is not null and exists (select 1 from messages m where m.id = msg_id and public.can_pin_channel(m.channel_id))));
drop policy if exists message_pins_delete on public.message_pins;
create policy message_pins_delete on public.message_pins for delete to authenticated using (
  (dm_id is not null and public.dm_is_participant(dm_id))
  or (channel_id is not null and public.can_pin_channel(channel_id)));
revoke all on public.message_pins from anon;
grant select, insert, delete on public.message_pins to authenticated;

-- 4. Антиспам: не больше 30 отметок в минуту
drop trigger if exists message_stars_rate on public.message_stars;
create trigger message_stars_rate before insert on public.message_stars
  for each row execute function public.enforce_rate_limit('user_id', '60', '30', 'Слишком много отметок. Подождите минуту.');
drop trigger if exists message_pins_rate on public.message_pins;
create trigger message_pins_rate before insert on public.message_pins
  for each row execute function public.enforce_rate_limit('pinned_by', '60', '30', 'Слишком много закреплений. Подождите минуту.');

-- 5. Закрепы обновляются у собеседников сразу (Realtime)
do $$ begin
  execute 'alter publication supabase_realtime add table public.message_pins';
exception when duplicate_object then null; when undefined_object then null; end $$;

-- 2FA-шлюз на новые таблицы
select public.mfa_gate_all();

notify pgrst, 'reload schema';
