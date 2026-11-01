-- Предзаказ в столовой: заказ к нужному времени, номер на день, оплата на кассе при получении.
-- Заказ создаётся только функцией: цены и наличие берутся из базы, а не от клиента.

create table if not exists public.canteen_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  day date not null default (now() at time zone 'Asia/Almaty')::date,
  number int not null,
  items jsonb not null,
  total int not null check (total between 0 and 200000),
  pickup_at timestamptz not null,
  note text check (note is null or char_length(note) <= 200),
  status text not null default 'new' check (status in ('new', 'preparing', 'ready', 'done', 'cancelled', 'no_show')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (day, number)
);
alter table public.canteen_orders enable row level security;
create index if not exists canteen_orders_user_idx on public.canteen_orders (user_id, created_at desc);
create index if not exists canteen_orders_day_idx on public.canteen_orders (day, status);

-- что можно заказать заранее (то, что выдаётся быстро)
create or replace function public.canteen_preorder_category(c text)
returns boolean language sql immutable as $$ select c in ('coffee', 'drinks', 'bakery', 'dessert', 'snack') $$;

drop policy if exists canteen_orders_select on public.canteen_orders;
create policy canteen_orders_select on public.canteen_orders for select to authenticated
  using (user_id = auth.uid() or public.can_manage_canteen());
-- менять статус может только столовая (и админ); сами заказы создаются и отменяются функциями
drop policy if exists canteen_orders_staff_update on public.canteen_orders;
create policy canteen_orders_staff_update on public.canteen_orders for update to authenticated
  using (public.can_manage_canteen()) with check (public.can_manage_canteen());

-- столовая меняет только статус
create or replace function public.canteen_orders_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null and (
     new.user_id <> old.user_id or new.items <> old.items or new.total <> old.total or new.number <> old.number
     or new.day <> old.day or new.pickup_at <> old.pickup_at or new.note is distinct from old.note) then
    raise exception 'Можно менять только статус заказа' using errcode = 'P0001';
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists canteen_orders_guard_trg on public.canteen_orders;
create trigger canteen_orders_guard_trg before update on public.canteen_orders
  for each row execute function public.canteen_orders_guard();

-- уведомление, когда заказ готов
create or replace function public.notify_canteen_order()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'ready' and old.status is distinct from 'ready' then
    insert into notifications (user_id, title, message, link)
    values (new.user_id, 'Заказ готов', 'Заказ № ' || lpad(new.number::text, 3, '0') || ' готов — заберите на кассе столовой.', '/canteen');
  end if;
  return new;
end $$;
drop trigger if exists canteen_orders_notify on public.canteen_orders;
create trigger canteen_orders_notify after update of status on public.canteen_orders
  for each row execute function public.notify_canteen_order();

-- оформить заказ: p_items = [{"id": "...", "qty": 2}, ...]
create or replace function public.place_canteen_order(p_items jsonb, p_pickup timestamptz, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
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
end $$;

-- отменить свой заказ, пока его не начали готовить
create or replace function public.cancel_canteen_order(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update canteen_orders set status = 'cancelled' where id = p_id and user_id = auth.uid() and status = 'new';
  if not found then
    raise exception 'Заказ уже готовится — отменить нельзя' using errcode = 'P0001';
  end if;
end $$;

-- статус заказа обновляется у студента и на доске столовой без перезагрузки
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'canteen_orders') then
    execute 'alter publication supabase_realtime add table public.canteen_orders';
  end if;
end $$;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;

notify pgrst, 'reload schema';
