-- Мероприятие нельзя создать на прошедшую дату (проверка на уровне базы; старые строки не проверяются).
alter table public.events drop constraint if exists events_start_not_past;
alter table public.events add constraint events_start_not_past
  check (starts_at >= created_at - interval '5 minutes') not valid;
