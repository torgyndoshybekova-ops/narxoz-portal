-- Бакеты хранилища (аватары, дипломные, домашние задания, вложения чатов)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('avatars', 'avatars', true, 3145728, array['image/png','image/jpeg','image/webp','image/gif']),
  ('theses', 'theses', false, 20971520, null),
  ('homework', 'homework', false, 20971520, null),
  ('chat-attachments', 'chat-attachments', true, 10485760, null)
on conflict (id) do nothing;

-- Аватары
create policy avatars_public_read on storage.objects as permissive for select to public
  using (bucket_id = 'avatars'::text);
create policy avatars_update_own on storage.objects as permissive for update to authenticated
  using ((bucket_id = 'avatars'::text) and ((storage.foldername(name))[1] = (auth.uid())::text));
create policy avatars_upload_own on storage.objects as permissive for insert to authenticated
  with check ((bucket_id = 'avatars'::text) and ((storage.foldername(name))[1] = (auth.uid())::text));

-- Вложения чатов: только вошедшие пользователи, без изменения и удаления
create policy chat_attachments_insert on storage.objects as permissive for insert to authenticated
  with check (bucket_id = 'chat-attachments'::text);
create policy chat_attachments_read on storage.objects as permissive for select to authenticated
  using (bucket_id = 'chat-attachments'::text);

-- Домашние задания
create policy homework_storage_delete on storage.objects as permissive for delete to public
  using ((bucket_id = 'homework'::text) and path_homework_submission_owner(name));
create policy homework_storage_insert on storage.objects as permissive for insert to public
  with check ((bucket_id = 'homework'::text) and path_homework_submission_owner(name));
create policy homework_storage_read on storage.objects as permissive for select to public
  using ((bucket_id = 'homework'::text) and path_homework_submission_owner(name));

-- Дипломные работы
create policy theses_storage_delete on storage.objects as permissive for delete to public
  using ((bucket_id = 'theses'::text) and thesis_can_write(path_thesis_id(name)));
create policy theses_storage_insert on storage.objects as permissive for insert to public
  with check ((bucket_id = 'theses'::text) and thesis_can_write(path_thesis_id(name)));
create policy theses_storage_read on storage.objects as permissive for select to public
  using ((bucket_id = 'theses'::text) and thesis_is_visible(path_thesis_id(name)));
