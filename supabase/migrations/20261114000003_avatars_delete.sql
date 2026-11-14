-- Свои файлы в бакете avatars (аватар и фото фона) можно удалять: иначе старые фото фона копились навсегда.
-- Удалить можно только из своей папки <uid>/…
set lock_timeout = '5s';
drop policy if exists avatars_delete_own on storage.objects;
create policy avatars_delete_own on storage.objects for delete to authenticated using (
  bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text
);
