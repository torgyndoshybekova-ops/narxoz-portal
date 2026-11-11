-- «Сообщить о проблеме»: обращения пользователей для пилота.
-- Обращение хранится в базе (таблица feedback_reports), скриншот — в закрытом хранилище feedback.
-- Админы получают уведомление (и в Telegram, если бот подключён), автор — когда статус поменяли.
-- Видят обращение только автор и администраторы.

create table if not exists public.feedback_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  kind text not null default 'bug' check (kind in ('bug', 'idea', 'other')),
  message text not null check (char_length(btrim(message)) between 3 and 2000),
  page text check (page is null or char_length(page) <= 300),
  user_agent text check (user_agent is null or char_length(user_agent) <= 400),
  app_version text check (app_version is null or char_length(app_version) <= 60),
  role text,                                   -- роль на момент отправки (заполняет база)
  screenshot_path text check (screenshot_path is null or char_length(screenshot_path) <= 300),
  status text not null default 'new' check (status in ('new', 'in_progress', 'fixed', 'rejected')),
  admin_note text check (admin_note is null or char_length(admin_note) <= 1000),
  handled_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists feedback_status_idx on public.feedback_reports (status, created_at desc);
create index if not exists feedback_user_idx on public.feedback_reports (user_id, created_at desc);
alter table public.feedback_reports enable row level security;

drop policy if exists feedback_select on public.feedback_reports;
create policy feedback_select on public.feedback_reports for select to authenticated
  using (user_id = auth.uid() or (select public.my_role()) = 'admin');
-- отправить: от своего имени, только «новое», скриншот — из своей папки
drop policy if exists feedback_insert on public.feedback_reports;
create policy feedback_insert on public.feedback_reports for insert to authenticated with check (
  user_id = auth.uid() and status = 'new' and admin_note is null and handled_by is null
  and (screenshot_path is null or split_part(screenshot_path, '/', 1) = auth.uid()::text)
);
-- менять статус и заметку — только админ
drop policy if exists feedback_update on public.feedback_reports;
create policy feedback_update on public.feedback_reports for update to authenticated
  using ((select public.my_role()) = 'admin') with check ((select public.my_role()) = 'admin');
drop policy if exists feedback_delete on public.feedback_reports;
create policy feedback_delete on public.feedback_reports for delete to authenticated
  using ((select public.my_role()) = 'admin');

drop trigger if exists feedback_rate_limit on public.feedback_reports;
create trigger feedback_rate_limit before insert on public.feedback_reports
  for each row execute function public.enforce_rate_limit('user_id', '3600', '5', 'Слишком много обращений за час. Подождите немного.');

-- роль ставит база; админ может менять только статус и заметку (текст обращения не трогаем)
create or replace function public.feedback_guard()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    new.message := btrim(new.message);
    select role into new.role from profiles where id = new.user_id;
    return new;
  end if;
  if (to_jsonb(new) - 'status' - 'admin_note' - 'handled_by' - 'updated_at') is distinct from (to_jsonb(old) - 'status' - 'admin_note' - 'handled_by' - 'updated_at') then
    raise exception 'Можно менять только статус и заметку' using errcode = '42501';
  end if;
  new.updated_at := now();
  if new.status is distinct from old.status then
    new.handled_by := coalesce(auth.uid(), new.handled_by);
  end if;
  return new;
end $$;
drop trigger if exists feedback_guard on public.feedback_reports;
create trigger feedback_guard before insert or update on public.feedback_reports
  for each row execute function public.feedback_guard();

create or replace function public.feedback_kind_ru(k text)
returns text language sql immutable set search_path = pg_temp as $$
  select case k when 'bug' then 'Ошибка' when 'idea' then 'Идея' else 'Другое' end
$$;

-- уведомления: админам — о новом обращении, автору — о смене статуса
create or replace function public.feedback_notify()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare who text;
begin
  if tg_op = 'INSERT' then
    select coalesce(full_name, '—') into who from profiles where id = new.user_id;
    perform public.notify_role('admin',
      'Новое обращение: ' || public.feedback_kind_ru(new.kind),
      left(new.message, 160) || ' · ' || coalesce(who, '—') || ' (' || coalesce(new.role, '—') || ')' || coalesce(' · ' || new.page, ''),
      '/admin/feedback');
  elsif new.status is distinct from old.status and new.status in ('in_progress', 'fixed', 'rejected') then
    insert into notifications (user_id, title, message, link)
    values (new.user_id,
      case new.status when 'fixed' then 'Ваше обращение решено ✅' when 'in_progress' then 'Ваше обращение взяли в работу' else 'Ваше обращение рассмотрено' end,
      left(new.message, 120) || coalesce(' — ' || new.admin_note, ''),
      '/feedback');
  end if;
  return new;
end $$;
drop trigger if exists feedback_notify on public.feedback_reports;
create trigger feedback_notify after insert or update of status on public.feedback_reports
  for each row execute function public.feedback_notify();

-- закрытое хранилище скриншотов: загрузить — в свою папку, смотреть — автор и админ
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('feedback', 'feedback', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do nothing;

drop policy if exists feedback_files_insert on storage.objects;
create policy feedback_files_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'feedback' and (storage.foldername(name))[1] = auth.uid()::text
);
drop policy if exists feedback_files_select on storage.objects;
create policy feedback_files_select on storage.objects for select to authenticated using (
  bucket_id = 'feedback' and ((storage.foldername(name))[1] = auth.uid()::text or (select public.my_role()) = 'admin')
);

-- 2FA-шлюз на новые таблицы
select public.mfa_gate_all();
