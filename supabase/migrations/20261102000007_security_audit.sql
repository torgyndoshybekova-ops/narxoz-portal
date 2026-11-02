-- Исправления по аудиту безопасности.

-- 1. Рассылка уведомлений — только изнутри базы (триггеры работают от владельца функций).
--    Раньше любой вошедший мог вызвать их через API и прислать уведомление от имени системы.
revoke execute on function public.notify_user(uuid, text, text, text) from public, anon, authenticated;
revoke execute on function public.notify_student_and_parents(uuid, text, text, text) from public, anon, authenticated;

-- 2. Вложения чатов — закрытый бакет: файл открывается только по временной подписанной ссылке,
--    которую выдают участникам чата (политика chat_attachment_allowed).
update storage.buckets set public = false where id = 'chat-attachments';

-- 3. Предзаказ: проверка лимитов и вставка под блокировкой пользователя (без гонки параллельных запросов).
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

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
revoke execute on function public.auth_attempt_state(text, text, text) from authenticated;
revoke execute on function public.auth_attempt_log(text, text, text, boolean) from authenticated;
revoke execute on function public.notify_user(uuid, text, text, text) from authenticated;
revoke execute on function public.notify_student_and_parents(uuid, text, text, text) from authenticated;

notify pgrst, 'reload schema';
