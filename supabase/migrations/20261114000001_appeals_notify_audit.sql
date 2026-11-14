-- Обращения по оценкам, умные уведомления, Web Push и расширенный журнал.
--  1) grade_appeals — вопрос или апелляция по конкретной оценке журнала или проверенному ДЗ.
--     Пишет студент (или родитель за ребёнка), отвечает преподаватель, поставивший оценку; видят ещё
--     куратор, завуч и админ. Все переписки по оценкам — в одном месте, а не в общих чатах.
--  2) Изменение, отмена или новая пара на сегодня/завтра — уведомление студентам группы и преподавателю.
--  3) deadline_reminders_all() — напоминания о сроках: ДЗ (за сутки), этап курсовой и возврат книги (завтра).
--     Вызывает воркер уведомлений (scripts/telegram-bot.mjs) раз в минуту; повторов нет.
--     Все уведомления идут через notifications → в портал, в Telegram и в Web Push.
--  4) Web Push: подписки браузеров и очередь отправки (отправляет тот же воркер, ключи VAPID — в .env).
--  5) Журнал: экспорт оценок, просмотр медсправок, рассылки объявлений и экстренные оповещения.
set lock_timeout = '5s';

-- =====================================================================
-- 1) Обращения по оценкам
-- =====================================================================
create table if not exists public.grade_appeals (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null default auth.uid() references public.profiles(id) on delete cascade, -- триггер всё равно берёт из оценки
  author_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  grade_id uuid references public.grades(id) on delete set null,
  submission_id uuid references public.homework_submissions(id) on delete set null,
  teacher_id uuid references public.profiles(id) on delete set null,
  subject_id uuid references public.subjects(id) on delete set null,
  grade_value numeric,
  grade_date date,
  title text,
  kind text not null default 'question' check (kind in ('question', 'appeal')),
  message text not null check (char_length(btrim(message)) between 5 and 2000),
  status text not null default 'open' check (status in ('open', 'answered', 'closed')),
  reply text check (reply is null or char_length(reply) <= 2000),
  replied_by uuid references public.profiles(id) on delete set null,
  replied_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists grade_appeals_teacher_idx on public.grade_appeals (teacher_id, status, created_at desc);
create index if not exists grade_appeals_student_idx on public.grade_appeals (student_id, created_at desc);
-- одно открытое обращение на одну оценку / одну работу
create unique index if not exists grade_appeals_open_grade on public.grade_appeals (grade_id) where status <> 'closed' and grade_id is not null;
create unique index if not exists grade_appeals_open_sub on public.grade_appeals (submission_id) where status <> 'closed' and submission_id is not null;
alter table public.grade_appeals enable row level security;

-- видит: сам студент, его родители, преподаватель, куратор группы, завуч и админ
create or replace function public.appeal_row_visible(p_student uuid, p_teacher uuid, p_author uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(public.mfa_ok() and (
    p_student = auth.uid() or p_author = auth.uid() or p_teacher = auth.uid()
    or public.my_role() in ('admin', 'deputy')
    or exists (select 1 from profiles pa where pa.id = auth.uid() and pa.role = 'parent' and pa.child_id = p_student)
    or public.is_curator_of(p_student)
  ), false)
$$;

drop policy if exists grade_appeals_select on public.grade_appeals;
create policy grade_appeals_select on public.grade_appeals for select to authenticated
  using (public.appeal_row_visible(student_id, teacher_id, author_id));
drop policy if exists grade_appeals_insert on public.grade_appeals;
create policy grade_appeals_insert on public.grade_appeals for insert to authenticated
  with check (author_id = auth.uid() and public.my_role() in ('student', 'parent'));
drop policy if exists grade_appeals_update on public.grade_appeals;
create policy grade_appeals_update on public.grade_appeals for update to authenticated
  using (public.appeal_row_visible(student_id, teacher_id, author_id))
  with check (public.appeal_row_visible(student_id, teacher_id, author_id));
drop policy if exists mfa_gate on public.grade_appeals;
create policy mfa_gate on public.grade_appeals as restrictive for all to authenticated
  using ((select public.mfa_ok())) with check ((select public.mfa_ok()));

create or replace function public.grade_appeals_guard()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  me uuid := auth.uid();
  r text := public.my_role();
  g record;
  s record;
  is_responder boolean;
begin
  if me is null then return new; end if; -- служебные операции

  if tg_op = 'INSERT' then
    if (new.grade_id is null) = (new.submission_id is null) then
      raise exception 'Укажите одну оценку или одну работу' using errcode = 'P0001';
    end if;
    if new.grade_id is not null then
      select gr.student_id, gr.teacher_id, gr.subject_id, gr.value, gr.lesson_date into g from grades gr where gr.id = new.grade_id;
      if not found then raise exception 'Оценка не найдена' using errcode = 'P0001'; end if;
      new.student_id := g.student_id; new.teacher_id := g.teacher_id; new.subject_id := g.subject_id;
      new.grade_value := g.value; new.grade_date := g.lesson_date; new.title := null;
    else
      select hs.student_id, hs.grade, hs.status, h.teacher_id, h.subject_id, h.title, coalesce(hs.graded_at, hs.submitted_at) as at
        into s from homework_submissions hs join homework h on h.id = hs.homework_id where hs.id = new.submission_id;
      if not found then raise exception 'Работа не найдена' using errcode = 'P0001'; end if;
      if s.status <> 'graded' then raise exception 'Работа ещё не проверена' using errcode = 'P0001'; end if;
      new.student_id := s.student_id; new.teacher_id := s.teacher_id; new.subject_id := s.subject_id;
      new.grade_value := s.grade; new.grade_date := (s.at at time zone 'Asia/Almaty')::date; new.title := left(s.title, 200);
    end if;
    -- спрашивать можно только о своей оценке (родитель — о ребёнка)
    if not (new.student_id = me
            or (r = 'parent' and exists (select 1 from profiles p where p.id = me and p.child_id = new.student_id))) then
      raise exception 'Можно спросить только о своей оценке' using errcode = '42501';
    end if;
    new.author_id := me;
    new.status := 'open'; new.reply := null; new.replied_by := null; new.replied_at := null;
    new.message := btrim(new.message);
    return new;
  end if;

  -- UPDATE: суть обращения и снимок оценки неизменны
  if new.student_id <> old.student_id or new.author_id <> old.author_id
     or new.grade_id is distinct from old.grade_id or new.submission_id is distinct from old.submission_id
     or new.teacher_id is distinct from old.teacher_id or new.subject_id is distinct from old.subject_id
     or new.grade_value is distinct from old.grade_value or new.grade_date is distinct from old.grade_date
     or new.title is distinct from old.title or new.kind <> old.kind or new.message <> old.message
     or new.created_at <> old.created_at then
    raise exception 'Обращение изменить нельзя — можно ответить или закрыть' using errcode = 'P0001';
  end if;

  is_responder := old.teacher_id = me or r in ('admin', 'deputy');
  if is_responder then
    if new.reply is distinct from old.reply then
      if coalesce(btrim(new.reply), '') = '' then raise exception 'Напишите ответ' using errcode = 'P0001'; end if;
      new.reply := btrim(new.reply); new.replied_by := me; new.replied_at := now();
      if new.status = 'open' then new.status := 'answered'; end if;
    else
      new.replied_by := old.replied_by; new.replied_at := old.replied_at;
    end if;
  else
    -- студент/родитель может только закрыть своё обращение
    if not (old.student_id = me or old.author_id = me) then
      raise exception 'Отвечает преподаватель, поставивший оценку' using errcode = '42501';
    end if;
    if new.reply is distinct from old.reply or new.replied_by is distinct from old.replied_by or new.replied_at is distinct from old.replied_at
       or new.status <> 'closed' then
      raise exception 'Можно только закрыть обращение' using errcode = 'P0001';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists grade_appeals_guard on public.grade_appeals;
create trigger grade_appeals_guard before insert or update on public.grade_appeals
  for each row execute function public.grade_appeals_guard();

drop trigger if exists grade_appeals_rate on public.grade_appeals;
create trigger grade_appeals_rate before insert on public.grade_appeals
  for each row execute function public.enforce_rate_limit('author_id', '86400', '10', 'Слишком много обращений за сутки. Попробуйте завтра.');

create or replace function public.grade_appeals_notify()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare subj text; who text; what text;
begin
  select name into subj from subjects where id = new.subject_id;
  what := coalesce(subj, 'Предмет') || ' · ' || coalesce(new.title, to_char(new.grade_date, 'DD.MM')) || ' · ' || coalesce(new.grade_value::int::text, '—');
  if tg_op = 'INSERT' then
    if new.teacher_id is not null then
      select full_name into who from profiles where id = new.student_id;
      insert into notifications (user_id, title, message, link)
      values (new.teacher_id, case when new.kind = 'appeal' then 'Апелляция по оценке' else 'Вопрос по оценке' end,
              coalesce(who, 'Студент') || ': ' || what, '/grades/appeals?id=' || new.id);
    end if;
  elsif new.replied_at is distinct from old.replied_at and new.reply is not null then
    perform public.notify_student_and_parents(new.student_id, 'Ответ по оценке', what, '/grades/appeals?id=' || new.id);
  end if;
  return new;
end $$;
drop trigger if exists grade_appeals_notify on public.grade_appeals;
create trigger grade_appeals_notify after insert or update of reply on public.grade_appeals
  for each row execute function public.grade_appeals_notify();

-- =====================================================================
-- 2) Изменение / отмена / новая пара на сегодня или завтра
-- =====================================================================
create or replace function public.lessons_change_notify()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  today date := (now() at time zone 'Asia/Almaty')::date;
  dow_today int := extract(isodow from today)::int;
  dow_tomorrow int := extract(isodow from today + 1)::int;
  old_when text; new_when text;
  ts record;
  ttl text; msg text;
  days text[] := array['пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
begin
  -- касается ли изменение сегодня или завтра (воскресенья в расписании нет)
  if tg_op <> 'INSERT' then
    old_when := case old.day_of_week when dow_today then 'Сегодня' when dow_tomorrow then 'Завтра' end;
  end if;
  if tg_op <> 'DELETE' then
    new_when := case new.day_of_week when dow_today then 'Сегодня' when dow_tomorrow then 'Завтра' end;
  end if;
  if old_when is null and new_when is null then return null; end if;

  select t.group_id, t.teacher_id, s.name into ts
  from teacher_subjects t join subjects s on s.id = t.subject_id
  where t.id = case when tg_op = 'DELETE' then old.teacher_subject_id else new.teacher_subject_id end;
  if not found then return null; end if;

  if tg_op = 'DELETE' then
    ttl := 'Пара отменена';
    msg := old_when || ': ' || ts.name || ' · ' || to_char(old.start_time, 'HH24:MI');
  elsif tg_op = 'INSERT' then
    ttl := 'Новая пара в расписании';
    msg := new_when || ': ' || ts.name || ' · ' || to_char(new.start_time, 'HH24:MI') || coalesce(' · ауд. ' || new.room, '');
  elsif old.day_of_week <> new.day_of_week then
    -- перенос на другой день: для старого дня это отмена, для нового — новая пара
    if old_when is not null then
      ttl := 'Пара перенесена';
      msg := old_when || ': ' || ts.name || ' · ' || to_char(old.start_time, 'HH24:MI') || ' — перенесена на ' || days[new.day_of_week]
          || ', ' || to_char(new.start_time, 'HH24:MI');
    else
      ttl := 'Новая пара в расписании';
      msg := new_when || ': ' || ts.name || ' · ' || to_char(new.start_time, 'HH24:MI') || coalesce(' · ауд. ' || new.room, '');
    end if;
  else
    if old.start_time = new.start_time and old.end_time = new.end_time and old.room is not distinct from new.room
       and old.teacher_subject_id = new.teacher_subject_id then
      return null; -- ничего важного для студентов не поменялось
    end if;
    ttl := 'Изменение в расписании';
    msg := new_when || ': ' || ts.name || ' · ' || to_char(old.start_time, 'HH24:MI')
        || case when old.start_time <> new.start_time or old.end_time <> new.end_time
                then ' → ' || to_char(new.start_time, 'HH24:MI') || '–' || to_char(new.end_time, 'HH24:MI') else '' end
        || case when old.room is distinct from new.room then ' · ауд. ' || coalesce(new.room, '—') else '' end;
  end if;

  insert into notifications (user_id, title, message, link)
  select p.id, ttl, msg, '/schedule'
  from profiles p
  where (p.role = 'student' and p.group_id = ts.group_id)
     or p.id = ts.teacher_id
     or (p.role = 'parent' and exists (select 1 from profiles c where c.id = p.child_id and c.group_id = ts.group_id));
  return null;
end $$;
drop trigger if exists lessons_change_notify on public.lessons;
create trigger lessons_change_notify after insert or update or delete on public.lessons
  for each row execute function public.lessons_change_notify();

-- =====================================================================
-- 3) Напоминания о сроках (вызывает воркер раз в минуту, повторов нет)
-- =====================================================================
create or replace function public.deadline_reminders_all()
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare
  n int := 0; k int;
  today date := (now() at time zone 'Asia/Almaty')::date;
  hm time := (now() at time zone 'Asia/Almaty')::time;
begin
  if coalesce(current_setting('role', true), 'none') not in ('service_role', 'none', 'postgres') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  -- ночью не будим: напоминания с 09:00 до 21:00
  if hm < time '09:00' or hm >= time '21:00' then return 0; end if;

  -- ДЗ: срок в ближайшие 24 часа, работа не сдана
  insert into notifications (user_id, title, message, link)
  select p.id, 'Скоро срок сдачи',
         s.name || ' · ' || h.title || ' · до ' || to_char(h.due_at at time zone 'Asia/Almaty', 'DD.MM HH24:MI'),
         '/homework/' || h.id
  from homework h
  join subjects s on s.id = h.subject_id
  join profiles p on p.role = 'student' and p.group_id = h.group_id
  where h.due_at > now() and h.due_at <= now() + interval '24 hours'
    and not exists (select 1 from homework_submissions hs where hs.homework_id = h.id and hs.student_id = p.id)
    and not exists (select 1 from notifications x where x.user_id = p.id and x.title = 'Скоро срок сдачи' and x.link = '/homework/' || h.id);
  get diagnostics k = row_count; n := n + k;

  -- курсовая: этап со сроком на завтра (или сегодня), не выполнен
  insert into notifications (user_id, title, message, link)
  select w.student_id, 'Срок этапа курсовой',
         st.title || ' · ' || w.title || ' · до ' || to_char(st.due_date, 'DD.MM'),
         '/coursework?stage=' || st.id
  from course_work_stages st join course_works w on w.id = st.work_id
  where not st.done and st.due_date between today and today + 1
    and w.status in ('approved', 'submitted')
    and not exists (select 1 from notifications x where x.user_id = w.student_id and x.title = 'Срок этапа курсовой' and x.link = '/coursework?stage=' || st.id);
  get diagnostics k = row_count; n := n + k;

  -- библиотека: книгу вернуть завтра (или сегодня)
  insert into notifications (user_id, title, message, link)
  select l.student_id, 'Пора вернуть книгу',
         '«' || b.title || '» · до ' || to_char(l.due_date, 'DD.MM'),
         '/library?loan=' || l.id
  from book_loans l join books b on b.id = l.book_id
  where l.status = 'issued' and l.due_date between today and today + 1
    and not exists (select 1 from notifications x where x.user_id = l.student_id and x.title = 'Пора вернуть книгу' and x.link = '/library?loan=' || l.id);
  get diagnostics k = row_count; n := n + k;
  return n;
end $$;
revoke execute on function public.deadline_reminders_all() from public, anon, authenticated;

-- в Telegram напоминания о сроках приходят, только если в боте включено «Напоминания» (как и раньше)
create or replace function public.telegram_enqueue()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  cat text := public.telegram_category(coalesce(new.link, ''));
  reminder boolean := new.title in ('Скоро срок сдачи', 'Срок этапа курсовой', 'Пора вернуть книгу');
begin
  insert into telegram_outbox (user_id, title, message, link, category)
  select new.user_id, left(new.title, 200), left(new.message, 1000), new.link, cat
  from telegram_links l
  where l.user_id = new.user_id and l.enabled and (cat = 'urgent' or not (cat = any (l.muted)))
    and (not reminder or l.reminders);
  return new;
end $$;

-- =====================================================================
-- 4) Web Push: подписки и очередь
-- =====================================================================
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  p256dh text not null check (char_length(p256dh) <= 200),
  auth text not null check (char_length(auth) <= 100),
  user_agent text check (user_agent is null or char_length(user_agent) <= 300),
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
drop policy if exists push_subscriptions_own on public.push_subscriptions;
create policy push_subscriptions_own on public.push_subscriptions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists mfa_gate on public.push_subscriptions;
create policy mfa_gate on public.push_subscriptions as restrictive for all to authenticated
  using ((select public.mfa_ok())) with check ((select public.mfa_ok()));
drop trigger if exists push_subscriptions_rate on public.push_subscriptions;
create trigger push_subscriptions_rate before insert on public.push_subscriptions
  for each row execute function public.enforce_rate_limit('user_id', '3600', '10', 'Слишком много подписок за час. Попробуйте позже.');

create table if not exists public.push_outbox (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  message text,
  link text,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  tries int not null default 0
);
create index if not exists push_outbox_pending_idx on public.push_outbox (created_at) where sent_at is null;
alter table public.push_outbox enable row level security;
revoke all on public.push_outbox from anon, authenticated;

create or replace function public.push_enqueue()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if exists (select 1 from push_subscriptions s where s.user_id = new.user_id) then
    insert into push_outbox (user_id, title, message, link)
    values (new.user_id, left(new.title, 200), left(new.message, 500), new.link);
  end if;
  return new;
end $$;
drop trigger if exists notifications_to_push on public.notifications;
create trigger notifications_to_push after insert on public.notifications
  for each row execute function public.push_enqueue();

-- воркер забирает пачку: уведомление + все подписки пользователя
create or replace function public.push_claim(p_limit int default 50)
returns table (id bigint, title text, message text, link text, endpoint text, p256dh text, auth text)
language plpgsql volatile security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  if coalesce(current_setting('role', true), 'none') not in ('service_role', 'none', 'postgres') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  -- старое не досылаем: уведомлению больше суток или три неудачи
  delete from push_outbox o where o.sent_at is not null and o.sent_at < now() - interval '7 days';
  update push_outbox o set sent_at = now() where o.sent_at is null and (o.created_at < now() - interval '1 day' or o.tries >= 3);
  return query
  with c as (
    update push_outbox o set tries = o.tries + 1, sent_at = now()
    where o.id in (select x.id from push_outbox x where x.sent_at is null order by x.created_at limit p_limit for update skip locked)
    returning o.id, o.user_id, o.title, o.message, o.link
  )
  select c.id, c.title, c.message, c.link, s.endpoint, s.p256dh, s.auth
  from c join push_subscriptions s on s.user_id = c.user_id;
end $$;
revoke execute on function public.push_claim(int) from public, anon, authenticated;

-- =====================================================================
-- 5) Журнал: экспорт, просмотр медсправок, рассылки
-- =====================================================================
alter table public.audit_log drop constraint if exists audit_log_action_check;
alter table public.audit_log add constraint audit_log_action_check
  check (action in ('INSERT', 'UPDATE', 'DELETE', 'EXPORT', 'VIEW'));

-- событие пишет сам портал (сервер) от имени вошедшего; разрешены только известные события и только своим ролям
create or replace function public.audit_event(p_action text, p_table text, p_row uuid default null, p_details jsonb default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare r text := public.my_role();
begin
  if auth.uid() is null or not public.mfa_ok() then return; end if;
  if not (
       (p_action = 'EXPORT' and p_table = 'grades' and r in ('teacher', 'admin', 'deputy', 'director', 'registrar'))
    or (p_action = 'VIEW' and p_table = 'med_certificates' and r in ('nurse', 'admin', 'deputy', 'director', 'teacher', 'parent', 'educator'))
  ) then
    raise exception 'Неизвестное событие журнала' using errcode = '42501';
  end if;
  insert into audit_log (actor_id, actor_role, table_name, action, row_id, details)
  values (auth.uid(), r, p_table, p_action, p_row,
          case when length(coalesce(p_details, '{}'::jsonb)::text) > 4000 then jsonb_build_object('truncated', true) else coalesce(p_details, '{}'::jsonb) end);
end $$;
revoke execute on function public.audit_event(text, text, uuid, jsonb) from public, anon;
grant execute on function public.audit_event(text, text, uuid, jsonb) to authenticated;

-- рассылки: объявления и экстренные оповещения — тем же триггером, что и остальной журнал
do $$
declare t text;
begin
  foreach t in array array['announcements', 'emergency_alerts'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists audit_%1$s on public.%1$I', t);
      execute format('create trigger audit_%1$s after insert or update or delete on public.%1$I for each row execute function public.audit_row()', t);
    end if;
  end loop;
end $$;
