// Сегодняшняя дата (YYYY-MM-DD) по времени Алматы — для min/max в полях даты и серверных проверок
export function almatyToday(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Almaty' })
}

// Текущие дата и время по Алматы (UTC+5) в формате поля datetime-local (YYYY-MM-DDTHH:mm) — для min и проверок
export function almatyNowInput(): string {
  return new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 16)
}

// Время по Алматы через N минут (HH:mm) — для min у поля времени (например, получение заказа в столовой)
export function almatyTimeIn(minutes: number): string {
  return new Date(Date.now() + minutes * 60000).toLocaleTimeString('en-GB', { timeZone: 'Asia/Almaty', hour: '2-digit', minute: '2-digit' })
}
