-- ВСК по неделям, формат рубежного контроля и допуск к экзамену.
--  1) Границы ВСК по умолчанию — по учебным неделям: ВСК-1 — недели 1–8, ВСК-2 — с 9-й недели до конца семестра
--     (1-й семестр начинается с недели, где 1 сентября; 2-й — с недели, где 8 января). Свои даты в vsk_periods важнее.
--  2) assessments.format — как принимают контроль: тест, письменная, устный опрос, защита проекта.
--  3) Экзамен нельзя поставить студенту, у которого допуск ниже порога (обычно 50 из 100) — проверка в базе.
--     Учебная часть (admin/deputy) может поставить в исключительном случае (например, после отработки).
set lock_timeout = '5s';

-- ===== 1) границы ВСК по неделям =====
create or replace function public.vsk_bounds(p_year int, p_sem int, p_vsk int)
returns table (d0 date, d1 date) language sql stable set search_path = public as $$
  with s as (
    select case when p_sem = 1 then date_trunc('week', make_date(p_year, 9, 1))::date
                else date_trunc('week', make_date(p_year + 1, 1, 8))::date end as start,
           case when p_sem = 1 then make_date(p_year, 12, 31) else make_date(p_year + 1, 6, 30) end as finish
  )
  select coalesce(
           (select start_date from vsk_periods where academic_year = p_year and semester = p_sem and vsk = p_vsk),
           case when p_vsk = 1 then s.start else s.start + 56 end),
         coalesce(
           (select end_date from vsk_periods where academic_year = p_year and semester = p_sem and vsk = p_vsk),
           case when p_vsk = 1 then s.start + 55 else s.finish end)
  from s
$$;

-- ===== 2) формат контроля =====
alter table public.assessments add column if not exists format text;
alter table public.assessments drop constraint if exists assessments_format_check;
alter table public.assessments add constraint assessments_format_check check (format is null or format in ('test', 'written', 'oral', 'project'));

-- ===== 3) допуск к экзамену =====
create or replace function public.final_exam_admission()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  adm numeric;
  pm int;
begin
  if new.period_type <> 'exam' then return new; end if;
  if coalesce(public.my_role(), '') in ('admin', 'deputy') then return new; end if;
  select r.admission into adm
  from public.vsk_report(new.subject_id, new.group_id, new.academic_year, new.period_number) r
  where r.student_id = new.student_id;
  select pass_min into pm from grading_settings where id = 1;
  if adm is not null and adm < coalesce(pm, 50) then
    raise exception 'Студент не допущен к экзамену: допуск % из %', round(adm), coalesce(pm, 50) using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function public.final_exam_admission() from public, anon, authenticated;
drop trigger if exists final_grades_exam_admission on public.final_grades;
create trigger final_grades_exam_admission before insert or update on public.final_grades
  for each row execute function public.final_exam_admission();
