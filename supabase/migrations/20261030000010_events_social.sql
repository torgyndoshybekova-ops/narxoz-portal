-- Мероприятия как соцсеть: фото к постам, закрепление, ответы на комментарии,
-- упоминания @имя и уведомления (новые посты сообщества, ответы, упоминания, напоминания).

-- 1. Фото и закрепление
alter table public.events add column if not exists images text[] not null default '{}';
alter table public.events add column if not exists pinned boolean not null default false;
alter table public.events add column if not exists pinned_at timestamptz;
alter table public.events drop constraint if exists events_images_max;
alter table public.events add constraint events_images_max check (cardinality(images) <= 4);

-- закреплять могут автор, админ и владелец сообщества; менять можно только эти два поля
drop policy if exists events_update_pin on public.events;
create policy events_update_pin on public.events for update to authenticated
  using (created_by = auth.uid() or public.my_role() = 'admin'
         or (community_id is not null and public.can_manage_community(community_id)))
  with check (created_by = auth.uid() or public.my_role() = 'admin'
         or (community_id is not null and public.can_manage_community(community_id)));
revoke update on public.events from authenticated;
grant update (pinned, pinned_at) on public.events to authenticated;

create or replace function public.events_set_pinned_at() returns trigger
language plpgsql as $$
begin
  new.pinned_at := case when new.pinned then coalesce(old.pinned_at, now()) else null end;
  if new.pinned and not old.pinned then new.pinned_at := now(); end if;
  return new;
end $$;
drop trigger if exists events_pinned_at on public.events;
create trigger events_pinned_at before update on public.events
  for each row execute function public.events_set_pinned_at();

-- 2. Хранилище картинок: чтение всем, загрузка и удаление только в свою папку
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('event-images', 'event-images', true, 5242880, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists event_images_read on storage.objects;
create policy event_images_read on storage.objects for select to public
  using (bucket_id = 'event-images');
drop policy if exists event_images_upload_own on storage.objects;
create policy event_images_upload_own on storage.objects for insert to authenticated
  with check (bucket_id = 'event-images' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists event_images_delete_own on storage.objects;
create policy event_images_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'event-images' and (storage.foldername(name))[1] = auth.uid()::text);

-- 3. Ответы и упоминания в комментариях (один уровень вложенности)
alter table public.event_comments add column if not exists parent_id uuid references public.event_comments(id) on delete cascade;
alter table public.event_comments add column if not exists mentions uuid[] not null default '{}';
alter table public.event_comments drop constraint if exists event_comments_mentions_max;
alter table public.event_comments add constraint event_comments_mentions_max check (cardinality(mentions) <= 5);

create or replace function public.event_comment_check_parent() returns trigger
language plpgsql security definer set search_path = public as $$
declare p record;
begin
  if new.parent_id is not null then
    select event_id, parent_id into p from event_comments where id = new.parent_id;
    if not found or p.event_id <> new.event_id or p.parent_id is not null then
      raise exception 'Ответить можно только на комментарий первого уровня к этому же мероприятию';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists event_comments_parent_check on public.event_comments;
create trigger event_comments_parent_check before insert on public.event_comments
  for each row execute function public.event_comment_check_parent();

-- 4. Уведомления
create or replace function public.notify_event_comment() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  ev record;
  who text;
  snippet text;
  lnk text := '/events#event-' || new.event_id;
  parent_author uuid;
  m uuid;
  notified uuid[] := '{}';
begin
  select title, created_by into ev from events where id = new.event_id;
  select coalesce(full_name, 'Пользователь') into who from profiles where id = new.user_id;
  snippet := left(regexp_replace(new.content, '@\[([^\]]*)\]', '@\1', 'g'), 80);

  if new.parent_id is not null then
    select user_id into parent_author from event_comments where id = new.parent_id;
    if parent_author is not null and parent_author <> new.user_id then
      insert into notifications (user_id, title, message, link)
      values (parent_author, 'Ответ на ваш комментарий', who || ': ' || snippet, lnk);
      notified := notified || parent_author;
    end if;
  end if;

  foreach m in array new.mentions loop
    if m <> new.user_id and not (m = any (notified)) and exists (select 1 from profiles where id = m) then
      insert into notifications (user_id, title, message, link)
      values (m, 'Вас упомянули', who || ' в «' || ev.title || '»: ' || snippet, lnk);
      notified := notified || m;
    end if;
  end loop;

  if ev.created_by <> new.user_id and not (ev.created_by = any (notified)) then
    insert into notifications (user_id, title, message, link)
    values (ev.created_by, 'Новый комментарий', who || ' к «' || ev.title || '»: ' || snippet, lnk);
  end if;
  return new;
end $$;
drop trigger if exists event_comments_notify on public.event_comments;
create trigger event_comments_notify after insert on public.event_comments
  for each row execute function public.notify_event_comment();

-- новый пост сообщества -> подписчикам
create or replace function public.notify_community_post() returns trigger
language plpgsql security definer set search_path = public as $$
declare cname text;
begin
  if new.community_id is null then return new; end if;
  select name into cname from communities where id = new.community_id;
  insert into notifications (user_id, title, message, link)
  select f.user_id, 'Новое в «' || cname || '»', new.title, '/events#event-' || new.id
  from community_follows f
  where f.community_id = new.community_id and f.user_id <> new.created_by;
  return new;
end $$;
drop trigger if exists events_notify_community on public.events;
create trigger events_notify_community after insert on public.events
  for each row execute function public.notify_community_post();

-- напоминание за час тем, кто нажал «Иду» (вызывается при открытии портала, без планировщика)
create or replace function public.event_reminders() returns void
language sql security definer set search_path = public as $$
  insert into notifications (user_id, title, message, link)
  select g.user_id, 'Скоро начнётся',
         e.title || ' · ' || to_char(e.starts_at at time zone 'Asia/Almaty', 'HH24:MI'),
         '/events#event-' || e.id
  from event_going g join events e on e.id = g.event_id
  where g.user_id = auth.uid()
    and e.starts_at > now() and e.starts_at <= now() + interval '1 hour'
    and not exists (
      select 1 from notifications n
      where n.user_id = g.user_id and n.title = 'Скоро начнётся' and n.link = '/events#event-' || e.id
    )
$$;
grant execute on function public.event_reminders() to authenticated;

notify pgrst, 'reload schema';
