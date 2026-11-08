-- Роль SMM и анонсы в «Мероприятиях».
-- Анонс предлагают преподаватели, воспитательная часть, администрация и редакторы сообществ.
-- SMM (или администратор) смотрит, правит текст, одобряет и отправляет — либо возвращает с причиной.
-- После отправки анонс виден выбранной аудитории, приходит уведомлением и в Telegram.

-- ---------- роль ----------
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('admin', 'teacher', 'student', 'parent', 'guard', 'library', 'director', 'deputy', 'educator', 'registrar', 'canteen', 'smm'));
alter table public.invite_codes drop constraint if exists invite_codes_role_check;
alter table public.invite_codes add constraint invite_codes_role_check
  check (role in ('admin', 'teacher', 'student', 'parent', 'guard', 'library', 'director', 'deputy', 'educator', 'registrar', 'canteen', 'smm'));

-- ---------- анонсы ----------
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 3 and 120),
  body text not null check (char_length(body) between 1 and 2000),
  emoji text not null default '📣' check (char_length(emoji) <= 16),
  audience text not null default 'all' check (audience in ('all', 'students', 'parents', 'teachers', 'staff')),
  status text not null default 'pending' check (status in ('pending', 'published', 'rejected')),
  review_note text check (review_note is null or char_length(review_note) <= 500),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists announcements_status_idx on public.announcements (status, published_at desc);
create index if not exists announcements_author_idx on public.announcements (author_id, created_at desc);

-- кто может предлагать анонсы
create or replace function public.can_propose_announcement()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(public.my_role() in ('admin', 'teacher', 'educator', 'director', 'deputy', 'smm'), false)
      or exists (select 1 from public.community_editors e where e.user_id = auth.uid())
$$;
revoke execute on function public.can_propose_announcement() from public, anon;
grant execute on function public.can_propose_announcement() to authenticated;

create or replace function public.is_smm()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(public.my_role() in ('smm', 'admin'), false)
$$;
revoke execute on function public.is_smm() from public, anon;
grant execute on function public.is_smm() to authenticated;

-- попадает ли текущий пользователь в аудиторию анонса
create or replace function public.announcement_for_role(p_audience text, p_role text)
returns boolean language sql immutable set search_path = pg_temp as $$
  select case p_audience
    when 'all' then true
    when 'students' then p_role = 'student'
    when 'parents' then p_role = 'parent'
    when 'teachers' then p_role = 'teacher'
    when 'staff' then p_role not in ('student', 'parent')
    else false end
$$;

alter table public.announcements enable row level security;

drop policy if exists announcements_select on public.announcements;
create policy announcements_select on public.announcements for select to authenticated using (
  author_id = auth.uid()
  or (select public.is_smm())
  or (status = 'published' and public.announcement_for_role(audience, (select public.my_role())))
);
-- предложить: только от своего имени и только «на проверку»
drop policy if exists announcements_insert on public.announcements;
create policy announcements_insert on public.announcements for insert to authenticated with check (
  author_id = auth.uid() and status = 'pending' and reviewed_by is null and published_at is null
  and (select public.can_propose_announcement())
);
-- автор правит своё, пока анонс на проверке или возвращён (после правки снова уходит на проверку)
drop policy if exists announcements_update_author on public.announcements;
create policy announcements_update_author on public.announcements for update to authenticated
  using (author_id = auth.uid() and status in ('pending', 'rejected'))
  with check (author_id = auth.uid() and status = 'pending' and published_at is null);
drop policy if exists announcements_delete on public.announcements;
create policy announcements_delete on public.announcements for delete to authenticated using (
  (author_id = auth.uid() and status <> 'published') or (select public.is_smm())
);

-- поля проверки меняет только функция announcement_review (флаг app.ann_review)
create or replace function public.announcements_guard()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  new.updated_at := now();
  if auth.uid() is null or current_setting('app.ann_review', true) = 'on' then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    new.author_id := old.author_id;
    new.created_at := old.created_at;
    -- автор отредактировал возвращённый анонс — он снова на проверке, прежняя пометка снимается
    new.status := 'pending';
    new.review_note := null;
    new.reviewed_by := null;
    new.reviewed_at := null;
    new.published_at := null;
  end if;
  return new;
end $$;
drop trigger if exists announcements_guard_trg on public.announcements;
create trigger announcements_guard_trg before insert or update on public.announcements
  for each row execute function public.announcements_guard();

drop trigger if exists announcements_rate_limit on public.announcements;
create trigger announcements_rate_limit before insert on public.announcements
  for each row execute function public.enforce_rate_limit('author_id', '3600', '10', 'Слишком много анонсов за час. Подождите немного.');

-- новый анонс на проверке — уведомление всем SMM
create or replace function public.announcements_notify_smm()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.status = 'pending' and (tg_op = 'INSERT' or old.status is distinct from 'pending') then
    insert into public.notifications (user_id, title, message, link)
    select p.id, 'Анонс на проверку', left(new.title, 200), '/events?tab=news#ann-' || new.id
    from public.profiles p where p.role = 'smm' and p.id <> new.author_id;
  end if;
  return new;
end $$;
drop trigger if exists announcements_notify_smm_trg on public.announcements;
create trigger announcements_notify_smm_trg after insert or update of status on public.announcements
  for each row execute function public.announcements_notify_smm();

-- проверка SMM: publish — отправить (с правками текста), reject — вернуть автору с причиной
create or replace function public.announcement_review(
  p_id uuid, p_action text, p_title text default null, p_body text default null,
  p_audience text default null, p_emoji text default null, p_note text default null)
returns int language plpgsql security definer set search_path = public, pg_temp as $$
declare a public.announcements; n int := 0;
begin
  if not public.is_smm() then
    raise exception 'Проверять анонсы может только SMM' using errcode = '42501';
  end if;
  if p_action not in ('publish', 'reject') then
    raise exception 'Неизвестное действие' using errcode = '22023';
  end if;
  select * into a from public.announcements where id = p_id for update;
  if a.id is null then raise exception 'Анонс не найден' using errcode = 'P0002'; end if;
  if a.status = 'published' then raise exception 'Анонс уже отправлен' using errcode = 'P0001'; end if;
  if p_action = 'reject' and coalesce(trim(p_note), '') = '' then
    raise exception 'Напишите автору, что исправить' using errcode = 'P0001';
  end if;

  perform set_config('app.ann_review', 'on', true);
  update public.announcements set
    title = coalesce(nullif(trim(p_title), ''), title),
    body = coalesce(nullif(trim(p_body), ''), body),
    audience = coalesce(nullif(p_audience, ''), audience),
    emoji = coalesce(nullif(p_emoji, ''), emoji),
    status = case when p_action = 'publish' then 'published' else 'rejected' end,
    review_note = case when p_action = 'reject' then left(trim(p_note), 500) else null end,
    reviewed_by = auth.uid(), reviewed_at = now(),
    published_at = case when p_action = 'publish' then now() else null end
  where id = p_id
  returning * into a;
  perform set_config('app.ann_review', 'off', true);

  if p_action = 'publish' then
    -- рассылка: уведомление в портале (+ Telegram через notifications_to_telegram)
    insert into public.notifications (user_id, title, message, link)
    select p.id, left(a.emoji || ' ' || a.title, 200), left(a.body, 300), '/events?tab=news#ann-' || a.id
    from public.profiles p
    where public.announcement_for_role(a.audience, p.role) and p.id <> auth.uid();
    get diagnostics n = row_count;
    if a.author_id <> auth.uid() then
      insert into public.notifications (user_id, title, message, link)
      values (a.author_id, 'Ваш анонс отправлен', left(a.title, 200), '/events?tab=news#ann-' || a.id);
    end if;
  else
    insert into public.notifications (user_id, title, message, link)
    values (a.author_id, 'Анонс вернули на доработку', left(a.title || ': ' || a.review_note, 300), '/events?tab=news#ann-' || a.id);
  end if;
  return n;
end $$;
revoke execute on function public.announcement_review(uuid, text, text, text, text, text, text) from public, anon;
grant execute on function public.announcement_review(uuid, text, text, text, text, text, text) to authenticated;

-- SMM переписывается с администрацией, воспитательной частью и преподавателями (по анонсам)
create or replace function public.can_message(a uuid, b uuid) returns boolean
language sql stable as $$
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
$$;

-- двухфакторный «шлагбаум» и для новой таблицы
select public.mfa_gate_all();

notify pgrst, 'reload schema';
