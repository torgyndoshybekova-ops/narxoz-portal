#!/bin/bash
# Запуск портала в локальной сети колледжа (без интернета).
# Требуется: запущенный Docker, supabase CLI, файл .env.lan (создаётся один раз, см. README).
set -e
cd "$(dirname "$0")/.."

IP="$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || true)"
if [ -z "$IP" ]; then
  echo "Нет адреса в сети. Подключите компьютер к Wi-Fi или к сети колледжа и повторите."
  exit 1
fi
if [ ! -f .env.lan ]; then
  echo "Нет файла .env.lan. Создайте его по инструкции в README (раздел «Работа без интернета»)."
  exit 1
fi

if ! supabase status >/dev/null 2>&1; then
  echo "Запускаю локальную базу Supabase..."
  supabase start
fi

# адрес базы зашивается в сборку, поэтому при смене IP нужна пересборка
sed -i '' "s#^NEXT_PUBLIC_SUPABASE_URL=.*#NEXT_PUBLIC_SUPABASE_URL=http://$IP:54321#" .env.lan
set -a
. ./.env.lan
set +a

if [ ! -f .next-lan/.lan-ip ] || [ "$(cat .next-lan/.lan-ip)" != "$IP" ]; then
  echo "Сборка для адреса $IP (нужен интернет только для загрузки шрифтов)..."
  npm run build
  echo "$IP" > .next-lan/.lan-ip
fi

echo ""
PORT="${PORT:-3000}"
echo "Портал доступен в сети: http://$IP:$PORT"
echo "Остановить: Ctrl+C"
npx next start -H 0.0.0.0 -p "$PORT"
