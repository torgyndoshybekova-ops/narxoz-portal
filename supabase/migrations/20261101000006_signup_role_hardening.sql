-- Защита регистрации: роль, группу и ребёнка берём только из app_metadata.
-- app_metadata может задать лишь сервер (ключ service_role) — наш /api/auth/register после проверки кода приглашения.
-- user_metadata пользователь заполняет сам при обычном signUp, поэтому ему больше не доверяем:
-- раньше через публичный API можно было зарегистрироваться сразу «администратором».
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  app jsonb := coalesce(new.raw_app_meta_data, '{}'::jsonb);
  r text := coalesce(nullif(app->>'role', ''), 'student');
begin
  insert into public.profiles (id, email, full_name, role, group_id, child_id)
  values (
    new.id,
    case when r in ('student', 'parent') then public.mask_email(new.email) else new.email end,
    new.raw_user_meta_data->>'full_name',
    r,
    nullif(app->>'group_id', '')::uuid,
    nullif(app->>'child_id', '')::uuid
  );
  insert into public.profile_private (id, email) values (new.id, new.email)
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;

notify pgrst, 'reload schema';
