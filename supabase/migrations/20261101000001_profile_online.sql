-- Индикатор «в сети»: пользователь может отключить его в профиле.
alter table public.profile_about add column if not exists show_online boolean not null default true;
notify pgrst, 'reload schema';
