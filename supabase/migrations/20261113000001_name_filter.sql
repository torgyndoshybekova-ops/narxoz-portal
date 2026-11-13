-- Фильтр имён: мат, оскорбления, «служебные» имена (Администратор, Поддержка…) и мусорные символы.
-- Проверка в БД (триггер на profiles), поэтому её не обойти запросом в обход сайта.
-- Старые имена не трогаем — проверяется только новое или изменённое имя.

create table if not exists public.banned_words (
  word text primary key check (char_length(word) between 2 and 40),
  -- root — ищем как часть слова; word — только целое слово; reserved — служебное имя (целое слово)
  kind text not null default 'root' check (kind in ('root', 'word', 'reserved')),
  created_at timestamptz not null default now()
);
alter table public.banned_words enable row level security;
drop policy if exists banned_words_admin on public.banned_words;
create policy banned_words_admin on public.banned_words for all to authenticated
  using (public.my_role() = 'admin') with check (public.my_role() = 'admin');

-- Нормализация: нижний регистр, ё→е, похожие латинские буквы и цифры → кириллица (или наоборот),
-- убираем всё, кроме букв, и сжимаем повторы («хууууй» → «хуй»).
create or replace function public.name_norm(s text, latin boolean)
returns text language sql immutable set search_path = public as $$
  select regexp_replace(
    case when latin then
      regexp_replace(translate(lower(coalesce(s, '')), 'асеорхукі0134578@$', 'aceopxykioieastbas'), '[^a-z]', '', 'g')
    else
      regexp_replace(translate(lower(coalesce(s, '')), 'ёaeopcxykmthbi034@6', 'еаеорсхукмтнвіозчаб'), '[^а-яәғқңөұүһі]', '', 'g')
    end,
    '(.)\1+', '\1', 'g')
$$;

-- Что не так с именем: null — всё хорошо; 'chars' | 'bad' | 'reserved'
create or replace function public.name_problem(p_name text, p_reserved boolean default true)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  n text := btrim(coalesce(p_name, ''));
  tok text;
  buf text := '';
  toks text[] := '{}';
  t_cyr text[] := '{}';
  t_lat text[] := '{}';
  all_cyr text;
  all_lat text;
  w record;
  nw text;
begin
  -- только буквы (латиница, кириллица с казахскими), пробел, дефис, точка, апостроф
  if n !~ '^[A-Za-zÀ-ɏЀ-ӿ]+([ .''’ʼ-]+[A-Za-zÀ-ɏЀ-ӿ]+)*\.?$' then
    return 'chars';
  end if;
  -- слова; подряд идущие одиночные буквы склеиваем («х у й» → «хуй»)
  foreach tok in array regexp_split_to_array(n, '[ .''’ʼ-]+') loop
    if char_length(tok) = 1 then buf := buf || tok;
    else
      if char_length(buf) > 1 then toks := toks || buf; end if;
      buf := '';
      toks := toks || tok;
    end if;
  end loop;
  if char_length(buf) > 1 then toks := toks || buf; end if;
  foreach tok in array toks loop
    t_cyr := t_cyr || public.name_norm(tok, false);
    t_lat := t_lat || public.name_norm(tok, true);
  end loop;
  all_cyr := array_to_string(t_cyr, ' ');
  all_lat := array_to_string(t_lat, ' ');

  for w in select word, kind from public.banned_words loop
    continue when w.kind = 'reserved' and not p_reserved;
    -- слово из списка сравниваем в той же нормализации, что и имя
    nw := public.name_norm(w.word, w.word ~ '^[a-z]+$');
    continue when nw = '';
    if w.kind = 'root' then
      if position(nw in all_cyr) > 0 or position(nw in all_lat) > 0 then return 'bad'; end if;
    elsif nw = any(t_cyr) or nw = any(t_lat) then
      return case when w.kind = 'reserved' then 'reserved' else 'bad' end;
    end if;
  end loop;
  return null;
end;
$$;
revoke execute on function public.name_problem(text, boolean) from public, anon;
grant execute on function public.name_problem(text, boolean) to authenticated, service_role;

create or replace function public.profiles_name_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  p text;
begin
  if new.full_name is null or (tg_op = 'UPDATE' and new.full_name is not distinct from old.full_name) then
    return new;
  end if;
  -- служебные имена разрешены админу и системе (сид, регистрация проверяет их сама)
  p := public.name_problem(new.full_name, auth.uid() is not null and public.my_role() is distinct from 'admin');
  if p = 'chars' then
    raise exception 'Имя может содержать только буквы, пробелы, дефис, точку и апостроф' using errcode = '23514';
  elsif p = 'bad' then
    raise exception 'Имя содержит недопустимые слова' using errcode = '23514';
  elsif p = 'reserved' then
    raise exception 'Имя похоже на служебное — укажите своё настоящее имя' using errcode = '23514';
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_name_guard on public.profiles;
create trigger profiles_name_guard before insert or update of full_name on public.profiles
  for each row execute function public.profiles_name_guard();

-- Начальный список. Админ может дополнять его на странице «Безопасность».
insert into public.banned_words (word, kind) values
  -- русский мат и оскорбления (корни)
  ('хуй','root'),('хуе','root'),('хуя','root'),('хуи','root'),('пизд','root'),('пезд','root'),
  ('ебат','root'),('ебан','root'),('ебал','root'),('ебло','root'),('еблан','root'),('ебуч','root'),
  ('заеб','root'),('уеба','root'),('уебк','root'),('выеб','root'),('наеб','root'),('проеб','root'),('долбоеб','root'),
  ('бляд','root'),('блят','root'),('мудак','root'),('мудил','root'),('мудозв','root'),
  ('гандон','root'),('гондон','root'),('пидор','root'),('пидар','root'),('педераст','root'),
  ('залуп','root'),('шлюх','root'),('дроч','root'),('мраз','root'),('говн','root'),('жопа','root'),('жопу','root'),
  ('дебил','root'),('дибил','root'),('идиот','root'),('гитлер','root'),('нацист','root'),('фашист','root'),
  -- только целым словом (иначе ловили бы обычные фамилии)
  ('бля','word'),('сука','word'),('суки','word'),('сучка','word'),('чмо','word'),('даун','word'),('пидр','word'),('хер','word'),('хули','word'),
  -- казахский мат
  ('сігейін','root'),('сіктір','root'),('сікте','root'),('қотақ','root'),('қотағ','root'),('жалап','root'),
  ('шешеңді','root'),('шешеңнің','root'),('аменді','root'),('сигейин','root'),('сиктир','root'),('амың','word'),
  -- английский и транслит
  ('fuck','root'),('fuk','word'),('shit','root'),('bitch','root'),('cunt','root'),('fagot','root'),('whore','root'),
  ('slut','root'),('porn','root'),('ashole','root'),('bastard','root'),('hitler','root'),('nazi','word'),
  ('niger','word'),('niga','word'),
  ('pizd','root'),('blyat','root'),('eblan','root'),('ebat','root'),('pidor','root'),('pidar','root'),('mudak','root'),
  ('gandon','root'),('huy','word'),('blya','word'),('suka','word'),
  -- служебные имена (запрещены всем, кроме админа)
  ('админ','reserved'),('администратор','reserved'),('администрация','reserved'),('admin','reserved'),('administrator','reserved'),
  ('директор','reserved'),('director','reserved'),('модератор','reserved'),('moderator','reserved'),
  ('поддержка','reserved'),('техподдержка','reserved'),('support','reserved'),('система','reserved'),('system','reserved'),
  ('бот','reserved'),('bot','reserved'),('нархоз','reserved'),('narxoz','reserved'),('портал','reserved')
on conflict (word) do nothing;

select public.mfa_gate_all();
