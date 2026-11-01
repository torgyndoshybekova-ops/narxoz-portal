-- ИИ-учитель: сохранённые уроки и задания от преподавателей.
-- Студент читает свои уроки, но писать в них не может: шаги, ответы и баллы сохраняет сервер
-- (с ключом service_role), поэтому подделать результат через API нельзя.

create table if not exists public.ai_assignments (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  group_id uuid not null references public.groups(id) on delete cascade,
  subject text not null check (char_length(subject) between 1 and 100),
  topic text not null check (char_length(topic) between 1 and 200),
  note text check (char_length(note) <= 500),
  due_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists ai_assignments_group_idx on public.ai_assignments (group_id, created_at desc);
alter table public.ai_assignments enable row level security;

create table if not exists public.ai_lessons (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  assignment_id uuid references public.ai_assignments(id) on delete set null,
  subject text not null default '',
  topic text not null,
  plan jsonb not null default '[]'::jsonb,
  steps jsonb not null default '[]'::jsonb,   -- [{title, explain, example, question, options, correct, why, picked}]
  current int not null default 0,
  score int not null default 0,
  mistakes jsonb not null default '[]'::jsonb,
  done boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  finished_at timestamptz
);
create index if not exists ai_lessons_user_idx on public.ai_lessons (user_id, updated_at desc);
create index if not exists ai_lessons_assignment_idx on public.ai_lessons (assignment_id);
alter table public.ai_lessons enable row level security;

-- задание: создаёт преподаватель, который ведёт эту группу (или админ)
drop policy if exists ai_assignments_insert on public.ai_assignments;
create policy ai_assignments_insert on public.ai_assignments for insert to authenticated
  with check (
    teacher_id = auth.uid() and (
      public.my_role() = 'admin'
      or exists (select 1 from public.teacher_subjects ts where ts.teacher_id = auth.uid() and ts.group_id = ai_assignments.group_id)
    )
  );

-- видят: автор, админ, студенты группы и их родители
drop policy if exists ai_assignments_select on public.ai_assignments;
create policy ai_assignments_select on public.ai_assignments for select to authenticated
  using (
    teacher_id = auth.uid()
    or public.my_role() = 'admin'
    or exists (select 1 from public.profiles me where me.id = auth.uid() and me.group_id = ai_assignments.group_id)
    or exists (
      select 1 from public.profiles me join public.profiles ch on ch.id = me.child_id
      where me.id = auth.uid() and ch.group_id = ai_assignments.group_id
    )
  );

drop policy if exists ai_assignments_delete on public.ai_assignments;
create policy ai_assignments_delete on public.ai_assignments for delete to authenticated
  using (teacher_id = auth.uid() or public.my_role() = 'admin');

-- уроки видят: сам студент, родитель, автор задания, админ. Записи — только сервер.
drop policy if exists ai_lessons_select on public.ai_lessons;
create policy ai_lessons_select on public.ai_lessons for select to authenticated
  using (
    user_id = auth.uid()
    or public.my_role() = 'admin'
    or exists (select 1 from public.profiles me where me.id = auth.uid() and me.child_id = ai_lessons.user_id)
    or exists (select 1 from public.ai_assignments a where a.id = ai_lessons.assignment_id and a.teacher_id = auth.uid())
  );

-- уведомление студентам группы о новом задании
create or replace function public.notify_ai_assignment()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_teacher text;
begin
  select coalesce(full_name, 'Преподаватель') into v_teacher from public.profiles where id = new.teacher_id;
  insert into public.notifications (user_id, title, message, link)
  select p.id, 'Новый урок от ИИ-учителя',
         v_teacher || ': «' || new.topic || '» (' || new.subject || ')',
         '/ai?a=' || new.id
  from public.profiles p
  where p.group_id = new.group_id and p.role = 'student';
  return new;
end;
$$;
drop trigger if exists ai_assignment_notify on public.ai_assignments;
create trigger ai_assignment_notify after insert on public.ai_assignments
  for each row execute function public.notify_ai_assignment();

-- не больше 10 заданий в час от одного преподавателя
drop trigger if exists ai_assignments_rate_limit on public.ai_assignments;
create trigger ai_assignments_rate_limit before insert on public.ai_assignments
  for each row execute function public.enforce_rate_limit('teacher_id', '3600', '10', 'Слишком много заданий за час. Попробуйте позже.');

notify pgrst, 'reload schema';
