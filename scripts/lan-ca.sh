#!/bin/bash
# Как поставить ваш центр сертификации на iPhone, чтобы портал открывался без предупреждений.
# Передаётся ТОЛЬКО rootCA.pem (открытая часть). Файл rootCA-key.pem никому не отправляйте.
set -e
command -v mkcert >/dev/null 2>&1 || { echo "Сначала: brew install mkcert nss"; exit 1; }
CA="$(mkcert -CAROOT)/rootCA.pem"
[ -f "$CA" ] || mkcert -install
cp "$CA" "$HOME/Desktop/narxoz-ca.pem"
echo "Готово: на рабочем столе файл narxoz-ca.pem (только открытая часть центра)."
echo ""
echo "На iPhone:"
echo "  1) Отправьте narxoz-ca.pem на iPhone через AirDrop (Finder → правый клик → Поделиться → AirDrop)."
echo "  2) Настройки → вверху «Профиль загружен» → Установить → введите код телефона → Установить."
echo "  3) Настройки → Основные → Об этом устройстве → в самом низу «Доверие сертификатам»"
echo "     → включите переключатель у «mkcert …» → Продолжить."
echo "  4) Откройте https://<адрес>:4443 — замок без предупреждения."
echo ""
echo "Убрать после защиты: на iPhone Настройки → Основные → VPN и управление устройством → профиль mkcert → Удалить."
open -R "$HOME/Desktop/narxoz-ca.pem" 2>/dev/null || true
