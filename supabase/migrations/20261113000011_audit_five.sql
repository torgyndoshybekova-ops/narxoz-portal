-- Аудит №5: библиотека, столовая, приглашения родителей.
--  1) Сколько экземпляров книги занято — считает база (правило чтения выдач показывает студенту только его записи,
--     поэтому страница считала чужие выданные книги свободными). Наружу — только число по книге, без читателей.
--  2) Столовая: лимит заказов проверяется под замком пользователя; закрытый заказ (выдан, отменён, не забран)
--     нельзя «вернуть» другим статусом — сотрудник и студент не перезапишут друг друга.
--  3) Студент может пригласить не больше двух родителей и держать только один неиспользованный код.
set lock_timeout = '5s';

create or replace function public.book_taken_counts()
returns table (book_id uuid, taken int)
language sql stable security definer set search_path = public, pg_temp as $$
  select l.book_id, count(*)::int from book_loans l
  where public.mfa_ok() and l.status in ('approved', 'issued')
  group by l.book_id
$$;
revoke execute on function public.book_taken_counts() from public, anon;
grant execute on function public.book_taken_counts() to authenticated;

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

create or replace function public.canteen_orders_guard()
returns trigger language plpgsql set search_path = public as $$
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
  new.updated_at := now();
  return new;
end $$;

create or replace function public.invite_parent_limit()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.role <> 'parent' or new.student_id is null or auth.uid() is null or public.my_role() <> 'student' then
    return new;
  end if;
  if (select count(*) from profiles p where p.role = 'parent' and p.child_id = new.student_id) >= 2 then
    raise exception 'У студента уже два родителя' using errcode = 'P0001';
  end if;
  if exists (select 1 from invite_codes i where i.student_id = new.student_id and i.role = 'parent'
             and i.used_by is null and (i.expires_at is null or i.expires_at > now())) then
    raise exception 'Код для родителя уже создан' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists invite_parent_limit on public.invite_codes;
create trigger invite_parent_limit before insert on public.invite_codes
  for each row execute function public.invite_parent_limit();
