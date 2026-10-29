-- Создатель группы должен видеть созданный канал сразу: insert(...).select() возвращает строку,
-- а участником он становится только следующим шагом, поэтому без этой политики создание падало.
drop policy if exists channels_select_own_created on public.channels;
create policy channels_select_own_created on public.channels for select to authenticated
  using (type = 'custom' and created_by = auth.uid());
