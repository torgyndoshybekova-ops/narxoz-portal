-- Одна реакция от человека на сообщение (как в WhatsApp/Telegram): новая реакция заменяет прежнюю.
-- Раньше в личных сообщениях можно было ставить сколько угодно разных эмодзи на одно сообщение.

-- личные сообщения: оставляем у каждого только последнюю реакцию на сообщение
delete from public.direct_message_reactions r
using public.direct_message_reactions newer
where newer.message_id = r.message_id and newer.user_id = r.user_id
  and (newer.created_at > r.created_at or (newer.created_at = r.created_at and newer.id > r.id));
alter table public.direct_message_reactions drop constraint if exists direct_message_reactions_message_id_user_id_emoji_key;
alter table public.direct_message_reactions drop constraint if exists direct_message_reactions_one_per_user;
alter table public.direct_message_reactions add constraint direct_message_reactions_one_per_user unique (message_id, user_id);

-- поставили другую реакцию — прежняя убирается сама (иначе вставка упиралась бы в уникальность)
create or replace function public.reaction_replace()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  execute format('delete from %I.%I where message_id = $1 and user_id = $2', tg_table_schema, tg_table_name)
    using new.message_id, new.user_id;
  return new;
end $$;
revoke execute on function public.reaction_replace() from public, anon, authenticated;

drop trigger if exists dm_reaction_replace on public.direct_message_reactions;
create trigger dm_reaction_replace before insert on public.direct_message_reactions
  for each row execute function public.reaction_replace();
drop trigger if exists msg_reaction_replace on public.message_reactions;
create trigger msg_reaction_replace before insert on public.message_reactions
  for each row execute function public.reaction_replace();

notify pgrst, 'reload schema';
