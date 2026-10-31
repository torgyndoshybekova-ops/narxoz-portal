-- Публичный профиль: «О себе» и приватность.
-- Описание хранится отдельно от profiles (там читать могут все), поэтому скрыть его можно на уровне БД.
create table if not exists public.profile_about (
  id uuid primary key references public.profiles(id) on delete cascade,
  bio text not null default '' check (char_length(bio) <= 300),
  -- кто видит «О себе» и активность: college — все в колледже, group — моя группа и преподаватели, private — только я и админ
  visibility text not null default 'college' check (visibility in ('college', 'group', 'private')),
  show_activity boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.profile_about enable row level security;

create or replace function public.can_view_about(target uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select
    auth.uid() is not null and (
      auth.uid() = target
      or public.my_role() = 'admin'
      or coalesce((select a.visibility from public.profile_about a where a.id = target), 'college') = 'college'
      or (
        coalesce((select a.visibility from public.profile_about a where a.id = target), 'college') = 'group'
        and (
          public.my_role() = 'teacher'
          or exists (
            select 1 from public.profiles me, public.profiles t
            where me.id = auth.uid() and t.id = target
              and me.group_id is not null and me.group_id = t.group_id
          )
        )
      )
    );
$$;
grant execute on function public.can_view_about(uuid) to authenticated;

drop policy if exists profile_about_select on public.profile_about;
create policy profile_about_select on public.profile_about for select to authenticated
  using (public.can_view_about(id));

drop policy if exists profile_about_insert on public.profile_about;
create policy profile_about_insert on public.profile_about for insert to authenticated
  with check (id = auth.uid());

drop policy if exists profile_about_update on public.profile_about;
create policy profile_about_update on public.profile_about for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create or replace function public.profile_about_touch()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists profile_about_touch on public.profile_about;
create trigger profile_about_touch before update on public.profile_about
  for each row execute function public.profile_about_touch();

notify pgrst, 'reload schema';
