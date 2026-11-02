-- Аудит №5: фиксированный search_path, белый список файлов ДЗ и дипломов,
-- удаление файла ДЗ только самим студентом, гонка при заказе книг,
-- запись на мероприятие только до начала, длина сообщений при изменении.

-- 1. SECURITY DEFINER функции без явного search_path (my_role, is_group_member, notify_on_direct_message
--    и любые, что могли остаться): фиксируем путь поиска, чтобы имена нельзя было подменить.
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef
      and (p.proconfig is null or not exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%'))
  loop
    execute format('alter function %s set search_path = public, extensions, pg_temp', r.sig);
  end loop;
end $$;

-- 2. Файлы ДЗ и дипломов: только документы, изображения и архивы (без .html/.svg/.js)
update storage.buckets
set allowed_mime_types = array[
  'application/pdf', 'text/plain',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/zip', 'image/jpeg', 'image/png', 'image/webp', 'image/heic'
]
where id in ('homework', 'theses');

-- 3. Удалить файл сданной работы из хранилища может только сам студент (или админ).
--    Родитель и преподаватель по-прежнему могут его открыть, но не удалить.
create or replace function public.path_homework_can_delete(p text)
returns boolean language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  return split_part(p, '/', 2)::uuid = auth.uid() or public.my_role() = 'admin';
exception when others then
  return false;
end $$;
revoke execute on function public.path_homework_can_delete(text) from public, anon;
grant execute on function public.path_homework_can_delete(text) to authenticated, service_role;

drop policy if exists homework_storage_delete on storage.objects;
create policy homework_storage_delete on storage.objects for delete to authenticated
  using (bucket_id = 'homework' and public.path_homework_can_delete(name));

-- 4. Заказ книг: два одновременных запроса одного читателя не должны обойти лимит.
--    Триггер с именем «aa» срабатывает раньше book_loans_guard и держит блокировку до конца транзакции.
create or replace function public.book_loans_lock_reader()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform pg_advisory_xact_lock(hashtext('book_loan_reader:' || new.student_id::text));
  return new;
end $$;
revoke execute on function public.book_loans_lock_reader() from public, anon, authenticated;

drop trigger if exists book_loans_aa_lock on public.book_loans;
create trigger book_loans_aa_lock before insert on public.book_loans
  for each row execute function public.book_loans_lock_reader();

-- 5. Записаться (или встать в очередь) можно только до начала мероприятия —
--    иначе можно было «записаться» задним числом и поставить оценку.
drop policy if exists event_going_insert on public.event_going;
create policy event_going_insert on public.event_going for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.events e where e.id = event_id and e.starts_at > now())
  );

-- 6. Длина сообщений проверяется и при изменении, не только при отправке
drop trigger if exists messages_length on public.messages;
create trigger messages_length before insert or update of content on public.messages
  for each row execute function public.limit_message_length();
drop trigger if exists direct_messages_length on public.direct_messages;
create trigger direct_messages_length before insert or update of content on public.direct_messages
  for each row execute function public.limit_message_length();
