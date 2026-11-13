-- Портфолио выпускника.
--  • Автоматическая часть — функция portfolio_summary(): средний балл и зачётка, курсовые и дипломная,
--    мероприятия и баллы активности, похвалы, посещаемость, ИИ-уроки. Ничего вводить не нужно.
--  • Свои достижения — таблица portfolio_items: студент добавляет сертификаты, курсы, олимпиады, проекты
--    (с файлом), куратор / воспитательная часть подтверждают («проверено»).
-- Видят: сам студент, его родитель, куратор группы, администрация (админ, завучи, директор).

set lock_timeout = '5s';

create or replace function public.portfolio_can_view(p_student uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  -- coalesce: «не родитель» даёт NULL, а NULL в «if not …» молча пропускал бы проверку
  select coalesce(public.mfa_ok() and (
    p_student = auth.uid()
    or p_student = (select child_id from profiles where id = auth.uid() and role = 'parent')
    or public.is_curator_of(p_student)
    or public.my_role() in ('admin', 'deputy', 'educator', 'director')
  ), false)
$$;

create or replace function public.portfolio_can_verify(p_student uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(public.mfa_ok() and (public.is_curator_of(p_student) or public.my_role() in ('admin', 'deputy', 'educator')), false)
$$;

-- ---------- свои достижения ----------
create table if not exists public.portfolio_items (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('certificate', 'course', 'olympiad', 'competition', 'project', 'volunteer', 'other')),
  title text not null check (char_length(btrim(title)) between 2 and 200),
  issuer text check (issuer is null or char_length(issuer) <= 200),
  issued_on date check (issued_on is null or issued_on <= current_date + 1),
  url text check (url is null or (char_length(url) <= 500 and url ~* '^https?://[^\s"''<>]+$')),
  file_path text check (file_path is null or char_length(file_path) <= 300),
  note text check (note is null or char_length(note) <= 1000),
  verified_by uuid references public.profiles(id) on delete set null,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.portfolio_items enable row level security;
create index if not exists portfolio_items_student_idx on public.portfolio_items (student_id, issued_on desc);

drop policy if exists portfolio_items_select on public.portfolio_items;
create policy portfolio_items_select on public.portfolio_items for select to authenticated
  using (public.portfolio_can_view(student_id));
drop policy if exists portfolio_items_insert on public.portfolio_items;
create policy portfolio_items_insert on public.portfolio_items for insert to authenticated
  with check (student_id = auth.uid() and public.my_role() = 'student'
              and (file_path is null or split_part(file_path, '/', 1) = auth.uid()::text));
drop policy if exists portfolio_items_update on public.portfolio_items;
create policy portfolio_items_update on public.portfolio_items for update to authenticated
  using (student_id = auth.uid() or public.portfolio_can_verify(student_id))
  with check (student_id = auth.uid() or public.portfolio_can_verify(student_id));
drop policy if exists portfolio_items_delete on public.portfolio_items;
create policy portfolio_items_delete on public.portfolio_items for delete to authenticated
  using (student_id = auth.uid() or public.my_role() = 'admin');
drop policy if exists mfa_gate on public.portfolio_items;
create policy mfa_gate on public.portfolio_items as restrictive for all to authenticated
  using ((select public.mfa_ok())) with check ((select public.mfa_ok()));

-- студент меняет только своё содержимое (и тогда отметка «проверено» снимается);
-- куратор меняет только отметку «проверено» — кто и когда ставит база
create or replace function public.portfolio_items_guard()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then return new; end if;
  if tg_op = 'INSERT' then
    new.verified_by := null; new.verified_at := null;
    return new;
  end if;
  if new.student_id <> old.student_id then
    raise exception 'Нельзя переносить достижение другому студенту' using errcode = 'P0001';
  end if;
  if old.student_id = auth.uid() then
    -- своё: отметку ставить нельзя; изменил содержание — отметка снимается
    if (to_jsonb(new) - 'verified_by' - 'verified_at' - 'updated_at') is distinct from (to_jsonb(old) - 'verified_by' - 'verified_at' - 'updated_at') then
      new.verified_by := null; new.verified_at := null;
    else
      new.verified_by := old.verified_by; new.verified_at := old.verified_at;
    end if;
    if new.file_path is distinct from old.file_path and new.file_path is not null
       and split_part(new.file_path, '/', 1) <> auth.uid()::text then
      raise exception 'Файл должен быть из вашей папки' using errcode = 'P0001';
    end if;
  else
    -- проверяющий: только отметка
    if (to_jsonb(new) - 'verified_by' - 'verified_at' - 'updated_at') is distinct from (to_jsonb(old) - 'verified_by' - 'verified_at' - 'updated_at') then
      raise exception 'Можно только подтвердить или снять подтверждение' using errcode = 'P0001';
    end if;
    if new.verified_at is not null and old.verified_at is null then
      new.verified_by := auth.uid(); new.verified_at := now();
    elsif new.verified_at is null then
      new.verified_by := null;
    else
      new.verified_by := old.verified_by; new.verified_at := old.verified_at;
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
revoke execute on function public.portfolio_items_guard() from public, anon, authenticated;
drop trigger if exists portfolio_items_guard on public.portfolio_items;
create trigger portfolio_items_guard before insert or update on public.portfolio_items
  for each row execute function public.portfolio_items_guard();

drop trigger if exists portfolio_items_rate on public.portfolio_items;
create trigger portfolio_items_rate before insert on public.portfolio_items
  for each row execute function public.enforce_rate_limit('student_id', '3600', '30', 'Слишком много достижений за час. Попробуйте позже.');

-- ---------- файлы (сертификаты): закрытый бакет ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('portfolio', 'portfolio', false, 5242880, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do nothing;
drop policy if exists portfolio_files_insert on storage.objects;
create policy portfolio_files_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'portfolio' and (storage.foldername(name))[1] = auth.uid()::text and public.my_role() = 'student'
);
drop policy if exists portfolio_files_select on storage.objects;
create policy portfolio_files_select on storage.objects for select to authenticated using (
  bucket_id = 'portfolio' and public.portfolio_can_view(((storage.foldername(name))[1])::uuid)
);
drop policy if exists portfolio_files_delete on storage.objects;
create policy portfolio_files_delete on storage.objects for delete to authenticated using (
  bucket_id = 'portfolio' and (storage.foldername(name))[1] = auth.uid()::text
);

-- ---------- автоматическая часть ----------
create or replace function public.portfolio_summary(p_student uuid)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  res jsonb;
  pm int := public.pass_min();
begin
  if not coalesce(public.portfolio_can_view(p_student), false) then
    raise exception 'Нет доступа к портфолио' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'student', (select jsonb_build_object('name', p.full_name, 'group', g.name, 'avatar', p.avatar_url)
                from profiles p left join groups g on g.id = p.group_id where p.id = p_student and p.role = 'student'),
    'gpa', (select round(avg(value)::numeric, 1) from final_grades where student_id = p_student and period_type = 'semester'),
    'finals', (select count(*) from final_grades where student_id = p_student and period_type = 'semester'),
    'debts', (select count(*) from final_grades where student_id = p_student and period_type = 'semester' and value < pm),
    'excellent', (select count(*) from final_grades where student_id = p_student and period_type = 'semester' and value >= 90),
    'by_year', coalesce((select jsonb_agg(jsonb_build_object('year', academic_year, 'avg', a, 'n', n) order by academic_year)
                 from (select academic_year, round(avg(value)::numeric, 1) as a, count(*) as n from final_grades
                       where student_id = p_student and period_type = 'semester' group by academic_year) y), '[]'::jsonb),
    'top', coalesce((select jsonb_agg(jsonb_build_object('subject', s.name, 'value', t.v) order by t.v desc)
                 from (select subject_id, max(value) as v from final_grades
                       where student_id = p_student and period_type = 'semester' group by subject_id order by max(value) desc limit 3) t
                 join subjects s on s.id = t.subject_id), '[]'::jsonb),
    'attendance', (select case when count(*) = 0 then null
                   else round(100.0 * count(*) filter (where status in ('present', 'late', 'excused')) / count(*)) end
                   from attendance where student_id = p_student),
    'course_works', coalesce((select jsonb_agg(jsonb_build_object('title', c.title, 'subject', s.name, 'grade', c.grade, 'year', c.academic_year, 'status', c.status)
                 order by c.academic_year desc, c.semester desc)
                 from course_works c left join subjects s on s.id = c.subject_id where c.student_id = p_student), '[]'::jsonb),
    'thesis', (select jsonb_build_object('title', title, 'grade', defense_grade, 'status', status, 'year', academic_year)
               from theses where student_id = p_student order by created_at desc limit 1),
    'events', jsonb_build_object(
      'count', (select count(*) from event_checkins where user_id = p_student),
      'points', (select coalesce(sum(e.points), 0) from event_checkins c join events e on e.id = c.event_id where c.user_id = p_student),
      'list', coalesce((select jsonb_agg(jsonb_build_object('title', x.title, 'kind', x.kind, 'date', x.starts_at, 'points', x.points) order by x.starts_at desc)
                 from (select e.title, e.kind, e.starts_at, e.points from event_checkins c join events e on e.id = c.event_id
                       where c.user_id = p_student order by e.starts_at desc limit 12) x), '[]'::jsonb)),
    'praises', jsonb_build_object(
      'count', (select count(*) from praises where student_id = p_student),
      'list', coalesce((select jsonb_agg(jsonb_build_object('kind', x.kind, 'comment', x.comment, 'from', x.full_name, 'date', x.created_at) order by x.created_at desc)
                 from (select pr.kind, pr.comment, pr.created_at, pf.full_name from praises pr left join profiles pf on pf.id = pr.sender_id
                       where pr.student_id = p_student order by pr.created_at desc limit 6) x), '[]'::jsonb)),
    'ai', jsonb_build_object(
      'done', (select count(*) from ai_lessons where user_id = p_student and done),
      'avg', (select round(avg(100.0 * score / nullif(jsonb_array_length(plan), 0))) from ai_lessons where user_id = p_student and done))
  ) into res;
  return res;
end $$;

revoke execute on function public.portfolio_can_view(uuid), public.portfolio_can_verify(uuid), public.portfolio_summary(uuid) from public, anon;
grant execute on function public.portfolio_can_view(uuid), public.portfolio_can_verify(uuid), public.portfolio_summary(uuid) to authenticated;

notify pgrst, 'reload schema';
