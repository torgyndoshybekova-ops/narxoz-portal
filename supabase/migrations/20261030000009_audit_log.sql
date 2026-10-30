-- Журнал действий: кто, когда и что менял в оценках, посещаемости, расписании, назначениях,
-- кодах приглашений, группах и ролях. Пишется триггерами, поэтому подделать или обойти его
-- из интерфейса нельзя; читать может только администратор, изменять журнал не может никто.

create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id uuid references public.profiles(id) on delete set null,
  actor_role text,
  table_name text not null,
  action text not null check (action in ('INSERT', 'UPDATE', 'DELETE')),
  row_id uuid,
  details jsonb
);
create index if not exists audit_log_at_idx on public.audit_log (at desc);
create index if not exists audit_log_table_idx on public.audit_log (table_name, at desc);
alter table public.audit_log enable row level security;

drop policy if exists audit_log_select_admin on public.audit_log;
create policy audit_log_select_admin on public.audit_log for select to authenticated
  using (public.my_role() = 'admin');
-- политик на insert/update/delete нет: писать может только триггер (security definer)

create or replace function public.audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  o jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  n jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  d jsonb;
  rid uuid;
  skip text[] := array['updated_at', 'created_at'];
begin
  if tg_op = 'UPDATE' then
    select coalesce(jsonb_object_agg(k, jsonb_build_object('from', o -> k, 'to', n -> k)), '{}'::jsonb)
      into d
    from jsonb_object_keys(n) as k
    where (o -> k) is distinct from (n -> k) and not (k = any (skip));
    if d = '{}'::jsonb then return new; end if;
    -- в профилях журналируем только роль, группу, связь с ребёнком и старосту
    if tg_table_name = 'profiles'
       and not (d ?| array['role', 'group_id', 'child_id', 'is_group_monitor']) then
      return new;
    end if;
  else
    d := coalesce(o, n) - skip;
  end if;

  rid := (coalesce(n, o) ->> 'id')::uuid;
  insert into public.audit_log (actor_id, actor_role, table_name, action, row_id, details)
  values (auth.uid(), public.my_role(), tg_table_name, tg_op, rid, d);

  return case when tg_op = 'DELETE' then old else new end;
end $$;

do $$
declare t text;
begin
  foreach t in array array['grades', 'attendance', 'profiles', 'teacher_subjects', 'lessons', 'invite_codes', 'groups'] loop
    execute format('drop trigger if exists audit_%1$s on public.%1$I', t);
    execute format(
      'create trigger audit_%1$s after insert or update or delete on public.%1$I for each row execute function public.audit_row()', t);
  end loop;
end $$;

notify pgrst, 'reload schema';
