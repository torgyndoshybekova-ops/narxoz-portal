


SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE EXTENSION IF NOT EXISTS "pg_stat_statements" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "supabase_vault" WITH SCHEMA "vault";






CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA "extensions";






CREATE OR REPLACE FUNCTION "public"."attendance_touch"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
begin
  new.updated_at := now();
  return new;
end $$;


ALTER FUNCTION "public"."attendance_touch"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."bump_streak"() RETURNS TABLE("streak_count" integer, "longest_streak" integer, "is_new_day" boolean)
    LANGUAGE "plpgsql"
    AS $$
declare
  v_last date;
  v_streak int;
  v_longest int;
begin
  select p.last_active_date, p.streak_count, p.longest_streak
    into v_last, v_streak, v_longest
  from profiles p where p.id = auth.uid();

  if v_last is null or v_last < current_date - 1 then
    v_streak := 1;
  elsif v_last = current_date - 1 then
    v_streak := coalesce(v_streak, 0) + 1;
  elsif v_last = current_date then
    return query select v_streak, v_longest, false;
  end if;

  v_longest := greatest(coalesce(v_longest, 0), v_streak);

  update profiles p
    set streak_count = v_streak,
        longest_streak = v_longest,
        last_active_date = current_date
    where p.id = auth.uid();

  return query select v_streak, v_longest, true;
end;
$$;


ALTER FUNCTION "public"."bump_streak"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."can_message"("a" "uuid", "b" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE
    AS $$
  with pa as (
    select role, group_id, child_id, coalesce(is_group_monitor, false) as is_monitor
    from profiles where id = a
  ),
  pb as (
    select role, group_id, child_id from profiles where id = b
  )
  select
    (select role from pa) = 'admin'
    or ((select role from pb) = 'admin' and (select role from pa) in ('teacher', 'guard'))
    or ((select role from pa) = 'teacher' and (select role from pb) = 'teacher')
    or (
      (select role from pa) = 'teacher' and (select role from pb) = 'student'
      and exists (
        select 1 from teacher_subjects ts
        where ts.teacher_id = a and ts.group_id = (select group_id from pb)
      )
    )
    or (
      (select role from pa) = 'student' and (select role from pb) = 'teacher'
      and (
        exists (
          select 1 from teacher_subjects ts
          where ts.teacher_id = b and ts.group_id = (select group_id from pa)
        )
        or (select is_monitor from pa)
      )
    )
    or (
      (select role from pa) = 'student' and (select role from pb) = 'student'
      and a <> b
      and (select group_id from pa) = (select group_id from pb)
    )
    or (
      (select role from pa) = 'parent' and (select role from pb) = 'student'
      and (select child_id from pa) = b
    )
    or (
      (select role from pa) = 'student' and (select role from pb) = 'parent'
      and (select child_id from pb) = a
    )
    or is_allowed_parent_contact(a, b)
    or is_allowed_parent_contact(b, a)
$$;


ALTER FUNCTION "public"."can_message"("a" "uuid", "b" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."can_view_channel"("p_channel_id" "uuid", "p_user_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1 from channels c
    where c.id = p_channel_id
      and (
        (select role from profiles where id = p_user_id) = 'admin'
        or (c.type = 'teachers_only' and (select role from profiles where id = p_user_id) = 'teacher')
        or (c.type = 'students_only' and (select role from profiles where id = p_user_id) = 'student')
        or (
          c.type = 'parents_only' and (
            (
              (select role from profiles where id = p_user_id) = 'parent'
              and c.group_id = (
                select group_id from profiles
                where id = (select child_id from profiles where id = p_user_id)
              )
            )
            or (
              (select role from profiles where id = p_user_id) = 'teacher'
              and exists (
                select 1 from teacher_subjects ts
                where ts.teacher_id = p_user_id and ts.group_id = c.group_id
              )
            )
            or (
              (select role from profiles where id = p_user_id) = 'student'
              and c.group_id = (select group_id from profiles where id = p_user_id)
            )
          )
        )
        or (
          c.type = 'custom'
          and exists (
            select 1 from channel_members cm
            where cm.channel_id = c.id and cm.user_id = p_user_id
          )
        )
      )
  );
$$;


ALTER FUNCTION "public"."can_view_channel"("p_channel_id" "uuid", "p_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."channel_recipient_ids"("p_channel_id" "uuid") RETURNS TABLE("user_id" "uuid")
    LANGUAGE "sql" STABLE
    AS $$
  with ch as (select * from channels where id = p_channel_id)
  select profiles.id from profiles, ch where profiles.role = 'admin'
  union
  select profiles.id from profiles, ch where ch.type = 'teachers_only' and profiles.role = 'teacher'
  union
  select profiles.id from profiles, ch where ch.type = 'students_only' and profiles.role = 'student'
  union
  select profiles.id from profiles, ch where ch.type = 'parents_only' and profiles.role = 'student' and profiles.group_id = ch.group_id
  union
  select p.id from profiles p, ch
    where ch.type = 'parents_only' and p.role = 'parent'
      and exists (select 1 from profiles child where child.id = p.child_id and child.group_id = ch.group_id)
  union
  select ts.teacher_id from teacher_subjects ts, ch
    where ch.type = 'parents_only' and ts.group_id = ch.group_id
  union
  select cm.user_id from channel_members cm, ch
    where ch.type = 'custom' and cm.channel_id = ch.id
$$;


ALTER FUNCTION "public"."channel_recipient_ids"("p_channel_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."check_child_is_student"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
begin
  if new.child_id is not null then
    if not exists (
      select 1 from profiles where id = new.child_id and role = 'student'
    ) then
      raise exception 'child_id должен ссылаться на профиль со role = student';
    end if;
  end if;
  return new;
end;
$$;


ALTER FUNCTION "public"."check_child_is_student"() OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."profiles" (
    "id" "uuid" NOT NULL,
    "email" "text" NOT NULL,
    "full_name" "text",
    "role" "text" NOT NULL,
    "group_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "avatar_url" "text",
    "child_id" "uuid",
    "is_group_monitor" boolean DEFAULT false NOT NULL,
    "streak_count" integer DEFAULT 0 NOT NULL,
    "longest_streak" integer DEFAULT 0 NOT NULL,
    "last_active_date" "date",
    "chat_background" "text" DEFAULT 'default'::"text" NOT NULL,
    CONSTRAINT "profiles_role_check" CHECK (("role" = ANY (ARRAY['admin'::"text", 'teacher'::"text", 'student'::"text", 'parent'::"text", 'guard'::"text", 'library'::"text"])))
);


ALTER TABLE "public"."profiles" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_dm_contacts"() RETURNS SETOF "public"."profiles"
    LANGUAGE "sql" STABLE
    AS $$
  select p.*
  from profiles p
  where p.id <> auth.uid()
    and can_message(auth.uid(), p.id)
$$;


ALTER FUNCTION "public"."get_dm_contacts"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."handle_new_user"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  insert into public.profiles (id, email, full_name, role, group_id, child_id)
  values (
    new.id,
    new.email,
    new.raw_user_meta_data->>'full_name',
    coalesce(new.raw_user_meta_data->>'role', 'student'),
    nullif(new.raw_user_meta_data->>'group_id', '')::uuid,
    nullif(new.raw_user_meta_data->>'child_id', '')::uuid
  );
  return new;
end;
$$;


ALTER FUNCTION "public"."handle_new_user"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."homework_group_of"("hw" "uuid") RETURNS "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select group_id from public.homework where id = hw;
$$;


ALTER FUNCTION "public"."homework_group_of"("hw" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."homework_is_mine"("hw" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1 from public.homework h
    where h.id = hw and (public.my_role() = 'admin' or h.teacher_id = auth.uid())
  );
$$;


ALTER FUNCTION "public"."homework_is_mine"("hw" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_allowed_parent_contact"("p_parent_id" "uuid", "p_other_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE
    AS $$
  select exists (
    select 1
    from profiles parent
    join profiles child on child.id = parent.child_id
    join profiles other on other.id = p_other_id
    where parent.id = p_parent_id
      and parent.role = 'parent'
      and other.role = 'teacher'
      and exists (
        select 1 from teacher_subjects ts
        where ts.teacher_id = other.id and ts.group_id = child.group_id
      )
  );
$$;


ALTER FUNCTION "public"."is_allowed_parent_contact"("p_parent_id" "uuid", "p_other_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_channel_member"("p_channel_id" "uuid", "p_user_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists(
    select 1 from channel_members
    where channel_id = p_channel_id and user_id = p_user_id
  );
$$;


ALTER FUNCTION "public"."is_channel_member"("p_channel_id" "uuid", "p_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_group_member"("p_channel_id" "uuid", "p_user_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.channel_members
    WHERE channel_id = p_channel_id AND user_id = p_user_id
  ) OR EXISTS (
    SELECT 1 FROM public.channels
    WHERE id = p_channel_id AND type IN ('public', 'general')
  );
$$;


ALTER FUNCTION "public"."is_group_member"("p_channel_id" "uuid", "p_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_teacher"("u" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (select 1 from public.profiles p where p.id = u and p.role = 'teacher');
$$;


ALTER FUNCTION "public"."is_teacher"("u" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."log_grade_change"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  if tg_op = 'INSERT' then
    insert into public.grade_history
      (student_id, subject_id, group_id, lesson_date, old_value, new_value, action, changed_by)
    values
      (new.student_id, new.subject_id, new.group_id, new.lesson_date, null, new.value, 'insert', auth.uid());
    return new;
  elsif tg_op = 'UPDATE' then
    if new.value is distinct from old.value then
      insert into public.grade_history
        (student_id, subject_id, group_id, lesson_date, old_value, new_value, action, changed_by)
      values
        (new.student_id, new.subject_id, new.group_id, new.lesson_date, old.value, new.value, 'update', auth.uid());
    end if;
    return new;
  else
    insert into public.grade_history
      (student_id, subject_id, group_id, lesson_date, old_value, new_value, action, changed_by)
    values
      (old.student_id, old.subject_id, old.group_id, old.lesson_date, old.value, null, 'delete', auth.uid());
    return old;
  end if;
end $$;


ALTER FUNCTION "public"."log_grade_change"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."milestones_guard"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
begin
  if tg_op = 'UPDATE' then
    if new.thesis_id is distinct from old.thesis_id then
      raise exception 'thesis_id cannot be changed';
    end if;
    if public.my_role() = 'student'
       and (new.title is distinct from old.title or new.due_date is distinct from old.due_date) then
      raise exception 'student can only mark milestones as done';
    end if;
  end if;
  new.done_at := case when new.done then coalesce(old.done_at, now()) else null end;
  return new;
end $$;


ALTER FUNCTION "public"."milestones_guard"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."my_role"() RETURNS "text"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    AS $$
  select role from profiles where id = auth.uid();
$$;


ALTER FUNCTION "public"."my_role"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."notify_on_attendance"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  subj text;
  lnk text;
  stu uuid;
begin
  if tg_op = 'DELETE' then
    stu := old.student_id;
    lnk := '/attendance?d=' || old.lesson_date || '&s=' || old.subject_id;
  else
    if tg_op = 'UPDATE' and new.status is not distinct from old.status then
      return new;
    end if;
    stu := new.student_id;
    lnk := '/attendance?d=' || new.lesson_date || '&s=' || new.subject_id;
  end if;

  delete from notifications
  where is_read = false
    and link = lnk
    and user_id in (select id from profiles where id = stu or (role = 'parent' and child_id = stu));

  if tg_op = 'DELETE' then
    return old;
  end if;

  if new.status in ('absent', 'late') then
    select name into subj from subjects where id = new.subject_id;
    perform notify_student_and_parents(
      stu,
      case when new.status = 'absent' then 'Пропуск занятия' else 'Опоздание' end,
      coalesce(subj, 'Предмет') || ' · ' || to_char(new.lesson_date, 'DD.MM'),
      lnk
    );
  end if;
  return new;
end;
$$;


ALTER FUNCTION "public"."notify_on_attendance"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."notify_on_book_loan"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  btitle text;
  who text;
begin
  select title into btitle from books where id = new.book_id;
  btitle := coalesce(btitle, 'книга');

  if tg_op = 'INSERT' then
    select coalesce(full_name, email, 'Студент') into who from profiles where id = new.student_id;
    insert into notifications (user_id, title, message, link)
    select id, 'Новая заявка на книгу', who || ': ' || btitle, '/library'
    from profiles where role = 'library';
    return new;
  end if;

  if new.status is distinct from old.status then
    if new.status = 'approved' then
      perform notify_user(new.student_id, 'Заявка на книгу одобрена', 'Заберите «' || btitle || '» в библиотеке', '/library');
    elsif new.status = 'rejected' then
      perform notify_user(new.student_id, 'Заявка на книгу отклонена', btitle || coalesce(' · ' || new.reject_reason, ''), '/library');
    elsif new.status = 'issued' then
      perform notify_user(
        new.student_id,
        'Книга выдана',
        '«' || btitle || '»' || case when new.due_date is not null then ' · вернуть до ' || to_char(new.due_date, 'DD.MM') else '' end,
        '/library'
      );
    end if;
  end if;
  return new;
end;
$$;


ALTER FUNCTION "public"."notify_on_book_loan"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."notify_on_direct_message"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
DECLARE
  sender_name TEXT;
BEGIN
  -- Получаем имя отправителя
  SELECT full_name INTO sender_name FROM profiles WHERE id = NEW.sender_id;
  IF sender_name IS NULL THEN
    sender_name := 'Пользователь';
  END IF;

  -- Добавляем запись в таблицу уведомлений для получателя
  INSERT INTO notifications (user_id, title, message, link)
  VALUES (
    NEW.recipient_id,
    'Новое сообщение от ' || sender_name,
    NEW.content,
    '/messages/dm/' || NEW.sender_id
  );

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."notify_on_direct_message"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."notify_on_grade"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare subj text;
begin
  if tg_op = 'UPDATE' and new.value is not distinct from old.value then
    return new;
  end if;
  select name into subj from subjects where id = new.subject_id;
  perform notify_student_and_parents(
    new.student_id,
    case when tg_op = 'INSERT' then 'Новая оценка' else 'Оценка изменена' end,
    coalesce(subj, 'Предмет') || ': ' || new.value
      || case when tg_op = 'UPDATE' then ' (было ' || old.value || ')' else '' end,
    '/grades'
  );
  return new;
end;
$$;


ALTER FUNCTION "public"."notify_on_grade"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."notify_on_group_message"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  sender_name text;
  rec record;
begin
  select full_name into sender_name from profiles where id = new.sender_id;
  if sender_name is null then
    sender_name := 'Участник';
  end if;

  for rec in
    with ch as (select * from channels where id = new.channel_id)
    select profiles.id as uid from profiles, ch where profiles.role = 'admin'
    union
    select profiles.id from profiles, ch where ch.type = 'teachers_only' and profiles.role = 'teacher'
    union
    select profiles.id from profiles, ch where ch.type = 'students_only' and profiles.role = 'student'
    union
    select profiles.id from profiles, ch
      where ch.type = 'parents_only' and profiles.role = 'student' and profiles.group_id = ch.group_id
    union
    select p.id from profiles p, ch
      where ch.type = 'parents_only' and p.role = 'parent'
        and exists (select 1 from profiles child where child.id = p.child_id and child.group_id = ch.group_id)
    union
    select ts.teacher_id from teacher_subjects ts, ch
      where ch.type = 'parents_only' and ts.group_id = ch.group_id
    union
    select cm.user_id from channel_members cm, ch
      where ch.type = 'custom' and cm.channel_id = ch.id
  loop
    if rec.uid is not null and rec.uid <> new.sender_id then
      insert into notifications (user_id, title, message, link)
      values (
        rec.uid,
        'Сообщение в чате',
        sender_name || ': ' || left(new.content, 60),
        '/messages/' || new.channel_id
      );
    end if;
  end loop;

  return new;
end;
$$;


ALTER FUNCTION "public"."notify_on_group_message"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."notify_on_homework"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare subj text;
begin
  select name into subj from subjects where id = new.subject_id;
  insert into notifications (user_id, title, message, link)
  select id,
         'Новое домашнее задание',
         coalesce(subj, 'Предмет') || ': ' || new.title
           || ' · до ' || to_char(new.due_at at time zone 'Asia/Almaty', 'DD.MM HH24:MI'),
         '/homework/' || new.id
  from profiles
  where role = 'student' and group_id = new.group_id;
  return new;
end;
$$;


ALTER FUNCTION "public"."notify_on_homework"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."notify_on_praise"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare who text;
begin
  select coalesce(full_name, email, 'Преподаватель') into who from profiles where id = new.sender_id;
  perform notify_student_and_parents(
    new.student_id,
    'Новая похвала',
    who || ': ' || new.kind || coalesce(' · ' || new.comment, ''),
    '/praises'
  );
  return new;
end;
$$;


ALTER FUNCTION "public"."notify_on_praise"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."notify_on_submission"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  hw record;
  who text;
begin
  select id, title, teacher_id into hw from homework where id = new.homework_id;

  if tg_op = 'INSERT' then
    select coalesce(full_name, email, 'Студент') into who from profiles where id = new.student_id;
    perform notify_user(hw.teacher_id, 'Работа сдана', who || ': ' || hw.title, '/homework/' || new.homework_id);
  elsif new.status = 'graded' and new.grade is not null
        and (old.status is distinct from 'graded' or old.grade is distinct from new.grade) then
    perform notify_user(new.student_id, 'Работа проверена', hw.title || ' · оценка ' || new.grade, '/homework/' || new.homework_id);
  end if;
  return new;
end;
$$;


ALTER FUNCTION "public"."notify_on_submission"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."notify_on_thesis"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare who text;
begin
  select coalesce(full_name, email, 'Студент') into who from profiles where id = new.student_id;

  if tg_op = 'INSERT' then
    perform notify_user(new.supervisor_id, 'Новая заявка на тему диплома', who || ': ' || new.title, '/thesis/' || new.id);
    return new;
  end if;

  if new.status = 'pending'
     and (old.status is distinct from 'pending' or old.supervisor_id is distinct from new.supervisor_id) then
    perform notify_user(new.supervisor_id, 'Тема отправлена на утверждение', who || ': ' || new.title, '/thesis/' || new.id);
  end if;

  if new.status = 'approved' and old.status is distinct from 'approved' then
    perform notify_user(new.student_id, 'Тема диплома утверждена', new.title, '/thesis/' || new.id);
  end if;

  if new.status = 'rejected' and old.status is distinct from 'rejected' then
    perform notify_user(new.student_id, 'Тема диплома отклонена', coalesce(left(new.reject_reason, 120), new.title), '/thesis/' || new.id);
  end if;

  if new.defense_grade is not null and old.defense_grade is distinct from new.defense_grade then
    perform notify_student_and_parents(new.student_id, 'Оценка защиты диплома', 'Оценка ' || new.defense_grade || ' · ' || new.title, '/thesis/' || new.id);
  end if;

  return new;
end;
$$;


ALTER FUNCTION "public"."notify_on_thesis"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."notify_student_and_parents"("p_student" "uuid", "p_title" "text", "p_message" "text", "p_link" "text") RETURNS "void"
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  insert into notifications (user_id, title, message, link)
  select id, p_title, p_message, p_link
  from profiles
  where id = p_student or (role = 'parent' and child_id = p_student);
$$;


ALTER FUNCTION "public"."notify_student_and_parents"("p_student" "uuid", "p_title" "text", "p_message" "text", "p_link" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."notify_user"("p_user" "uuid", "p_title" "text", "p_message" "text", "p_link" "text") RETURNS "void"
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  insert into notifications (user_id, title, message, link)
  select p_user, p_title, p_message, p_link
  where p_user is not null;
$$;


ALTER FUNCTION "public"."notify_user"("p_user" "uuid", "p_title" "text", "p_message" "text", "p_link" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."path_homework_submission_owner"("p" "text") RETURNS boolean
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  hw_id uuid;
  stu_id uuid;
begin
  hw_id := split_part(p, '/', 1)::uuid;
  stu_id := split_part(p, '/', 2)::uuid;
  return stu_id = auth.uid() or public.homework_is_mine(hw_id)
    or stu_id = (select p2.child_id from public.profiles p2 where p2.id = auth.uid())
    or public.my_role() = 'admin';
exception when others then
  return false;
end $$;


ALTER FUNCTION "public"."path_homework_submission_owner"("p" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."path_thesis_id"("p" "text") RETURNS "uuid"
    LANGUAGE "plpgsql" IMMUTABLE
    AS $$
begin
  return split_part(p, '/', 1)::uuid;
exception when others then
  return null;
end $$;


ALTER FUNCTION "public"."path_thesis_id"("p" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."praise_can_send"("target_student" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1 from public.profiles st
    where st.id = target_student and st.role = 'student' and (
      public.my_role() = 'admin'
      or exists (
        select 1 from public.teacher_subjects ts
        where ts.teacher_id = auth.uid() and ts.group_id = st.group_id
      )
      or exists (
        select 1 from public.groups g
        where g.id = st.group_id and g.homeroom_teacher_id = auth.uid()
      )
    )
  );
$$;


ALTER FUNCTION "public"."praise_can_send"("target_student" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."prevent_role_change"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  if new.role is distinct from old.role
     and auth.uid() is not null
     and coalesce(public.my_role(), '') <> 'admin' then
    raise exception 'Смена роли разрешена только администратору';
  end if;
  return new;
end $$;


ALTER FUNCTION "public"."prevent_role_change"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."protect_profile_fields"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  k text;
begin
  if auth.uid() is null or public.my_role() = 'admin' then
    return new;
  end if;
  foreach k in array array['role','group_id','is_group_monitor','child_id','email'] loop
    if (to_jsonb(new) -> k) is distinct from (to_jsonb(old) -> k) then
      raise exception 'Нельзя менять поле % в своём профиле', k;
    end if;
  end loop;
  return new;
end;
$$;


ALTER FUNCTION "public"."protect_profile_fields"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."theses_guard"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
begin
  if new.student_id is distinct from old.student_id then
    raise exception 'student_id cannot be changed';
  end if;
  new.updated_at := now();
  return new;
end $$;


ALTER FUNCTION "public"."theses_guard"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."thesis_can_write"("t" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1 from public.theses th
    where th.id = t and (
      public.my_role() = 'admin'
      or th.student_id = auth.uid()
      or th.supervisor_id = auth.uid()
    )
  );
$$;


ALTER FUNCTION "public"."thesis_can_write"("t" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."thesis_is_supervisor"("t" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1 from public.theses th
    where th.id = t and (public.my_role() = 'admin' or th.supervisor_id = auth.uid())
  );
$$;


ALTER FUNCTION "public"."thesis_is_supervisor"("t" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."thesis_is_visible"("t" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1 from public.theses th
    where th.id = t and (
      public.my_role() = 'admin'
      or th.student_id = auth.uid()
      or th.supervisor_id = auth.uid()
      or th.student_id = (select p.child_id from public.profiles p where p.id = auth.uid())
    )
  );
$$;


ALTER FUNCTION "public"."thesis_is_visible"("t" "uuid") OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."academic_periods" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "academic_year" integer NOT NULL,
    "type" "text" NOT NULL,
    "number" integer NOT NULL,
    "start_date" "date" NOT NULL,
    "end_date" "date" NOT NULL,
    CONSTRAINT "academic_periods_type_check" CHECK (("type" = ANY (ARRAY['quarter'::"text", 'semester'::"text", 'year'::"text"])))
);


ALTER TABLE "public"."academic_periods" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."attendance" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "student_id" "uuid" NOT NULL,
    "subject_id" "uuid" NOT NULL,
    "group_id" "uuid" NOT NULL,
    "teacher_id" "uuid",
    "lesson_date" "date" NOT NULL,
    "status" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "attendance_status_check" CHECK (("status" = ANY (ARRAY['present'::"text", 'absent'::"text", 'late'::"text", 'excused'::"text"])))
);


ALTER TABLE "public"."attendance" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."book_loans" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "book_id" "uuid" NOT NULL,
    "student_id" "uuid" NOT NULL,
    "status" "text" DEFAULT 'requested'::"text" NOT NULL,
    "librarian_id" "uuid",
    "reject_reason" "text",
    "requested_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "approved_at" timestamp with time zone,
    "issued_at" timestamp with time zone,
    "due_date" "date",
    "returned_at" timestamp with time zone,
    CONSTRAINT "book_loans_status_check" CHECK (("status" = ANY (ARRAY['requested'::"text", 'approved'::"text", 'issued'::"text", 'returned'::"text", 'rejected'::"text", 'cancelled'::"text"])))
);


ALTER TABLE "public"."book_loans" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."books" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "title" "text" NOT NULL,
    "author" "text",
    "category" "text" NOT NULL,
    "total_copies" integer DEFAULT 1 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "isbn" "text",
    "barcode" "text",
    "cover_url" "text",
    "pdf_url" "text",
    CONSTRAINT "books_category_check" CHECK (("category" = ANY (ARRAY['fiction'::"text", 'academic'::"text", 'textbook'::"text"]))),
    CONSTRAINT "books_total_copies_check" CHECK (("total_copies" >= 0))
);


ALTER TABLE "public"."books" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."channel_members" (
    "channel_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "added_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."channel_members" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."channel_reads" (
    "channel_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "last_read_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."channel_reads" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."channels" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "type" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "group_id" "uuid",
    "created_by" "uuid",
    "description" "text",
    CONSTRAINT "channels_type_check" CHECK (("type" = ANY (ARRAY['teachers_only'::"text", 'students_only'::"text", 'parents_only'::"text", 'custom'::"text"])))
);


ALTER TABLE "public"."channels" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."direct_message_reactions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "message_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "emoji" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "timezone"('utc'::"text", "now"()) NOT NULL
);

ALTER TABLE ONLY "public"."direct_message_reactions" REPLICA IDENTITY FULL;


ALTER TABLE "public"."direct_message_reactions" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."direct_messages" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "sender_id" "uuid" NOT NULL,
    "recipient_id" "uuid" NOT NULL,
    "content" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "read_at" timestamp with time zone,
    "delivered_at" timestamp with time zone,
    "reply_to_id" "uuid",
    "file_url" "text",
    "file_type" "text",
    "file_name" "text"
);

ALTER TABLE ONLY "public"."direct_messages" REPLICA IDENTITY FULL;


ALTER TABLE "public"."direct_messages" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."final_grades" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "student_id" "uuid" NOT NULL,
    "subject_id" "uuid" NOT NULL,
    "group_id" "uuid" NOT NULL,
    "teacher_id" "uuid",
    "academic_year" integer NOT NULL,
    "period_type" "text" NOT NULL,
    "period_number" integer DEFAULT 1 NOT NULL,
    "value" integer NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "final_grades_period_type_check" CHECK (("period_type" = ANY (ARRAY['quarter'::"text", 'semester'::"text", 'year'::"text", 'exam'::"text"]))),
    CONSTRAINT "final_grades_value_check" CHECK ((("value" >= 0) AND ("value" <= 100)))
);


ALTER TABLE "public"."final_grades" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."grade_history" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "student_id" "uuid" NOT NULL,
    "subject_id" "uuid" NOT NULL,
    "group_id" "uuid" NOT NULL,
    "lesson_date" "date",
    "old_value" integer,
    "new_value" integer,
    "action" "text" NOT NULL,
    "changed_by" "uuid",
    "changed_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "grade_history_action_check" CHECK (("action" = ANY (ARRAY['insert'::"text", 'update'::"text", 'delete'::"text"])))
);


ALTER TABLE "public"."grade_history" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."grades" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "student_id" "uuid" NOT NULL,
    "subject_id" "uuid" NOT NULL,
    "teacher_id" "uuid" NOT NULL,
    "group_id" "uuid" NOT NULL,
    "value" numeric NOT NULL,
    "comment" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "lesson_date" "date" DEFAULT CURRENT_DATE NOT NULL,
    CONSTRAINT "grades_value_check" CHECK ((("value" >= (0)::numeric) AND ("value" <= (100)::numeric)))
);


ALTER TABLE "public"."grades" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."groups" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "homeroom_teacher_id" "uuid"
);


ALTER TABLE "public"."groups" OWNER TO "postgres";


COMMENT ON COLUMN "public"."groups"."homeroom_teacher_id" IS 'Классный руководитель группы (роль teacher)';



CREATE TABLE IF NOT EXISTS "public"."homework" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "teacher_id" "uuid" NOT NULL,
    "subject_id" "uuid" NOT NULL,
    "group_id" "uuid" NOT NULL,
    "title" "text" NOT NULL,
    "description" "text",
    "due_at" timestamp with time zone NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."homework" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."homework_submissions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "homework_id" "uuid" NOT NULL,
    "student_id" "uuid" NOT NULL,
    "answer_text" "text",
    "storage_path" "text",
    "file_name" "text",
    "status" "text" DEFAULT 'submitted'::"text" NOT NULL,
    "grade" integer,
    "feedback" "text",
    "submitted_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "graded_at" timestamp with time zone,
    CONSTRAINT "homework_submissions_grade_check" CHECK ((("grade" >= 0) AND ("grade" <= 100))),
    CONSTRAINT "homework_submissions_status_check" CHECK (("status" = ANY (ARRAY['submitted'::"text", 'graded'::"text"])))
);


ALTER TABLE "public"."homework_submissions" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."invite_codes" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "code" "text" NOT NULL,
    "role" "text" NOT NULL,
    "group_id" "uuid",
    "created_by" "uuid",
    "used_by" "uuid",
    "used_at" timestamp with time zone,
    "expires_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "student_id" "uuid",
    CONSTRAINT "invite_codes_role_check" CHECK (("role" = ANY (ARRAY['admin'::"text", 'teacher'::"text", 'student'::"text", 'parent'::"text", 'guard'::"text", 'library'::"text"])))
);


ALTER TABLE "public"."invite_codes" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."key_logs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "key_id" "uuid" NOT NULL,
    "taken_by" "uuid",
    "taken_by_name" "text" NOT NULL,
    "guard_id" "uuid",
    "issued_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "returned_at" timestamp with time zone,
    "returned_guard_id" "uuid",
    "note" "text"
);


ALTER TABLE "public"."key_logs" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."keys" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "room" "text" NOT NULL,
    "description" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."keys" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."lessons" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "teacher_subject_id" "uuid" NOT NULL,
    "day_of_week" integer NOT NULL,
    "start_time" time without time zone NOT NULL,
    "end_time" time without time zone NOT NULL,
    "room" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "lessons_day_of_week_check" CHECK ((("day_of_week" >= 1) AND ("day_of_week" <= 6)))
);


ALTER TABLE "public"."lessons" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."message_reactions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "message_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "emoji" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);

ALTER TABLE ONLY "public"."message_reactions" REPLICA IDENTITY FULL;


ALTER TABLE "public"."message_reactions" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."messages" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "channel_id" "uuid" NOT NULL,
    "sender_id" "uuid" NOT NULL,
    "content" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "reply_to_id" "uuid",
    "file_url" "text",
    "file_type" "text",
    "file_name" "text"
);

ALTER TABLE ONLY "public"."messages" REPLICA IDENTITY FULL;


ALTER TABLE "public"."messages" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."notifications" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "title" "text" NOT NULL,
    "message" "text" NOT NULL,
    "link" "text" DEFAULT '/messages'::"text",
    "is_read" boolean DEFAULT false,
    "created_at" timestamp with time zone DEFAULT "now"()
);

ALTER TABLE ONLY "public"."notifications" REPLICA IDENTITY FULL;


ALTER TABLE "public"."notifications" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."praises" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "student_id" "uuid" NOT NULL,
    "sender_id" "uuid" NOT NULL,
    "kind" "text" NOT NULL,
    "comment" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "praises_kind_check" CHECK (("kind" = ANY (ARRAY['great_week'::"text", 'excellent_work'::"text", 'keep_it_up'::"text", 'visible_progress'::"text", 'team_player'::"text", 'perfect_focus'::"text"])))
);


ALTER TABLE "public"."praises" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."shifts" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "guard_id" "uuid" NOT NULL,
    "started_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "ended_at" timestamp with time zone,
    "notes" "text"
);


ALTER TABLE "public"."shifts" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."subjects" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."subjects" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."teacher_subjects" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "teacher_id" "uuid" NOT NULL,
    "subject_id" "uuid" NOT NULL,
    "group_id" "uuid" NOT NULL
);


ALTER TABLE "public"."teacher_subjects" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."theses" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "student_id" "uuid" NOT NULL,
    "supervisor_id" "uuid" NOT NULL,
    "title" "text" NOT NULL,
    "description" "text",
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "reject_reason" "text",
    "defense_date" "date",
    "defense_grade" integer,
    "defense_comment" "text",
    "academic_year" integer NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "theses_defense_grade_check" CHECK ((("defense_grade" >= 0) AND ("defense_grade" <= 100))),
    CONSTRAINT "theses_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'approved'::"text", 'rejected'::"text", 'defended'::"text"])))
);


ALTER TABLE "public"."theses" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."thesis_files" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "thesis_id" "uuid" NOT NULL,
    "uploaded_by" "uuid",
    "file_name" "text" NOT NULL,
    "storage_path" "text" NOT NULL,
    "size_bytes" bigint,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."thesis_files" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."thesis_milestones" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "thesis_id" "uuid" NOT NULL,
    "title" "text" NOT NULL,
    "due_date" "date",
    "done" boolean DEFAULT false NOT NULL,
    "done_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."thesis_milestones" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."typing_status" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "scope" "text" NOT NULL,
    "scope_id" "text" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "typing_status_scope_check" CHECK (("scope" = ANY (ARRAY['channel'::"text", 'dm'::"text"])))
);

ALTER TABLE ONLY "public"."typing_status" REPLICA IDENTITY FULL;


ALTER TABLE "public"."typing_status" OWNER TO "postgres";


ALTER TABLE ONLY "public"."academic_periods"
    ADD CONSTRAINT "academic_periods_academic_year_type_number_key" UNIQUE ("academic_year", "type", "number");



ALTER TABLE ONLY "public"."academic_periods"
    ADD CONSTRAINT "academic_periods_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."attendance"
    ADD CONSTRAINT "attendance_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."attendance"
    ADD CONSTRAINT "attendance_unique_cell" UNIQUE ("student_id", "subject_id", "group_id", "lesson_date");



ALTER TABLE ONLY "public"."book_loans"
    ADD CONSTRAINT "book_loans_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."books"
    ADD CONSTRAINT "books_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."channel_members"
    ADD CONSTRAINT "channel_members_pkey" PRIMARY KEY ("channel_id", "user_id");



ALTER TABLE ONLY "public"."channel_reads"
    ADD CONSTRAINT "channel_reads_pkey" PRIMARY KEY ("channel_id", "user_id");



ALTER TABLE ONLY "public"."channels"
    ADD CONSTRAINT "channels_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."direct_message_reactions"
    ADD CONSTRAINT "direct_message_reactions_message_id_user_id_emoji_key" UNIQUE ("message_id", "user_id", "emoji");



ALTER TABLE ONLY "public"."direct_message_reactions"
    ADD CONSTRAINT "direct_message_reactions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."direct_messages"
    ADD CONSTRAINT "direct_messages_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."final_grades"
    ADD CONSTRAINT "final_grades_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."final_grades"
    ADD CONSTRAINT "final_grades_unique" UNIQUE ("student_id", "subject_id", "group_id", "academic_year", "period_type", "period_number");



ALTER TABLE ONLY "public"."grade_history"
    ADD CONSTRAINT "grade_history_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."grades"
    ADD CONSTRAINT "grades_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."grades"
    ADD CONSTRAINT "grades_unique_cell" UNIQUE ("student_id", "subject_id", "group_id", "lesson_date");



ALTER TABLE ONLY "public"."groups"
    ADD CONSTRAINT "groups_name_key" UNIQUE ("name");



ALTER TABLE ONLY "public"."groups"
    ADD CONSTRAINT "groups_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."homework"
    ADD CONSTRAINT "homework_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."homework_submissions"
    ADD CONSTRAINT "homework_submissions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."homework_submissions"
    ADD CONSTRAINT "homework_submissions_unique" UNIQUE ("homework_id", "student_id");



ALTER TABLE ONLY "public"."invite_codes"
    ADD CONSTRAINT "invite_codes_code_key" UNIQUE ("code");



ALTER TABLE ONLY "public"."invite_codes"
    ADD CONSTRAINT "invite_codes_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."key_logs"
    ADD CONSTRAINT "key_logs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."keys"
    ADD CONSTRAINT "keys_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."keys"
    ADD CONSTRAINT "keys_room_key" UNIQUE ("room");



ALTER TABLE ONLY "public"."lessons"
    ADD CONSTRAINT "lessons_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."message_reactions"
    ADD CONSTRAINT "message_reactions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."message_reactions"
    ADD CONSTRAINT "message_reactions_unique" UNIQUE ("message_id", "user_id");



ALTER TABLE ONLY "public"."messages"
    ADD CONSTRAINT "messages_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."notifications"
    ADD CONSTRAINT "notifications_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."praises"
    ADD CONSTRAINT "praises_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."shifts"
    ADD CONSTRAINT "shifts_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."subjects"
    ADD CONSTRAINT "subjects_name_key" UNIQUE ("name");



ALTER TABLE ONLY "public"."subjects"
    ADD CONSTRAINT "subjects_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."teacher_subjects"
    ADD CONSTRAINT "teacher_subjects_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."teacher_subjects"
    ADD CONSTRAINT "teacher_subjects_teacher_id_subject_id_group_id_key" UNIQUE ("teacher_id", "subject_id", "group_id");



ALTER TABLE ONLY "public"."theses"
    ADD CONSTRAINT "theses_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."theses"
    ADD CONSTRAINT "theses_student_id_key" UNIQUE ("student_id");



ALTER TABLE ONLY "public"."thesis_files"
    ADD CONSTRAINT "thesis_files_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."thesis_milestones"
    ADD CONSTRAINT "thesis_milestones_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."typing_status"
    ADD CONSTRAINT "typing_status_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."typing_status"
    ADD CONSTRAINT "typing_status_scope_id_user_unique" UNIQUE ("scope", "scope_id", "user_id");



ALTER TABLE ONLY "public"."typing_status"
    ADD CONSTRAINT "typing_status_unique" UNIQUE ("scope", "scope_id", "user_id");



CREATE INDEX "attendance_cell_idx" ON "public"."attendance" USING "btree" ("subject_id", "group_id", "lesson_date" DESC);



CREATE INDEX "attendance_student_idx" ON "public"."attendance" USING "btree" ("student_id", "lesson_date" DESC);



CREATE INDEX "book_loans_book_idx" ON "public"."book_loans" USING "btree" ("book_id");



CREATE UNIQUE INDEX "book_loans_one_active" ON "public"."book_loans" USING "btree" ("student_id", "book_id") WHERE ("status" = ANY (ARRAY['requested'::"text", 'approved'::"text", 'issued'::"text"]));



CREATE INDEX "book_loans_student_idx" ON "public"."book_loans" USING "btree" ("student_id", "requested_at" DESC);



CREATE INDEX "direct_messages_recipient_idx" ON "public"."direct_messages" USING "btree" ("recipient_id", "created_at");



CREATE INDEX "direct_messages_sender_idx" ON "public"."direct_messages" USING "btree" ("sender_id", "created_at");



CREATE INDEX "grade_history_cell_idx" ON "public"."grade_history" USING "btree" ("subject_id", "group_id", "changed_at" DESC);



CREATE INDEX "grade_history_student_idx" ON "public"."grade_history" USING "btree" ("student_id", "changed_at" DESC);



CREATE INDEX "homework_group_idx" ON "public"."homework" USING "btree" ("group_id", "due_at" DESC);



CREATE INDEX "homework_submissions_student_idx" ON "public"."homework_submissions" USING "btree" ("student_id");



CREATE INDEX "idx_channel_members_lookup" ON "public"."channel_members" USING "btree" ("channel_id", "user_id");



CREATE UNIQUE INDEX "key_logs_one_active" ON "public"."key_logs" USING "btree" ("key_id") WHERE ("returned_at" IS NULL);



CREATE UNIQUE INDEX "one_monitor_per_group" ON "public"."profiles" USING "btree" ("group_id") WHERE (("is_group_monitor" = true) AND ("role" = 'student'::"text"));



CREATE INDEX "praises_sender_idx" ON "public"."praises" USING "btree" ("sender_id", "created_at" DESC);



CREATE INDEX "praises_student_idx" ON "public"."praises" USING "btree" ("student_id", "created_at" DESC);



CREATE UNIQUE INDEX "shifts_one_open" ON "public"."shifts" USING "btree" ("guard_id") WHERE ("ended_at" IS NULL);



CREATE INDEX "thesis_files_thesis_idx" ON "public"."thesis_files" USING "btree" ("thesis_id");



CREATE INDEX "thesis_milestones_thesis_idx" ON "public"."thesis_milestones" USING "btree" ("thesis_id");



CREATE OR REPLACE TRIGGER "attendance_touch_trg" BEFORE UPDATE ON "public"."attendance" FOR EACH ROW EXECUTE FUNCTION "public"."attendance_touch"();



CREATE OR REPLACE TRIGGER "grades_history_trg" AFTER INSERT OR DELETE OR UPDATE ON "public"."grades" FOR EACH ROW EXECUTE FUNCTION "public"."log_grade_change"();



CREATE OR REPLACE TRIGGER "milestones_guard_trg" BEFORE INSERT OR UPDATE ON "public"."thesis_milestones" FOR EACH ROW EXECUTE FUNCTION "public"."milestones_guard"();



CREATE OR REPLACE TRIGGER "notify_attendance_trg" AFTER INSERT OR DELETE OR UPDATE ON "public"."attendance" FOR EACH ROW EXECUTE FUNCTION "public"."notify_on_attendance"();



CREATE OR REPLACE TRIGGER "notify_book_loan_trg" AFTER INSERT OR UPDATE ON "public"."book_loans" FOR EACH ROW EXECUTE FUNCTION "public"."notify_on_book_loan"();



CREATE OR REPLACE TRIGGER "notify_grade_trg" AFTER INSERT OR UPDATE ON "public"."grades" FOR EACH ROW EXECUTE FUNCTION "public"."notify_on_grade"();



CREATE OR REPLACE TRIGGER "notify_homework_trg" AFTER INSERT ON "public"."homework" FOR EACH ROW EXECUTE FUNCTION "public"."notify_on_homework"();



CREATE OR REPLACE TRIGGER "notify_praise_trg" AFTER INSERT ON "public"."praises" FOR EACH ROW EXECUTE FUNCTION "public"."notify_on_praise"();



CREATE OR REPLACE TRIGGER "notify_submission_trg" AFTER INSERT OR UPDATE ON "public"."homework_submissions" FOR EACH ROW EXECUTE FUNCTION "public"."notify_on_submission"();



CREATE OR REPLACE TRIGGER "notify_thesis_trg" AFTER INSERT OR UPDATE ON "public"."theses" FOR EACH ROW EXECUTE FUNCTION "public"."notify_on_thesis"();



CREATE OR REPLACE TRIGGER "theses_guard_trg" BEFORE UPDATE ON "public"."theses" FOR EACH ROW EXECUTE FUNCTION "public"."theses_guard"();



CREATE OR REPLACE TRIGGER "trg_check_child_is_student" BEFORE INSERT OR UPDATE ON "public"."profiles" FOR EACH ROW EXECUTE FUNCTION "public"."check_child_is_student"();



CREATE OR REPLACE TRIGGER "trg_prevent_role_change" BEFORE UPDATE ON "public"."profiles" FOR EACH ROW EXECUTE FUNCTION "public"."prevent_role_change"();



CREATE OR REPLACE TRIGGER "trg_protect_profile_fields" BEFORE UPDATE ON "public"."profiles" FOR EACH ROW EXECUTE FUNCTION "public"."protect_profile_fields"();



CREATE OR REPLACE TRIGGER "trigger_notify_direct_message" AFTER INSERT ON "public"."direct_messages" FOR EACH ROW EXECUTE FUNCTION "public"."notify_on_direct_message"();



CREATE OR REPLACE TRIGGER "trigger_notify_group_message" AFTER INSERT ON "public"."messages" FOR EACH ROW EXECUTE FUNCTION "public"."notify_on_group_message"();



ALTER TABLE ONLY "public"."attendance"
    ADD CONSTRAINT "attendance_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."attendance"
    ADD CONSTRAINT "attendance_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."attendance"
    ADD CONSTRAINT "attendance_subject_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."attendance"
    ADD CONSTRAINT "attendance_teacher_id_fkey" FOREIGN KEY ("teacher_id") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."book_loans"
    ADD CONSTRAINT "book_loans_book_id_fkey" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."book_loans"
    ADD CONSTRAINT "book_loans_librarian_id_fkey" FOREIGN KEY ("librarian_id") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."book_loans"
    ADD CONSTRAINT "book_loans_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."channel_members"
    ADD CONSTRAINT "channel_members_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "public"."channels"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."channel_members"
    ADD CONSTRAINT "channel_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."channel_reads"
    ADD CONSTRAINT "channel_reads_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "public"."channels"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."channel_reads"
    ADD CONSTRAINT "channel_reads_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."channels"
    ADD CONSTRAINT "channels_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."channels"
    ADD CONSTRAINT "channels_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."direct_message_reactions"
    ADD CONSTRAINT "direct_message_reactions_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "public"."direct_messages"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."direct_message_reactions"
    ADD CONSTRAINT "direct_message_reactions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."direct_messages"
    ADD CONSTRAINT "direct_messages_recipient_id_fkey" FOREIGN KEY ("recipient_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."direct_messages"
    ADD CONSTRAINT "direct_messages_reply_to_id_fkey" FOREIGN KEY ("reply_to_id") REFERENCES "public"."direct_messages"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."direct_messages"
    ADD CONSTRAINT "direct_messages_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."final_grades"
    ADD CONSTRAINT "final_grades_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."final_grades"
    ADD CONSTRAINT "final_grades_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."final_grades"
    ADD CONSTRAINT "final_grades_subject_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."final_grades"
    ADD CONSTRAINT "final_grades_teacher_id_fkey" FOREIGN KEY ("teacher_id") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."grades"
    ADD CONSTRAINT "grades_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."grades"
    ADD CONSTRAINT "grades_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."grades"
    ADD CONSTRAINT "grades_subject_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."grades"
    ADD CONSTRAINT "grades_teacher_id_fkey" FOREIGN KEY ("teacher_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."groups"
    ADD CONSTRAINT "groups_homeroom_teacher_id_fkey" FOREIGN KEY ("homeroom_teacher_id") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."homework"
    ADD CONSTRAINT "homework_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."homework"
    ADD CONSTRAINT "homework_subject_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."homework_submissions"
    ADD CONSTRAINT "homework_submissions_homework_id_fkey" FOREIGN KEY ("homework_id") REFERENCES "public"."homework"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."homework_submissions"
    ADD CONSTRAINT "homework_submissions_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."homework"
    ADD CONSTRAINT "homework_teacher_id_fkey" FOREIGN KEY ("teacher_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."invite_codes"
    ADD CONSTRAINT "invite_codes_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."invite_codes"
    ADD CONSTRAINT "invite_codes_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id");



ALTER TABLE ONLY "public"."invite_codes"
    ADD CONSTRAINT "invite_codes_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."invite_codes"
    ADD CONSTRAINT "invite_codes_used_by_fkey" FOREIGN KEY ("used_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."key_logs"
    ADD CONSTRAINT "key_logs_guard_id_fkey" FOREIGN KEY ("guard_id") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."key_logs"
    ADD CONSTRAINT "key_logs_key_id_fkey" FOREIGN KEY ("key_id") REFERENCES "public"."keys"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."key_logs"
    ADD CONSTRAINT "key_logs_returned_guard_id_fkey" FOREIGN KEY ("returned_guard_id") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."key_logs"
    ADD CONSTRAINT "key_logs_taken_by_fkey" FOREIGN KEY ("taken_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."lessons"
    ADD CONSTRAINT "lessons_teacher_subject_id_fkey" FOREIGN KEY ("teacher_subject_id") REFERENCES "public"."teacher_subjects"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."message_reactions"
    ADD CONSTRAINT "message_reactions_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "public"."messages"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."message_reactions"
    ADD CONSTRAINT "message_reactions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."messages"
    ADD CONSTRAINT "messages_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "public"."channels"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."messages"
    ADD CONSTRAINT "messages_reply_to_id_fkey" FOREIGN KEY ("reply_to_id") REFERENCES "public"."messages"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."messages"
    ADD CONSTRAINT "messages_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."notifications"
    ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."praises"
    ADD CONSTRAINT "praises_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."praises"
    ADD CONSTRAINT "praises_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_child_id_fkey" FOREIGN KEY ("child_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id");



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_id_fkey" FOREIGN KEY ("id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."shifts"
    ADD CONSTRAINT "shifts_guard_id_fkey" FOREIGN KEY ("guard_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."teacher_subjects"
    ADD CONSTRAINT "teacher_subjects_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."teacher_subjects"
    ADD CONSTRAINT "teacher_subjects_subject_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."teacher_subjects"
    ADD CONSTRAINT "teacher_subjects_teacher_id_fkey" FOREIGN KEY ("teacher_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."theses"
    ADD CONSTRAINT "theses_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."theses"
    ADD CONSTRAINT "theses_supervisor_id_fkey" FOREIGN KEY ("supervisor_id") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."thesis_files"
    ADD CONSTRAINT "thesis_files_thesis_id_fkey" FOREIGN KEY ("thesis_id") REFERENCES "public"."theses"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."thesis_files"
    ADD CONSTRAINT "thesis_files_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."thesis_milestones"
    ADD CONSTRAINT "thesis_milestones_thesis_id_fkey" FOREIGN KEY ("thesis_id") REFERENCES "public"."theses"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."typing_status"
    ADD CONSTRAINT "typing_status_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



CREATE POLICY "Allow all on typing_status" ON "public"."typing_status" TO "authenticated" USING (true) WITH CHECK (true);



CREATE POLICY "Allow read realtime direct_message_reactions" ON "public"."direct_message_reactions" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "Allow read realtime direct_messages" ON "public"."direct_messages" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "Allow read realtime message_reactions" ON "public"."message_reactions" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "Allow read realtime messages" ON "public"."messages" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "Allow select for channel members" ON "public"."messages" FOR SELECT TO "authenticated" USING (((EXISTS ( SELECT 1
   FROM "public"."channel_members" "cm"
  WHERE (("cm"."channel_id" = "messages"."channel_id") AND ("cm"."user_id" = "auth"."uid"())))) OR (EXISTS ( SELECT 1
   FROM "public"."channels" "c"
  WHERE (("c"."id" = "messages"."channel_id") AND (("c"."type" = ANY (ARRAY['public'::"text", 'general'::"text"])) OR ("c"."created_by" = "auth"."uid"())))))));



CREATE POLICY "Enable all for direct_message_reactions" ON "public"."direct_message_reactions" USING (true) WITH CHECK (true);



CREATE POLICY "Enable all for message_reactions" ON "public"."message_reactions" USING (true) WITH CHECK (true);



ALTER TABLE "public"."academic_periods" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."attendance" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "attendance_delete" ON "public"."attendance" FOR DELETE USING ((("public"."my_role"() = 'admin'::"text") OR (EXISTS ( SELECT 1
   FROM "public"."teacher_subjects" "ts"
  WHERE (("ts"."teacher_id" = "auth"."uid"()) AND ("ts"."subject_id" = "attendance"."subject_id") AND ("ts"."group_id" = "attendance"."group_id"))))));



CREATE POLICY "attendance_insert" ON "public"."attendance" FOR INSERT WITH CHECK ((("public"."my_role"() = 'admin'::"text") OR (("teacher_id" = "auth"."uid"()) AND (EXISTS ( SELECT 1
   FROM "public"."teacher_subjects" "ts"
  WHERE (("ts"."teacher_id" = "auth"."uid"()) AND ("ts"."subject_id" = "attendance"."subject_id") AND ("ts"."group_id" = "attendance"."group_id")))))));



CREATE POLICY "attendance_select" ON "public"."attendance" FOR SELECT USING ((("public"."my_role"() = 'admin'::"text") OR ("student_id" = "auth"."uid"()) OR ("student_id" = ( SELECT "p"."child_id"
   FROM "public"."profiles" "p"
  WHERE ("p"."id" = "auth"."uid"()))) OR (EXISTS ( SELECT 1
   FROM "public"."teacher_subjects" "ts"
  WHERE (("ts"."teacher_id" = "auth"."uid"()) AND ("ts"."subject_id" = "attendance"."subject_id") AND ("ts"."group_id" = "attendance"."group_id"))))));



CREATE POLICY "attendance_update" ON "public"."attendance" FOR UPDATE USING ((("public"."my_role"() = 'admin'::"text") OR (EXISTS ( SELECT 1
   FROM "public"."teacher_subjects" "ts"
  WHERE (("ts"."teacher_id" = "auth"."uid"()) AND ("ts"."subject_id" = "attendance"."subject_id") AND ("ts"."group_id" = "attendance"."group_id")))))) WITH CHECK ((("public"."my_role"() = 'admin'::"text") OR (EXISTS ( SELECT 1
   FROM "public"."teacher_subjects" "ts"
  WHERE (("ts"."teacher_id" = "auth"."uid"()) AND ("ts"."subject_id" = "attendance"."subject_id") AND ("ts"."group_id" = "attendance"."group_id"))))));



ALTER TABLE "public"."book_loans" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "book_loans_delete" ON "public"."book_loans" FOR DELETE USING (("public"."my_role"() = 'admin'::"text"));



CREATE POLICY "book_loans_insert" ON "public"."book_loans" FOR INSERT WITH CHECK ((("student_id" = "auth"."uid"()) AND ("status" = 'requested'::"text")));



CREATE POLICY "book_loans_select" ON "public"."book_loans" FOR SELECT USING ((("public"."my_role"() = ANY (ARRAY['library'::"text", 'admin'::"text"])) OR ("student_id" = "auth"."uid"()) OR ("student_id" = ( SELECT "p"."child_id"
   FROM "public"."profiles" "p"
  WHERE ("p"."id" = "auth"."uid"())))));



CREATE POLICY "book_loans_update_staff" ON "public"."book_loans" FOR UPDATE USING (("public"."my_role"() = ANY (ARRAY['library'::"text", 'admin'::"text"]))) WITH CHECK (("public"."my_role"() = ANY (ARRAY['library'::"text", 'admin'::"text"])));



CREATE POLICY "book_loans_update_student" ON "public"."book_loans" FOR UPDATE USING ((("student_id" = "auth"."uid"()) AND ("status" = 'requested'::"text"))) WITH CHECK ((("student_id" = "auth"."uid"()) AND ("status" = 'cancelled'::"text")));



ALTER TABLE "public"."books" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "books_select" ON "public"."books" FOR SELECT USING (("public"."my_role"() <> 'guard'::"text"));



CREATE POLICY "books_write" ON "public"."books" USING (("public"."my_role"() = ANY (ARRAY['library'::"text", 'admin'::"text"]))) WITH CHECK (("public"."my_role"() = ANY (ARRAY['library'::"text", 'admin'::"text"])));



ALTER TABLE "public"."channel_members" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "channel_members_delete_own_or_creator" ON "public"."channel_members" FOR DELETE USING ((("user_id" = "auth"."uid"()) OR (EXISTS ( SELECT 1
   FROM "public"."channels" "c"
  WHERE (("c"."id" = "channel_members"."channel_id") AND ("c"."created_by" = "auth"."uid"()))))));



CREATE POLICY "channel_members_insert_by_creator" ON "public"."channel_members" FOR INSERT WITH CHECK (((EXISTS ( SELECT 1
   FROM "public"."channels" "c"
  WHERE (("c"."id" = "channel_members"."channel_id") AND ("c"."created_by" = "auth"."uid"())))) AND (("user_id" = "auth"."uid"()) OR "public"."can_message"("auth"."uid"(), "user_id"))));



CREATE POLICY "channel_members_select" ON "public"."channel_members" FOR SELECT USING ((("user_id" = "auth"."uid"()) OR "public"."is_channel_member"("channel_id", "auth"."uid"())));



ALTER TABLE "public"."channel_reads" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "channel_reads_own" ON "public"."channel_reads" TO "authenticated" USING (("user_id" = "auth"."uid"())) WITH CHECK (("user_id" = "auth"."uid"()));



CREATE POLICY "channel_reads_select_members" ON "public"."channel_reads" FOR SELECT USING ((EXISTS ( SELECT 1
   FROM "public"."channels" "c"
  WHERE (("c"."id" = "channel_reads"."channel_id") AND ((("c"."type" = 'custom'::"text") AND (EXISTS ( SELECT 1
           FROM "public"."channel_members" "cm"
          WHERE (("cm"."channel_id" = "c"."id") AND ("cm"."user_id" = "auth"."uid"()))))) OR (("c"."type" = 'teachers_only'::"text") AND ("public"."my_role"() = 'teacher'::"text")) OR (("c"."type" = 'students_only'::"text") AND ("public"."my_role"() = 'student'::"text")) OR ("public"."my_role"() = 'admin'::"text") OR (("c"."type" = 'parents_only'::"text") AND ((("public"."my_role"() = 'parent'::"text") AND ("c"."group_id" = ( SELECT "profiles"."group_id"
           FROM "public"."profiles"
          WHERE ("profiles"."id" = ( SELECT "profiles_1"."child_id"
                   FROM "public"."profiles" "profiles_1"
                  WHERE ("profiles_1"."id" = "auth"."uid"())))))) OR (("public"."my_role"() = 'teacher'::"text") AND (EXISTS ( SELECT 1
           FROM "public"."teacher_subjects" "ts"
          WHERE (("ts"."teacher_id" = "auth"."uid"()) AND ("ts"."group_id" = "c"."group_id"))))) OR (("public"."my_role"() = 'student'::"text") AND ("c"."group_id" = ( SELECT "profiles"."group_id"
           FROM "public"."profiles"
          WHERE ("profiles"."id" = "auth"."uid"())))))))))));



ALTER TABLE "public"."channels" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "channels_admin_write" ON "public"."channels" TO "authenticated" USING (("public"."my_role"() = 'admin'::"text")) WITH CHECK (("public"."my_role"() = 'admin'::"text"));



CREATE POLICY "channels_delete_own_custom" ON "public"."channels" FOR DELETE USING ((("type" = 'custom'::"text") AND ("created_by" = "auth"."uid"())));



CREATE POLICY "channels_insert_custom_by_owner" ON "public"."channels" FOR INSERT WITH CHECK ((("type" = 'custom'::"text") AND ("created_by" = "auth"."uid"())));



CREATE POLICY "channels_select_by_role" ON "public"."channels" FOR SELECT USING (((("type" = 'teachers_only'::"text") AND ("public"."my_role"() = 'teacher'::"text")) OR (("type" = 'students_only'::"text") AND ("public"."my_role"() = 'student'::"text")) OR ("public"."my_role"() = 'admin'::"text") OR (("type" = 'parents_only'::"text") AND ((("public"."my_role"() = 'parent'::"text") AND ("group_id" = ( SELECT "profiles"."group_id"
   FROM "public"."profiles"
  WHERE ("profiles"."id" = ( SELECT "profiles_1"."child_id"
           FROM "public"."profiles" "profiles_1"
          WHERE ("profiles_1"."id" = "auth"."uid"())))))) OR (("public"."my_role"() = 'teacher'::"text") AND (EXISTS ( SELECT 1
   FROM "public"."teacher_subjects" "ts"
  WHERE (("ts"."teacher_id" = "auth"."uid"()) AND ("ts"."group_id" = "channels"."group_id"))))) OR (("public"."my_role"() = 'student'::"text") AND ("group_id" = ( SELECT "profiles"."group_id"
   FROM "public"."profiles"
  WHERE ("profiles"."id" = "auth"."uid"()))))))));



CREATE POLICY "channels_select_custom_member" ON "public"."channels" FOR SELECT USING ((("type" = 'custom'::"text") AND (EXISTS ( SELECT 1
   FROM "public"."channel_members" "cm"
  WHERE (("cm"."channel_id" = "channels"."id") AND ("cm"."user_id" = "auth"."uid"()))))));



CREATE POLICY "channels_update_own_custom" ON "public"."channels" FOR UPDATE USING ((("type" = 'custom'::"text") AND ("created_by" = "auth"."uid"()))) WITH CHECK ((("type" = 'custom'::"text") AND ("created_by" = "auth"."uid"())));



ALTER TABLE "public"."direct_message_reactions" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."direct_messages" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "direct_messages_delete_own" ON "public"."direct_messages" FOR DELETE USING (("sender_id" = "auth"."uid"()));



CREATE POLICY "direct_messages_insert_allowed" ON "public"."direct_messages" FOR INSERT WITH CHECK ((("sender_id" = "auth"."uid"()) AND "public"."can_message"("sender_id", "recipient_id")));



CREATE POLICY "direct_messages_select_own" ON "public"."direct_messages" FOR SELECT USING ((("sender_id" = "auth"."uid"()) OR ("recipient_id" = "auth"."uid"())));



CREATE POLICY "direct_messages_update_mark_read" ON "public"."direct_messages" FOR UPDATE USING (("recipient_id" = "auth"."uid"())) WITH CHECK (("recipient_id" = "auth"."uid"()));



ALTER TABLE "public"."final_grades" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "final_grades_delete" ON "public"."final_grades" FOR DELETE USING ((("public"."my_role"() = 'admin'::"text") OR (EXISTS ( SELECT 1
   FROM "public"."teacher_subjects" "ts"
  WHERE (("ts"."teacher_id" = "auth"."uid"()) AND ("ts"."subject_id" = "final_grades"."subject_id") AND ("ts"."group_id" = "final_grades"."group_id"))))));



CREATE POLICY "final_grades_insert" ON "public"."final_grades" FOR INSERT WITH CHECK ((("public"."my_role"() = 'admin'::"text") OR (("teacher_id" = "auth"."uid"()) AND (EXISTS ( SELECT 1
   FROM "public"."teacher_subjects" "ts"
  WHERE (("ts"."teacher_id" = "auth"."uid"()) AND ("ts"."subject_id" = "final_grades"."subject_id") AND ("ts"."group_id" = "final_grades"."group_id")))))));



CREATE POLICY "final_grades_select" ON "public"."final_grades" FOR SELECT USING ((("public"."my_role"() = 'admin'::"text") OR ("student_id" = "auth"."uid"()) OR ("student_id" = ( SELECT "p"."child_id"
   FROM "public"."profiles" "p"
  WHERE ("p"."id" = "auth"."uid"()))) OR (EXISTS ( SELECT 1
   FROM "public"."teacher_subjects" "ts"
  WHERE (("ts"."teacher_id" = "auth"."uid"()) AND ("ts"."subject_id" = "final_grades"."subject_id") AND ("ts"."group_id" = "final_grades"."group_id"))))));



CREATE POLICY "final_grades_update" ON "public"."final_grades" FOR UPDATE USING ((("public"."my_role"() = 'admin'::"text") OR (EXISTS ( SELECT 1
   FROM "public"."teacher_subjects" "ts"
  WHERE (("ts"."teacher_id" = "auth"."uid"()) AND ("ts"."subject_id" = "final_grades"."subject_id") AND ("ts"."group_id" = "final_grades"."group_id")))))) WITH CHECK ((("public"."my_role"() = 'admin'::"text") OR (EXISTS ( SELECT 1
   FROM "public"."teacher_subjects" "ts"
  WHERE (("ts"."teacher_id" = "auth"."uid"()) AND ("ts"."subject_id" = "final_grades"."subject_id") AND ("ts"."group_id" = "final_grades"."group_id"))))));



ALTER TABLE "public"."grade_history" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "grade_history_select" ON "public"."grade_history" FOR SELECT USING ((("public"."my_role"() = 'admin'::"text") OR ("student_id" = "auth"."uid"()) OR ("student_id" = ( SELECT "p"."child_id"
   FROM "public"."profiles" "p"
  WHERE ("p"."id" = "auth"."uid"()))) OR (EXISTS ( SELECT 1
   FROM "public"."teacher_subjects" "ts"
  WHERE (("ts"."teacher_id" = "auth"."uid"()) AND ("ts"."subject_id" = "grade_history"."subject_id") AND ("ts"."group_id" = "grade_history"."group_id"))))));



ALTER TABLE "public"."grades" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "grades_delete_teacher" ON "public"."grades" FOR DELETE TO "authenticated" USING (("teacher_id" = "auth"."uid"()));



CREATE POLICY "grades_insert_teacher" ON "public"."grades" FOR INSERT TO "authenticated" WITH CHECK ((("teacher_id" = "auth"."uid"()) AND (EXISTS ( SELECT 1
   FROM "public"."teacher_subjects" "ts"
  WHERE (("ts"."teacher_id" = "auth"."uid"()) AND ("ts"."subject_id" = "grades"."subject_id") AND ("ts"."group_id" = "grades"."group_id")))) AND (EXISTS ( SELECT 1
   FROM "public"."profiles" "p"
  WHERE (("p"."id" = "grades"."student_id") AND ("p"."group_id" = "grades"."group_id") AND ("p"."role" = 'student'::"text"))))));



CREATE POLICY "grades_select" ON "public"."grades" FOR SELECT TO "authenticated" USING ((("student_id" = "auth"."uid"()) OR ("teacher_id" = "auth"."uid"()) OR ("public"."my_role"() = 'admin'::"text") OR (("public"."my_role"() = 'parent'::"text") AND ("student_id" = ( SELECT "profiles"."child_id"
   FROM "public"."profiles"
  WHERE ("profiles"."id" = "auth"."uid"()))))));



CREATE POLICY "grades_update_teacher" ON "public"."grades" FOR UPDATE TO "authenticated" USING (("teacher_id" = "auth"."uid"())) WITH CHECK (("teacher_id" = "auth"."uid"()));



ALTER TABLE "public"."groups" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "groups_admin_write" ON "public"."groups" TO "authenticated" USING (("public"."my_role"() = 'admin'::"text")) WITH CHECK (("public"."my_role"() = 'admin'::"text"));



CREATE POLICY "groups_select_all" ON "public"."groups" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."homework" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "homework_select" ON "public"."homework" FOR SELECT USING ((("public"."my_role"() = 'admin'::"text") OR ("teacher_id" = "auth"."uid"()) OR ("group_id" = ( SELECT "p"."group_id"
   FROM "public"."profiles" "p"
  WHERE ("p"."id" = "auth"."uid"()))) OR ("group_id" = ( SELECT "c"."group_id"
   FROM ("public"."profiles" "p"
     JOIN "public"."profiles" "c" ON (("c"."id" = "p"."child_id")))
  WHERE ("p"."id" = "auth"."uid"())))));



CREATE POLICY "homework_sub_delete" ON "public"."homework_submissions" FOR DELETE USING ((("student_id" = "auth"."uid"()) OR ("public"."my_role"() = 'admin'::"text") OR "public"."homework_is_mine"("homework_id")));



CREATE POLICY "homework_sub_insert" ON "public"."homework_submissions" FOR INSERT WITH CHECK ((("student_id" = "auth"."uid"()) AND ("public"."homework_group_of"("homework_id") = ( SELECT "p"."group_id"
   FROM "public"."profiles" "p"
  WHERE ("p"."id" = "auth"."uid"())))));



CREATE POLICY "homework_sub_select" ON "public"."homework_submissions" FOR SELECT USING ((("public"."my_role"() = 'admin'::"text") OR ("student_id" = "auth"."uid"()) OR ("student_id" = ( SELECT "p"."child_id"
   FROM "public"."profiles" "p"
  WHERE ("p"."id" = "auth"."uid"()))) OR "public"."homework_is_mine"("homework_id")));



CREATE POLICY "homework_sub_update_student" ON "public"."homework_submissions" FOR UPDATE USING ((("student_id" = "auth"."uid"()) AND ("status" = 'submitted'::"text"))) WITH CHECK ((("student_id" = "auth"."uid"()) AND ("status" = 'submitted'::"text") AND ("grade" IS NULL)));



CREATE POLICY "homework_sub_update_teacher" ON "public"."homework_submissions" FOR UPDATE USING ((("public"."my_role"() = 'admin'::"text") OR "public"."homework_is_mine"("homework_id"))) WITH CHECK ((("public"."my_role"() = 'admin'::"text") OR "public"."homework_is_mine"("homework_id")));



ALTER TABLE "public"."homework_submissions" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "homework_write" ON "public"."homework" USING ((("public"."my_role"() = 'admin'::"text") OR (("teacher_id" = "auth"."uid"()) AND (EXISTS ( SELECT 1
   FROM "public"."teacher_subjects" "ts"
  WHERE (("ts"."teacher_id" = "auth"."uid"()) AND ("ts"."subject_id" = "homework"."subject_id") AND ("ts"."group_id" = "homework"."group_id"))))))) WITH CHECK ((("public"."my_role"() = 'admin'::"text") OR (("teacher_id" = "auth"."uid"()) AND (EXISTS ( SELECT 1
   FROM "public"."teacher_subjects" "ts"
  WHERE (("ts"."teacher_id" = "auth"."uid"()) AND ("ts"."subject_id" = "homework"."subject_id") AND ("ts"."group_id" = "homework"."group_id")))))));



ALTER TABLE "public"."invite_codes" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "invite_codes_admin_only" ON "public"."invite_codes" TO "authenticated" USING (("public"."my_role"() = 'admin'::"text")) WITH CHECK (("public"."my_role"() = 'admin'::"text"));



CREATE POLICY "invite_codes_insert_parent_by_student" ON "public"."invite_codes" FOR INSERT WITH CHECK ((("public"."my_role"() = 'student'::"text") AND ("role" = 'parent'::"text") AND ("student_id" = "auth"."uid"())));



CREATE POLICY "invite_codes_select_own_parent_invite" ON "public"."invite_codes" FOR SELECT USING ((("public"."my_role"() = 'student'::"text") AND ("student_id" = "auth"."uid"())));



ALTER TABLE "public"."key_logs" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "key_logs_delete" ON "public"."key_logs" FOR DELETE USING (("public"."my_role"() = 'admin'::"text"));



CREATE POLICY "key_logs_insert" ON "public"."key_logs" FOR INSERT WITH CHECK ((("public"."my_role"() = ANY (ARRAY['guard'::"text", 'admin'::"text"])) AND ("guard_id" = "auth"."uid"())));



CREATE POLICY "key_logs_select" ON "public"."key_logs" FOR SELECT USING ((("public"."my_role"() = ANY (ARRAY['guard'::"text", 'admin'::"text"])) OR ("taken_by" = "auth"."uid"())));



CREATE POLICY "key_logs_update" ON "public"."key_logs" FOR UPDATE USING (("public"."my_role"() = ANY (ARRAY['guard'::"text", 'admin'::"text"])));



ALTER TABLE "public"."keys" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "keys_delete" ON "public"."keys" FOR DELETE USING (("public"."my_role"() = 'admin'::"text"));



CREATE POLICY "keys_insert" ON "public"."keys" FOR INSERT WITH CHECK (("public"."my_role"() = ANY (ARRAY['guard'::"text", 'admin'::"text"])));



CREATE POLICY "keys_select" ON "public"."keys" FOR SELECT USING (("public"."my_role"() = ANY (ARRAY['guard'::"text", 'admin'::"text"])));



CREATE POLICY "keys_update" ON "public"."keys" FOR UPDATE USING (("public"."my_role"() = ANY (ARRAY['guard'::"text", 'admin'::"text"])));



ALTER TABLE "public"."lessons" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "lessons_admin_write" ON "public"."lessons" TO "authenticated" USING (("public"."my_role"() = 'admin'::"text")) WITH CHECK (("public"."my_role"() = 'admin'::"text"));



CREATE POLICY "lessons_delete_teacher_own" ON "public"."lessons" FOR DELETE USING ((EXISTS ( SELECT 1
   FROM "public"."teacher_subjects" "ts"
  WHERE (("ts"."id" = "lessons"."teacher_subject_id") AND ("ts"."teacher_id" = "auth"."uid"())))));



CREATE POLICY "lessons_insert_teacher_own" ON "public"."lessons" FOR INSERT WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."teacher_subjects" "ts"
  WHERE (("ts"."id" = "lessons"."teacher_subject_id") AND ("ts"."teacher_id" = "auth"."uid"())))));



CREATE POLICY "lessons_select_all" ON "public"."lessons" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "lessons_update_teacher_own" ON "public"."lessons" FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM "public"."teacher_subjects" "ts"
  WHERE (("ts"."id" = "lessons"."teacher_subject_id") AND ("ts"."teacher_id" = "auth"."uid"()))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."teacher_subjects" "ts"
  WHERE (("ts"."id" = "lessons"."teacher_subject_id") AND ("ts"."teacher_id" = "auth"."uid"())))));



ALTER TABLE "public"."message_reactions" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "message_reactions_select" ON "public"."message_reactions" FOR SELECT USING ((EXISTS ( SELECT 1
   FROM "public"."messages" "m"
  WHERE (("m"."id" = "message_reactions"."message_id") AND "public"."is_channel_member"("m"."channel_id", "auth"."uid"())))));



CREATE POLICY "message_reactions_write" ON "public"."message_reactions" USING (("user_id" = "auth"."uid"())) WITH CHECK ((("user_id" = "auth"."uid"()) AND (EXISTS ( SELECT 1
   FROM "public"."messages" "m"
  WHERE (("m"."id" = "message_reactions"."message_id") AND "public"."is_channel_member"("m"."channel_id", "auth"."uid"()))))));



ALTER TABLE "public"."messages" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "messages_delete_own" ON "public"."messages" FOR DELETE TO "authenticated" USING (("sender_id" = "auth"."uid"()));



CREATE POLICY "messages_insert_by_channel_access" ON "public"."messages" FOR INSERT WITH CHECK ((("sender_id" = "auth"."uid"()) AND (EXISTS ( SELECT 1
   FROM "public"."channels" "c"
  WHERE (("c"."id" = "messages"."channel_id") AND ((("c"."type" = 'teachers_only'::"text") AND ("public"."my_role"() = 'teacher'::"text")) OR (("c"."type" = 'students_only'::"text") AND ("public"."my_role"() = 'student'::"text")) OR ("public"."my_role"() = 'admin'::"text") OR (("c"."type" = 'parents_only'::"text") AND ((("public"."my_role"() = 'parent'::"text") AND ("c"."group_id" = ( SELECT "profiles"."group_id"
           FROM "public"."profiles"
          WHERE ("profiles"."id" = ( SELECT "profiles_1"."child_id"
                   FROM "public"."profiles" "profiles_1"
                  WHERE ("profiles_1"."id" = "auth"."uid"())))))) OR (("public"."my_role"() = 'teacher'::"text") AND (EXISTS ( SELECT 1
           FROM "public"."teacher_subjects" "ts"
          WHERE (("ts"."teacher_id" = "auth"."uid"()) AND ("ts"."group_id" = "c"."group_id"))))) OR (("public"."my_role"() = 'student'::"text") AND ("c"."group_id" = ( SELECT "profiles"."group_id"
           FROM "public"."profiles"
          WHERE ("profiles"."id" = "auth"."uid"()))))))))))));



CREATE POLICY "messages_insert_custom_member" ON "public"."messages" FOR INSERT WITH CHECK ((("sender_id" = "auth"."uid"()) AND (EXISTS ( SELECT 1
   FROM ("public"."channels" "c"
     JOIN "public"."channel_members" "cm" ON (("cm"."channel_id" = "c"."id")))
  WHERE (("c"."id" = "messages"."channel_id") AND ("c"."type" = 'custom'::"text") AND ("cm"."user_id" = "auth"."uid"()))))));



CREATE POLICY "messages_select_unified" ON "public"."messages" FOR SELECT USING (true);



CREATE POLICY "milestones_delete" ON "public"."thesis_milestones" FOR DELETE USING ("public"."thesis_is_supervisor"("thesis_id"));



CREATE POLICY "milestones_insert" ON "public"."thesis_milestones" FOR INSERT WITH CHECK ("public"."thesis_is_supervisor"("thesis_id"));



CREATE POLICY "milestones_select" ON "public"."thesis_milestones" FOR SELECT USING ("public"."thesis_is_visible"("thesis_id"));



CREATE POLICY "milestones_update" ON "public"."thesis_milestones" FOR UPDATE USING ("public"."thesis_can_write"("thesis_id")) WITH CHECK ("public"."thesis_can_write"("thesis_id"));



ALTER TABLE "public"."notifications" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "periods_select" ON "public"."academic_periods" FOR SELECT USING (("auth"."uid"() IS NOT NULL));



CREATE POLICY "periods_write" ON "public"."academic_periods" USING (("public"."my_role"() = 'admin'::"text")) WITH CHECK (("public"."my_role"() = 'admin'::"text"));



ALTER TABLE "public"."praises" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "praises_delete" ON "public"."praises" FOR DELETE USING ((("sender_id" = "auth"."uid"()) OR ("public"."my_role"() = 'admin'::"text")));



CREATE POLICY "praises_insert" ON "public"."praises" FOR INSERT WITH CHECK ((("sender_id" = "auth"."uid"()) AND "public"."praise_can_send"("student_id")));



CREATE POLICY "praises_select" ON "public"."praises" FOR SELECT USING ((("student_id" = "auth"."uid"()) OR ("sender_id" = "auth"."uid"()) OR ("public"."my_role"() = 'admin'::"text") OR (("public"."my_role"() = 'parent'::"text") AND ("student_id" = ( SELECT "p"."child_id"
   FROM "public"."profiles" "p"
  WHERE ("p"."id" = "auth"."uid"())))) OR (EXISTS ( SELECT 1
   FROM ("public"."profiles" "st"
     JOIN "public"."groups" "g" ON (("g"."id" = "st"."group_id")))
  WHERE (("st"."id" = "praises"."student_id") AND ("g"."homeroom_teacher_id" = "auth"."uid"()))))));



ALTER TABLE "public"."profiles" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "profiles_select_all_authenticated" ON "public"."profiles" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "profiles_update_own_or_admin" ON "public"."profiles" FOR UPDATE TO "authenticated" USING ((("id" = "auth"."uid"()) OR ("public"."my_role"() = 'admin'::"text")));



ALTER TABLE "public"."shifts" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "shifts_delete" ON "public"."shifts" FOR DELETE USING (("public"."my_role"() = 'admin'::"text"));



CREATE POLICY "shifts_insert" ON "public"."shifts" FOR INSERT WITH CHECK ((("public"."my_role"() = 'guard'::"text") AND ("guard_id" = "auth"."uid"())));



CREATE POLICY "shifts_select" ON "public"."shifts" FOR SELECT USING ((("guard_id" = "auth"."uid"()) OR ("public"."my_role"() = 'admin'::"text")));



CREATE POLICY "shifts_update" ON "public"."shifts" FOR UPDATE USING ((("guard_id" = "auth"."uid"()) OR ("public"."my_role"() = 'admin'::"text")));



ALTER TABLE "public"."subjects" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "subjects_admin_write" ON "public"."subjects" TO "authenticated" USING (("public"."my_role"() = 'admin'::"text")) WITH CHECK (("public"."my_role"() = 'admin'::"text"));



CREATE POLICY "subjects_select_all" ON "public"."subjects" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."teacher_subjects" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "teacher_subjects_admin_write" ON "public"."teacher_subjects" TO "authenticated" USING (("public"."my_role"() = 'admin'::"text")) WITH CHECK (("public"."my_role"() = 'admin'::"text"));



CREATE POLICY "teacher_subjects_select_all" ON "public"."teacher_subjects" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."theses" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "theses_delete" ON "public"."theses" FOR DELETE USING ((("public"."my_role"() = 'admin'::"text") OR (("student_id" = "auth"."uid"()) AND ("status" = 'pending'::"text"))));



CREATE POLICY "theses_insert" ON "public"."theses" FOR INSERT WITH CHECK ((("public"."my_role"() = 'student'::"text") AND ("student_id" = "auth"."uid"()) AND ("status" = 'pending'::"text") AND ("defense_grade" IS NULL) AND "public"."is_teacher"("supervisor_id")));



CREATE POLICY "theses_select" ON "public"."theses" FOR SELECT USING ((("public"."my_role"() = 'admin'::"text") OR ("student_id" = "auth"."uid"()) OR ("supervisor_id" = "auth"."uid"()) OR ("student_id" = ( SELECT "p"."child_id"
   FROM "public"."profiles" "p"
  WHERE ("p"."id" = "auth"."uid"())))));



CREATE POLICY "theses_update_staff" ON "public"."theses" FOR UPDATE USING ((("public"."my_role"() = 'admin'::"text") OR ("supervisor_id" = "auth"."uid"()))) WITH CHECK ((("public"."my_role"() = 'admin'::"text") OR ("supervisor_id" = "auth"."uid"())));



CREATE POLICY "theses_update_student" ON "public"."theses" FOR UPDATE USING ((("public"."my_role"() = 'student'::"text") AND ("student_id" = "auth"."uid"()) AND ("status" = ANY (ARRAY['pending'::"text", 'rejected'::"text"])))) WITH CHECK ((("student_id" = "auth"."uid"()) AND ("status" = 'pending'::"text") AND ("defense_grade" IS NULL) AND ("defense_date" IS NULL) AND ("reject_reason" IS NULL) AND "public"."is_teacher"("supervisor_id")));



ALTER TABLE "public"."thesis_files" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "thesis_files_delete" ON "public"."thesis_files" FOR DELETE USING ((("uploaded_by" = "auth"."uid"()) OR ("public"."my_role"() = 'admin'::"text")));



CREATE POLICY "thesis_files_insert" ON "public"."thesis_files" FOR INSERT WITH CHECK ((("uploaded_by" = "auth"."uid"()) AND "public"."thesis_can_write"("thesis_id")));



CREATE POLICY "thesis_files_select" ON "public"."thesis_files" FOR SELECT USING ("public"."thesis_is_visible"("thesis_id"));



ALTER TABLE "public"."thesis_milestones" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."typing_status" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "typing_status_select" ON "public"."typing_status" FOR SELECT USING (("auth"."uid"() IS NOT NULL));



CREATE POLICY "typing_status_write" ON "public"."typing_status" USING (("user_id" = "auth"."uid"())) WITH CHECK (("user_id" = "auth"."uid"()));



CREATE POLICY "Пользователь видит свои уведомлен" ON "public"."notifications" FOR SELECT USING (("auth"."uid"() = "user_id"));



CREATE POLICY "Пользователь может помечать свои " ON "public"."notifications" FOR UPDATE USING (("auth"."uid"() = "user_id"));





ALTER PUBLICATION "supabase_realtime" OWNER TO "postgres";






ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."direct_message_reactions";



ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."direct_messages";



ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."message_reactions";



ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."messages";



ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."notifications";



ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."typing_status";



GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";






















































































































































GRANT ALL ON FUNCTION "public"."attendance_touch"() TO "anon";
GRANT ALL ON FUNCTION "public"."attendance_touch"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."attendance_touch"() TO "service_role";



GRANT ALL ON FUNCTION "public"."bump_streak"() TO "anon";
GRANT ALL ON FUNCTION "public"."bump_streak"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."bump_streak"() TO "service_role";



GRANT ALL ON FUNCTION "public"."can_message"("a" "uuid", "b" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."can_message"("a" "uuid", "b" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."can_message"("a" "uuid", "b" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."can_view_channel"("p_channel_id" "uuid", "p_user_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."can_view_channel"("p_channel_id" "uuid", "p_user_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."can_view_channel"("p_channel_id" "uuid", "p_user_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."channel_recipient_ids"("p_channel_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."channel_recipient_ids"("p_channel_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."channel_recipient_ids"("p_channel_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."check_child_is_student"() TO "anon";
GRANT ALL ON FUNCTION "public"."check_child_is_student"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."check_child_is_student"() TO "service_role";



GRANT ALL ON TABLE "public"."profiles" TO "anon";
GRANT ALL ON TABLE "public"."profiles" TO "authenticated";
GRANT ALL ON TABLE "public"."profiles" TO "service_role";



GRANT ALL ON FUNCTION "public"."get_dm_contacts"() TO "anon";
GRANT ALL ON FUNCTION "public"."get_dm_contacts"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_dm_contacts"() TO "service_role";



GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "anon";
GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "service_role";



GRANT ALL ON FUNCTION "public"."homework_group_of"("hw" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."homework_group_of"("hw" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."homework_group_of"("hw" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."homework_is_mine"("hw" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."homework_is_mine"("hw" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."homework_is_mine"("hw" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."is_allowed_parent_contact"("p_parent_id" "uuid", "p_other_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."is_allowed_parent_contact"("p_parent_id" "uuid", "p_other_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_allowed_parent_contact"("p_parent_id" "uuid", "p_other_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."is_channel_member"("p_channel_id" "uuid", "p_user_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."is_channel_member"("p_channel_id" "uuid", "p_user_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_channel_member"("p_channel_id" "uuid", "p_user_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."is_group_member"("p_channel_id" "uuid", "p_user_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."is_group_member"("p_channel_id" "uuid", "p_user_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_group_member"("p_channel_id" "uuid", "p_user_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."is_teacher"("u" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."is_teacher"("u" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_teacher"("u" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."log_grade_change"() TO "anon";
GRANT ALL ON FUNCTION "public"."log_grade_change"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."log_grade_change"() TO "service_role";



GRANT ALL ON FUNCTION "public"."milestones_guard"() TO "anon";
GRANT ALL ON FUNCTION "public"."milestones_guard"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."milestones_guard"() TO "service_role";



GRANT ALL ON FUNCTION "public"."my_role"() TO "anon";
GRANT ALL ON FUNCTION "public"."my_role"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."my_role"() TO "service_role";



GRANT ALL ON FUNCTION "public"."notify_on_attendance"() TO "anon";
GRANT ALL ON FUNCTION "public"."notify_on_attendance"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."notify_on_attendance"() TO "service_role";



GRANT ALL ON FUNCTION "public"."notify_on_book_loan"() TO "anon";
GRANT ALL ON FUNCTION "public"."notify_on_book_loan"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."notify_on_book_loan"() TO "service_role";



GRANT ALL ON FUNCTION "public"."notify_on_direct_message"() TO "anon";
GRANT ALL ON FUNCTION "public"."notify_on_direct_message"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."notify_on_direct_message"() TO "service_role";



GRANT ALL ON FUNCTION "public"."notify_on_grade"() TO "anon";
GRANT ALL ON FUNCTION "public"."notify_on_grade"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."notify_on_grade"() TO "service_role";



GRANT ALL ON FUNCTION "public"."notify_on_group_message"() TO "anon";
GRANT ALL ON FUNCTION "public"."notify_on_group_message"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."notify_on_group_message"() TO "service_role";



GRANT ALL ON FUNCTION "public"."notify_on_homework"() TO "anon";
GRANT ALL ON FUNCTION "public"."notify_on_homework"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."notify_on_homework"() TO "service_role";



GRANT ALL ON FUNCTION "public"."notify_on_praise"() TO "anon";
GRANT ALL ON FUNCTION "public"."notify_on_praise"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."notify_on_praise"() TO "service_role";



GRANT ALL ON FUNCTION "public"."notify_on_submission"() TO "anon";
GRANT ALL ON FUNCTION "public"."notify_on_submission"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."notify_on_submission"() TO "service_role";



GRANT ALL ON FUNCTION "public"."notify_on_thesis"() TO "anon";
GRANT ALL ON FUNCTION "public"."notify_on_thesis"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."notify_on_thesis"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."notify_student_and_parents"("p_student" "uuid", "p_title" "text", "p_message" "text", "p_link" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."notify_student_and_parents"("p_student" "uuid", "p_title" "text", "p_message" "text", "p_link" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."notify_user"("p_user" "uuid", "p_title" "text", "p_message" "text", "p_link" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."notify_user"("p_user" "uuid", "p_title" "text", "p_message" "text", "p_link" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."path_homework_submission_owner"("p" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."path_homework_submission_owner"("p" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."path_homework_submission_owner"("p" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."path_thesis_id"("p" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."path_thesis_id"("p" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."path_thesis_id"("p" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."praise_can_send"("target_student" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."praise_can_send"("target_student" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."praise_can_send"("target_student" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."prevent_role_change"() TO "anon";
GRANT ALL ON FUNCTION "public"."prevent_role_change"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."prevent_role_change"() TO "service_role";



GRANT ALL ON FUNCTION "public"."protect_profile_fields"() TO "anon";
GRANT ALL ON FUNCTION "public"."protect_profile_fields"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."protect_profile_fields"() TO "service_role";



GRANT ALL ON FUNCTION "public"."theses_guard"() TO "anon";
GRANT ALL ON FUNCTION "public"."theses_guard"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."theses_guard"() TO "service_role";



GRANT ALL ON FUNCTION "public"."thesis_can_write"("t" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."thesis_can_write"("t" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."thesis_can_write"("t" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."thesis_is_supervisor"("t" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."thesis_is_supervisor"("t" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."thesis_is_supervisor"("t" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."thesis_is_visible"("t" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."thesis_is_visible"("t" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."thesis_is_visible"("t" "uuid") TO "service_role";


















GRANT ALL ON TABLE "public"."academic_periods" TO "anon";
GRANT ALL ON TABLE "public"."academic_periods" TO "authenticated";
GRANT ALL ON TABLE "public"."academic_periods" TO "service_role";



GRANT ALL ON TABLE "public"."attendance" TO "anon";
GRANT ALL ON TABLE "public"."attendance" TO "authenticated";
GRANT ALL ON TABLE "public"."attendance" TO "service_role";



GRANT ALL ON TABLE "public"."book_loans" TO "anon";
GRANT ALL ON TABLE "public"."book_loans" TO "authenticated";
GRANT ALL ON TABLE "public"."book_loans" TO "service_role";



GRANT ALL ON TABLE "public"."books" TO "anon";
GRANT ALL ON TABLE "public"."books" TO "authenticated";
GRANT ALL ON TABLE "public"."books" TO "service_role";



GRANT ALL ON TABLE "public"."channel_members" TO "anon";
GRANT ALL ON TABLE "public"."channel_members" TO "authenticated";
GRANT ALL ON TABLE "public"."channel_members" TO "service_role";



GRANT ALL ON TABLE "public"."channel_reads" TO "anon";
GRANT ALL ON TABLE "public"."channel_reads" TO "authenticated";
GRANT ALL ON TABLE "public"."channel_reads" TO "service_role";



GRANT ALL ON TABLE "public"."channels" TO "anon";
GRANT ALL ON TABLE "public"."channels" TO "authenticated";
GRANT ALL ON TABLE "public"."channels" TO "service_role";



GRANT ALL ON TABLE "public"."direct_message_reactions" TO "anon";
GRANT ALL ON TABLE "public"."direct_message_reactions" TO "authenticated";
GRANT ALL ON TABLE "public"."direct_message_reactions" TO "service_role";



GRANT ALL ON TABLE "public"."direct_messages" TO "anon";
GRANT ALL ON TABLE "public"."direct_messages" TO "authenticated";
GRANT ALL ON TABLE "public"."direct_messages" TO "service_role";



GRANT ALL ON TABLE "public"."final_grades" TO "anon";
GRANT ALL ON TABLE "public"."final_grades" TO "authenticated";
GRANT ALL ON TABLE "public"."final_grades" TO "service_role";



GRANT ALL ON TABLE "public"."grade_history" TO "anon";
GRANT ALL ON TABLE "public"."grade_history" TO "authenticated";
GRANT ALL ON TABLE "public"."grade_history" TO "service_role";



GRANT ALL ON TABLE "public"."grades" TO "anon";
GRANT ALL ON TABLE "public"."grades" TO "authenticated";
GRANT ALL ON TABLE "public"."grades" TO "service_role";



GRANT ALL ON TABLE "public"."groups" TO "anon";
GRANT ALL ON TABLE "public"."groups" TO "authenticated";
GRANT ALL ON TABLE "public"."groups" TO "service_role";



GRANT ALL ON TABLE "public"."homework" TO "anon";
GRANT ALL ON TABLE "public"."homework" TO "authenticated";
GRANT ALL ON TABLE "public"."homework" TO "service_role";



GRANT ALL ON TABLE "public"."homework_submissions" TO "anon";
GRANT ALL ON TABLE "public"."homework_submissions" TO "authenticated";
GRANT ALL ON TABLE "public"."homework_submissions" TO "service_role";



GRANT ALL ON TABLE "public"."invite_codes" TO "anon";
GRANT ALL ON TABLE "public"."invite_codes" TO "authenticated";
GRANT ALL ON TABLE "public"."invite_codes" TO "service_role";



GRANT ALL ON TABLE "public"."key_logs" TO "anon";
GRANT ALL ON TABLE "public"."key_logs" TO "authenticated";
GRANT ALL ON TABLE "public"."key_logs" TO "service_role";



GRANT ALL ON TABLE "public"."keys" TO "anon";
GRANT ALL ON TABLE "public"."keys" TO "authenticated";
GRANT ALL ON TABLE "public"."keys" TO "service_role";



GRANT ALL ON TABLE "public"."lessons" TO "anon";
GRANT ALL ON TABLE "public"."lessons" TO "authenticated";
GRANT ALL ON TABLE "public"."lessons" TO "service_role";



GRANT ALL ON TABLE "public"."message_reactions" TO "anon";
GRANT ALL ON TABLE "public"."message_reactions" TO "authenticated";
GRANT ALL ON TABLE "public"."message_reactions" TO "service_role";



GRANT ALL ON TABLE "public"."messages" TO "anon";
GRANT ALL ON TABLE "public"."messages" TO "authenticated";
GRANT ALL ON TABLE "public"."messages" TO "service_role";



GRANT ALL ON TABLE "public"."notifications" TO "anon";
GRANT ALL ON TABLE "public"."notifications" TO "authenticated";
GRANT ALL ON TABLE "public"."notifications" TO "service_role";



GRANT ALL ON TABLE "public"."praises" TO "anon";
GRANT ALL ON TABLE "public"."praises" TO "authenticated";
GRANT ALL ON TABLE "public"."praises" TO "service_role";



GRANT ALL ON TABLE "public"."shifts" TO "anon";
GRANT ALL ON TABLE "public"."shifts" TO "authenticated";
GRANT ALL ON TABLE "public"."shifts" TO "service_role";



GRANT ALL ON TABLE "public"."subjects" TO "anon";
GRANT ALL ON TABLE "public"."subjects" TO "authenticated";
GRANT ALL ON TABLE "public"."subjects" TO "service_role";



GRANT ALL ON TABLE "public"."teacher_subjects" TO "anon";
GRANT ALL ON TABLE "public"."teacher_subjects" TO "authenticated";
GRANT ALL ON TABLE "public"."teacher_subjects" TO "service_role";



GRANT ALL ON TABLE "public"."theses" TO "anon";
GRANT ALL ON TABLE "public"."theses" TO "authenticated";
GRANT ALL ON TABLE "public"."theses" TO "service_role";



GRANT ALL ON TABLE "public"."thesis_files" TO "anon";
GRANT ALL ON TABLE "public"."thesis_files" TO "authenticated";
GRANT ALL ON TABLE "public"."thesis_files" TO "service_role";



GRANT ALL ON TABLE "public"."thesis_milestones" TO "anon";
GRANT ALL ON TABLE "public"."thesis_milestones" TO "authenticated";
GRANT ALL ON TABLE "public"."thesis_milestones" TO "service_role";



GRANT ALL ON TABLE "public"."typing_status" TO "anon";
GRANT ALL ON TABLE "public"."typing_status" TO "authenticated";
GRANT ALL ON TABLE "public"."typing_status" TO "service_role";









ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";

































-- Триггер на auth.users: создаёт профиль при регистрации (не входит в дамп схемы public)
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
