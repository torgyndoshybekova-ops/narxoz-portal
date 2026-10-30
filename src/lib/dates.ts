// Сегодняшняя дата (YYYY-MM-DD) по времени Алматы — для min/max в полях даты и серверных проверок
export function almatyToday(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Almaty' })
}
