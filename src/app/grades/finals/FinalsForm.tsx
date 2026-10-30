'use client'

import { useState } from 'react'
import { inputClass, inputStyle, buttonClass, buttonStyle, cardStyle } from '@/components/adminStyles'
import { useI18n } from '@/lib/i18n/client'

type Row = { id: string; name: string; avg: number | null; count: number; current: number | null }

export default function FinalsForm({
  action,
  rows,
  hidden,
  hasSuggestions,
}: {
  action: (formData: FormData) => Promise<void>
  rows: Row[]
  hidden: Record<string, string>
  hasSuggestions: boolean
}) {
  const { t } = useI18n()
  const [values, setValues] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {}
    for (const r of rows) init[r.id] = r.current !== null ? String(r.current) : ''
    return init
  })

  function fillAverages() {
    setValues((prev) => {
      const next = { ...prev }
      for (const r of rows) {
        if (!next[r.id] && r.avg !== null) next[r.id] = String(r.avg)
      }
      return next
    })
  }

  return (
    <form action={action}>
      {Object.entries(hidden).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}

      <div className="overflow-hidden rounded-xl border" style={cardStyle}>
        {rows.length === 0 && (
          <p className="px-4 py-6 text-center text-sm text-gray-500">{t('grades.33')}</p>
        )}
        {rows.map((r, i) => (
          <div
            key={r.id}
            className="flex items-center gap-3 px-4 py-3"
            style={i > 0 ? { borderTop: '1px solid var(--color-border)' } : undefined}
          >
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium">{r.name}</div>
              {hasSuggestions &&
                (r.avg !== null ? (
                  <button
                    type="button"
                    onClick={() => setValues((p) => ({ ...p, [r.id]: String(r.avg) }))}
                    className="mt-0.5 text-xs underline decoration-dotted"
                    style={{ color: 'var(--color-primary)' }}
                  >
                    {t('grades.34', { avg: r.avg, count: r.count })}
                  </button>
                ) : (
                  <div className="mt-0.5 text-xs text-gray-500">{t('grades.35')}</div>
                ))}
            </div>
            <input
              name={`v_${r.id}`}
              type="number"
              inputMode="numeric"
              min={0}
              max={100}
              value={values[r.id] ?? ''}
              onChange={(e) => setValues((p) => ({ ...p, [r.id]: e.target.value }))}
              placeholder="—"
              className={inputClass + ' !w-20 min-h-[44px] text-center'}
              style={inputStyle}
            />
          </div>
        ))}
      </div>

      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        {hasSuggestions && (
          <button
            type="button"
            onClick={fillAverages}
            className="min-h-[44px] flex-1 rounded-lg border px-4 text-sm font-medium"
            style={{ borderColor: 'var(--color-border)' }}
          >
            {t('grades.36')}
          </button>
        )}
        <button type="submit" className={buttonClass + ' min-h-[44px] flex-1'} style={buttonStyle}>
          {t('grades.37')}
        </button>
      </div>
    </form>
  )
}
