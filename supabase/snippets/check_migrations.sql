with checks(n, name, ok) as (values
  (1, 'ВСК: таблицы и отчёт (000004)',
     (to_regclass('public.grading_settings') is not null
      and to_regclass('public.assessments') is not null
      and to_regclass('public.vsk_periods') is not null
      and exists(select 1 from pg_proc where proname='vsk_report')
      and exists(select 1 from information_schema.columns where table_name='subjects' and column_name='has_exam'))),
  (2, 'Курсовые: таблицы, роли, хранилище (000005)',
     (to_regclass('public.course_works') is not null
      and to_regclass('public.course_work_stages') is not null
      and exists(select 1 from pg_proc where proname='cw_role')
      and exists(select 1 from storage.buckets where id='coursework'))),
  (3, 'Мероприятия: запрет прошедшей даты (000006)',
     exists(select 1 from pg_proc where proname='events_future_guard')),
  (4, 'Уведомления закрыты от пользователей (000007)',
     not has_function_privilege('authenticated','public.notify_user(uuid,text,text,text)','execute')),
  (5, 'Вложения чата — закрытый бакет (000007/000009)',
     exists(select 1 from storage.buckets where id='chat-attachments' and public=false and allowed_mime_types is not null)),
  (6, 'Права на оценки/сообщения/вход (000008)',
     (exists(select 1 from pg_proc where proname='auth_attempt_begin')
      and exists(select 1 from pg_proc where proname='student_in_group')
      and exists(select 1 from pg_proc where proname='direct_messages_update_guard')
      and exists(select 1 from pg_proc where proname='vsk_periods_check'))),
  (7, 'Оценки: правка новым преподавателем (000009)',
     exists(select 1 from pg_policies where tablename='grades' and policyname='grades_select_teaching'))
)
select n as "№", case when ok then '✅ есть' else '❌ НЕТ' end as "статус", name as "что проверяем"
from checks order by n;
