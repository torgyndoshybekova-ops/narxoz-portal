-- Опросы в чатах, как в WhatsApp: вопрос, 2–12 вариантов, один или несколько ответов, видно кто как голосовал.
-- Опрос = строка polls + обычное сообщение с токеном [[poll:<uuid>]] (права на отправку — те же, что у сообщений).
-- Голоса меняются только через poll_vote(): там проверяется доступ, номера вариантов и не закрыт ли опрос.

create table if not exists public.polls (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid references public.channels(id) on delete cascade,  -- опрос в группе
  dm_peer uuid references public.profiles(id) on delete cascade,     -- опрос в личке: собеседник
  created_by uuid not null references public.profiles(id) on delete cascade,
  question text not null check (char_length(btrim(question)) between 1 and 300),
  options text[] not null check (cardinality(options) between 2 and 12),
  multi boolean not null default false,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  check ((channel_id is null) <> (dm_peer is null))
);
create index if not exists polls_channel_idx on public.polls (channel_id) where channel_id is not null;
create index if not exists polls_dm_idx on public.polls (created_by, dm_peer) where dm_peer is not null;
alter table public.polls enable row level security;

create table if not exists public.poll_votes (
  poll_id uuid not null references public.polls(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  option_idx smallint not null check (option_idx between 0 and 11),
  created_at timestamptz not null default now(),
  primary key (poll_id, user_id, option_idx)
);
create index if not exists poll_votes_poll_idx on public.poll_votes (poll_id);
alter table public.poll_votes enable row level security;

-- варианты: непустые, до 100 символов, без повторов; после создания опрос менять нельзя (только закрыть)
create or replace function public.polls_validate()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare o text;
begin
  if tg_op = 'UPDATE' then
    if new.question is distinct from old.question or new.options is distinct from old.options or new.multi is distinct from old.multi
       or new.created_by is distinct from old.created_by or new.channel_id is distinct from old.channel_id or new.dm_peer is distinct from old.dm_peer then
      raise exception 'Опрос нельзя изменить после создания' using errcode = 'P0001';
    end if;
    return new;
  end if;
  new.question := btrim(new.question);
  new.options := array(select btrim(x) from unnest(new.options) with ordinality u(x, i) order by i);
  foreach o in array new.options loop
    if char_length(o) < 1 or char_length(o) > 100 then
      raise exception 'Вариант ответа: от 1 до 100 символов' using errcode = '23514';
    end if;
  end loop;
  if (select count(distinct lower(x)) from unnest(new.options) x) <> cardinality(new.options) then
    raise exception 'Варианты ответа не должны повторяться' using errcode = '23514';
  end if;
  return new;
end $$;
drop trigger if exists polls_validate on public.polls;
create trigger polls_validate before insert or update on public.polls
  for each row execute function public.polls_validate();

drop trigger if exists polls_rate_limit on public.polls;
create trigger polls_rate_limit before insert on public.polls
  for each row execute function public.enforce_rate_limit('created_by', '3600', '20', 'Слишком много опросов. Подождите немного.');

-- кто видит опрос: участники группы или двое из лички
create or replace function public.poll_visible(p_id uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from polls p
    where p.id = p_id and (
      (p.channel_id is not null and (
        public.can_view_channel(p.channel_id, auth.uid())
        or exists (select 1 from channels c where c.id = p.channel_id and c.created_by = auth.uid())
      ))
      or (p.dm_peer is not null and auth.uid() in (p.created_by, p.dm_peer))
    )
  )
$$;
revoke execute on function public.poll_visible(uuid) from public, anon;
grant execute on function public.poll_visible(uuid) to authenticated;

drop policy if exists polls_select on public.polls;
-- условие прямо по строке (не через poll_visible): иначе только что созданный опрос не вернётся в insert … returning
create policy polls_select on public.polls for select to authenticated using (
  (channel_id is not null and (
    public.can_view_channel(channel_id, auth.uid())
    or exists (select 1 from public.channels c where c.id = polls.channel_id and c.created_by = auth.uid())
  ))
  or (dm_peer is not null and auth.uid() in (created_by, dm_peer))
);
-- создать: от своего имени, в группе, которую видишь, или в личке с тем, кому можно писать
drop policy if exists polls_insert on public.polls;
create policy polls_insert on public.polls for insert to authenticated with check (
  created_by = auth.uid() and closed_at is null
  and (
    (channel_id is not null and public.can_view_channel(channel_id, auth.uid()))
    or (dm_peer is not null and dm_peer <> auth.uid() and public.can_message(auth.uid(), dm_peer))
  )
);
-- изменения и удаление напрямую запрещены: закрыть — через poll_close()

drop policy if exists poll_votes_select on public.poll_votes;
create policy poll_votes_select on public.poll_votes for select to authenticated using (public.poll_visible(poll_id));
-- писать голоса напрямую нельзя — только через poll_vote()

-- проголосовать / переголосовать / отменить голос (пустой массив)
create or replace function public.poll_vote(p_poll uuid, p_options int[])
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  p polls;
  opts int[];
begin
  select * into p from polls where id = p_poll;
  if not found or not public.poll_visible(p_poll) then
    raise exception 'Опрос не найден' using errcode = '42501';
  end if;
  if p.closed_at is not null then
    raise exception 'Опрос закрыт' using errcode = 'P0001';
  end if;
  opts := coalesce((select array_agg(distinct x order by x) from unnest(p_options) x), '{}');
  if exists (select 1 from unnest(opts) x where x < 0 or x >= cardinality(p.options)) then
    raise exception 'Такого варианта нет' using errcode = 'P0001';
  end if;
  if not p.multi and cardinality(opts) > 1 then
    raise exception 'Можно выбрать только один вариант' using errcode = 'P0001';
  end if;
  delete from poll_votes where poll_id = p_poll and user_id = auth.uid();
  insert into poll_votes (poll_id, user_id, option_idx) select p_poll, auth.uid(), x from unnest(opts) x;
end $$;
revoke execute on function public.poll_vote(uuid, int[]) from public, anon;
grant execute on function public.poll_vote(uuid, int[]) to authenticated;

-- закрыть опрос может только автор
create or replace function public.poll_close(p_poll uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update polls set closed_at = now() where id = p_poll and created_by = auth.uid() and closed_at is null;
  if not found then
    raise exception 'Закрыть опрос может только его автор' using errcode = '42501';
  end if;
end $$;
revoke execute on function public.poll_close(uuid) from public, anon;
grant execute on function public.poll_close(uuid) to authenticated;

-- голоса и закрытие видны всем сразу (Realtime)
do $$ begin
  alter publication supabase_realtime add table public.poll_votes;
exception when duplicate_object or undefined_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.polls;
exception when duplicate_object or undefined_object then null; end $$;

-- в уведомлениях и Telegram служебные токены [[poll:…]] / [[event:…]] не показываем: остаётся «📊 Вопрос»
create or replace function public.notifications_strip_tokens()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  new.message := btrim(regexp_replace(coalesce(new.message, ''), '\s*\[\[(poll|event):[0-9a-f-]{36}\]\]', '', 'gi'));
  return new;
end $$;
drop trigger if exists notifications_strip_tokens on public.notifications;
create trigger notifications_strip_tokens before insert on public.notifications
  for each row execute function public.notifications_strip_tokens();

-- 2FA-шлюз на новые таблицы
select public.mfa_gate_all();
