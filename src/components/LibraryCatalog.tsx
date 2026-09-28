'use client'

import { useState } from 'react'
import { inputClass, inputStyle, cardStyle, buttonClass, buttonStyle } from '@/components/adminStyles'
import { CATEGORY_LABEL, CATEGORIES } from '@/lib/library'
import { fmtDate } from '@/lib/thesis'
import { Search } from 'lucide-react'

type Book = { id: string; title: string; author: string | null; category: string; total_copies: number; available: number }
type MyLoan = { id: string; status: 'requested' | 'approved' | 'issued'; due_date: string | null }

export default function LibraryCatalog({
  books,
  myLoans,
  requestAction,
  cancelAction,
}: {
  books: Book[]
  myLoans: Record<string, MyLoan>
  requestAction: (formData: FormData) => Promise<void>
  cancelAction: (formData: FormData) => Promise<void>
}) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<string>('all')

  const filtered = books.filter((b) => {
    if (category !== 'all' && b.category !== category) return false
    if (!query.trim()) return true
    const q = query.trim().toLowerCase()
    return b.title.toLowerCase().includes(q) || (b.author || '').toLowerCase().includes(q)
  })

  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-2">
        {[{ key: 'all', label: 'Все' }, ...CATEGORIES.map((c) => ({ key: c, label: CATEGORY_LABEL[c] }))].map((c) => (
          <button
            key={c.key}
            onClick={() => setCategory(c.key)}
            className="whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm font-medium"
            style={
              category === c.key
                ? { background: 'var(--color-primary)', color: '#fff', borderColor: 'var(--color-primary)' }
                : { background: 'var(--color-surface)', borderColor: 'var(--color-border)' }
            }
          >
            {c.label}
          </button>
        ))}
      </div>

      <div className="relative mb-5">
        <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Введите автора или название книги"
          className={inputClass + ' min-h-[44px] !pl-9'}
          style={inputStyle}
        />
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border p-6 text-center text-sm text-gray-500" style={cardStyle}>
          Ничего не найдено
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {filtered.map((b) => {
            const loan = myLoans[b.id]
            return (
              <div key={b.id} className="rounded-xl border p-4" style={cardStyle}>
                <div className="mb-1 text-sm font-semibold">{b.title}</div>
                <div className="mb-2 text-xs text-gray-500">
                  {b.author || 'Автор не указан'} · {CATEGORY_LABEL[b.category] || b.category}
                </div>

                {loan ? (
                  loan.status === 'requested' ? (
                    <form action={cancelAction} className="flex items-center justify-between gap-2">
                      <input type="hidden" name="loan_id" value={loan.id} />
                      <span
                        className="rounded-full px-2.5 py-1 text-xs font-medium"
                        style={{ background: 'var(--tint-amber)', color: '#B45309' }}
                      >
                        Заявка отправлена
                      </span>
                      <button type="submit" className="text-xs font-medium text-gray-500 underline">
                        Отменить
                      </button>
                    </form>
                  ) : loan.status === 'approved' ? (
                    <span
                      className="inline-block rounded-full px-2.5 py-1 text-xs font-medium"
                      style={{ background: 'var(--tint-blue)', color: '#1D4E89' }}
                    >
                      Одобрено · заберите в библиотеке
                    </span>
                  ) : (
                    <span
                      className="inline-block rounded-full px-2.5 py-1 text-xs font-medium"
                      style={{ background: 'var(--tint-green)', color: '#15803D' }}
                    >
                      У вас на руках{loan.due_date ? ` · до ${fmtDate(loan.due_date)}` : ''}
                    </span>
                  )
                ) : b.available > 0 ? (
                  <form action={requestAction} className="flex items-center justify-between gap-2">
                    <input type="hidden" name="book_id" value={b.id} />
                    <span className="text-xs text-gray-500">
                      Свободно {b.available} из {b.total_copies}
                    </span>
                    <button type="submit" className={buttonClass + ' !px-3 !py-1.5 text-xs'} style={buttonStyle}>
                      Запросить
                    </button>
                  </form>
                ) : (
                  <span className="text-xs text-gray-400">Нет свободных экземпляров</span>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
