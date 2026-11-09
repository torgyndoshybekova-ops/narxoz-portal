-- Исправление: «infinite recursion detected in policy for relation channel_members».
-- Круг: политика удаления/добавления участников читала channels → политика чтения channels
-- читала channel_members → снова политики channel_members. Из-за этого не работали «Выйти из группы»
-- и добавление участников. Разрываем круг функциями SECURITY DEFINER (они читают таблицы без RLS).
-- Заодно администратор видит участников любой группы (раньше видел «0 участников»).

create or replace function public.is_channel_creator(p_channel uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from channels where id = p_channel and created_by = auth.uid())
$$;
revoke execute on function public.is_channel_creator(uuid) from public, anon;
grant execute on function public.is_channel_creator(uuid) to authenticated;

-- участники: читать — свои строки, участники группы, её создатель и администратор
drop policy if exists channel_members_select on public.channel_members;
create policy channel_members_select on public.channel_members for select using (
  user_id = auth.uid()
  or public.is_channel_member(channel_id, auth.uid())
  or public.is_channel_creator(channel_id)
  or public.my_role() = 'admin');

-- выйти может сам участник, удалить — создатель группы (без чтения channels через RLS)
drop policy if exists channel_members_delete_own_or_creator on public.channel_members;
create policy channel_members_delete_own_or_creator on public.channel_members for delete using (
  user_id = auth.uid() or public.is_channel_creator(channel_id));

-- добавлять — только создатель группы: себя или тех, кому можно писать
drop policy if exists channel_members_insert_by_creator on public.channel_members;
create policy channel_members_insert_by_creator on public.channel_members for insert with check (
  public.is_channel_creator(channel_id)
  and (user_id = auth.uid() or public.can_message(auth.uid(), user_id)));

-- группы: «я участник» — через функцию, а не прямым чтением channel_members
drop policy if exists channels_select_custom_member on public.channels;
create policy channels_select_custom_member on public.channels for select using (
  type = 'custom' and public.is_channel_member(id, auth.uid()));

notify pgrst, 'reload schema';
