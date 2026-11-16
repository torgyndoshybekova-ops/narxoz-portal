-- Даты в прошлом и в будущем: дозакрываем то, что не попало в 20261102000016_no_past_dates.
--  1) «Не раньше сегодня» (плановые даты и сроки) — общий триггер guard_not_past:
--     пересдача (время), «документ действует до» у соцпедагога, начало/конец практики,
--     занятия по плану практики, «починим к» у IT-объявлений.
--  2) Дата защиты диплома: в прошлом — только вместе с оценкой (записывают уже прошедшую защиту).
--  3) «Не позже сегодня» (то, что уже было) — новый триггер guard_not_future:
--     проведённый кураторский час, запись в карточке сопровождения, оказанная соцпомощь.
-- Старые значения не трогаем: триггер срабатывает, только если дату меняют.
-- Служебные загрузки (auth.uid() пуст — демо-данные) не ограничиваем.
set lock_timeout = '5s';

-- ===== 1) не в прошлом =====
drop trigger if exists retakes_scheduled_not_past on public.retakes;
create trigger retakes_scheduled_not_past before insert or update of scheduled_at on public.retakes
  for each row execute function public.guard_not_past('scheduled_at', 'ts');

drop trigger if exists social_benefits_until_not_past on public.social_benefits;
create trigger social_benefits_until_not_past before insert or update of doc_until on public.social_benefits
  for each row execute function public.guard_not_past('doc_until', 'date');

drop trigger if exists practices_starts_not_past on public.practices;
create trigger practices_starts_not_past before insert or update of starts_on on public.practices
  for each row execute function public.guard_not_past('starts_on', 'date');

drop trigger if exists practices_ends_not_past on public.practices;
create trigger practices_ends_not_past before insert or update of ends_on on public.practices
  for each row execute function public.guard_not_past('ends_on', 'date');

drop trigger if exists practice_sessions_not_past on public.practice_sessions;
create trigger practice_sessions_not_past before insert or update of on_date on public.practice_sessions
  for each row execute function public.guard_not_past('on_date', 'date');

drop trigger if exists tech_notices_until_not_past on public.tech_notices;
create trigger tech_notices_until_not_past before insert or update of until_at on public.tech_notices
  for each row execute function public.guard_not_past('until_at', 'ts');

-- ===== 2) защита диплома =====
create or replace function public.theses_defense_date_guard()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or new.defense_date is null then return new; end if;
  if tg_op = 'UPDATE' and new.defense_date is not distinct from old.defense_date
     and new.defense_grade is not distinct from old.defense_grade then
    return new;
  end if;
  -- уже прошедшую защиту записывают вместе с оценкой; без оценки — это план, он не может быть в прошлом
  if new.defense_grade is null and new.defense_date < (now() at time zone 'Asia/Almaty')::date then
    raise exception 'Дата защиты не может быть в прошлом' using errcode = 'P0001';
  end if;
  -- оценку за защиту, которой ещё не было, поставить нельзя
  if new.defense_grade is not null and new.defense_date > (now() at time zone 'Asia/Almaty')::date then
    raise exception 'Оценку за защиту можно поставить только после её даты' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function public.theses_defense_date_guard() from public, anon;
drop trigger if exists theses_defense_date_guard on public.theses;
create trigger theses_defense_date_guard before insert or update of defense_date, defense_grade on public.theses
  for each row execute function public.theses_defense_date_guard();

-- ===== 3) не в будущем =====
create or replace function public.guard_not_future()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare
  col text := TG_ARGV[0];
  nv text := to_jsonb(new) ->> col;
begin
  if nv is null or auth.uid() is null then return new; end if;
  if tg_op = 'UPDATE' and (to_jsonb(old) ->> col) is not distinct from nv then return new; end if;
  if nv::date > (now() at time zone 'Asia/Almaty')::date then
    raise exception 'Дата не может быть в будущем' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function public.guard_not_future() from public, anon;

drop trigger if exists curator_hours_not_future on public.curator_hours;
create trigger curator_hours_not_future before insert or update of held_on on public.curator_hours
  for each row execute function public.guard_not_future('held_on');

drop trigger if exists support_actions_not_future on public.support_actions;
create trigger support_actions_not_future before insert or update of action_date on public.support_actions
  for each row execute function public.guard_not_future('action_date');

drop trigger if exists social_support_not_future on public.social_support;
create trigger social_support_not_future before insert or update of given_on on public.social_support
  for each row execute function public.guard_not_future('given_on');
