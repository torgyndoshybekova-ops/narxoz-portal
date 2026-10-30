-- Админу первыми могут писать преподаватели, библиотека, охрана.
-- Студенты и родители могут только ответить, если админ написал им первым,
-- а первое обращение отправляют заявкой (admin_requests) со страницы «Контакты».

create or replace function public.admin_wrote_first(admin_id uuid, user_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from direct_messages
    where sender_id = admin_id and recipient_id = user_id
  )
$$;
grant execute on function public.admin_wrote_first(uuid, uuid) to authenticated;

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

-- Заявки студентов и родителей администрации
create table if not exists public.admin_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  subject text not null check (char_length(subject) between 3 and 120),
  body text not null check (char_length(body) between 5 and 2000),
  status text not null default 'new' check (status in ('new', 'answered')),
  created_at timestamptz not null default now(),
  answered_at timestamptz
);
create index if not exists admin_requests_status_idx on public.admin_requests (status, created_at desc);
alter table public.admin_requests enable row level security;

drop policy if exists admin_requests_insert_own on public.admin_requests;
create policy admin_requests_insert_own on public.admin_requests for insert
  with check (user_id = auth.uid() and my_role() in ('student', 'parent'));

drop policy if exists admin_requests_select on public.admin_requests;
create policy admin_requests_select on public.admin_requests for select
  using (user_id = auth.uid() or my_role() = 'admin');

drop policy if exists admin_requests_update_admin on public.admin_requests;
create policy admin_requests_update_admin on public.admin_requests for update
  using (my_role() = 'admin') with check (my_role() = 'admin');

-- Когда админ пишет человеку, его открытые заявки считаются отвеченными
create or replace function public.mark_requests_answered() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from profiles where id = new.sender_id and role = 'admin') then
    update admin_requests set status = 'answered', answered_at = now()
    where user_id = new.recipient_id and status = 'new';
  end if;
  return new;
end $$;

drop trigger if exists direct_messages_mark_requests on public.direct_messages;
create trigger direct_messages_mark_requests after insert on public.direct_messages
  for each row execute function public.mark_requests_answered();

notify pgrst, 'reload schema';
