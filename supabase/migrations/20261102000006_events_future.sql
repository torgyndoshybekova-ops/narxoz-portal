-- Мероприятие нельзя назначить на прошедшее время: проверка в базе, а не только в форме
-- (iPhone в своём календаре не скрывает прошедшие даты, а запрос можно отправить и в обход формы).
-- Сервисный ключ (сид, перенос данных) не ограничивается; у прошедших мероприятий можно менять
-- остальные поля (закрепление, баллы), но не переносить их в прошлое.
create or replace function public.events_future_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if (tg_op = 'INSERT' or new.starts_at is distinct from old.starts_at)
     and new.starts_at < now() - interval '5 minutes' then
    raise exception 'Нельзя назначить мероприятие на прошедшее время' using errcode = 'P0001';
  end if;
  if new.starts_at > now() + interval '2 years' then
    raise exception 'Дата мероприятия слишком далеко в будущем' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists events_future_guard_trg on public.events;
create trigger events_future_guard_trg before insert or update of starts_at on public.events
  for each row execute function public.events_future_guard();

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
revoke execute on function public.auth_attempt_state(text, text, text) from authenticated;
revoke execute on function public.auth_attempt_log(text, text, text, boolean) from authenticated;
revoke execute on function public.notify_user(uuid, text, text, text) from authenticated;
revoke execute on function public.notify_student_and_parents(uuid, text, text, text) from authenticated;
notify pgrst, 'reload schema';
