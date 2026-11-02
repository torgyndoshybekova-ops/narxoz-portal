#!/bin/bash
# Самоподписанный сертификат для локального HTTPS. Шифрует трафик в сети колледжа:
# перехватить пароль или сессию «прослушкой» Wi-Fi уже нельзя (в перехвате будет шифр).
# Браузер один раз покажет предупреждение о сертификате — это про подлинность, не про шифрование.
set -e
cd "$(dirname "$0")/.."
HOST="${1:-localhost}"
IP="${2:-127.0.0.1}"
mkdir -p certs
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
