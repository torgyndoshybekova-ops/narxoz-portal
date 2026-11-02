// Выгрузка в CSV: Excel открывает сразу; BOM — чтобы кириллица читалась правильно.
// ячейка, начинающаяся с = + - @ (или табуляции), в Excel станет формулой — экранируем апострофом
const cell = (c: string | number | null | undefined) => {
  if (typeof c === 'number') return String(c)
  const v = String(c ?? '')
  return /^[=+\-@\t\r]/.test(v) ? `'${v}` : v
}

export function downloadCsv(name: string, rows: (string | number | null | undefined)[][]) {
  const csv = rows.map((r) => r.map((c) => `"${cell(c).replace(/"/g, '""')}"`).join(';')).join('\r\n')
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  URL.revokeObjectURL(a.href)
}
