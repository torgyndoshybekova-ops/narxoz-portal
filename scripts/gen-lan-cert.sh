#!/bin/bash
# Самоподписанный сертификат для локального HTTPS. Шифрует трафик в сети колледжа:
# перехватить пароль или сессию «прослушкой» Wi-Fi уже нельзя (в перехвате будет шифр).
# Браузер один раз покажет предупреждение о сертификате — это про подлинность, не про шифрование.
set -e
cd "$(dirname "$0")/.."
HOST="${1:-localhost}"
IP="${2:-127.0.0.1}"
mkdir -p certs

# Если установлен mkcert — сертификат подписывает ваш собственный центр сертификации.
# После установки этого центра на устройство (Mac — автоматически, iPhone — профилем)
# браузер показывает обычный замок без предупреждений.
if [ "${LAN_CERT_MODE:-auto}" != "self" ] && command -v mkcert >/dev/null 2>&1; then
  mkcert -install >/dev/null 2>&1 || mkcert -install
  mkcert -cert-file certs/lan.pem -key-file certs/lan-key.pem "$HOST" "$IP" localhost 127.0.0.1 >/dev/null 2>&1
  chmod 600 certs/lan-key.pem
  echo "Сертификат mkcert создан для $HOST ($IP) — на устройствах с установленным центром предупреждения не будет"
  exit 0
fi
cat > certs/lan.cnf <<CNF
[req]
distinguished_name = dn
x509_extensions = ext
prompt = no
[dn]
CN = $HOST
[ext]
subjectAltName = @alt
basicConstraints = CA:FALSE
[alt]
DNS.1 = $HOST
DNS.2 = localhost
IP.1 = $IP
IP.2 = 127.0.0.1
CNF
openssl req -x509 -newkey rsa:2048 -nodes -days 365 \
  -keyout certs/lan-key.pem -out certs/lan.pem -config certs/lan.cnf >/dev/null 2>&1
chmod 600 certs/lan-key.pem
echo "Сертификат создан для $HOST ($IP): certs/lan.pem (действует 365 дней)"
