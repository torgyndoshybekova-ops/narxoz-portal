-- Тонкая настройка фона портала (цвета, градиент, картинка, затемнение, узор, акцент).
alter table public.profiles add column if not exists bg_settings jsonb not null default '{}'::jsonb;
alter table public.profiles drop constraint if exists profiles_bg_settings_size;
alter table public.profiles add constraint profiles_bg_settings_size check (pg_column_size(bg_settings) < 2000);
notify pgrst, 'reload schema';
