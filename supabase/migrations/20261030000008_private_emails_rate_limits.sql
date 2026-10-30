-- 1) Почты студентов и родителей больше не читаются всеми через API.
--    Настоящий адрес лежит в profile_private (RLS), а в profiles для этих ролей хранится маска
--    вида ba***@gmail.com — её видно везде, где раньше был запасной вариант «имя или email».
-- 2) Ограничения частоты: сообщения, комментарии, мероприятия, заявки.

create or replace function public.mask_email(e text) returns text
language sql immutable as $$
  select case
    when e is null or position('@' in e) = 0 then e
    else left(split_part(e, '@', 1), 2) || '***@' || split_part(e, '@', 2)
  end
$$;

create table if not exists public.profile_private (
  id uuid primary key references public.profiles(id) on delete cascade,
  email text not null
);
alter table public.profile_private enable row level security;

-- адреса сотрудников — публичные контакты; адреса студентов и родителей видят они сами, админ и преподаватели
create or replace function public.can_see_email(target uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() = target
      or public.my_role() in ('admin', 'teacher')
      or exists (select 1 from profiles where id = target and role in ('teacher', 'admin', 'library', 'guard'))
$$;
grant execute on function public.can_see_email(uuid) to authenticated;

drop policy if exists profile_private_select on public.profile_private;
create policy profile_private_select on public.profile_private for select to authenticated
  using (public.can_see_email(id));

-- перенос существующих адресов (повторный запуск безопасен: маска уже не содержит настоящего адреса)
insert into public.profile_private (id, email)
select id, email from public.profiles
where email not like '%***@%'
on conflict (id) do nothing;

update public.profiles set email = public.mask_email(email)
where role in ('student', 'parent') and email not like '%***@%';

-- новые пользователи: настоящий адрес — в profile_private, студентам и родителям в profiles — маска
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  r text := coalesce(new.raw_user_meta_data->>'role', 'student');
begin
  insert into public.profiles (id, email, full_name, role, group_id, child_id)
  values (
    new.id,
    case when r in ('student', 'parent') then public.mask_email(new.email) else new.email end,
    new.raw_user_meta_data->>'full_name',
    r,
    nullif(new.raw_user_meta_data->>'group_id', '')::uuid,
    nullif(new.raw_user_meta_data->>'child_id', '')::uuid
  );
  insert into public.profile_private (id, email) values (new.id, new.email)
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;

-- 2) Ограничение частоты (для вызовов с ключом service_role и сида ограничений нет)
create or replace function public.enforce_rate_limit() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := (to_jsonb(new) ->> TG_ARGV[0])::uuid;
  n int;
begin
  if auth.uid() is null then return new; end if;
  execute format(
    'select count(*) from %I.%I where %I = $1 and created_at > now() - make_interval(secs => $2)',
    TG_TABLE_SCHEMA, TG_TABLE_NAME, TG_ARGV[0]
  ) into n using uid, TG_ARGV[1]::int;
  if n >= TG_ARGV[2]::int then
    raise exception '%', TG_ARGV[3] using errcode = 'P0001';
  end if;
  return new;
end $$;

create or replace function public.limit_message_length() returns trigger
language plpgsql as $$
begin
  if char_length(new.content) > 4000 then
    raise exception 'Сообщение слишком длинное (максимум 4000 символов)' using errcode = '22001';
  end if;
  return new;
end $$;

create index if not exists messages_sender_time_idx on public.messages (sender_id, created_at desc);
create index if not exists direct_messages_sender_time_idx on public.direct_messages (sender_id, created_at desc);
create index if not exists event_comments_user_time_idx on public.event_comments (user_id, created_at desc);
create index if not exists events_creator_time_idx on public.events (created_by, created_at desc);
create index if not exists admin_requests_user_time_idx on public.admin_requests (user_id, created_at desc);

drop trigger if exists messages_rate_limit on public.messages;
create trigger messages_rate_limit before insert on public.messages
  for each row execute function public.enforce_rate_limit('sender_id', '60', '40', 'Слишком много сообщений. Подождите минуту.');
drop trigger if exists messages_length on public.messages;
create trigger messages_length before insert on public.messages
  for each row execute function public.limit_message_length();

drop trigger if exists direct_messages_rate_limit on public.direct_messages;
create trigger direct_messages_rate_limit before insert on public.direct_messages
  for each row execute function public.enforce_rate_limit('sender_id', '60', '40', 'Слишком много сообщений. Подождите минуту.');
drop trigger if exists direct_messages_length on public.direct_messages;
create trigger direct_messages_length before insert on public.direct_messages
  for each row execute function public.limit_message_length();

drop trigger if exists event_comments_rate_limit on public.event_comments;
create trigger event_comments_rate_limit before insert on public.event_comments
  for each row execute function public.enforce_rate_limit('user_id', '60', '10', 'Слишком много комментариев. Подождите минуту.');

drop trigger if exists events_rate_limit on public.events;
create trigger events_rate_limit before insert on public.events
  for each row execute function public.enforce_rate_limit('created_by', '3600', '10', 'Слишком много мероприятий за час. Попробуйте позже.');

drop trigger if exists admin_requests_rate_limit on public.admin_requests;
create trigger admin_requests_rate_limit before insert on public.admin_requests
  for each row execute function public.enforce_rate_limit('user_id', '3600', '5', 'Слишком много заявок за час. Подождите.');

notify pgrst, 'reload schema';
