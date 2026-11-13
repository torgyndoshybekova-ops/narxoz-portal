-- 2FA и для функций (RPC), а не только для таблиц.
-- Функции SECURITY DEFINER работают в обход RLS, поэтому правило mfa_gate на таблицах их не касается:
-- с паролем, но без кода (aal1) администратор мог бы вызвать admin_mfa_users, director_overview,
-- alert_start, retake_result и т. п. напрямую. Почти все такие функции проверяют роль через my_role(),
-- teaches() или is_curator_of() — закрываем эти три места: пока код не введён, роли «нет».

set lock_timeout = '5s';

-- Роль текущего пользователя. Если для него обязательна 2FA, а вход без кода (aal1) — 'mfa_pending':
-- такой роли нет ни в одном списке разрешённых. Именно значение, а не null: проверки вида
-- «if my_role() not in ('admin', …) then ошибка» с null молча пропускают (null not in (…) = null).
create or replace function public.my_role()
returns text language sql stable security definer set search_path = public, pg_temp as $$
  select case
    when coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'aal', '') = 'aal2'
      or not (public.mfa_required_role(p.role) or coalesce(p.mfa_forced, false))
    then p.role else 'mfa_pending' end
  from profiles p
  where p.id = auth.uid()
$$;

create or replace function public.teaches(p_subject uuid, p_group uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.mfa_ok() and (
    public.my_role() in ('admin', 'deputy')
    or exists (select 1 from teacher_subjects ts where ts.teacher_id = auth.uid() and ts.subject_id = p_subject and ts.group_id = p_group)
  )
$$;

create or replace function public.is_curator_of(p_student uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.mfa_ok() and exists (
    select 1 from profiles s join groups g on g.id = s.group_id
    where s.id = p_student and g.homeroom_teacher_id = auth.uid()
  )
$$;

-- снять обязательную 2FA с пользователя — только со свежим кодом (как и сброс второго фактора)
create or replace function public.admin_set_mfa_forced(p_user uuid, p_forced boolean)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare r text;
begin
  if coalesce(public.my_role(), '') <> 'admin' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not p_forced then
    perform public.require_recent_mfa();
  end if;
  select role into r from public.profiles where id = p_user;
  if r is null then raise exception 'Пользователь не найден' using errcode = 'P0002'; end if;
  if not p_forced and public.mfa_required_role(r) then
    raise exception 'Для этой роли двухфакторная защита обязательна' using errcode = 'P0001';
  end if;
  update public.profiles set mfa_forced = p_forced where id = p_user;
  insert into public.notifications (user_id, title, message, link)
  values (p_user,
    case when p_forced then 'Двухфакторная защита обязательна' else 'Двухфакторная защита — по желанию' end,
    case when p_forced then 'Администратор включил для вас обязательный вход с кодом из приложения-аутентификатора. При следующем входе настройте его.'
         else 'Администратор снял обязательный вход с кодом. Отключить или оставить защиту можно в профиле.' end,
    '/profile#security');
end $$;
revoke execute on function public.admin_set_mfa_forced(uuid, boolean) from public, anon;
grant execute on function public.admin_set_mfa_forced(uuid, boolean) to authenticated;

-- хранилище файлов: то же правило 2FA, что и для таблиц
drop policy if exists mfa_gate on storage.objects;
create policy mfa_gate on storage.objects as restrictive for all to authenticated
  using ((select public.mfa_ok())) with check ((select public.mfa_ok()));

-- фото сторис: после истечения 24 часов файл открывает только автор и модераторы (как и саму запись)
drop policy if exists stories_files_select on storage.objects;
create policy stories_files_select on storage.objects for select to authenticated using (
  bucket_id = 'stories' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or exists (select 1 from public.stories s where s.media_path = storage.objects.name and s.expires_at > now())
    or (select public.my_role()) in ('admin', 'educator', 'smm')
  )
);

-- староста группы: снять у прежнего и назначить нового одним запросом (раньше — два, неатомарно).
-- SECURITY INVOKER: права проверяют RLS и protect_profile_fields, как при обычном изменении профиля
create or replace function public.set_group_monitor(p_group uuid, p_student uuid, p_on boolean)
returns void language plpgsql security invoker set search_path = public as $$
begin
  if p_on then
    update profiles set is_group_monitor = (id = p_student)
      where role = 'student' and group_id = p_group and (coalesce(is_group_monitor, false) or id = p_student);
    if not exists (select 1 from profiles where id = p_student and role = 'student' and group_id = p_group and is_group_monitor) then
      raise exception 'Студент не из этой группы' using errcode = 'P0001';
    end if;
  else
    update profiles set is_group_monitor = false where id = p_student and role = 'student';
  end if;
end $$;
revoke execute on function public.set_group_monitor(uuid, uuid, boolean) from public, anon;
grant execute on function public.set_group_monitor(uuid, uuid, boolean) to authenticated;

-- зачётка (20261113000003): экзаменатор/выдавший/куратор — тоже только с пройденной 2FA
create or replace function public.retake_result(p_id uuid, p_value int)
returns text language plpgsql security definer set search_path = public as $$
declare
  r record;
  st text;
  subj text;
begin
  select * into r from retakes where id = p_id for update;
  if not found then
    raise exception 'Пересдача не найдена' using errcode = 'P0001';
  end if;
  if not ((r.examiner_id = auth.uid() and public.mfa_ok()) or public.teaches(r.subject_id, r.group_id)) then
    raise exception 'Результат ставит экзаменатор, преподаватель предмета или учебная часть' using errcode = '42501';
  end if;
  if r.status <> 'assigned' then
    raise exception 'Пересдача уже закрыта' using errcode = 'P0001';
  end if;
  if p_value is null or p_value < 0 or p_value > 100 then
    raise exception 'Оценка — от 0 до 100' using errcode = 'P0001';
  end if;
  st := case when p_value >= public.pass_min() then 'passed' else 'failed' end;
  update retakes set status = st, result_value = p_value, closed_by = auth.uid(), closed_at = now() where id = p_id;
  if st = 'passed' then
    -- в зачётке — новая итоговая; исходная остаётся в retakes.original_value
    update final_grades set value = p_value, updated_at = now()
      where student_id = r.student_id and subject_id = r.subject_id and academic_year = r.academic_year
        and period_type = 'semester' and period_number = r.semester;
  end if;
  select name into subj from subjects where id = r.subject_id;
  perform notify_student_and_parents(r.student_id,
    case when st = 'passed' then 'Пересдача сдана' else 'Пересдача не сдана' end,
    coalesce(subj, 'Предмет') || ' · ' || p_value || ' б.'
      || case when st = 'failed' and r.attempt < 3 then ' · осталось попыток: ' || (3 - r.attempt) else '' end,
    '/grades/record');
  return st;
end $$;

create or replace function public.retake_cancel(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare r record;
begin
  select * into r from retakes where id = p_id for update;
  if not found then
    raise exception 'Пересдача не найдена' using errcode = 'P0001';
  end if;
  if not ((r.issued_by = auth.uid() and public.mfa_ok()) or public.teaches(r.subject_id, r.group_id)) then
    raise exception 'Отменить может тот, кто выдал направление, или учебная часть' using errcode = '42501';
  end if;
  if r.status <> 'assigned' then
    raise exception 'Пересдача уже закрыта' using errcode = 'P0001';
  end if;
  update retakes set status = 'cancelled', closed_by = auth.uid(), closed_at = now() where id = p_id;
  perform notify_student_and_parents(r.student_id, 'Направление на пересдачу отменено',
    coalesce((select name from subjects where id = r.subject_id), 'Предмет'), '/grades/record');
end $$;

create or replace function public.academic_debts(p_group uuid default null)
returns table (
  student_id uuid, student_name text, group_id uuid, group_name text,
  subject_id uuid, subject_name text, academic_year int, semester int, value int,
  attempts_used int, open_retake uuid, scheduled_at timestamptz, room text, examiner_id uuid, examiner_name text,
  can_manage boolean
) language sql stable security definer set search_path = public as $$
  with me as (select auth.uid() as id, public.my_role() as role,
                     (select child_id from profiles where id = auth.uid() and role = 'parent') as child)
  select fg.student_id, s.full_name, fg.group_id, g.name, fg.subject_id, sub.name, fg.academic_year, fg.period_number, fg.value,
    (select count(*)::int from retakes r where r.student_id = fg.student_id and r.subject_id = fg.subject_id
       and r.academic_year = fg.academic_year and r.semester = fg.period_number and r.status in ('passed', 'failed')),
    o.id, o.scheduled_at, o.room, o.examiner_id, e.full_name,
    public.teaches(fg.subject_id, fg.group_id) or o.examiner_id = (select id from me)
  from final_grades fg
  join profiles s on s.id = fg.student_id
  join groups g on g.id = fg.group_id
  join subjects sub on sub.id = fg.subject_id
  left join retakes o on o.student_id = fg.student_id and o.subject_id = fg.subject_id
    and o.academic_year = fg.academic_year and o.semester = fg.period_number and o.status = 'assigned'
  left join profiles e on e.id = o.examiner_id
  cross join me
  where public.mfa_ok()
    and fg.period_type = 'semester'
    and fg.value < public.pass_min()
    and (p_group is null or fg.group_id = p_group)
    and (fg.student_id = me.id or fg.student_id = me.child
      or me.role in ('admin', 'deputy', 'director')
      or public.teaches(fg.subject_id, fg.group_id)
      or g.homeroom_teacher_id = me.id
      or o.examiner_id = me.id)
  order by g.name, s.full_name, fg.academic_year, fg.period_number, sub.name
  limit 1000
$$;

create or replace function public.makeups_list(p_from date default null, p_all boolean default false, p_group uuid default null)
returns table (
  id uuid, student_id uuid, student_name text, group_id uuid, group_name text, subject_id uuid, subject_name text,
  lesson_date date, made_up_at timestamptz, makeup_note text, made_up_by_name text, can_manage boolean
) language sql stable security definer set search_path = public as $$
  with me as (select auth.uid() as id, public.my_role() as role,
                     (select child_id from profiles where id = auth.uid() and role = 'parent') as child)
  select a.id, a.student_id, s.full_name, a.group_id, g.name, a.subject_id, sub.name, a.lesson_date,
         a.made_up_at, a.makeup_note, mb.full_name, public.teaches(a.subject_id, a.group_id)
  from attendance a
  join profiles s on s.id = a.student_id
  join groups g on g.id = a.group_id
  join subjects sub on sub.id = a.subject_id
  left join profiles mb on mb.id = a.made_up_by
  cross join me
  where public.mfa_ok()
    and a.status = 'absent'
    and a.lesson_date >= coalesce(p_from, current_date - 60)
    and (p_all or a.made_up_at is null)
    and (p_group is null or a.group_id = p_group)
    and (a.student_id = me.id or a.student_id = me.child
      or me.role in ('admin', 'deputy', 'director')
      or public.teaches(a.subject_id, a.group_id)
      or g.homeroom_teacher_id = me.id)
  order by a.lesson_date desc, g.name, s.full_name
  limit 500
$$;

notify pgrst, 'reload schema';
