-- Медпункт и служба поддержки: три новые роли и четыре направления.
--   nurse        — медсестра: вызовы «Помощь» (староста/преподаватель → медсестра идёт) и справки от врача
--   psychologist — педагог-психолог: конфиденциальная запись (можно анонимно); видит только он
--   social_ped   — социальный педагог: льготные категории и учёт оказанной помощи
-- Плюс сводка для руководства без имён. Медданные и записи к психологу — особо чувствительные
-- (закон РК о персональных данных): видят только профильные сотрудники, вход для них — с 2FA.

-- ---------- роли ----------
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('admin', 'teacher', 'student', 'parent', 'guard', 'library', 'director', 'deputy', 'educator', 'registrar', 'canteen', 'smm', 'nurse', 'psychologist', 'social_ped'));
alter table public.invite_codes drop constraint if exists invite_codes_role_check;
alter table public.invite_codes add constraint invite_codes_role_check
  check (role in ('admin', 'teacher', 'student', 'parent', 'guard', 'library', 'director', 'deputy', 'educator', 'registrar', 'canteen', 'smm', 'nurse', 'psychologist', 'social_ped'));

-- новые роли работают с чувствительными данными — только со вторым фактором
create or replace function public.mfa_required_role(r text)
returns boolean language sql immutable set search_path = pg_temp as $$
  select coalesce(r, '') in ('admin', 'director', 'deputy', 'educator', 'registrar', 'nurse', 'psychologist', 'social_ped')
$$;

-- ---------- Telegram: вызов медсестры — срочный (нельзя заглушить, приходит и в тихие часы) ----------
create or replace function public.telegram_category(p_link text)
returns text language sql immutable set search_path = pg_temp as $$
  select case
    when p_link ~ '^/nurse/calls' then 'urgent'
    when p_link ~ '^/(grades|attendance|coursework|thesis|vsk)' then 'study'
    when p_link ~ '^/(homework|ai)' then 'homework'
    when p_link ~ '^/messages' then 'messages'
    when p_link ~ '^/(events|educator|communities|praise)' then 'events'
    when p_link ~ '^/(library|canteen)' then 'services'
    else 'other' end
$$;

create or replace function public.telegram_enqueue()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare cat text := public.telegram_category(coalesce(new.link, ''));
begin
  insert into telegram_outbox (user_id, title, message, link, category)
  select new.user_id, left(new.title, 200), left(new.message, 1000), new.link, cat
  from telegram_links l
  where l.user_id = new.user_id and l.enabled and (cat = 'urgent' or not (cat = any (l.muted)));
  return new;
end $$;

drop function if exists public.telegram_claim(int);
create or replace function public.telegram_claim(p_limit int default 20)
returns table (id bigint, chat_id bigint, title text, message text, link text, category text, detailed boolean, lang text)
language plpgsql volatile security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare t time := (now() at time zone 'Asia/Almaty')::time;
begin
  if coalesce(current_setting('role', true), 'none') not in ('service_role', 'none', 'postgres') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
  with c as (
    select o.id from telegram_outbox o join telegram_links l on l.user_id = o.user_id
    where o.sent_at is null and o.attempts < 5 and (o.locked_until is null or o.locked_until < now())
      and o.created_at > now() - interval '2 days'
      and l.enabled
      and (o.category = 'urgent' or not (l.quiet_from is not null and l.quiet_to is not null and (
        case when l.quiet_from <= l.quiet_to then t >= l.quiet_from and t < l.quiet_to
             else t >= l.quiet_from or t < l.quiet_to end)))
    order by (o.category = 'urgent') desc, o.id limit p_limit
    for update of o skip locked
  )
  update telegram_outbox o set locked_until = now() + interval '1 minute', attempts = o.attempts + 1
  from c, telegram_links l
  where o.id = c.id and l.user_id = o.user_id
  returning o.id, l.chat_id, o.title, o.message, o.link, o.category, l.detailed, l.lang;
end $$;
revoke execute on function public.telegram_claim(int) from public, anon, authenticated;
grant execute on function public.telegram_claim(int) to service_role;
revoke execute on function public.telegram_enqueue() from public, anon, authenticated;

-- ---------- сообщения: новые роли в личных сообщениях ----------
CREATE OR REPLACE FUNCTION public.can_message(a uuid, b uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
AS $function$
  with pa as (
    select role, group_id, child_id, coalesce(is_group_monitor, false) as is_monitor
    from profiles where id = a
  ),
  pb as (
    select role, group_id, child_id from profiles where id = b
  )
  select
    -- администратор пишет всем
    (select role from pa) = 'admin'
    -- директор и администратор, директор и преподаватели — в обе стороны
    or ((select role from pa) = 'director' and (select role from pb) in ('admin', 'teacher', 'director'))
    or ((select role from pb) = 'director' and (select role from pa) in ('admin', 'teacher', 'deputy'))
    -- завуч: с администратором, директором и преподавателями — в обе стороны
    or ((select role from pa) = 'deputy' and (select role from pb) in ('admin', 'director', 'teacher', 'deputy'))
    or ((select role from pb) = 'deputy' and (select role from pa) in ('admin', 'teacher'))
    -- воспитательная часть и регистратор: с администрацией и преподавателями — в обе стороны,
    -- со студентами и родителями — тоже (по воспитательным вопросам и вопросам приёма)
    or ((select role from pa) in ('educator', 'registrar') and (select role from pb) in ('admin', 'director', 'deputy', 'teacher', 'educator', 'registrar', 'student', 'parent'))
    or ((select role from pb) in ('educator', 'registrar') and (select role from pa) in ('admin', 'director', 'deputy', 'teacher', 'student', 'parent'))
    -- медпункт, психолог, соцпедагог: с администрацией, преподавателями, студентами и родителями — в обе стороны
    or ((select role from pa) in ('nurse', 'psychologist', 'social_ped') and (select role from pb) in ('admin', 'director', 'deputy', 'educator', 'teacher', 'student', 'parent', 'nurse', 'psychologist', 'social_ped'))
    or ((select role from pb) in ('nurse', 'psychologist', 'social_ped') and (select role from pa) in ('admin', 'director', 'deputy', 'educator', 'teacher', 'student', 'parent'))
    -- SMM: с администрацией, воспитательной частью и преподавателями — в обе стороны
    or ((select role from pa) = 'smm' and (select role from pb) in ('admin', 'director', 'deputy', 'educator', 'teacher', 'smm'))
    or ((select role from pb) = 'smm' and (select role from pa) in ('admin', 'director', 'deputy', 'educator', 'teacher'))
    -- сотрудники пишут администратору сами
    or ((select role from pb) = 'admin' and (select role from pa) in ('teacher', 'library', 'guard'))
    -- студент и родитель отвечают, только если админ написал первым
    or ((select role from pb) = 'admin' and (select role from pa) in ('student', 'parent')
        and admin_wrote_first(b, a))
    or ((select role from pa) = 'library' and (select role from pb) in ('teacher', 'student'))
    or ((select role from pb) = 'library' and (select role from pa) in ('teacher', 'student'))
    or ((select role from pa) = 'teacher' and (select role from pb) = 'teacher')
    or (
      (select role from pa) = 'teacher' and (select role from pb) = 'student'
      and exists (
        select 1 from teacher_subjects ts
        where ts.teacher_id = a and ts.group_id = (select group_id from pb)
      )
    )
    or (
      (select role from pa) = 'student' and (select role from pb) = 'teacher'
      and (
        exists (
          select 1 from teacher_subjects ts
          where ts.teacher_id = b and ts.group_id = (select group_id from pa)
        )
        or (select is_monitor from pa)
      )
    )
    or (
      (select role from pa) = 'student' and (select role from pb) = 'student'
      and a <> b
      and (select group_id from pa) = (select group_id from pb)
    )
    or (
      (select role from pa) = 'parent' and (select role from pb) = 'student'
      and (select child_id from pa) = b
    )
    or (
      (select role from pa) = 'student' and (select role from pb) = 'parent'
      and (select child_id from pb) = a
    )
    or is_allowed_parent_contact(a, b)
    or is_allowed_parent_contact(b, a)
$function$;

-- уведомление всем сотрудникам роли (если таких нет — администраторам)
create or replace function public.notify_role(p_role text, p_title text, p_msg text, p_link text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into notifications (user_id, title, message, link)
  select p.id, left(p_title, 200), left(p_msg, 1000), p_link from profiles p where p.role = p_role;
  if not found then
    insert into notifications (user_id, title, message, link)
    select p.id, left(p_title, 200), left(p_msg, 1000), p_link from profiles p where p.role = 'admin';
  end if;
end $$;
revoke execute on function public.notify_role(text, text, text, text) from public, anon, authenticated;

-- =====================================================================
-- 1. Вызов медсестры («Помощь»)
-- =====================================================================
create table if not exists public.help_calls (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references public.profiles(id) on delete cascade,
  group_id uuid references public.groups(id) on delete set null,
  room text not null check (char_length(btrim(room)) between 1 and 40),
  kind text not null check (kind in ('faint', 'injury', 'pain', 'breath', 'allergy', 'other')),
  note text check (note is null or char_length(note) <= 300),
  status text not null default 'new' check (status in ('new', 'accepted', 'arrived', 'closed', 'cancelled')),
  accepted_by uuid references public.profiles(id) on delete set null,
  accepted_at timestamptz,
  arrived_at timestamptz,
  closed_at timestamptz,
  outcome text check (outcome is null or char_length(outcome) <= 500),
  created_at timestamptz not null default now()
);
create index if not exists help_calls_status_idx on public.help_calls (status, created_at desc);
create index if not exists help_calls_creator_idx on public.help_calls (created_by, created_at desc);
alter table public.help_calls enable row level security;
-- читать: кто вызвал, медсестра, админ. Писать напрямую нельзя никому — только функции ниже
drop policy if exists help_calls_select on public.help_calls;
create policy help_calls_select on public.help_calls for select to authenticated
  using (created_by = auth.uid() or (select public.my_role()) in ('nurse', 'admin'));

create or replace function public.can_call_help()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select p.role in ('teacher', 'admin') or (p.role = 'student' and p.is_group_monitor)
                   from profiles p where p.id = auth.uid()), false)
$$;

create or replace function public.help_kind_ru(k text)
returns text language sql immutable set search_path = pg_temp as $$
  select case k when 'faint' then 'Обморок' when 'injury' then 'Травма' when 'pain' then 'Плохо / боль'
    when 'breath' then 'Трудно дышать' when 'allergy' then 'Аллергия' else 'Другое' end
$$;

create or replace function public.help_call_create(p_room text, p_kind text, p_note text default null)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare me profiles; new_id uuid; n int;
begin
  if not public.can_call_help() then
    raise exception 'Вызвать медсестру могут преподаватель или староста группы' using errcode = '42501';
  end if;
  select * into me from profiles where id = auth.uid();
  if exists (select 1 from help_calls where created_by = me.id and status in ('new', 'accepted', 'arrived')) then
    raise exception 'У вас уже есть активный вызов — медсестра его видит' using errcode = 'P0001';
  end if;
  select count(*) into n from help_calls where created_by = me.id and created_at > now() - interval '10 minutes';
  if n >= 3 then
    raise exception 'Слишком много вызовов. Если ситуация срочная — звоните 103' using errcode = 'P0001';
  end if;
  insert into help_calls (created_by, group_id, room, kind, note)
  values (me.id, case when me.role = 'student' then me.group_id end, btrim(p_room), p_kind, nullif(btrim(coalesce(p_note, '')), ''))
  returning id into new_id;
  perform public.notify_role('nurse',
    '🚑 Вызов: кабинет ' || btrim(p_room),
    public.help_kind_ru(p_kind) || coalesce(' — ' || nullif(btrim(coalesce(p_note, '')), ''), '') || ' · вызвал(а): ' || coalesce(me.full_name, 'сотрудник'),
    '/nurse/calls');
  return new_id;
end $$;

-- медсестра: принять → на месте → закрыть (с итогом)
create or replace function public.help_call_update(p_id uuid, p_status text, p_outcome text default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare c help_calls;
begin
  if (select public.my_role()) not in ('nurse', 'admin') then
    raise exception 'Нет прав' using errcode = '42501';
  end if;
  select * into c from help_calls where id = p_id for update;
  if c.id is null then raise exception 'Вызов не найден' using errcode = 'P0002'; end if;
  if not ((c.status = 'new' and p_status in ('accepted', 'closed'))
       or (c.status = 'accepted' and p_status in ('arrived', 'closed'))
       or (c.status = 'arrived' and p_status = 'closed')) then
    raise exception 'Этот шаг уже выполнен' using errcode = 'P0001';
  end if;
  update help_calls set
    status = p_status,
    accepted_by = case when p_status = 'accepted' then auth.uid() else accepted_by end,
    accepted_at = case when p_status = 'accepted' then now() else accepted_at end,
    arrived_at = case when p_status = 'arrived' then now() else arrived_at end,
    closed_at = case when p_status = 'closed' then now() else closed_at end,
    outcome = case when p_status = 'closed' then nullif(btrim(coalesce(p_outcome, '')), '') else outcome end
  where id = p_id;
  if p_status = 'accepted' then
    insert into notifications (user_id, title, message, link)
    values (c.created_by, '🚑 Медсестра идёт', 'Вызов в кабинет ' || c.room || ' принят', '/help');
  end if;
end $$;

-- кто вызвал — может отменить, пока медсестра не на месте
create or replace function public.help_call_cancel(p_id uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare c help_calls;
begin
  update help_calls set status = 'cancelled', closed_at = now()
  where id = p_id and created_by = auth.uid() and status in ('new', 'accepted')
  returning * into c;
  if c.id is null then raise exception 'Отменить уже нельзя' using errcode = 'P0001'; end if;
  perform public.notify_role('nurse', 'Вызов отменён', 'Кабинет ' || c.room, '/nurse/calls');
end $$;

-- живое обновление очереди у медсестры
do $$ begin
  alter publication supabase_realtime add table public.help_calls;
exception when duplicate_object or undefined_object then null; end $$;

-- =====================================================================
-- 2. Справки от врача: фото → проверка медсестрой → пропуски «по уважительной»
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('medical', 'medical', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf'])
on conflict (id) do nothing;

create table if not exists public.med_certificates (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  uploaded_by uuid not null references public.profiles(id) on delete cascade,
  date_from date not null,
  date_to date not null,
  storage_path text not null check (char_length(storage_path) <= 300),
  file_name text check (file_name is null or char_length(file_name) <= 200),
  note text check (note is null or char_length(note) <= 300),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  review_note text check (review_note is null or char_length(review_note) <= 300),
  excused_count int not null default 0,
  created_at timestamptz not null default now(),
  check (date_to >= date_from and date_to - date_from <= 30)
);
create index if not exists med_cert_student_idx on public.med_certificates (student_id, created_at desc);
create index if not exists med_cert_status_idx on public.med_certificates (status, created_at);
alter table public.med_certificates enable row level security;

create or replace function public.my_child()
returns uuid language sql stable security definer set search_path = public, pg_temp as $$
  select child_id from profiles where id = auth.uid() and role = 'parent'
$$;

drop policy if exists med_cert_select on public.med_certificates;
create policy med_cert_select on public.med_certificates for select to authenticated using (
  student_id = auth.uid() or student_id = (select public.my_child()) or (select public.my_role()) in ('nurse', 'admin')
);
-- загрузить: студент за себя или родитель за ребёнка; только «на проверку», файл — в папке студента
drop policy if exists med_cert_insert on public.med_certificates;
create policy med_cert_insert on public.med_certificates for insert to authenticated with check (
  uploaded_by = auth.uid() and status = 'pending' and reviewed_by is null and excused_count = 0
  and ((student_id = auth.uid() and (select public.my_role()) = 'student') or student_id = (select public.my_child()))
  and split_part(storage_path, '/', 1) = student_id::text
  and date_from >= current_date - 60 and date_to <= current_date + 30
);
-- пока не проверена — загрузивший может удалить (ошибся файлом)
drop policy if exists med_cert_delete on public.med_certificates;
create policy med_cert_delete on public.med_certificates for delete to authenticated
  using (uploaded_by = auth.uid() and status = 'pending');

drop trigger if exists med_cert_rate_limit on public.med_certificates;
create trigger med_cert_rate_limit before insert on public.med_certificates
  for each row execute function public.enforce_rate_limit('uploaded_by', '3600', '5', 'Слишком много справок за час. Подождите.');

create or replace function public.med_cert_notify()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.notify_role('nurse', 'Новая справка на проверку',
    coalesce((select full_name from profiles where id = new.student_id), 'Студент') || ' · ' ||
    to_char(new.date_from, 'DD.MM') || '–' || to_char(new.date_to, 'DD.MM'), '/nurse/certs');
  return new;
end $$;
drop trigger if exists med_cert_notify_trg on public.med_certificates;
create trigger med_cert_notify_trg after insert on public.med_certificates
  for each row execute function public.med_cert_notify();

-- проверка медсестрой: одобрила — пропуски за эти дни становятся «по уважительной»
create or replace function public.med_certificate_review(p_id uuid, p_approve boolean, p_note text default null)
returns int language plpgsql security definer set search_path = public, pg_temp as $$
declare c med_certificates; n int := 0;
begin
  if (select public.my_role()) not in ('nurse', 'admin') then
    raise exception 'Нет прав' using errcode = '42501';
  end if;
  select * into c from med_certificates where id = p_id for update;
  if c.id is null then raise exception 'Справка не найдена' using errcode = 'P0002'; end if;
  if c.status <> 'pending' then raise exception 'Справка уже проверена' using errcode = 'P0001'; end if;
  if p_approve then
    update attendance set status = 'excused'
    where student_id = c.student_id and lesson_date between c.date_from and c.date_to and status = 'absent';
    get diagnostics n = row_count;
  end if;
  update med_certificates set status = case when p_approve then 'approved' else 'rejected' end,
    reviewed_by = auth.uid(), reviewed_at = now(), review_note = nullif(btrim(coalesce(p_note, '')), ''), excused_count = n
  where id = p_id;
  perform public.notify_student_and_parents(c.student_id,
    case when p_approve then 'Справка принята' else 'Справка не принята' end,
    case when p_approve then 'Пропуски ' || to_char(c.date_from, 'DD.MM') || '–' || to_char(c.date_to, 'DD.MM') || ' — по уважительной причине'
         else coalesce(nullif(btrim(coalesce(p_note, '')), ''), 'Обратитесь в медпункт') end,
    '/health');
  return n;
end $$;

-- файлы справок: папка = id студента
drop policy if exists medical_insert on storage.objects;
create policy medical_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'medical' and (
    ((storage.foldername(name))[1] = auth.uid()::text and (select public.my_role()) = 'student')
    or (storage.foldername(name))[1] = (select public.my_child())::text)
);
drop policy if exists medical_read on storage.objects;
create policy medical_read on storage.objects for select to authenticated using (
  bucket_id = 'medical' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or (storage.foldername(name))[1] = (select public.my_child())::text
    or (select public.my_role()) in ('nurse', 'admin'))
);
drop policy if exists medical_delete on storage.objects;
create policy medical_delete on storage.objects for delete to authenticated using (
  bucket_id = 'medical' and exists (
    select 1 from public.med_certificates m where m.storage_path = name and m.uploaded_by = auth.uid() and m.status = 'pending')
);

-- =====================================================================
-- 3. Запись к психологу — конфиденциально. Видят только сам студент и психолог
--    (не родители, не кураторы, не администрация). Анонимно — психолог не видит имени.
-- =====================================================================
create table if not exists public.psych_requests (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  topic text not null check (topic in ('study', 'relations', 'family', 'stress', 'health', 'other')),
  message text check (message is null or char_length(message) <= 1000),
  preferred text check (preferred is null or char_length(preferred) <= 200),
  anonymous boolean not null default false,
  status text not null default 'new' check (status in ('new', 'scheduled', 'done', 'cancelled')),
  slot_at timestamptz,
  place text check (place is null or char_length(place) <= 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists psych_req_student_idx on public.psych_requests (student_id, created_at desc);
create index if not exists psych_req_status_idx on public.psych_requests (status, created_at desc);
alter table public.psych_requests enable row level security;
-- напрямую таблицу видит только сам студент; психолог работает через psych_inbox() (там маскируется имя)
drop policy if exists psych_req_select on public.psych_requests;
create policy psych_req_select on public.psych_requests for select to authenticated using (student_id = auth.uid());
drop policy if exists psych_req_insert on public.psych_requests;
create policy psych_req_insert on public.psych_requests for insert to authenticated with check (
  student_id = auth.uid() and (select public.my_role()) = 'student'
  and status = 'new' and slot_at is null and place is null
);
drop trigger if exists psych_req_rate_limit on public.psych_requests;
create trigger psych_req_rate_limit before insert on public.psych_requests
  for each row execute function public.enforce_rate_limit('student_id', '86400', '3', 'Не больше трёх записей в день.');

create or replace function public.psych_topic_ru(t text)
returns text language sql immutable set search_path = pg_temp as $$
  select case t when 'study' then 'Учёба' when 'relations' then 'Отношения' when 'family' then 'Семья'
    when 'stress' then 'Стресс, тревога' when 'health' then 'Самочувствие' else 'Другое' end
$$;

create or replace function public.psych_req_notify()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  -- в уведомлении нет имени и текста — только тема
  perform public.notify_role('psychologist', 'Новая запись к психологу', public.psych_topic_ru(new.topic), '/psych');
  return new;
end $$;
drop trigger if exists psych_req_notify_trg on public.psych_requests;
create trigger psych_req_notify_trg after insert on public.psych_requests
  for each row execute function public.psych_req_notify();

-- личные заметки психолога — студенту не видны
create table if not exists public.psych_notes (
  request_id uuid primary key references public.psych_requests(id) on delete cascade,
  note text not null check (char_length(note) <= 4000),
  author_id uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.psych_notes enable row level security;
drop policy if exists psych_notes_all on public.psych_notes;
create policy psych_notes_all on public.psych_notes for all to authenticated
  using ((select public.my_role()) = 'psychologist')
  with check ((select public.my_role()) = 'psychologist' and author_id = auth.uid());

create or replace function public.psych_inbox()
returns table (id uuid, created_at timestamptz, topic text, message text, preferred text, anonymous boolean,
               status text, slot_at timestamptz, place text, student_id uuid, student_name text, group_name text, note text)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if (select public.my_role()) <> 'psychologist' then
    raise exception 'Нет прав' using errcode = '42501';
  end if;
  return query
  select r.id, r.created_at, r.topic, r.message, r.preferred, r.anonymous, r.status, r.slot_at, r.place,
    case when r.anonymous then null else r.student_id end,
    case when r.anonymous then null else p.full_name end,
    case when r.anonymous then null else g.name end,
    n.note
  from psych_requests r
  join profiles p on p.id = r.student_id
  left join groups g on g.id = p.group_id
  left join psych_notes n on n.request_id = r.id
  order by (r.status in ('new', 'scheduled')) desc, coalesce(r.slot_at, r.created_at) desc
  limit 300;
end $$;

create or replace function public.psych_schedule(p_id uuid, p_slot timestamptz, p_place text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare r psych_requests;
begin
  if (select public.my_role()) <> 'psychologist' then raise exception 'Нет прав' using errcode = '42501'; end if;
  if p_slot < now() - interval '5 minutes' then raise exception 'Время встречи уже прошло' using errcode = 'P0001'; end if;
  update psych_requests set status = 'scheduled', slot_at = p_slot, place = nullif(btrim(coalesce(p_place, '')), ''), updated_at = now()
  where id = p_id and status in ('new', 'scheduled') returning * into r;
  if r.id is null then raise exception 'Запись закрыта' using errcode = 'P0001'; end if;
  -- уведомление только студенту (не родителям — конфиденциально)
  insert into notifications (user_id, title, message, link)
  values (r.student_id, 'Встреча с психологом',
    to_char(p_slot at time zone 'Asia/Almaty', 'DD.MM HH24:MI') || coalesce(' · ' || r.place, ''), '/health/psych');
end $$;

create or replace function public.psych_set_status(p_id uuid, p_status text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if (select public.my_role()) <> 'psychologist' then raise exception 'Нет прав' using errcode = '42501'; end if;
  if p_status not in ('done', 'cancelled') then raise exception 'Неверный статус' using errcode = 'P0001'; end if;
  update psych_requests set status = p_status, updated_at = now() where id = p_id and status in ('new', 'scheduled');
end $$;

create or replace function public.psych_cancel(p_id uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare r psych_requests;
begin
  update psych_requests set status = 'cancelled', updated_at = now()
  where id = p_id and student_id = auth.uid() and status in ('new', 'scheduled') returning * into r;
  if r.id is null then raise exception 'Отменить уже нельзя' using errcode = 'P0001'; end if;
  perform public.notify_role('psychologist', 'Запись отменена', public.psych_topic_ru(r.topic)
    || coalesce(' · ' || to_char(r.slot_at at time zone 'Asia/Almaty', 'DD.MM HH24:MI'), ''), '/psych');
end $$;

-- =====================================================================
-- 4. Социальный педагог: льготные категории и учёт помощи
-- =====================================================================
create table if not exists public.social_benefits (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  category text not null check (category in ('orphan', 'no_care', 'disability', 'low_income', 'large_family', 'other')),
  note text check (note is null or char_length(note) <= 500),
  doc_until date,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (student_id, category)
);
create table if not exists public.social_support (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('meals', 'material', 'dorm', 'scholarship', 'consultation', 'other')),
  note text check (note is null or char_length(note) <= 500),
  given_on date not null default current_date check (given_on <= current_date + 1),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists social_support_student_idx on public.social_support (student_id, given_on desc);
alter table public.social_benefits enable row level security;
alter table public.social_support enable row level security;

drop policy if exists social_benefits_select on public.social_benefits;
create policy social_benefits_select on public.social_benefits for select to authenticated using (
  (select public.my_role()) in ('social_ped', 'admin') or student_id = auth.uid() or student_id = (select public.my_child())
);
drop policy if exists social_benefits_insert on public.social_benefits;
create policy social_benefits_insert on public.social_benefits for insert to authenticated
  with check ((select public.my_role()) in ('social_ped', 'admin') and created_by = auth.uid());
drop policy if exists social_benefits_update on public.social_benefits;
create policy social_benefits_update on public.social_benefits for update to authenticated
  using ((select public.my_role()) in ('social_ped', 'admin')) with check ((select public.my_role()) in ('social_ped', 'admin'));
drop policy if exists social_benefits_delete on public.social_benefits;
create policy social_benefits_delete on public.social_benefits for delete to authenticated
  using ((select public.my_role()) in ('social_ped', 'admin'));

drop policy if exists social_support_select on public.social_support;
create policy social_support_select on public.social_support for select to authenticated using (
  (select public.my_role()) in ('social_ped', 'admin') or student_id = auth.uid() or student_id = (select public.my_child())
);
drop policy if exists social_support_insert on public.social_support;
create policy social_support_insert on public.social_support for insert to authenticated
  with check ((select public.my_role()) in ('social_ped', 'admin') and created_by = auth.uid());
drop policy if exists social_support_delete on public.social_support;
create policy social_support_delete on public.social_support for delete to authenticated
  using ((select public.my_role()) in ('social_ped', 'admin'));

-- в льготник можно записать только студента
create or replace function public.social_student_only()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from profiles where id = new.student_id and role = 'student') then
    raise exception 'Это не студент' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists social_benefits_student on public.social_benefits;
create trigger social_benefits_student before insert or update of student_id on public.social_benefits
  for each row execute function public.social_student_only();
drop trigger if exists social_support_student on public.social_support;
create trigger social_support_student before insert or update of student_id on public.social_support
  for each row execute function public.social_student_only();

-- =====================================================================
-- 5. Сводка для руководства — только числа, без имён
-- =====================================================================
create or replace function public.health_summary(p_days int default 30)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare since timestamptz := now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 365)));
begin
  if (select public.my_role()) not in ('director', 'admin', 'deputy', 'educator') then
    raise exception 'Нет прав' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'calls', (select jsonb_build_object(
        'total', count(*),
        'closed', count(*) filter (where status = 'closed'),
        'cancelled', count(*) filter (where status = 'cancelled'),
        'avg_accept_min', round((avg(extract(epoch from accepted_at - created_at)) filter (where accepted_at is not null) / 60)::numeric, 1),
        'avg_arrive_min', round((avg(extract(epoch from arrived_at - created_at)) filter (where arrived_at is not null) / 60)::numeric, 1),
        'by_kind', coalesce((select jsonb_object_agg(kind, n) from (select kind, count(*) n from help_calls where created_at >= since group by kind) k), '{}'::jsonb))
      from help_calls where created_at >= since),
    'certs', (select jsonb_build_object(
        'total', count(*),
        'approved', count(*) filter (where status = 'approved'),
        'rejected', count(*) filter (where status = 'rejected'),
        'pending', count(*) filter (where status = 'pending'),
        'excused', coalesce(sum(excused_count), 0))
      from med_certificates where created_at >= since),
    'psych', (select jsonb_build_object(
        'total', count(*),
        'scheduled', count(*) filter (where status = 'scheduled'),
        'done', count(*) filter (where status = 'done'))
      from psych_requests where created_at >= since),
    'social', jsonb_build_object(
        'students', (select count(distinct student_id) from social_benefits),
        'by_category', coalesce((select jsonb_object_agg(category, n) from (select category, count(*) n from social_benefits group by category) c), '{}'::jsonb),
        'support', (select count(*) from social_support where given_on >= since::date))
  );
end $$;

-- ---------- права на функции ----------
revoke execute on function public.can_call_help(), public.help_call_create(text, text, text), public.help_call_update(uuid, text, text),
  public.help_call_cancel(uuid), public.my_child(), public.med_certificate_review(uuid, boolean, text), public.psych_inbox(),
  public.psych_schedule(uuid, timestamptz, text), public.psych_set_status(uuid, text), public.psych_cancel(uuid),
  public.health_summary(int) from public, anon;
grant execute on function public.can_call_help(), public.help_call_create(text, text, text), public.help_call_update(uuid, text, text),
  public.help_call_cancel(uuid), public.my_child(), public.med_certificate_review(uuid, boolean, text), public.psych_inbox(),
  public.psych_schedule(uuid, timestamptz, text), public.psych_set_status(uuid, text), public.psych_cancel(uuid),
  public.health_summary(int) to authenticated;
revoke execute on function public.med_cert_notify(), public.psych_req_notify(), public.social_student_only() from public, anon, authenticated;

-- 2FA-шлюз на новые таблицы
select public.mfa_gate_all();

notify pgrst, 'reload schema';
