-- Производительность: индексы для самых частых запросов и проверок доступа (RLS).
-- Без них при реальном объёме данных база перебирала бы таблицы целиком:
-- колокольчик (уведомления по пользователю), открытие чата (сообщения по каналу),
-- журнал оценок, расписание, проверки «родитель ↔ ребёнок» в политиках.
-- Только add-индексы: данные и права не меняются, повторный запуск безопасен.

-- колокольчик и правило «вижу только свои уведомления»; напоминания о мероприятиях ищут по user_id
create index if not exists notifications_user_time_idx on public.notifications (user_id, created_at desc);
-- открыть чат = последние сообщения канала
create index if not exists messages_channel_time_idx on public.messages (channel_id, created_at desc);
-- списки группы и проверки родителя в RLS
create index if not exists profiles_group_idx on public.profiles (group_id) where group_id is not null;
create index if not exists profiles_child_idx on public.profiles (child_id) where child_id is not null;
-- расписание: пары → назначения преподавателей → группа/предмет
create index if not exists lessons_teacher_subject_idx on public.lessons (teacher_subject_id);
create index if not exists teacher_subjects_group_idx on public.teacher_subjects (group_id);
create index if not exists teacher_subjects_subject_idx on public.teacher_subjects (subject_id);
-- журнал оценок преподавателя (как у посещаемости) и «мои оценки» преподавателя в RLS
create index if not exists grades_cell_idx on public.grades (subject_id, group_id, lesson_date desc);
create index if not exists grades_teacher_idx on public.grades (teacher_id);
create index if not exists final_grades_group_subject_idx on public.final_grades (group_id, subject_id);
create index if not exists homework_teacher_idx on public.homework (teacher_id);
-- «мои чаты» и непрочитанные
create index if not exists channel_members_user_idx on public.channel_members (user_id);
create index if not exists channel_reads_user_idx on public.channel_reads (user_id);
-- «куда я записан», лайки
create index if not exists event_going_user_idx on public.event_going (user_id);
create index if not exists event_likes_user_idx on public.event_likes (user_id);
-- курсовые и дипломы руководителя
create index if not exists course_works_supervisor_idx on public.course_works (supervisor_id);
create index if not exists course_work_stages_work_idx on public.course_work_stages (work_id);
create index if not exists course_work_files_work_idx on public.course_work_files (work_id);
create index if not exists theses_supervisor_idx on public.theses (supervisor_id);
-- журнал действий: фильтр по автору
create index if not exists audit_log_actor_idx on public.audit_log (actor_id, at desc);
-- Telegram: удаление при отвязке и выдача кода
create index if not exists telegram_outbox_user_idx on public.telegram_outbox (user_id);
create index if not exists telegram_link_codes_user_idx on public.telegram_link_codes (user_id);

-- планировщику — свежая статистика
analyze public.notifications, public.messages, public.profiles, public.grades, public.lessons, public.teacher_subjects;
