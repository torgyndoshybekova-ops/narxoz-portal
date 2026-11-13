-- Аудит №4: практика и файлы портфолио.
--  1) Практику нельзя «перенести» на чужую группу: группу меняет только завуч/админ и только пока нет записей и итогов.
--     Автора менять нельзя. Руководителем может быть только преподаватель, завуч или админ
--     (иначе можно было назначить руководителем студента, и он выставил бы итог сам себе).
--  2) Правило чтения файлов портфолио не падает на «не-UUID» папке (раньше ошибка 22P02 ломала весь SELECT).
set lock_timeout = '5s';

create or replace function public.practices_guard()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  -- служебные операции (SQL Editor, сиды) без пользователя не ограничиваем
  if auth.uid() is null then return new; end if;
  if new.supervisor_id is not null and not coalesce(
       (select p.role in ('teacher', 'admin', 'deputy') from profiles p where p.id = new.supervisor_id), false) then
    raise exception 'Руководителем практики может быть только преподаватель' using errcode = 'P0001';
  end if;
  if tg_op = 'UPDATE' then
    if new.created_by is distinct from old.created_by then
      raise exception 'Автора практики менять нельзя' using errcode = '42501';
    end if;
    if new.group_id is distinct from old.group_id then
      if not coalesce(public.my_role() in ('admin', 'deputy'), false) then
        raise exception 'Группу практики может менять только завуч или администратор' using errcode = '42501';
      end if;
      if exists (select 1 from practice_entries e where e.practice_id = old.id)
         or exists (select 1 from practice_results r where r.practice_id = old.id) then
        raise exception 'Нельзя менять группу: по практике уже есть записи' using errcode = 'P0001';
      end if;
    end if;
    new.updated_at := now();
  end if;
  return new;
end $$;
drop trigger if exists practices_guard on public.practices;
create trigger practices_guard before insert or update on public.practices
  for each row execute function public.practices_guard();

-- безопасное приведение текста к uuid: мусор -> null
create or replace function public.try_uuid(p text)
returns uuid language plpgsql immutable set search_path = public, pg_temp as $$
begin
  return p::uuid;
exception when others then
  return null;
end $$;

drop policy if exists portfolio_files_select on storage.objects;
create policy portfolio_files_select on storage.objects for select to authenticated using (
  bucket_id = 'portfolio' and public.portfolio_can_view(public.try_uuid((storage.foldername(name))[1]))
);
