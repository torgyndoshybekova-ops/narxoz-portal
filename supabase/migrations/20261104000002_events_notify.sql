-- Уведомления о мероприятиях: новое общее мероприятие — всем студентам и преподавателям
-- (раньше уведомляли только подписчиков сообщества), и напоминание «Скоро начнётся» за час
-- всем записавшимся — даже если они не открывали портал (вызывает Telegram-бот).

create or replace function public.notify_new_event() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.community_id is not null then return new; end if; -- у сообщества свои подписчики (notify_community_post)
  insert into notifications (user_id, title, message, link)
  select p.id, 'Новое мероприятие',
         coalesce(nullif(new.emoji, '') || ' ', '') || new.title || ' · ' || to_char(new.starts_at at time zone 'Asia/Almaty', 'DD.MM HH24:MI'),
         '/events#event-' || new.id
  from profiles p
  where p.role in ('student', 'teacher') and p.id is distinct from new.created_by;
  return new;
end $$;
revoke execute on function public.notify_new_event() from public, anon, authenticated;
drop trigger if exists events_notify_new on public.events;
create trigger events_notify_new after insert on public.events
  for each row execute function public.notify_new_event();

-- «Скоро начнётся» за час — всем записавшимся (не из очереди); повторно не отправляется
create or replace function public.event_reminders_all() returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  if coalesce(current_setting('role', true), 'none') not in ('service_role', 'none', 'postgres') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  insert into notifications (user_id, title, message, link)
  select g.user_id, 'Скоро начнётся',
         e.title || ' · ' || to_char(e.starts_at at time zone 'Asia/Almaty', 'HH24:MI'),
         '/events#event-' || e.id
  from event_going g join events e on e.id = g.event_id
  where not g.waitlist
    and e.starts_at > now() and e.starts_at <= now() + interval '1 hour'
    and not exists (
      select 1 from notifications n
      where n.user_id = g.user_id and n.title = 'Скоро начнётся' and n.link = '/events#event-' || e.id
    );
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.event_reminders_all() from public, anon, authenticated;
grant execute on function public.event_reminders_all() to service_role;

notify pgrst, 'reload schema';
