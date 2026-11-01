-- Аналитика руководства, расширение:
--  * цели колледжа (посещаемость, средний балл, сдача ДЗ) и внешние ориентиры, которые вносит директор;
--  * динамика предметов к прошлому периоду;
--  * контроль для завуча: пустые журналы, выставление итоговых, нагрузка преподавателей и «окна» в расписании;
--  * ИИ-отчёт для руководства (отдельный вид запроса к ИИ с лимитом).

create table if not exists public.college_targets (
  metric text primary key check (metric in ('avg', 'att', 'hw_rate')),
  target numeric not null check (target >= 0 and target <= 100),
  updated_by uuid references public.profiles(id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now()
);
alter table public.college_targets enable row level security;

create table if not exists public.college_benchmarks (
  id uuid primary key default gen_random_uuid(),
  label text not null check (char_length(label) between 1 and 100),
  metric text not null check (metric in ('avg', 'att', 'hw_rate')),
  value numeric not null check (value >= 0 and value <= 100),
  source text check (char_length(source) <= 200),
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
alter table public.college_benchmarks enable row level security;

drop policy if exists college_targets_read on public.college_targets;
create policy college_targets_read on public.college_targets for select to authenticated
  using (public.my_role() in ('admin', 'director', 'deputy', 'educator'));
drop policy if exists college_targets_write on public.college_targets;
create policy college_targets_write on public.college_targets for all to authenticated
  using (public.my_role() in ('admin', 'director')) with check (public.my_role() in ('admin', 'director'));
drop policy if exists college_benchmarks_read on public.college_benchmarks;
create policy college_benchmarks_read on public.college_benchmarks for select to authenticated
  using (public.my_role() in ('admin', 'director', 'deputy', 'educator'));
drop policy if exists college_benchmarks_write on public.college_benchmarks;
create policy college_benchmarks_write on public.college_benchmarks for all to authenticated
  using (public.my_role() in ('admin', 'director')) with check (public.my_role() in ('admin', 'director'));
drop trigger if exists college_benchmarks_rate_limit on public.college_benchmarks;
create trigger college_benchmarks_rate_limit before insert on public.college_benchmarks
  for each row execute function public.enforce_rate_limit('created_by', '3600', '30', 'Слишком много действий. Подождите минуту.');

insert into public.college_targets (metric, target) values ('avg', 75), ('att', 90), ('hw_rate', 85)
on conflict (metric) do nothing;

-- ИИ-отчёт — отдельный вид запроса
alter table public.ai_requests drop constraint if exists ai_requests_kind_check;
alter table public.ai_requests add constraint ai_requests_kind_check check (kind in ('chat', 'review', 'lesson', 'report'));

create or replace function public.director_overview(p_days int default 30)
returns jsonb
language plpgsql stable security definer
set search_path = public
as $$
declare
  v_role text := public.my_role();
  d1 date := (now() at time zone 'Asia/Almaty')::date;
  d0 date;
  p0 date;
  res jsonb;
begin
  if v_role not in ('director', 'admin', 'deputy', 'educator') then
    raise exception 'Нет доступа к аналитике' using errcode = '42501';
  end if;
  p_days := greatest(7, least(coalesce(p_days, 30), 365));
  d0 := d1 - p_days;
  p0 := d0 - p_days;

  with
  st as (select id, full_name, group_id from profiles where role = 'student'),
  g as (select id, name from groups),
  gr as (select student_id, group_id, subject_id, value, lesson_date from grades where lesson_date > d0 and lesson_date <= d1),
  gr_prev as (select group_id, subject_id, value from grades where lesson_date > p0 and lesson_date <= d0),
  att as (select student_id, group_id, status, lesson_date from attendance where lesson_date > d0 and lesson_date <= d1),
  att_prev as (select group_id, status from attendance where lesson_date > p0 and lesson_date <= d0),
  hw as (select id, group_id, due_at from homework where due_at > (d0::timestamp at time zone 'Asia/Almaty') and due_at <= now()),
  sub as (select homework_id, student_id from homework_submissions),
  -- просроченные ДЗ: срок прошёл, работы нет
  debts as (
    select st.id as student_id, st.group_id, count(*) as n
    from hw join st on st.group_id = hw.group_id
    where not exists (select 1 from sub where sub.homework_id = hw.id and sub.student_id = st.id)
    group by st.id, st.group_id
  ),
  per_student as (
    select st.id, st.full_name, st.group_id,
      (select round(avg(value)::numeric, 1) from gr where gr.student_id = st.id) as avg,
      (select round(100.0 * count(*) filter (where status in ('present', 'late')) / nullif(count(*), 0), 0) from att where att.student_id = st.id) as att,
      (select count(*) from att where att.student_id = st.id and status = 'absent') as absences,
      coalesce((select n from debts where debts.student_id = st.id), 0) as debts
    from st
  ),
  risk as (
    select ps.*, g.name as group_name,
      (case when ps.avg < 50 then 2 when ps.avg < 65 then 1 else 0 end)
      + (case when ps.att < 70 then 2 when ps.att < 85 then 1 else 0 end)
      + (case when ps.debts >= 3 then 2 when ps.debts >= 1 then 1 else 0 end) as score
    from per_student ps left join g on g.id = ps.group_id
  )
  select jsonb_build_object(
    'days', p_days,
    'totals', jsonb_build_object(
      'students', (select count(*) from st),
      'teachers', (select count(*) from profiles where role = 'teacher'),
      'groups', (select count(*) from g),
      'parents', (select count(*) from profiles where role = 'parent')
    ),
    'kpi', jsonb_build_object(
      'avg', (select round(avg(value)::numeric, 1) from gr),
      'avg_prev', (select round(avg(value)::numeric, 1) from gr_prev),
      'att', (select round(100.0 * count(*) filter (where status in ('present', 'late')) / nullif(count(*), 0), 1) from att),
      'att_prev', (select round(100.0 * count(*) filter (where status in ('present', 'late')) / nullif(count(*), 0), 1) from att_prev),
      'grades', (select count(*) from gr),
      'debts', (select coalesce(sum(n), 0) from debts),
      'hw_rate', (
        select round(100.0 * count(sub.homework_id) / nullif(count(*), 0), 0)
        from hw join st on st.group_id = hw.group_id
        left join sub on sub.homework_id = hw.id and sub.student_id = st.id
      ),
      'at_risk', (select count(*) from risk where score >= 2)
    ),
    'groups', coalesce((
      select jsonb_agg(x order by x->>'name') from (
        select jsonb_build_object(
          'id', g.id, 'name', g.name,
          'students', (select count(*) from st where st.group_id = g.id),
          'avg', (select round(avg(value)::numeric, 1) from gr where gr.group_id = g.id),
          'avg_prev', (select round(avg(value)::numeric, 1) from gr_prev where gr_prev.group_id = g.id),
          'att', (select round(100.0 * count(*) filter (where status in ('present', 'late')) / nullif(count(*), 0), 0) from att where att.group_id = g.id),
          'att_prev', (select round(100.0 * count(*) filter (where status in ('present', 'late')) / nullif(count(*), 0), 0) from att_prev where att_prev.group_id = g.id),
          'debts', (select coalesce(sum(n), 0) from debts where debts.group_id = g.id),
          'at_risk', (select count(*) from risk where risk.group_id = g.id and score >= 2)
        ) as x from g
      ) q
    ), '[]'::jsonb),
    'risk', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', id, 'name', full_name, 'group', group_name, 'avg', avg, 'att', att,
        'absences', absences, 'debts', debts, 'score', score
      ) order by score desc, avg nulls last)
      from (select * from risk where score >= 2 order by score desc, avg nulls last limit 25) r
    ), '[]'::jsonb),
    'subjects', coalesce((
      select jsonb_agg(jsonb_build_object('name', s.name, 'avg', a.avg, 'n', a.n, 'avg_prev', (select round(avg(value)::numeric, 1) from gr_prev where gr_prev.subject_id = a.subject_id)) order by a.avg)
      from (select subject_id, round(avg(value)::numeric, 1) as avg, count(*) as n from gr group by subject_id) a
      join subjects s on s.id = a.subject_id
    ), '[]'::jsonb),
    'weeks', coalesce((
      select jsonb_agg(jsonb_build_object('week', w.wk, 'avg', w.avg, 'att', w.att) order by w.wk)
      from (
        select wk,
          (select round(avg(value)::numeric, 1) from grades where date_trunc('week', lesson_date)::date = wk) as avg,
          (select round(100.0 * count(*) filter (where status in ('present', 'late')) / nullif(count(*), 0), 1) from attendance where date_trunc('week', lesson_date)::date = wk) as att
        from generate_series(date_trunc('week', d1 - 7 * 9)::date, date_trunc('week', d1)::date, interval '7 days') as gs(wkts)
        cross join lateral (select gs.wkts::date as wk) z
      ) w
    ), '[]'::jsonb),
    'teachers', coalesce((
      select jsonb_agg(t order by (t->>'grades')::int desc) from (
        select jsonb_build_object(
          'id', p.id, 'name', p.full_name,
          'groups', (select count(distinct ts.group_id) from teacher_subjects ts where ts.teacher_id = p.id),
          'grades', (select count(*) from grades x where x.teacher_id = p.id and x.lesson_date > d0),
          'att_marks', (select count(*) from attendance x where x.teacher_id = p.id and x.lesson_date > d0),
          'homework', (select count(*) from homework x where x.teacher_id = p.id and x.created_at > (d0::timestamp at time zone 'Asia/Almaty')),
          'to_check', (select count(*) from homework_submissions s join homework h on h.id = s.homework_id where h.teacher_id = p.id and s.status = 'submitted'),
          'last', greatest(
            (select max(updated_at) from grades x where x.teacher_id = p.id),
            (select max(updated_at) from attendance x where x.teacher_id = p.id)
          )
        ) as t
        from profiles p where p.role = 'teacher'
      ) q
    ), '[]'::jsonb),
    'targets', coalesce((select jsonb_object_agg(metric, target) from college_targets), '{}'::jsonb),
    'benchmarks', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'label', label, 'metric', metric, 'value', value, 'source', source) order by metric, value desc) from college_benchmarks), '[]'::jsonb),
    'activity', jsonb_build_object(
      'events', (select count(*) from events where starts_at > now()),
      'praises', (select count(*) from praises where created_at > (d0::timestamp at time zone 'Asia/Almaty')),
      'ai_lessons', (select count(*) from ai_lessons where done and finished_at > (d0::timestamp at time zone 'Asia/Almaty')),
      'messages', (select count(*) from direct_messages where created_at > (d0::timestamp at time zone 'Asia/Almaty'))
        + (select count(*) from messages where created_at > (d0::timestamp at time zone 'Asia/Almaty'))
    )
  ) into res;

  -- воспитательной части — без разбивки по предметам и без активности преподавателей
  if v_role = 'educator' then
    res := res - 'subjects' - 'teachers';
  end if;

  return res;
end;
$$;

-- ---------- контроль для завуча ----------
create or replace function public.deputy_control()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_role text := public.my_role();
  d1 date := (now() at time zone 'Asia/Almaty')::date;
  ay int := case when extract(month from d1) >= 9 then extract(year from d1)::int else extract(year from d1)::int - 1 end;
  per record;
  res jsonb;
begin
  if v_role not in ('deputy', 'admin', 'director') then
    raise exception 'Нет доступа к аналитике' using errcode = '42501';
  end if;
  -- последний завершившийся период этого учебного года (если периоды заведены)
  select type, number, end_date into per from academic_periods
  where academic_year = ay and end_date < d1 order by end_date desc limit 1;

  with
  ts as (
    select ts.id, ts.teacher_id, ts.subject_id, ts.group_id, p.full_name as teacher, s.name as subject, g.name as grp
    from teacher_subjects ts
    join profiles p on p.id = ts.teacher_id
    join subjects s on s.id = ts.subject_id
    join groups g on g.id = ts.group_id
  ),
  -- дни за последние 14 дней (без сегодня), когда по расписанию была пара
  due as (
    select ts.*, dd::date as day
    from ts
    join lessons l on l.teacher_subject_id = ts.id
    cross join generate_series(d1 - 14, d1 - 1, interval '1 day') dd
    where extract(isodow from dd) = l.day_of_week
    group by ts.id, ts.teacher_id, ts.subject_id, ts.group_id, ts.teacher, ts.subject, ts.grp, dd
  ),
  empty as (
    select due.* from due
    where not exists (select 1 from attendance a where a.subject_id = due.subject_id and a.group_id = due.group_id and a.lesson_date = due.day)
      and not exists (select 1 from grades gr where gr.subject_id = due.subject_id and gr.group_id = due.group_id and gr.lesson_date = due.day)
  ),
  studs as (select group_id, count(*) n from profiles where role = 'student' and group_id is not null group by group_id),
  -- пары в расписании по дням: «окно» — перерыв больше 60 минут между парами группы
  lg as (
    select ts.group_id, ts.grp, l.day_of_week, l.start_time, l.end_time,
           lead(l.start_time) over (partition by ts.group_id, l.day_of_week order by l.start_time) as next_start
    from lessons l join ts on ts.id = l.teacher_subject_id
  )
  select jsonb_build_object(
    'period', case when per is null then null else jsonb_build_object('type', per.type, 'number', per.number, 'end', per.end_date) end,
    'academic_year', ay,
    'empty_journals', coalesce((
      select jsonb_agg(x order by (x->>'missing')::int desc) from (
        select jsonb_build_object('teacher', teacher, 'teacher_id', teacher_id, 'subject', subject, 'group', grp,
                                  'missing', count(*), 'last', max(day)) as x
        from empty group by teacher, teacher_id, subject, grp
      ) q
    ), '[]'::jsonb),
    'finals', coalesce((
      select jsonb_agg(x order by (x->>'done')::numeric / greatest((x->>'total')::numeric, 1)) from (
        select jsonb_build_object('teacher', ts.teacher, 'subject', ts.subject, 'group', ts.grp,
          'total', coalesce(st.n, 0),
          'done', (select count(distinct fg.student_id) from final_grades fg
                   where fg.subject_id = ts.subject_id and fg.group_id = ts.group_id and fg.academic_year = ay
                     and (per is null or (fg.period_type = per.type and fg.period_number = per.number)))) as x
        from ts left join studs st on st.group_id = ts.group_id
      ) q where (x->>'total')::int > 0
    ), '[]'::jsonb),
    'load', coalesce((
      select jsonb_agg(x order by (x->>'lessons')::int desc) from (
        select jsonb_build_object('teacher', p.full_name, 'teacher_id', p.id,
          'lessons', (select count(*) from lessons l join teacher_subjects t on t.id = l.teacher_subject_id where t.teacher_id = p.id),
          'groups', (select count(distinct t.group_id) from teacher_subjects t where t.teacher_id = p.id),
          'subjects', (select count(distinct t.subject_id) from teacher_subjects t where t.teacher_id = p.id),
          'hours', round(coalesce((select sum(extract(epoch from (l.end_time - l.start_time)) / 3600) from lessons l join teacher_subjects t on t.id = l.teacher_subject_id where t.teacher_id = p.id), 0)::numeric, 1)
        ) as x from profiles p where p.role = 'teacher'
      ) q
    ), '[]'::jsonb),
    'windows', coalesce((
      select jsonb_agg(jsonb_build_object('group', grp, 'day', day_of_week, 'from', to_char(end_time, 'HH24:MI'), 'to', to_char(next_start, 'HH24:MI'),
                                          'minutes', extract(epoch from (next_start - end_time)) / 60) order by grp, day_of_week, end_time)
      from lg where next_start is not null and next_start - end_time > interval '60 minutes'
    ), '[]'::jsonb)
  ) into res;
  return res;
end;
$$;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;

notify pgrst, 'reload schema';
