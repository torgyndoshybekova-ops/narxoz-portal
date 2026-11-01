-- Столовая: меню с наличием и ценами, часы работы и способы оплаты.
-- Новая роль 'canteen' (сотрудник столовой) ведёт меню; читать меню могут все вошедшие.

-- ---------- роль ----------
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('admin', 'teacher', 'student', 'parent', 'guard', 'library', 'director', 'deputy', 'educator', 'registrar', 'canteen'));
alter table public.invite_codes drop constraint if exists invite_codes_role_check;
alter table public.invite_codes add constraint invite_codes_role_check
  check (role in ('admin', 'teacher', 'student', 'parent', 'guard', 'library', 'director', 'deputy', 'educator', 'registrar', 'canteen'));

-- ---------- меню ----------
create table if not exists public.canteen_items (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 80),
  description text check (description is null or char_length(description) <= 300),
  category text not null default 'hot' check (category in ('hot', 'soup', 'salad', 'bakery', 'dessert', 'coffee', 'drinks', 'snack')),
  price int not null check (price between 0 and 100000),
  portion text check (portion is null or char_length(portion) <= 30),
  emoji text not null default '🍽️' check (char_length(emoji) <= 16),
  status text not null default 'in_stock' check (status in ('in_stock', 'low', 'out')),
  on_menu boolean not null default true,
  popular boolean not null default false,
  sort int not null default 0,
  created_by uuid references public.profiles(id) on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.canteen_items enable row level security;
create index if not exists canteen_items_cat_idx on public.canteen_items (category, sort, name);

-- одна строка настроек
create table if not exists public.canteen_settings (
  id int primary key default 1 check (id = 1),
  open_time time not null default '08:00',
  close_time time not null default '17:00',
  days int[] not null default '{1,2,3,4,5}',
  mode text not null default 'auto' check (mode in ('auto', 'open', 'closed')),
  pay_cash boolean not null default true,
  pay_card boolean not null default true,
  pay_qr boolean not null default true,
  pay_note text check (pay_note is null or char_length(pay_note) <= 300),
  location text check (location is null or char_length(location) <= 120),
  announcement text check (announcement is null or char_length(announcement) <= 300),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.canteen_settings enable row level security;
insert into public.canteen_settings (id, pay_note, location)
values (1, 'Оплата на кассе: наличные, банковская карта или QR-код банковского приложения.', '1 этаж')
on conflict (id) do nothing;

-- кто ведёт меню
create or replace function public.can_manage_canteen()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() in ('canteen', 'admin'), false)
$$;

drop policy if exists canteen_items_read on public.canteen_items;
create policy canteen_items_read on public.canteen_items for select to authenticated using (true);
drop policy if exists canteen_items_write on public.canteen_items;
create policy canteen_items_write on public.canteen_items for all to authenticated
  using (public.can_manage_canteen()) with check (public.can_manage_canteen());

drop policy if exists canteen_settings_read on public.canteen_settings;
create policy canteen_settings_read on public.canteen_settings for select to authenticated using (true);
drop policy if exists canteen_settings_write on public.canteen_settings;
create policy canteen_settings_write on public.canteen_settings for update to authenticated
  using (public.can_manage_canteen()) with check (public.can_manage_canteen());

-- кто и когда поменял — проставляет база, не клиент
create or replace function public.canteen_touch()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  if auth.uid() is not null then new.updated_by := auth.uid(); end if;
  if tg_op = 'INSERT' and tg_table_name = 'canteen_items' and auth.uid() is not null then new.created_by := auth.uid(); end if;
  return new;
end $$;
drop trigger if exists canteen_items_touch on public.canteen_items;
create trigger canteen_items_touch before insert or update on public.canteen_items
  for each row execute function public.canteen_touch();
drop trigger if exists canteen_settings_touch on public.canteen_settings;
create trigger canteen_settings_touch before update on public.canteen_settings
  for each row execute function public.canteen_touch();

drop trigger if exists canteen_items_rate_limit on public.canteen_items;
create trigger canteen_items_rate_limit before insert on public.canteen_items
  for each row execute function public.enforce_rate_limit('created_by', '3600', '120', 'Слишком много действий. Подождите минуту.');

-- изменения меню — в журнал аудита (цены)
drop trigger if exists audit_canteen_items on public.canteen_items;
create trigger audit_canteen_items after insert or update of price or delete on public.canteen_items
  for each row execute function public.audit_row();

-- меню обновляется у всех без перезагрузки («манты закончились» видно сразу)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'canteen_items') then
    execute 'alter publication supabase_realtime add table public.canteen_items';
  end if;
end $$;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;

notify pgrst, 'reload schema';
