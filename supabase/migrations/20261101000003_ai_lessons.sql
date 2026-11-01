-- ИИ-учитель: режим урока по шагам (отдельный вид запроса) и лимит повыше, т.к. урок = несколько шагов.
alter table public.ai_requests drop constraint if exists ai_requests_kind_check;
alter table public.ai_requests add constraint ai_requests_kind_check check (kind in ('chat', 'review', 'lesson'));

drop trigger if exists ai_requests_rate_limit on public.ai_requests;
create trigger ai_requests_rate_limit before insert on public.ai_requests
  for each row execute function public.enforce_rate_limit('user_id', '3600', '80', 'Слишком много запросов к ИИ. Попробуйте через час.');

notify pgrst, 'reload schema';
