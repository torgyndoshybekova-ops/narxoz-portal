#!/bin/bash
# Портал в локальной сети по HTTPS. Трафик шифруется, прослушка Wi-Fi ничего не даёт.
# Нужен Caddy: brew install caddy
set -e
cd "$(dirname "$0")/.."
# файлы с ключами — только для владельца
chmod 600 .env.local .env.lan ACCESS.local.md certs/*-key.pem 2>/dev/null || true

if ! command -v caddy >/dev/null 2>&1; then
  echo "Нет Caddy. Установите: brew install caddy"
  echo "Или запустите обычный режим: ./scripts/lan.sh (но там трафик без шифрования)."
  exit 1
fi
IP="$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || true)"
[ -z "$IP" ] && { echo "Нет адреса в сети. Подключитесь к Wi-Fi и повторите."; exit 1; }
[ -f .env.lan ] || { echo "Нет .env.lan (см. README)."; exit 1; }

HOST="${LAN_HOST:-$IP}"
APP_PORT=3000           # портал слушает только сам компьютер
SB_PORT="${LAN_SB_PORT:-8443}"   # HTTPS-порт для API базы
HTTPS_PORT="${LAN_HTTPS_PORT:-4443}"   # HTTPS-порт портала (443 требует sudo, поэтому 4443)

if ! supabase status >/dev/null 2>&1; then
  echo "Запускаю локальную базу Supabase..."
  supabase start
fi

# какой сертификат нужен: mkcert (если установлен) или самоподписанный
if [ "${LAN_CERT_MODE:-auto}" != "self" ] && command -v mkcert >/dev/null 2>&1; then MODE=mkcert; else MODE=self; fi
cert_kind_ok() { # сертификат того же вида, что нужен сейчас
  if openssl x509 -in certs/lan.pem -noout -issuer 2>/dev/null | grep -qi mkcert; then [ "$MODE" = mkcert ]; else [ "$MODE" = self ]; fi
}
# сертификат переиспользуем, пока он подходит к адресу, того же вида и не истекает
# (иначе телефон будет заново спрашивать о сертификате при каждом запуске)
if [ -f certs/lan.pem ] && openssl x509 -in certs/lan.pem -noout -checkend 604800 >/dev/null 2>&1 \
   && openssl x509 -in certs/lan.pem -noout -text 2>/dev/null | grep -qE "(DNS:|IP Address:)$HOST(,|$)" && cert_kind_ok; then
  echo "Сертификат для $HOST уже есть — принимать заново не нужно."
else
  ./scripts/gen-lan-cert.sh "$HOST" "$IP"
fi

# внешние адреса — HTTPS через Caddy; база изнутри остаётся на localhost
# база — на том же адресе, что и сайт, по пути /sb (см. Caddyfile.lan)
sed -i '' "s#^NEXT_PUBLIC_SUPABASE_URL=.*#NEXT_PUBLIC_SUPABASE_URL=https://$HOST:$HTTPS_PORT/sb#" .env.lan
set -a; . ./.env.lan; set +a
# по HTTPS cookie сессии должны быть с флагом Secure (флаг «без Secure» нужен только для HTTP-режима lan.sh)
export NEXT_PUBLIC_INSECURE_COOKIES=false
# портал слушает только 127.0.0.1, всё приходит через Caddy, а Caddy ставит X-Real-IP сам — ему можно верить
export TRUST_PROXY_IP=1
# сервер портала ходит в базу по тому же HTTPS-адресу, что и браузер (одинаковые cookie сессии),
# поэтому доверяет нашему сертификату
if [ "$MODE" = mkcert ]; then
  # сертификат подписан центром mkcert — доверяем корневому сертификату этого центра
  export NODE_EXTRA_CA_CERTS="$(mkcert -CAROOT)/rootCA.pem"
else
  export NODE_EXTRA_CA_CERTS="$(pwd)/certs/lan.pem"
fi

# отпечаток версии: коммит + незакоммиченные правки и новые файлы — иначе изменения без коммита не попадали в сборку
CHANGES="$( { git diff HEAD -- src public next.config.ts package.json 2>/dev/null; git ls-files -o --exclude-standard -z -- src public 2>/dev/null | xargs -0 cat 2>/dev/null; } | shasum | cut -c1-10)"
STAMP="https-secure $HOST:$HTTPS_PORT/sb $(git rev-parse --short HEAD 2>/dev/null || echo nogit) $CHANGES"
# FORCE_BUILD=1 — пересобрать в любом случае
if [ -n "${FORCE_BUILD:-}" ] || [ ! -f .next-lan/.lan-ip ] || [ "$(cat .next-lan/.lan-ip)" != "$STAMP" ]; then
  echo "Сборка для https://$HOST:$HTTPS_PORT ..."
  npm run build
  echo "$STAMP" > .next-lan/.lan-ip
fi

# портал — только на localhost, наружу смотрит Caddy
npx next start -H 127.0.0.1 -p "$APP_PORT" &
APP_PID=$!
# Telegram-бот запускается вместе с порталом, если в .env.lan есть TELEGRAM_BOT_TOKEN
BOT_PID=
if [ -n "${TELEGRAM_BOT_TOKEN:-}" ]; then
  PORTAL_URL="${PORTAL_URL:-https://$HOST:$HTTPS_PORT}" node scripts/telegram-bot.mjs &
  BOT_PID=$!
fi
trap 'kill $APP_PID $BOT_PID 2>/dev/null' EXIT

# ждём, пока портал и база реально отвечают — раньше адрес печатался сразу, и первые секунды
# страница «грузилась и не заходила»
printf "Запускаю портал"
for i in $(seq 1 60); do
  if curl -s -o /dev/null -m 2 "http://127.0.0.1:$APP_PORT/login"; then break; fi
  printf "."
  sleep 1
done
echo ""
if ! curl -s -o /dev/null -m 3 "http://127.0.0.1:54321/auth/v1/health"; then
  echo "⚠️  База Supabase не отвечает — вход работать не будет. Проверьте Docker и выполните: supabase start"
fi

export LAN_HOST="$HOST" LAN_HTTPS_PORT="$HTTPS_PORT" LAN_SB_PORT="$SB_PORT" \
       LAN_APP_PORT="$APP_PORT" LAN_CERT="$(pwd)/certs/lan.pem" LAN_KEY="$(pwd)/certs/lan-key.pem"

echo ""
echo "✅ Готово. Портал (HTTPS): https://$HOST:$HTTPS_PORT"
[ "$HOST" = "$IP" ] && echo "Совет: постоянный адрес без IP — LAN_HOST=$(scutil --get LocalHostName 2>/dev/null || echo narxoz).local ./scripts/lan-secure.sh"
if [ "$MODE" = mkcert ]; then
  echo "Сертификат от вашего центра mkcert: на Mac предупреждений нет."
  echo "Чтобы их не было на iPhone — один раз установите центр: ./scripts/lan-ca.sh"
else
  echo "На каждом устройстве ОДИН раз откройте ОБА адреса и примите сертификат («Всё равно продолжить»):"
  echo "  1) https://$HOST:$SB_PORT   (база — покажет текст ошибки, это нормально)"
  echo "  2) https://$HOST:$HTTPS_PORT  (портал)"
  echo "Без предупреждений: brew install mkcert nss — и перезапустите этот скрипт."
fi
echo "Трафик шифруется: прослушать пароль или сессию в сети нельзя."
echo "Остановить: Ctrl+C"
caddy run --config Caddyfile.lan --adapter caddyfile
