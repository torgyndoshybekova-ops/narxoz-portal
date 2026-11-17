-- Роль «уборщик» (janitor) и заявки по уборке.
--  1) Роль janitor в profiles и invite_codes (регистрация — только по коду приглашения, как у всех).
--  2) cleaning_reports — одна таблица на три вида записей:
--       request — заявка от любого вошедшего: «нет туалетной бумаги», «нет мыла», «мусор», «разлили», «нужна уборка»;
--       supply  — уборщик просит администрацию закупить (бумага, мыло, полотенца, мешки, моющее);
--       cleaned — уборщик отметил «убрано» (сразу выполнено, для журнала).
--     Видят: автор — свои; уборщик и администрация — все. Закрывают: заявки — уборщик/админ, закупки — админ/завуч/директор.
--  3) Уведомления: заявка → уборщику (нет уборщика — админу), закупка → администратору и завучу, «готово» → автору заявки.
--  4) Личные сообщения: уборщик ↔ администрация и воспитательная часть.
set lock_timeout = '5s';

-- ===== 1) роль =====
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('admin', 'teacher', 'student', 'parent', 'guard', 'library', 'director', 'deputy', 'educator', 'registrar', 'canteen', 'smm', 'nurse', 'psychologist', 'social_ped', 'tech', 'janitor'));
alter table public.invite_codes drop constraint if exists invite_codes_role_check;
alter table public.invite_codes add constraint invite_codes_role_check
  check (role in ('admin', 'teacher', 'student', 'parent', 'guard', 'library', 'director', 'deputy', 'educator', 'registrar', 'canteen', 'smm', 'nurse', 'psychologist', 'social_ped', 'tech', 'janitor'));

-- ===== 2) заявки по уборке =====
create table if not exists public.cleaning_reports (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('request', 'supply', 'cleaned')),
  item text not null check (item in ('paper', 'soap', 'towels', 'trash', 'spill', 'cleaning', 'bags', 'detergent', 'other')),
  place text check (place is null or char_length(btrim(place)) between 1 and 60),
  note text check (note is null or char_length(note) <= 300),
  status text not null default 'open' check (status in ('open', 'done')),
  created_by uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  done_by uuid references public.profiles(id) on delete set null,
  done_at timestamptz
);
alter table public.cleaning_reports enable row level security;
create index if not exists cleaning_reports_open_idx on public.cleaning_reports (type, status, created_at desc);
create index if not exists cleaning_reports_author_idx on public.cleaning_reports (created_by, created_at desc);

drop policy if exists cleaning_reports_select on public.cleaning_reports;
create policy cleaning_reports_select on public.cleaning_reports for select to authenticated
  using (created_by = auth.uid() or (select public.my_role()) in ('janitor', 'admin', 'director', 'deputy'));
-- заявку может оставить любой вошедший; закупку и «убрано» — только уборщик (и админ)
drop policy if exists cleaning_reports_insert on public.cleaning_reports;
create policy cleaning_reports_insert on public.cleaning_reports for insert to authenticated
  with check (created_by = auth.uid()
    and (type = 'request' or (type in ('supply', 'cleaned') and (select public.my_role()) in ('janitor', 'admin'))));
-- менять (только статус — проверяет триггер): заявки — уборщик/админ, закупки — администрация
drop policy if exists cleaning_reports_update on public.cleaning_reports;
create policy cleaning_reports_update on public.cleaning_reports for update to authenticated
  using ((type = 'request' and (select public.my_role()) in ('janitor', 'admin'))
      or (type = 'supply' and (select public.my_role()) in ('admin', 'deputy', 'director')))
  with check ((type = 'request' and (select public.my_role()) in ('janitor', 'admin'))
      or (type = 'supply' and (select public.my_role()) in ('admin', 'deputy', 'director')));
drop policy if exists mfa_gate on public.cleaning_reports;
create policy mfa_gate on public.cleaning_reports as restrictive for all to authenticated
  using ((select public.mfa_ok())) with check ((select public.mfa_ok()));

-- проверки: при создании — чистые поля и «убрано» сразу выполнено; при изменении — только статус
create or replace function public.cleaning_reports_guard()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    new.place := nullif(btrim(coalesce(new.place, '')), '');
    new.note := nullif(btrim(coalesce(new.note, '')), '');
    if new.type = 'request' and new.place is null then
      raise exception 'Укажите, где нужна уборка' using errcode = 'P0001';
    end if;
    if new.type = 'cleaned' then
      new.status := 'done';
      new.done_by := new.created_by;
      new.done_at := now();
    else
      new.status := 'open';
      new.done_by := null;
      new.done_at := null;
    end if;
    return new;
  end if;
  if auth.uid() is null then return new; end if; -- служебные операции (демо-данные)
  if new.type <> old.type or new.item <> old.item or new.place is distinct from old.place
     or new.note is distinct from old.note or new.created_by <> old.created_by or new.created_at <> old.created_at then
    raise exception 'Заявку изменить нельзя — можно только отметить выполненной' using errcode = 'P0001';
  end if;
  if old.type = 'cleaned' then
    raise exception 'Заявку изменить нельзя — можно только отметить выполненной' using errcode = 'P0001';
  end if;
  if new.status = 'done' and old.status <> 'done' then
    new.done_by := auth.uid();
    new.done_at := now();
  elsif new.status = 'open' then
    new.done_by := null;
    new.done_at := null;
  else
    new.done_by := old.done_by;
    new.done_at := old.done_at;
  end if;
  return new;
end $$;
revoke execute on function public.cleaning_reports_guard() from public, anon, authenticated;
drop trigger if exists cleaning_reports_guard on public.cleaning_reports;
create trigger cleaning_reports_guard before insert or update on public.cleaning_reports
  for each row execute function public.cleaning_reports_guard();

-- защита от спама: не больше 15 записей в час от одного человека
drop trigger if exists cleaning_reports_rate on public.cleaning_reports;
create trigger cleaning_reports_rate before insert on public.cleaning_reports
  for each row execute function public.enforce_rate_limit('created_by', '3600', '15', 'Слишком много заявок за час. Попробуйте позже.');

-- ===== 3) уведомления =====
create or replace function public.cleaning_reports_notify()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  what text := case new.item
    when 'paper' then 'Туалетная бумага' when 'soap' then 'Мыло' when 'towels' then 'Бумажные полотенца'
    when 'trash' then 'Мусор' when 'spill' then 'Разлили' when 'cleaning' then 'Нужна уборка'
    when 'bags' then 'Мешки для мусора' when 'detergent' then 'Моющее средство' else 'Другое' end;
begin
  if tg_op = 'INSERT' then
    if new.type = 'request' then
      perform public.notify_role('janitor', 'Заявка на уборку', what || coalesce(' · ' || new.place, ''), '/janitor');
    elsif new.type = 'supply' then
      perform public.notify_role('admin', 'Нужна закупка', what || coalesce(' · ' || new.note, ''), '/janitor');
      insert into notifications (user_id, title, message, link)
      select p.id, 'Нужна закупка', left(what || coalesce(' · ' || new.note, ''), 1000), '/janitor' from profiles p where p.role = 'deputy';
    end if;
  elsif new.status = 'done' and old.status <> 'done' and new.type = 'request' and new.created_by <> coalesce(new.done_by, new.created_by) then
    insert into notifications (user_id, title, message, link)
    values (new.created_by, 'Готово 🧹', what || coalesce(' · ' || new.place, '') || ' — убрано, спасибо!', '/janitor/report');
  end if;
  return new;
end $$;
revoke execute on function public.cleaning_reports_notify() from public, anon, authenticated;
drop trigger if exists cleaning_reports_notify on public.cleaning_reports;
create trigger cleaning_reports_notify after insert or update of status on public.cleaning_reports
  for each row execute function public.cleaning_reports_notify();

-- ===== 4) личные сообщения: уборщик ↔ администрация и воспитательная часть =====
-- вставляем строки в текущую can_message (из аудита №7), не переписывая её целиком
do $$
declare
  d text;
  marker text := '-- столовая: с администрацией — в обе стороны';
begin
  d := pg_get_functiondef('public.can_message(uuid, uuid)'::regprocedure);
  if position('janitor' in d) > 0 then return; end if;
  if position(marker in d) = 0 then
    raise exception 'can_message: не найдено место для вставки (примените сначала 20261114000004_audit_seven.sql)';
  end if;
  d := replace(d, marker,
    '-- уборщик: с администрацией и воспитательной частью — в обе стороны' || chr(10) ||
    '    or ((select role from pa) = ''janitor'' and (select role from pb) in (''admin'', ''director'', ''deputy'', ''educator'', ''janitor''))' || chr(10) ||
    '    or ((select role from pb) = ''janitor'' and (select role from pa) in (''admin'', ''director'', ''deputy'', ''educator''))' || chr(10) ||
    '    ' || marker);
  execute d;
end $$;
