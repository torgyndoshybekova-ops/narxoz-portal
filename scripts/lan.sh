#!/bin/bash
# Запуск портала в локальной сети колледжа (без интернета).
# Требуется: запущенный Docker, supabase CLI, файл .env.lan (создаётся один раз, см. README).
set -e
cd "$(dirname "$0")/.."

# Этот режим — без шифрования (HTTP): пароли и cookie сессии в общей Wi-Fi можно перехватить.
# Для показа и пилота — ./scripts/lan-secure.sh (HTTPS через Caddy). Здесь — только по явному согласию.
if [ "${ALLOW_HTTP:-0}" != "1" ]; then
  echo "⚠️  lan.sh запускает портал БЕЗ шифрования (HTTP): в общей сети пароли и сессии можно перехватить."
  echo "    Безопасный вариант: LAN_HOST=narxoz.local ./scripts/lan-secure.sh"
  read -r -p "    Всё равно запустить по HTTP (только для проверки на своём компьютере)? [y/N] " ans
  case "$ans" in y|Y|д|Д) ;; *) echo "Отменено."; exit 1 ;; esac
fi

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

# Имя вместо IP: LAN_HOST=narxoz.local ./scripts/lan.sh (имя .local компьютер объявляет сам, см. docs/OFFLINE.md)
HOST="${LAN_HOST:-$IP}"

# адрес базы зашивается в сборку, поэтому при смене адреса нужна пересборка
sed -i '' "s#^NEXT_PUBLIC_SUPABASE_URL=.*#NEXT_PUBLIC_SUPABASE_URL=http://$HOST:54321#" .env.lan
set -a
. ./.env.lan
set +a

# пересобираем, если сменился адрес или код (новый коммит)
STAMP="$HOST $(git rev-parse --short HEAD 2>/dev/null || echo nogit)"
if [ ! -f .next-lan/.lan-ip ] || [ "$(cat .next-lan/.lan-ip)" != "$STAMP" ]; then
  echo "Сборка для адреса $HOST (нужен интернет только для загрузки шрифтов)..."
  npm run build
  echo "$STAMP" > .next-lan/.lan-ip
fi

echo ""
PORT="${PORT:-3000}"
echo ""
echo "  ВНИМАНИЕ: режим без шифрования (http). В общей Wi-Fi пароли и сессии можно перехватить."
echo "  Для демонстрации запускайте в раздаче с телефона (отдельная сеть) или используйте HTTPS: ./scripts/lan-secure.sh"
echo ""
echo "Портал доступен в сети: http://$HOST:$PORT"
[ "$HOST" != "$IP" ] && echo "Если имя не открывается на телефоне, используйте IP: http://$IP:$PORT (но тогда нужна сборка без LAN_HOST)"
echo "Остановить: Ctrl+C"
npx next start -H 0.0.0.0 -p "$PORT"
