-- Система оценивания по ВСК (внутрисеместровый контроль).
-- Семестр делится на ВСК1 и ВСК2. Оценка ВСК = текущие оценки (журнал) + СРС + СРОС + контрольная ВСК,
-- с весами из настроек. Итог семестра: допуск (среднее ВСК1 и ВСК2) и экзамен с весами — или без экзамена.
-- Обычный журнал (grades) не меняется: текущие оценки попадают в ВСК по дате урока.

-- ---------- настройки (одна строка) ----------
create table if not exists public.grading_settings (
  id int primary key default 1 check (id = 1),
  w_current int not null default 30,
  w_srs int not null default 20,
  w_sros int not null default 20,
  w_vsk int not null default 30,
  w_admission int not null default 60,
  w_exam int not null default 40,
  pass_min int not null default 50 check (pass_min between 0 and 100),
  updated_at timestamptz not null default now(),
  constraint grading_weights_vsk check (w_current >= 0 and w_srs >= 0 and w_sros >= 0 and w_vsk >= 0 and w_current + w_srs + w_sros + w_vsk = 100),
  constraint grading_weights_final check (w_admission >= 0 and w_exam >= 0 and w_admission + w_exam = 100)
);
alter table public.grading_settings enable row level security;
insert into public.grading_settings (id) values (1) on conflict (id) do nothing;

-- экзамен по предмету есть или нет (если нет — итог = допуск)
alter table public.subjects add column if not exists has_exam boolean not null default true;

-- границы ВСК по семестрам (если не заданы — берутся стандартные, см. vsk_bounds)
create table if not exists public.vsk_periods (
  academic_year int not null,
  semester int not null check (semester in (1, 2)),
  vsk int not null check (vsk in (1, 2)),
  start_date date not null,
  end_date date not null check (end_date >= start_date),
  primary key (academic_year, semester, vsk)
);
alter table public.vsk_periods enable row level security;

-- ---------- работы: СРС, СРОС (в т. ч. групповые), контрольная ВСК ----------
create table if not exists public.assessments (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects(id) on delete cascade,
  group_id uuid not null references public.groups(id) on delete cascade,
  teacher_id uuid references public.profiles(id) on delete set null,
  academic_year int not null,
  semester int not null check (semester in (1, 2)),
  vsk int not null check (vsk in (1, 2)),
  kind text not null check (kind in ('srs', 'sros', 'vsk')),
  title text not null check (char_length(title) between 2 and 200),
  description text check (description is null or char_length(description) <= 2000),
  due_date date,
  team_work boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.assessments enable row level security;
create index if not exists assessments_sg_idx on public.assessments (subject_id, group_id, academic_year, semester);

create table if not exists public.assessment_scores (
  assessment_id uuid not null references public.assessments(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  value int check (value is null or value between 0 and 100),
  team int check (team is null or team between 1 and 30),
  comment text check (comment is null or char_length(comment) <= 500),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (assessment_id, student_id)
);
alter table public.assessment_scores enable row level security;
create index if not exists assessment_scores_student_idx on public.assessment_scores (student_id);

-- кто ведёт предмет в группе (или учебная часть)
create or replace function public.teaches(p_subject uuid, p_group uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.my_role() in ('admin', 'deputy')
      or exists (select 1 from teacher_subjects ts where ts.teacher_id = auth.uid() and ts.subject_id = p_subject and ts.group_id = p_group)
$$;

-- ---------- права ----------
drop policy if exists grading_settings_read on public.grading_settings;
create policy grading_settings_read on public.grading_settings for select to authenticated using (true);
drop policy if exists grading_settings_write on public.grading_settings;
create policy grading_settings_write on public.grading_settings for update to authenticated
  using (public.my_role() in ('admin', 'deputy')) with check (public.my_role() in ('admin', 'deputy'));

drop policy if exists vsk_periods_read on public.vsk_periods;
create policy vsk_periods_read on public.vsk_periods for select to authenticated using (true);
drop policy if exists vsk_periods_write on public.vsk_periods;
create policy vsk_periods_write on public.vsk_periods for all to authenticated
  using (public.my_role() in ('admin', 'deputy')) with check (public.my_role() in ('admin', 'deputy'));

-- работу видят: кто ведёт, учебная часть, директор, студенты группы и их родители
drop policy if exists assessments_select on public.assessments;
create policy assessments_select on public.assessments for select to authenticated
  using (
    public.teaches(subject_id, group_id)
    or public.my_role() = 'director'
    or exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'student' and p.group_id = assessments.group_id)
    or exists (select 1 from profiles p join profiles c on c.id = p.child_id where p.id = auth.uid() and p.role = 'parent' and c.group_id = assessments.group_id)
  );
drop policy if exists assessments_write on public.assessments;
create policy assessments_write on public.assessments for all to authenticated
  using (public.teaches(subject_id, group_id)) with check (public.teaches(subject_id, group_id));

drop policy if exists assessment_scores_select on public.assessment_scores;
create policy assessment_scores_select on public.assessment_scores for select to authenticated
  using (
    student_id = auth.uid()
    or student_id = (select child_id from profiles where id = auth.uid() and role = 'parent')
    or exists (select 1 from assessments a where a.id = assessment_id and public.teaches(a.subject_id, a.group_id))
  );
drop policy if exists assessment_scores_write on public.assessment_scores;
create policy assessment_scores_write on public.assessment_scores for all to authenticated
  using (exists (select 1 from assessments a where a.id = assessment_id and public.teaches(a.subject_id, a.group_id)))
  with check (exists (select 1 from assessments a where a.id = assessment_id and public.teaches(a.subject_id, a.group_id)));

-- оценку можно поставить только студенту этой группы; кто поставил — проставляет база
create or replace function public.assessment_scores_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from assessments a join profiles p on p.group_id = a.group_id
                 where a.id = new.assessment_id and p.id = new.student_id and p.role = 'student') then
    raise exception 'Студент не из этой группы' using errcode = 'P0001';
  end if;
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists assessment_scores_guard_trg on public.assessment_scores;
create trigger assessment_scores_guard_trg before insert or update on public.assessment_scores
  for each row execute function public.assessment_scores_guard();

-- студенту и родителям — уведомление об оценке за СРС/СРОС/ВСК
create or replace function public.notify_assessment_score()
returns trigger language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if new.value is null or (tg_op = 'UPDATE' and new.value is not distinct from old.value) then return new; end if;
  select x.title, x.kind, sj.name as subj into r from assessments x join subjects sj on sj.id = x.subject_id where x.id = new.assessment_id;
  perform notify_student_and_parents(new.student_id, 'Оценка: ' || (case r.kind when 'vsk' then 'ВСК' when 'srs' then 'СРС' else 'СРОС' end),
    r.subj || ' · ' || r.title || ': ' || new.value, '/grades/vsk');
  return new;
end $$;
drop trigger if exists assessment_scores_notify on public.assessment_scores;
create trigger assessment_scores_notify after insert or update of value on public.assessment_scores
  for each row execute function public.notify_assessment_score();

drop trigger if exists audit_assessment_scores on public.assessment_scores;
drop trigger if exists assessments_rate_limit on public.assessments;
create trigger assessments_rate_limit before insert on public.assessments
  for each row execute function public.enforce_rate_limit('teacher_id', '3600', '60', 'Слишком много действий. Подождите минуту.');

-- ---------- границы ВСК ----------
create or replace function public.vsk_bounds(p_year int, p_sem int, p_vsk int)
returns table (d0 date, d1 date) language sql stable set search_path = public as $$
  select coalesce(
           (select start_date from vsk_periods where academic_year = p_year and semester = p_sem and vsk = p_vsk),
           case when p_sem = 1 then case when p_vsk = 1 then make_date(p_year, 9, 1) else make_date(p_year, 11, 1) end
                else case when p_vsk = 1 then make_date(p_year + 1, 1, 8) else make_date(p_year + 1, 3, 16) end end),
         coalesce(
           (select end_date from vsk_periods where academic_year = p_year and semester = p_sem and vsk = p_vsk),
           case when p_sem = 1 then case when p_vsk = 1 then make_date(p_year, 10, 31) else make_date(p_year, 12, 31) end
                else case when p_vsk = 1 then make_date(p_year + 1, 3, 15) else make_date(p_year + 1, 6, 30) end end)
$$;

-- ---------- ведомость ВСК по предмету и группе ----------
-- SECURITY INVOKER: строки фильтрует RLS — студент увидит только себя, родитель — ребёнка, преподаватель — свою группу.
create or replace function public.vsk_report(p_subject uuid, p_group uuid, p_year int, p_sem int)
returns table (
  student_id uuid, name text,
  v1_current numeric, v1_srs numeric, v1_sros numeric, v1_ctrl numeric, v1 numeric,
  v2_current numeric, v2_srs numeric, v2_sros numeric, v2_ctrl numeric, v2 numeric,
  admission numeric, exam int, final numeric, has_exam boolean
) language sql stable set search_path = public as $$
  with st as (
    select id, full_name from profiles
    where role = 'student' and group_id = p_group
      and (public.teaches(p_subject, p_group) or public.my_role() = 'director'
           or id = auth.uid() or id = (select child_id from profiles where id = auth.uid() and role = 'parent'))
  ),
  w as (select * from grading_settings where id = 1),
  b1 as (select * from vsk_bounds(p_year, p_sem, 1)),
  b2 as (select * from vsk_bounds(p_year, p_sem, 2)),
  part as (
    select st.id, k.vsk,
      (select avg(g.value) from grades g, b1, b2 where g.student_id = st.id and g.subject_id = p_subject and g.group_id = p_group
         and g.lesson_date between (case k.vsk when 1 then b1.d0 else b2.d0 end) and (case k.vsk when 1 then b1.d1 else b2.d1 end)) as cur,
      (select avg(s.value) from assessments a join assessment_scores s on s.assessment_id = a.id and s.student_id = st.id
         where a.subject_id = p_subject and a.group_id = p_group and a.academic_year = p_year and a.semester = p_sem and a.vsk = k.vsk and a.kind = 'srs') as srs,
      (select avg(s.value) from assessments a join assessment_scores s on s.assessment_id = a.id and s.student_id = st.id
         where a.subject_id = p_subject and a.group_id = p_group and a.academic_year = p_year and a.semester = p_sem and a.vsk = k.vsk and a.kind = 'sros') as sros,
      (select avg(s.value) from assessments a join assessment_scores s on s.assessment_id = a.id and s.student_id = st.id
         where a.subject_id = p_subject and a.group_id = p_group and a.academic_year = p_year and a.semester = p_sem and a.vsk = k.vsk and a.kind = 'vsk') as ctrl
    from st cross join (values (1), (2)) k(vsk)
  ),
  -- оценка ВСК: взвешенное среднее только по тем частям, где есть оценки (веса перераспределяются)
  vsk as (
    select p.*, case when coalesce(p.cur, p.srs, p.sros, p.ctrl) is null then null else round((
        coalesce(p.cur * w.w_current, 0) + coalesce(p.srs * w.w_srs, 0) + coalesce(p.sros * w.w_sros, 0) + coalesce(p.ctrl * w.w_vsk, 0)
      ) / nullif((case when p.cur is null then 0 else w.w_current end) + (case when p.srs is null then 0 else w.w_srs end)
               + (case when p.sros is null then 0 else w.w_sros end) + (case when p.ctrl is null then 0 else w.w_vsk end), 0), 1) end as total
    from part p, w
  ),
  ex as (
    select fg.student_id, fg.value from final_grades fg
    where fg.subject_id = p_subject and fg.group_id = p_group and fg.academic_year = p_year and fg.period_type = 'exam' and fg.period_number = p_sem
  )
  select st.id, st.full_name,
    round(a.cur, 1), round(a.srs, 1), round(a.sros, 1), round(a.ctrl, 1), a.total,
    round(b.cur, 1), round(b.srs, 1), round(b.sros, 1), round(b.ctrl, 1), b.total,
    case when a.total is null and b.total is null then null else round((coalesce(a.total, 0) + coalesce(b.total, 0)) / (case when a.total is null or b.total is null then 1 else 2 end), 1) end as admission,
    ex.value,
    case
      when not sub.has_exam then case when a.total is null and b.total is null then null else round((coalesce(a.total, 0) + coalesce(b.total, 0)) / (case when a.total is null or b.total is null then 1 else 2 end), 1) end
      when ex.value is null then null
      else round(((coalesce(a.total, 0) + coalesce(b.total, 0)) / (case when a.total is null or b.total is null then 1 else 2 end)) * w.w_admission / 100.0 + ex.value * w.w_exam / 100.0, 1)
    end as final,
    sub.has_exam
  from st
  join vsk a on a.id = st.id and a.vsk = 1
  join vsk b on b.id = st.id and b.vsk = 2
  left join ex on ex.student_id = st.id
  cross join w
  cross join (select coalesce((select has_exam from subjects where id = p_subject), true) as has_exam) sub
  order by st.full_name
$$;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
-- счётчик входа доступен только серверу (см. 20261102000003)
revoke execute on function public.auth_attempt_state(text, text, text) from authenticated;
revoke execute on function public.auth_attempt_log(text, text, text, boolean) from authenticated;
revoke execute on function public.notify_user(uuid, text, text, text) from authenticated;
revoke execute on function public.notify_student_and_parents(uuid, text, text, text) from authenticated;

notify pgrst, 'reload schema';
