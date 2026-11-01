-- Исправление: Supabase (GoTrue) при admin.createUser сначала создаёт пользователя,
-- а app_metadata записывает отдельным UPDATE. Поэтому триггер на INSERT видел пустую роль
-- и создавал «студента». Этот триггер досинхронизирует профиль, когда сервер записал роль.
-- app_metadata меняет только сервер с ключом service_role, поэтому подделать роль нельзя.
create or replace function public.sync_profile_from_app_meta()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  app jsonb := coalesce(new.raw_app_meta_data, '{}'::jsonb);
  r text := nullif(app->>'role', '');
begin
  if r is null then
    return new;
  end if;
  update public.profiles p set
    role = r,
    group_id = nullif(app->>'group_id', '')::uuid,
    child_id = nullif(app->>'child_id', '')::uuid,
    email = case when r in ('student', 'parent') then public.mask_email(new.email) else new.email end
  where p.id = new.id
    and (p.role is distinct from r
      or p.group_id is distinct from nullif(app->>'group_id', '')::uuid
      or p.child_id is distinct from nullif(app->>'child_id', '')::uuid);
  return new;
end;
$$;

drop trigger if exists on_auth_user_app_meta on auth.users;
create trigger on_auth_user_app_meta
  after update of raw_app_meta_data on auth.users
  for each row
  when (new.raw_app_meta_data is distinct from old.raw_app_meta_data)
  execute function public.sync_profile_from_app_meta();
