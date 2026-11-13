#!/bin/bash
# Резервная копия базы портала одной командой.
#   ./scripts/backup-db.sh          — локальная база (режим без интернета, Docker)
#   ./scripts/backup-db.sh cloud    — облачная база Supabase
# Для облака в .env.local должна быть строка SUPABASE_DB_URL=postgresql://... (Supabase → Connect →
# «Session pooler»). Пароль базы вписываете в файл сами — в чат и в git его не отправлять.
# Копии кладутся в папку backups/ (она в .gitignore): схема, данные (вместе с пользователями) — три файла.
# В копии есть хеши паролей и личные данные: файлы доступны только вашему пользователю (chmod 600).
#   ENCRYPT=1 ./scripts/backup-db.sh cloud — ещё и зашифровать паролем (AES-256), открытые файлы удаляются.
#   Пароль шифрования придумайте сами и не теряйте — без него копию не открыть.
# Восстановление — внизу файла.
set -e
umask 077 # новые файлы и папки — только для владельца
cd "$(dirname "$0")/.."
# старые копии и файлы с секретами — тоже только для владельца (раньше могли быть 644)
chmod -R go-rwx backups 2>/dev/null || true
chmod 600 .env.local .env.lan ACCESS.local.md 2>/dev/null || true

TARGET="${1:-local}"
STAMP="$(date +%Y-%m-%d_%H-%M)"
DIR="backups/${TARGET}_${STAMP}"
mkdir -p "$DIR"

if ! command -v supabase >/dev/null 2>&1; then
  echo "Нет Supabase CLI: brew install supabase/tap/supabase"; exit 1
fi

if [ "$TARGET" = "cloud" ]; then
  URL="$(grep -E '^SUPABASE_DB_URL=' .env.local 2>/dev/null | head -1 | cut -d= -f2-)"
  if [ -z "$URL" ]; then
    echo "В .env.local нет SUPABASE_DB_URL. Скопируйте строку подключения из Supabase → Connect → Session pooler"
    echo "и впишите сами: SUPABASE_DB_URL=postgresql://..."
    exit 1
  fi
  SRC=(--db-url "$URL")
else
  if ! supabase status >/dev/null 2>&1; then
    echo "Локальная база не запущена. Откройте Docker Desktop и выполните: supabase start"; exit 1
  fi
  SRC=(--local)
fi

echo "Сохраняю $TARGET-базу в $DIR ..."
supabase db dump "${SRC[@]}" -f "$DIR/schema.sql"
supabase db dump "${SRC[@]}" --data-only --use-copy -f "$DIR/data.sql"
# пользователи (входы) лежат в схеме auth — без них данные портала не к чему привязать
supabase db dump "${SRC[@]}" --data-only --use-copy --schema auth -f "$DIR/auth.sql"

chmod 700 backups "$DIR" 2>/dev/null || true
chmod 600 "$DIR"/*.sql 2>/dev/null || true

if [ "${ENCRYPT:-0}" = "1" ]; then
  echo "Шифрую копию (дважды введите пароль шифрования)..."
  tar -C backups -cf - "$(basename "$DIR")" | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -out "$DIR.tar.enc"
  chmod 600 "$DIR.tar.enc"
  rm -rf "$DIR"
  du -sh "$DIR.tar.enc" | awk '{print "Готово (зашифровано): " $2 " (" $1 ")"}'
  echo "Расшифровать: openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in $DIR.tar.enc | tar -x -C backups"
  ls -1t backups/${TARGET}_*.tar.enc 2>/dev/null | tail -n +11 | xargs -r rm -f 2>/dev/null || true
  exit 0
fi

# старые копии: оставляем 10 последних
ls -1dt backups/${TARGET}_* 2>/dev/null | tail -n +11 | xargs -r rm -rf 2>/dev/null || true

du -sh "$DIR" | awk '{print "Готово: " $2 " (" $1 ")"}'
echo "Файлы картинок и справок (Storage) в копию не входят — их хранит само хранилище Supabase."

# ----- Восстановление (локально, на чистую базу) -----
#   supabase db reset                          # пустая база со всеми миграциями (стирает текущие данные!)
#   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -f backups/<папка>/auth.sql
#   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -f backups/<папка>/data.sql
# В облако восстанавливать лучше через поддержку Supabase или на новый проект — спросите, если понадобится.
