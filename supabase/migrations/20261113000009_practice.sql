-- Дневник практики. Устроено гибко: практика обычно 1–1,5 месяца, в ней занятия в колледже,
-- выезды на предприятия/в организации, консультации и в конце — зачёт (или оценка).
--  practices          — практика группы: вид, даты, руководитель от колледжа, предприятие, форма итога;
--  practice_sessions  — план (можно менять в любой момент): дата, что будет (занятие / выезд / консультация / зачёт), место, тема;
--  practice_entries   — дневник студента: дата, что делал, часы; руководитель оставляет замечание;
--  practice_results   — итог: зачёт/незачёт или оценка + характеристика. После итога дневник студента закрыт.
-- Руководитель от предприятия аккаунта не имеет: его отзыв, подпись и печать — в печатной версии дневника.

set lock_timeout = '5s';

create table if not exists public.practices (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  kind text not null default 'educational' check (kind in ('educational', 'production', 'pre_diploma', 'other')),
  title text not null check (char_length(btrim(title)) between 2 and 200),
  description text check (description is null or char_length(description) <= 2000),
  company text check (company is null or char_length(company) <= 200),
  starts_on date not null,
  ends_on date not null,
  supervisor_id uuid references public.profiles(id) on delete set null,
  result_type text not null default 'credit' check (result_type in ('credit', 'grade')),
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_on >= starts_on and ends_on - starts_on <= 180)
);
alter table public.practices enable row level security;
create index if not exists practices_group_idx on public.practices (group_id, starts_on desc);

create table if not exists public.practice_sessions (
  id uuid primary key default gen_random_uuid(),
  practice_id uuid not null references public.practices(id) on delete cascade,
  on_date date not null,
  start_time time,
  kind text not null default 'lesson' check (kind in ('lesson', 'visit', 'consultation', 'credit')),
  topic text not null check (char_length(btrim(topic)) between 2 and 200),
  place text check (place is null or char_length(place) <= 200),
  note text check (note is null or char_length(note) <= 1000),
  created_at timestamptz not null default now()
);
alter table public.practice_sessions enable row level security;
create index if not exists practice_sessions_idx on public.practice_sessions (practice_id, on_date);

create table if not exists public.practice_entries (
  id uuid primary key default gen_random_uuid(),
  practice_id uuid not null references public.practices(id) on delete cascade,
  student_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  on_date date not null,
  session_id uuid references public.practice_sessions(id) on delete set null,
  content text not null check (char_length(btrim(content)) between 3 and 3000),
  hours numeric(3,1) check (hours is null or (hours > 0 and hours <= 12)),
  supervisor_note text check (supervisor_note is null or char_length(supervisor_note) <= 1000),
  noted_by uuid references public.profiles(id) on delete set null,
  noted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (practice_id, student_id, on_date)
);
alter table public.practice_entries enable row level security;
create index if not exists practice_entries_idx on public.practice_entries (practice_id, student_id, on_date);

create table if not exists public.practice_results (
  practice_id uuid not null references public.practices(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  passed boolean not null,
  score int check (score is null or score between 0 and 100),
  comment text check (comment is null or char_length(comment) <= 2000),
  set_by uuid references public.profiles(id) on delete set null,
  set_at timestamptz not null default now(),
  primary key (practice_id, student_id)
);
alter table public.practice_results enable row level security;

-- ---------- кто что может (coalesce: NULL не должен превращаться в «можно») ----------
-- создать практику для группы: учебная часть или преподаватель, ведущий предмет в этой группе
create or replace function public.practice_can_create(p_group uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(public.mfa_ok() and (
    public.my_role() in ('admin', 'deputy')
    or (public.my_role() = 'teacher' and exists (select 1 from teacher_subjects ts where ts.teacher_id = auth.uid() and ts.group_id = p_group))
  ), false)
$$;
-- вести практику: учебная часть, руководитель или создатель
create or replace function public.practice_can_manage(p_practice uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(public.mfa_ok() and (
    public.my_role() in ('admin', 'deputy')
    or exists (select 1 from practices p where p.id = p_practice and (p.supervisor_id = auth.uid() or p.created_by = auth.uid()))
  ), false)
$$;
-- видеть практику по полям строки (для правила чтения: только что вставленную строку функции STABLE ещё не видят)
create or replace function public.practice_row_visible(p_group uuid, p_supervisor uuid, p_creator uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(public.mfa_ok() and (
    public.my_role() in ('admin', 'deputy', 'director', 'educator')
    or p_supervisor = auth.uid() or p_creator = auth.uid()
    or exists (select 1 from groups g where g.id = p_group and g.homeroom_teacher_id = auth.uid())
    or exists (select 1 from profiles s where s.id = auth.uid() and s.role = 'student' and s.group_id = p_group)
    or exists (select 1 from profiles pa join profiles ch on ch.id = pa.child_id
               where pa.id = auth.uid() and pa.role = 'parent' and ch.group_id = p_group)
  ), false)
$$;

-- видеть практику: те, кто ведёт; студенты группы и их родители; куратор группы; директор и воспитательная часть
create or replace function public.practice_can_view(p_practice uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(public.mfa_ok() and (
    public.practice_can_manage(p_practice)
    or public.my_role() in ('director', 'educator')
    or exists (
      select 1 from practices p
      join groups g on g.id = p.group_id
      where p.id = p_practice and (
        g.homeroom_teacher_id = auth.uid()
        or exists (select 1 from profiles s where s.id = auth.uid() and s.role = 'student' and s.group_id = p.group_id)
        or exists (select 1 from profiles pa join profiles ch on ch.id = pa.child_id
                   where pa.id = auth.uid() and pa.role = 'parent' and ch.group_id = p.group_id)
      ))
  ), false)
$$;
-- дневник конкретного студента: сам, его родитель, кто ведёт практику, куратор, директор/воспитательная
create or replace function public.practice_can_view_student(p_practice uuid, p_student uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(public.mfa_ok() and (
    p_student = auth.uid()
    or p_student = (select child_id from profiles where id = auth.uid() and role = 'parent')
    or public.practice_can_manage(p_practice)
    or public.is_curator_of(p_student)
    or public.my_role() in ('director', 'educator')
  ), false)
$$;

-- ---------- политики ----------
drop policy if exists practices_select on public.practices;
create policy practices_select on public.practices for select to authenticated
  using (public.practice_row_visible(group_id, supervisor_id, created_by));
drop policy if exists practices_insert on public.practices;
create policy practices_insert on public.practices for insert to authenticated
  with check (created_by = auth.uid() and public.practice_can_create(group_id));
drop policy if exists practices_update on public.practices;
create policy practices_update on public.practices for update to authenticated
  using (public.practice_can_manage(id)) with check (public.practice_can_create(group_id) or public.my_role() in ('admin', 'deputy') or supervisor_id = auth.uid());
drop policy if exists practices_delete on public.practices;
create policy practices_delete on public.practices for delete to authenticated using (public.practice_can_manage(id));

drop policy if exists practice_sessions_select on public.practice_sessions;
create policy practice_sessions_select on public.practice_sessions for select to authenticated using (public.practice_can_view(practice_id));
drop policy if exists practice_sessions_write on public.practice_sessions;
create policy practice_sessions_write on public.practice_sessions for all to authenticated
  using (public.practice_can_manage(practice_id)) with check (public.practice_can_manage(practice_id));

drop policy if exists practice_entries_select on public.practice_entries;
create policy practice_entries_select on public.practice_entries for select to authenticated
  using (public.practice_can_view_student(practice_id, student_id));
drop policy if exists practice_entries_insert on public.practice_entries;
create policy practice_entries_insert on public.practice_entries for insert to authenticated
  with check (student_id = auth.uid() and public.my_role() = 'student' and public.practice_can_view(practice_id));
drop policy if exists practice_entries_update on public.practice_entries;
create policy practice_entries_update on public.practice_entries for update to authenticated
  using (student_id = auth.uid() or public.practice_can_manage(practice_id))
  with check (student_id = auth.uid() or public.practice_can_manage(practice_id));
drop policy if exists practice_entries_delete on public.practice_entries;
create policy practice_entries_delete on public.practice_entries for delete to authenticated
  using (student_id = auth.uid());

drop policy if exists practice_results_select on public.practice_results;
create policy practice_results_select on public.practice_results for select to authenticated
  using (public.practice_can_view_student(practice_id, student_id));
drop policy if exists practice_results_write on public.practice_results;
create policy practice_results_write on public.practice_results for all to authenticated
  using (public.practice_can_manage(practice_id)) with check (public.practice_can_manage(practice_id));

do $$ declare t text; begin
  foreach t in array array['practices', 'practice_sessions', 'practice_entries', 'practice_results'] loop
    execute format('drop policy if exists mfa_gate on public.%I', t);
    execute format('create policy mfa_gate on public.%I as restrictive for all to authenticated using ((select public.mfa_ok())) with check ((select public.mfa_ok()))', t);
  end loop;
end $$;

-- ---------- правила ----------
-- занятие плана — в пределах дат практики
create or replace function public.practice_sessions_guard()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare p record;
begin
  select starts_on, ends_on into p from practices where id = new.practice_id;
  if new.on_date < p.starts_on or new.on_date > p.ends_on then
    raise exception 'Дата должна быть в пределах практики' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists practice_sessions_guard on public.practice_sessions;
create trigger practice_sessions_guard before insert or update on public.practice_sessions
  for each row execute function public.practice_sessions_guard();

-- запись дневника: студент группы, в пределах практики и не в будущем; после итога — закрыто;
-- студент меняет только свою запись (не замечание), руководитель — только замечание
create or replace function public.practice_entries_guard()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  p record;
  today date := (now() at time zone 'Asia/Almaty')::date;
  st uuid := coalesce(new.student_id, old.student_id);
  pid uuid := coalesce(new.practice_id, old.practice_id);
begin
  if auth.uid() is null then return coalesce(new, old); end if; -- сервер (демо-данные)
  select * into p from practices where id = pid;
  if tg_op <> 'DELETE' and st = auth.uid() then
    if not exists (select 1 from profiles where id = st and role = 'student' and group_id = p.group_id) then
      raise exception 'Эта практика не вашей группы' using errcode = '42501';
    end if;
    if new.on_date < p.starts_on or new.on_date > p.ends_on then
      raise exception 'Дата должна быть в пределах практики' using errcode = 'P0001';
    end if;
    if new.on_date > today then
      raise exception 'Нельзя заполнять дневник на будущие дни' using errcode = 'P0001';
    end if;
    if new.session_id is not null and not exists (select 1 from practice_sessions s where s.id = new.session_id and s.practice_id = pid) then
      new.session_id := null;
    end if;
  end if;
  if exists (select 1 from practice_results r where r.practice_id = pid and r.student_id = st) and st = auth.uid() then
    raise exception 'Итог практики уже выставлен — дневник закрыт' using errcode = 'P0001';
  end if;
  if tg_op = 'UPDATE' then
    if new.student_id <> old.student_id or new.practice_id <> old.practice_id then
      raise exception 'Нельзя переносить запись' using errcode = 'P0001';
    end if;
    if st = auth.uid() then
      new.supervisor_note := old.supervisor_note; new.noted_by := old.noted_by; new.noted_at := old.noted_at;
    else
      if (to_jsonb(new) - 'supervisor_note' - 'noted_by' - 'noted_at' - 'updated_at') is distinct from (to_jsonb(old) - 'supervisor_note' - 'noted_by' - 'noted_at' - 'updated_at') then
        raise exception 'Руководитель может оставить только замечание' using errcode = 'P0001';
      end if;
      new.noted_by := case when nullif(btrim(coalesce(new.supervisor_note, '')), '') is null then null else auth.uid() end;
      new.noted_at := case when new.noted_by is null then null else now() end;
    end if;
    new.updated_at := now();
  elsif tg_op = 'INSERT' then
    new.supervisor_note := null; new.noted_by := null; new.noted_at := null;
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists practice_entries_guard on public.practice_entries;
create trigger practice_entries_guard before insert or update or delete on public.practice_entries
  for each row execute function public.practice_entries_guard();

-- итог: студент этой группы; для «оценки» — балл обязателен; кто и когда — ставит база; уведомление
create or replace function public.practice_results_guard()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare p record;
begin
  select * into p from practices where id = new.practice_id;
  if not exists (select 1 from profiles where id = new.student_id and role = 'student' and group_id = p.group_id) then
    raise exception 'Студент не из этой группы' using errcode = 'P0001';
  end if;
  if p.result_type = 'grade' and new.score is null then
    raise exception 'Для этой практики нужна оценка (0–100)' using errcode = 'P0001';
  end if;
  if p.result_type = 'grade' then new.passed := new.score >= public.pass_min(); end if;
  if auth.uid() is not null then new.set_by := auth.uid(); new.set_at := now(); end if;
  return new;
end $$;
drop trigger if exists practice_results_guard on public.practice_results;
create trigger practice_results_guard before insert or update on public.practice_results
  for each row execute function public.practice_results_guard();

create or replace function public.practice_results_notify()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare t text;
begin
  if auth.uid() is null then return new; end if;
  select title into t from practices where id = new.practice_id;
  perform notify_student_and_parents(new.student_id,
    case when new.passed then 'Практика зачтена' else 'Практика не зачтена' end,
    coalesce(t, 'Практика') || coalesce(' · ' || new.score || ' б.', ''), '/practice/' || new.practice_id);
  return new;
end $$;
drop trigger if exists practice_results_notify on public.practice_results;
create trigger practice_results_notify after insert or update of passed, score on public.practice_results
  for each row execute function public.practice_results_notify();

-- новая практика — студентам группы
create or replace function public.practices_notify()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then return new; end if;
  insert into notifications (user_id, title, message, link)
  select s.id, 'Назначена практика', new.title || ' · ' || to_char(new.starts_on, 'DD.MM') || '–' || to_char(new.ends_on, 'DD.MM'), '/practice/' || new.id
  from profiles s where s.role = 'student' and s.group_id = new.group_id;
  return new;
end $$;
drop trigger if exists practices_notify on public.practices;
create trigger practices_notify after insert on public.practices
  for each row execute function public.practices_notify();

drop trigger if exists practices_rate on public.practices;
create trigger practices_rate before insert on public.practices
  for each row execute function public.enforce_rate_limit('created_by', '3600', '20', 'Слишком много практик за час. Попробуйте позже.');
drop trigger if exists practice_entries_rate on public.practice_entries;
create trigger practice_entries_rate before insert on public.practice_entries
  for each row execute function public.enforce_rate_limit('student_id', '3600', '40', 'Слишком много записей за час. Попробуйте позже.');

revoke execute on function public.practice_can_create(uuid), public.practice_can_manage(uuid), public.practice_can_view(uuid),
  public.practice_can_view_student(uuid, uuid), public.practice_row_visible(uuid, uuid, uuid) from public, anon;
grant execute on function public.practice_can_create(uuid), public.practice_can_manage(uuid), public.practice_can_view(uuid),
  public.practice_can_view_student(uuid, uuid), public.practice_row_visible(uuid, uuid, uuid) to authenticated;
revoke execute on function public.practice_sessions_guard(), public.practice_entries_guard(), public.practice_results_guard(),
  public.practice_results_notify(), public.practices_notify() from public, anon, authenticated;

notify pgrst, 'reload schema';
