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
     exists(select 1 from pg_policies where tablename='grades' and policyname='grades_select_teaching')),
  (8, 'Библиотека: отмена одобренной заявки (000010)',
     exists(select 1 from pg_policies where policyname='book_loans_update_student' and qual like '%approved%')),
  (9, 'Мероприятия: очередь, оценки, идеи (000011)',
     exists(select 1 from pg_tables where tablename='event_ideas')),
  (10, 'Аудит №5: файлы ДЗ, книги, запись на прошедшие (000012)',
     exists(select 1 from pg_trigger where tgname='book_loans_aa_lock')
     and exists(select 1 from storage.buckets where id='homework' and allowed_mime_types is not null)),
  (11, 'ИИ: лимиты в минуту и на весь портал (000013)',
     exists(select 1 from pg_trigger where tgname='ai_requests_rate_global')),
  (12, 'Realtime: закрытые каналы «в сети» и «печатает» (000014)',
     exists(select 1 from pg_policies where schemaname='realtime' and policyname='typing_dm_read')),
  (13, 'Вход: резерв письма сброса пароля (000015)',
     exists(select 1 from pg_proc where proname='auth_reset_reserve')),
  (14, 'Сроки не в прошлом: ДЗ, ВСК, курсовые, план (000016)',
     exists(select 1 from pg_trigger where tgname='homework_due_not_past')),
  (15, 'Telegram-бот: очередь уведомлений (20261104000001)',
     exists(select 1 from pg_trigger where tgname='notifications_to_telegram')),
  (16, 'Уведомления о новых мероприятиях (20261104000002)',
     exists(select 1 from pg_trigger where tgname='events_notify_new')),
  (17, 'Двухфакторная защита (20261104000003)',
     exists(select 1 from pg_policies where policyname='mfa_gate')),
  (18, '2FA: управление из админки (20261108000001)',
     exists(select 1 from information_schema.columns where table_name='profiles' and column_name='mfa_forced')
      and exists(select 1 from pg_proc where proname='admin_set_mfa_forced')),
  (19, 'Роль SMM и анонсы (20261108000002)',
     to_regclass('public.announcements') is not null
      and exists(select 1 from pg_proc where proname='announcement_review')),
  (20, 'Telegram: уведомления на kk/en (20261109000001)',
     exists(select 1 from information_schema.columns where table_name='telegram_links' and column_name='lang')),
  (21, 'Индексы для скорости (20261109000002)',
     exists(select 1 from pg_indexes where indexname='notifications_user_time_idx')
      and exists(select 1 from pg_indexes where indexname='messages_channel_time_idx')),
  (22, 'Чаты: закрепы, избранное, пересылка (20261109000003)',
     to_regclass('public.message_pins') is not null and to_regclass('public.message_stars') is not null
      and exists(select 1 from information_schema.columns where table_name='messages' and column_name='forwarded')),
  (23, 'Группы: выход и участники без рекурсии (20261109000004)',
     exists(select 1 from pg_proc where proname='is_channel_creator')),
  (24, 'Чаты: список одним запросом (20261109000005)',
     exists(select 1 from pg_proc where proname='get_chat_overview')),
  (25, 'Медпункт, психолог, соцпедагог (20261109000006)',
     exists(select 1 from pg_tables where tablename='help_calls')
     and exists(select 1 from pg_proc where proname='psych_inbox')),
  (26, 'Одна реакция на сообщение (20261109000007)',
     exists(select 1 from pg_trigger where tgname='dm_reaction_replace')),
  (27, 'Удаление сообщения как в WhatsApp (20261110000001)',
     exists(select 1 from pg_proc where proname='message_soft_delete')),
  (28, 'Опросы в чатах (20261110000002)',
     exists(select 1 from pg_tables where tablename='polls')
     and exists(select 1 from pg_proc where proname='poll_vote')),
  (29, 'Подтверждение кодом для важных действий (20261111000001)',
     exists(select 1 from pg_proc where proname='require_recent_mfa')),
  (30, 'Сообщить о проблеме (20261111000002)',
     exists(select 1 from pg_tables where tablename='feedback_reports')),
  (31, 'IT-техник: заявки, кабинеты, объявления (20261112000001)',
     exists(select 1 from pg_tables where tablename='tech_tickets')
     and exists(select 1 from pg_proc where proname='tech_summary')),
  (32, 'Сторис в «Мероприятиях» (20261112000002)',
     exists(select 1 from pg_tables where tablename='stories')
     and exists(select 1 from pg_tables where tablename='story_reactions')),
  (33, 'Тревога: пожар, землетрясение, эвакуация (20261112000003)',
     exists(select 1 from pg_tables where tablename='emergency_alerts')
     and exists(select 1 from pg_proc where proname='alert_start')),
  (34, 'Автотревога о землетрясении + обновление тревоги (20261112000004)',
     exists(select 1 from pg_proc where proname='quake_tick')
     and exists(select 1 from pg_proc where proname='alert_update')),
  (35, 'Фильтр имён: мат и служебные имена (20261113000001)',
     exists(select 1 from pg_tables where tablename='banned_words')
     and exists(select 1 from pg_trigger where tgname='profiles_name_guard')),
  (36, 'Аудит: регистрация только по коду, задачки «не бот» в базе, ссылки проверены (20261113000002)',
     exists(select 1 from pg_trigger where tgname='require_invite_role')
     and exists(select 1 from pg_proc where proname='human_mark_used')
     and exists(select 1 from pg_constraint where conname='books_pdf_url_http' and convalidated)),
  (37, 'Зачётка: пересдачи и отработки (20261113000003)',
     exists(select 1 from pg_tables where tablename='retakes')
     and exists(select 1 from pg_proc where proname='academic_debts')
     and exists(select 1 from information_schema.columns where table_name='attendance' and column_name='made_up_at')),
  (38, '2FA и для функций (my_role без кода — mfa_pending), хранилище, староста (20261113000004)',
     exists(select 1 from pg_proc where proname='set_group_monitor')
     and exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='mfa_gate')
     and pg_get_functiondef('public.my_role()'::regprocedure) like '%mfa_pending%'),
  (39, 'Правила оценок: даты, расписание, 7 дней, закрытие после итоговой, типы (20261113000005)',
     exists(select 1 from pg_trigger where tgname='grades_rules')
     and exists(select 1 from pg_trigger where tgname='final_grades_lock')
     and exists(select 1 from information_schema.columns where table_name='grades' and column_name='kind')),
  (40, 'Админы своих групп в чатах (20261113000006)',
     exists(select 1 from information_schema.columns where table_name='channel_members' and column_name='is_admin')
     and exists(select 1 from pg_proc where proname='is_channel_admin')),
  (41, '2FA на весь API: проверка перед каждым запросом, добровольная 2FA (20261113000007)',
     exists(select 1 from pg_proc where proname='api_gate')
     and exists(select 1 from pg_db_role_setting s join pg_roles r on r.oid = s.setrole
                where r.rolname = 'authenticator' and array_to_string(s.setconfig, ',') like '%db_pre_request=public.api_gate%')),
  (42, 'Портфолио выпускника: достижения и сводка (20261113000008)',
     to_regclass('public.portfolio_items') is not null
     and exists(select 1 from pg_proc where proname='portfolio_summary')),
  (43, 'Дневник практики: план, записи, итог (20261113000009)',
     to_regclass('public.practices') is not null and to_regclass('public.practice_entries') is not null
     and exists(select 1 from pg_proc where proname='practice_can_manage')),
  (44, 'Аудит №4: охрана практики и файлов портфолио (20261113000010)',
     exists(select 1 from pg_trigger where tgname='practices_guard')
     and exists(select 1 from pg_proc where proname='try_uuid')),
  (45, 'Аудит №5: книги, столовая, приглашения родителей (20261113000011)',
     exists(select 1 from pg_proc where proname='book_taken_counts')
     and exists(select 1 from pg_trigger where tgname='invite_parent_limit')),
  (46, 'Вопросы по оценкам, уведомления о расписании и сроках, Web Push, расширенный журнал (20261114000001)',
     to_regclass('public.grade_appeals') is not null and to_regclass('public.push_subscriptions') is not null
     and exists(select 1 from pg_proc where proname='deadline_reminders_all')
     and exists(select 1 from pg_trigger where tgname='lessons_change_notify')),
  (47, 'Аудит №6: лимиты без IP, файлы, ВСК, журнал только с сервера, тревоги, столовая, техник (20261114000002)',
     exists(select 1 from pg_proc where proname='audit_event_server')
     and exists(select 1 from pg_trigger where tgname='assessments_lock')
     and exists(select 1 from pg_indexes where indexname='emergency_one_active')),
  (48, 'Удаление своих файлов в avatars (старые фото фона) (20261114000003)',
     exists(select 1 from pg_policies where schemaname = 'storage' and policyname = 'avatars_delete_own')),
  (49, 'Аудит №7: «печатает» в группах закрыт, куратор, ДЗ/курсовая/диплом после оценки, охрана, библиотека (20261114000004)',
     exists(select 1 from pg_trigger where tgname='groups_homeroom_guard')
     and exists(select 1 from pg_trigger where tgname='shifts_guard')
     and exists(select 1 from pg_proc where proname='cw_student_locked')),
  (50, 'Основа группы (после 9/11 класса) и быстрый /brief (20261114000005)',
     exists(select 1 from information_schema.columns where table_schema='public' and table_name='groups' and column_name='entry_base')
     and exists(select 1 from pg_proc where proname='brief_top_channel')),
  (51, 'Аудит №8: домашка без самооценки, вложения ЛС, курсовая после сдачи, баллы мероприятий (20261114000006)',
     exists(select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid
            where c.relname = 'homework_submissions' and t.tgname = 'homework_sub_student_guard' and (t.tgtype & 4) <> 0)
     and has_column_privilege('authenticated', 'public.events', 'points', 'UPDATE')),
  (52, 'Курс группы и уроки через неделю (20261115000001)',
     exists(select 1 from information_schema.columns where table_schema='public' and table_name='groups' and column_name='course')
     and exists(select 1 from information_schema.columns where table_schema='public' and table_name='lessons' and column_name='week_type')
     and exists(select 1 from pg_proc where proname='promote_groups')),
  (53, 'ВСК по неделям, формат контроля, допуск к экзамену (20261115000002)',
     exists(select 1 from information_schema.columns where table_schema='public' and table_name='assessments' and column_name='format')
     and exists(select 1 from pg_trigger where tgname = 'final_grades_exam_admission')),
  (54, 'Даты: не в прошлом / не в будущем — пересдача, практика, соцпедагог, кураторский час, защита (20261116000001)',
     exists(select 1 from pg_trigger where tgname = 'retakes_scheduled_not_past')
     and exists(select 1 from pg_trigger where tgname = 'practice_sessions_not_past')
     and exists(select 1 from pg_trigger where tgname = 'theses_defense_date_guard')
     and exists(select 1 from pg_proc where proname = 'guard_not_future')),
  (55, 'Роль «уборщик» и заявки по уборке (20261117000001)',
     to_regclass('public.cleaning_reports') is not null
     and exists(select 1 from pg_trigger where tgname = 'cleaning_reports_notify')
     and pg_get_functiondef('public.can_message(uuid, uuid)'::regprocedure) like '%janitor%'),
  (56, 'Аудит №9: антиспам с серверным временем, push только на сервисы браузеров, ответы ИИ-уроков закрыты (20261117000002)',
     pg_get_functiondef('public.enforce_rate_limit()'::regprocedure) like '%jsonb_populate_record%'
     and exists(select 1 from pg_constraint where conname = 'push_subscriptions_endpoint_host')
     and exists(select 1 from pg_proc where proname = 'push_subscribe')
     and not has_column_privilege('authenticated', 'public.ai_lessons', 'steps', 'SELECT')),
  (57, 'Звонки в портале: таблица calls, правила статусов, закрытый канал call:<id> (20261130000001)',
     to_regclass('public.calls') is not null
     and exists(select 1 from pg_trigger where tgname = 'calls_guard')
     and exists(select 1 from pg_trigger where tgname = 'calls_rate')
     and exists(select 1 from pg_policy where polname = 'mfa_gate' and polrelid = 'public.calls'::regclass)
     and exists(select 1 from pg_proc where proname = 'call_topic_ok'))
)
select n as "№", case when ok then '✅ есть' else '❌ НЕТ' end as "статус", name as "что проверяем"
from checks order by n;
