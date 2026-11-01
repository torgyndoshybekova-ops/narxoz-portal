-- Защита от спама и повторный аудит.
-- 1) Ограничения частоты на все действия пользователей, которые ещё не были ограничены
--    (часть из них порождает уведомления другим людям).
-- 2) Предельная длина текстов на уровне БД (раньше её проверял только интерфейс).
-- 3) Завуч и регистратор меняют у студента только группу и признак старосты — не имя, аватар и прочее.

-- ---------- 1. частота ----------
drop trigger if exists praises_rate_limit on public.praises;
create trigger praises_rate_limit before insert on public.praises
  for each row execute function public.enforce_rate_limit('sender_id', '3600', '40', 'Слишком много похвал за час. Попробуйте позже.');

drop trigger if exists message_reactions_rate_limit on public.message_reactions;
create trigger message_reactions_rate_limit before insert on public.message_reactions
  for each row execute function public.enforce_rate_limit('user_id', '60', '60', 'Слишком много реакций. Подождите минуту.');
drop trigger if exists dm_reactions_rate_limit on public.direct_message_reactions;
create trigger dm_reactions_rate_limit before insert on public.direct_message_reactions
  for each row execute function public.enforce_rate_limit('user_id', '60', '60', 'Слишком много реакций. Подождите минуту.');

drop trigger if exists event_likes_rate_limit on public.event_likes;
create trigger event_likes_rate_limit before insert on public.event_likes
  for each row execute function public.enforce_rate_limit('user_id', '60', '60', 'Слишком много действий. Подождите минуту.');
drop trigger if exists event_going_rate_limit on public.event_going;
create trigger event_going_rate_limit before insert on public.event_going
  for each row execute function public.enforce_rate_limit('user_id', '60', '30', 'Слишком много действий. Подождите минуту.');

drop trigger if exists communities_rate_limit on public.communities;
create trigger communities_rate_limit before insert on public.communities
  for each row execute function public.enforce_rate_limit('created_by', '86400', '5', 'Слишком много сообществ за сутки. Попробуйте завтра.');
drop trigger if exists channels_rate_limit on public.channels;
create trigger channels_rate_limit before insert on public.channels
  for each row execute function public.enforce_rate_limit('created_by', '3600', '10', 'Слишком много новых чатов за час. Попробуйте позже.');

drop trigger if exists invite_codes_rate_limit on public.invite_codes;
create trigger invite_codes_rate_limit before insert on public.invite_codes
  for each row execute function public.enforce_rate_limit('created_by', '3600', '30', 'Слишком много кодов за час. Попробуйте позже.');

drop trigger if exists theses_rate_limit on public.theses;
create trigger theses_rate_limit before insert on public.theses
  for each row execute function public.enforce_rate_limit('student_id', '86400', '5', 'Слишком много заявок на дипломную за сутки.');

-- библиотека: «запросил — отменил — запросил» по кругу засыпал бы библиотекаря уведомлениями
create or replace function public.book_loans_rate_limit()
returns trigger language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if auth.uid() is null then return new; end if;
  select count(*) into n from public.book_loans
  where student_id = new.student_id and requested_at > now() - interval '1 hour';
  if n >= 15 then
    raise exception 'Слишком много запросов книг за час. Попробуйте позже.' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists book_loans_rate_limit on public.book_loans;
create trigger book_loans_rate_limit before insert on public.book_loans
  for each row execute function public.book_loans_rate_limit();

-- ---------- 2. длина текстов (not valid — старые строки не проверяем, новые — да) ----------
do $$
declare r record;
begin
  for r in select * from (values
    ('profiles', 'full_name', 100),
    ('profiles', 'chat_background', 200),
    ('homework', 'title', 200),
    ('homework', 'description', 5000),
    ('homework_submissions', 'answer_text', 10000),
    ('homework_submissions', 'feedback', 2000),
    ('homework_submissions', 'file_name', 255),
    ('praises', 'comment', 500),
    ('theses', 'title', 300),
    ('theses', 'description', 5000),
    ('theses', 'reject_reason', 1000),
    ('theses', 'defense_comment', 2000),
    ('thesis_milestones', 'title', 200),
    ('channels', 'name', 100),
    ('channels', 'description', 500),
    ('messages', 'file_name', 255),
    ('direct_messages', 'file_name', 255),
    ('groups', 'name', 50),
    ('subjects', 'name', 150),
    ('keys', 'room', 50),
    ('keys', 'description', 500),
    ('shifts', 'notes', 2000),
    ('books', 'title', 300),
    ('books', 'author', 300)
  ) as t(tbl, col, n) loop
    execute format('alter table public.%I drop constraint if exists %I', r.tbl, r.tbl || '_' || r.col || '_len');
    execute format('alter table public.%I add constraint %I check (%I is null or char_length(%I) <= %s) not valid',
      r.tbl, r.tbl || '_' || r.col || '_len', r.col, r.col, r.n);
  end loop;
end $$;

-- аватар — только файл из нашего хранилища (чужая ссылка ломала бы страницы у всех, кто видит профиль)
alter table public.profiles drop constraint if exists profiles_avatar_url_storage;
alter table public.profiles add constraint profiles_avatar_url_storage
  check (avatar_url is null or avatar_url = '' or avatar_url like '%/storage/v1/object/public/avatars/%') not valid;

-- ---------- 3. правка чужого профиля ----------
create or replace function public.protect_profile_fields()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare
  k text;
  allowed text[] := '{}';
  me text := public.my_role();
begin
  if auth.uid() is null or me = 'admin' then
    return new;
  end if;
  -- завуч и регистратор у студента могут менять только группу и признак старосты — больше ничего
  if old.id <> auth.uid() then
    if me in ('deputy', 'registrar') and old.role = 'student' then
      if (to_jsonb(new) - 'group_id' - 'is_group_monitor') is distinct from (to_jsonb(old) - 'group_id' - 'is_group_monitor') then
        raise exception 'Можно изменить только группу и признак старосты' using errcode = '42501';
      end if;
      return new;
    end if;
    raise exception 'Нельзя менять чужой профиль' using errcode = '42501';
  end if;
  if current_setting('app.bump_streak', true) = 'on' then
    allowed := array['streak_count', 'longest_streak', 'last_active_date'];
  end if;
  foreach k in array array['role','group_id','is_group_monitor','child_id','email','streak_count','longest_streak','last_active_date'] loop
    if not (k = any(allowed)) and (to_jsonb(new) -> k) is distinct from (to_jsonb(old) -> k) then
      raise exception 'Нельзя менять поле % в своём профиле', k;
    end if;
  end loop;
  return new;
end;
$$;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;

notify pgrst, 'reload schema';
