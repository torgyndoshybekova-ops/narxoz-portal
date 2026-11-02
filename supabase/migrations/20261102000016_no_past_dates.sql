-- Сроки и плановые даты нельзя ставить в прошлое (ДЗ, ВСК/СРС/СРОС, этапы и защита курсовой,
-- план куратора, этапы диплома). Проверяет база — так это не обойти ни старым приложением, ни
-- телефоном, где календарь не учитывает ограничение «не раньше сегодня».
-- Прежние значения не трогаем: при изменении других полей строки старая дата не мешает.
create or replace function public.guard_not_past()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare
  col text := TG_ARGV[0];
  nv text := to_jsonb(new) ->> col;
begin
  if nv is null or auth.uid() is null then return new; end if; -- служебные загрузки (демо-данные) не ограничиваем
  if tg_op = 'UPDATE' and (to_jsonb(old) ->> col) is not distinct from nv then return new; end if;
  if TG_ARGV[1] = 'ts' then
    if nv::timestamptz < now() - interval '1 minute' then
      raise exception 'Срок не может быть в прошлом' using errcode = 'P0001';
    end if;
  elsif nv::date < (now() at time zone 'Asia/Almaty')::date then
    raise exception 'Дата не может быть в прошлом' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists homework_due_not_past on public.homework;
create trigger homework_due_not_past before insert or update of due_at on public.homework
  for each row execute function public.guard_not_past('due_at', 'ts');

drop trigger if exists assessments_due_not_past on public.assessments;
create trigger assessments_due_not_past before insert or update of due_date on public.assessments
  for each row execute function public.guard_not_past('due_date', 'date');

drop trigger if exists cw_stages_due_not_past on public.course_work_stages;
create trigger cw_stages_due_not_past before insert or update of due_date on public.course_work_stages
  for each row execute function public.guard_not_past('due_date', 'date');

drop trigger if exists cw_defense_not_past on public.course_works;
create trigger cw_defense_not_past before insert or update of defense_date on public.course_works
  for each row execute function public.guard_not_past('defense_date', 'date');

drop trigger if exists curator_topics_not_past on public.curator_topics;
create trigger curator_topics_not_past before insert or update of planned_on on public.curator_topics
  for each row execute function public.guard_not_past('planned_on', 'date');

drop trigger if exists thesis_milestones_not_past on public.thesis_milestones;
create trigger thesis_milestones_not_past before insert or update of due_date on public.thesis_milestones
  for each row execute function public.guard_not_past('due_date', 'date');

revoke execute on function public.guard_not_past() from public, anon;
