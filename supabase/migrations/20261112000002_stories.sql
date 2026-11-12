-- Сторис в «Мероприятиях»: фото или текст на цветном фоне, живут 24 часа.
-- Выкладывают организаторы: администратор, воспитательная часть, SMM и редакторы/создатели сообществ.
-- Смотрят все вошедшие; автор видит, кто посмотрел и как отреагировал. Реакция — одна на человека.

create table if not exists public.stories (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  community_id uuid references public.communities(id) on delete cascade,  -- от имени сообщества
  event_id uuid references public.events(id) on delete set null,          -- привязка к мероприятию
  kind text not null check (kind in ('photo', 'text')),
  media_path text check (media_path is null or char_length(media_path) <= 300),
  caption text check (caption is null or char_length(caption) <= 200),
  bg text check (bg is null or bg in ('red', 'sunset', 'ocean', 'forest', 'violet', 'night')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours',
  check ((kind = 'photo' and media_path is not null) or (kind = 'text' and char_length(btrim(coalesce(caption, ''))) > 0))
);
create index if not exists stories_active_idx on public.stories (expires_at desc, author_id);
alter table public.stories enable row level security;

-- кто может выкладывать: организаторы; от имени сообщества — его создатель/редактор (или модератор)
create or replace function public.can_post_story(p_community uuid default null)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select case
    when p_community is null then
      coalesce(public.my_role() in ('admin', 'educator', 'smm'), false)
      or exists (select 1 from community_editors e where e.user_id = auth.uid())
      or exists (select 1 from communities c where c.created_by = auth.uid())
    else
      coalesce(public.my_role() in ('admin', 'educator', 'smm'), false)
      or exists (select 1 from community_editors e where e.user_id = auth.uid() and e.community_id = p_community)
      or exists (select 1 from communities c where c.id = p_community and c.created_by = auth.uid())
  end
$$;
revoke execute on function public.can_post_story(uuid) from public, anon;
grant execute on function public.can_post_story(uuid) to authenticated;

drop policy if exists stories_select on public.stories;
create policy stories_select on public.stories for select to authenticated
  using (expires_at > now() or author_id = auth.uid());
drop policy if exists stories_insert on public.stories;
create policy stories_insert on public.stories for insert to authenticated with check (
  author_id = auth.uid() and public.can_post_story(community_id)
  and expires_at <= now() + interval '25 hours'
  and (media_path is null or split_part(media_path, '/', 1) = auth.uid()::text)
);
-- удалить: автор или модератор (админ, воспитательная часть, SMM). Изменять нельзя
drop policy if exists stories_delete on public.stories;
create policy stories_delete on public.stories for delete to authenticated
  using (author_id = auth.uid() or (select public.my_role()) in ('admin', 'educator', 'smm'));

drop trigger if exists stories_rate_limit on public.stories;
create trigger stories_rate_limit before insert on public.stories
  for each row execute function public.enforce_rate_limit('author_id', '3600', '20', 'Слишком много сторис за час. Подождите немного.');

-- ---------- просмотры ----------
create table if not exists public.story_views (
  story_id uuid not null references public.stories(id) on delete cascade,
  viewer_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key (story_id, viewer_id)
);
alter table public.story_views enable row level security;
-- видят: сам зритель (свои отметки) и автор сторис (кто посмотрел)
drop policy if exists story_views_select on public.story_views;
create policy story_views_select on public.story_views for select to authenticated using (
  viewer_id = auth.uid()
  or exists (select 1 from public.stories s where s.id = story_views.story_id and s.author_id = auth.uid())
);
drop policy if exists story_views_insert on public.story_views;
create policy story_views_insert on public.story_views for insert to authenticated with check (
  viewer_id = auth.uid()
  and exists (select 1 from public.stories s where s.id = story_views.story_id and s.expires_at > now() and s.author_id <> auth.uid())
);

-- ---------- реакции (одна на человека, можно поменять) ----------
create table if not exists public.story_reactions (
  story_id uuid not null references public.stories(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  emoji text not null check (emoji in ('❤️', '🔥', '👏', '😂', '😮', '🎉')),
  created_at timestamptz not null default now(),
  primary key (story_id, user_id)
);
alter table public.story_reactions enable row level security;
drop policy if exists story_reactions_select on public.story_reactions;
create policy story_reactions_select on public.story_reactions for select to authenticated using (
  user_id = auth.uid()
  or exists (select 1 from public.stories s where s.id = story_reactions.story_id and s.author_id = auth.uid())
);
drop policy if exists story_reactions_write on public.story_reactions;
create policy story_reactions_write on public.story_reactions for all to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.stories s where s.id = story_reactions.story_id and s.expires_at > now() and s.author_id <> auth.uid())
  );

drop trigger if exists story_reactions_rate on public.story_reactions;
create trigger story_reactions_rate before insert on public.story_reactions
  for each row execute function public.enforce_rate_limit('user_id', '60', '30', 'Слишком много реакций. Подождите минуту.');

-- автору — уведомление о новой реакции (только о первой от человека, без спама при смене эмодзи)
create or replace function public.story_reaction_notify()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare a uuid; who text;
begin
  select author_id into a from stories where id = new.story_id;
  select coalesce(full_name, 'Кто-то') into who from profiles where id = new.user_id;
  if a is not null and a <> new.user_id then
    insert into notifications (user_id, title, message, link)
    values (a, new.emoji || ' Реакция на вашу сторис', coalesce(who, 'Кто-то') || ' отреагировал(а)', '/events');
  end if;
  return new;
end $$;
drop trigger if exists story_reaction_notify on public.story_reactions;
create trigger story_reaction_notify after insert on public.story_reactions
  for each row execute function public.story_reaction_notify();

-- ---------- хранилище фото ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('stories', 'stories', false, 8388608, array['image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do nothing;
drop policy if exists stories_files_insert on storage.objects;
create policy stories_files_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'stories' and (storage.foldername(name))[1] = auth.uid()::text and public.can_post_story(null)
);
drop policy if exists stories_files_select on storage.objects;
create policy stories_files_select on storage.objects for select to authenticated using (bucket_id = 'stories');
drop policy if exists stories_files_delete on storage.objects;
create policy stories_files_delete on storage.objects for delete to authenticated using (
  bucket_id = 'stories' and ((storage.foldername(name))[1] = auth.uid()::text or (select public.my_role()) in ('admin', 'educator', 'smm'))
);

-- новые сторис появляются у всех сразу (кольцо у аватара, лента)
do $$ begin
  alter publication supabase_realtime add table public.stories;
exception when duplicate_object or undefined_object then null; end $$;

-- 2FA-шлюз на новые таблицы
select public.mfa_gate_all();
