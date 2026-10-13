'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Search, Plus, X, BookOpen } from 'lucide-react'

interface Book {
  id: string
  title: string
  author: string | null
  category: string
  total_copies: number
  available: number
}

interface LoanInfo {
  id: string
  status: 'requested' | 'approved' | 'issued'
  due_date: string | null
}

interface Props {
  books: Book[]
  myLoans: Record<string, LoanInfo>
  requestAction: (formData: FormData) => Promise<void>
  cancelAction: (formData: FormData) => Promise<void>
}

export default function LibraryCatalog({ books, myLoans, requestAction, cancelAction }: Props) {
  const [filter, setFilter] = useState<string>('all')
  const [search, setSearch] = useState<string>('')
  const router = useRouter()
  const supabase = createClient()

  useEffect(() => {
    const channel = supabase
      .channel('realtime_library')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'book_loans' }, () => {
        router.refresh()
      })
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [supabase, router])

  const filteredBooks = books.filter((b) => {
    const matchesFilter = filter === 'all' || b.category === filter
    const matchesSearch = b.title.toLowerCase().includes(search.toLowerCase()) || (b.author && b.author.toLowerCase().includes(search.toLowerCase()))
    return matchesFilter && matchesSearch
  })

  return (
    <div>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'all', label: 'Все книги' },
            { id: 'fiction', label: 'Художественные' },
            { id: 'science', label: 'Научные' },
            { id: 'textbook', label: 'Учебники' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFilter(tab.id)}
              className={`rounded-xl px-4 py-2 text-xs font-bold transition shadow-sm ${filter === tab.id ? 'bg-blue-600 text-white shadow-blue-200' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div className="relative min-w-[260px]">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
          <input
            type="text"
            placeholder="Поиск по названию или автору..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-xl border border-gray-200 bg-white pl-10 pr-4 py-2.5 text-xs text-gray-900 shadow-sm focus:border-blue-500 focus:outline-none"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {filteredBooks.map((book) => {
          const activeLoan = myLoans[book.id]
          return (
            <div key={book.id} className="flex flex-col justify-between rounded-2xl border border-gray-200 bg-white p-5 shadow-sm transition hover:shadow-md">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-bold text-gray-900 line-clamp-2">{book.title}</h3>
                  <span className="shrink-0 rounded-lg bg-gray-50 p-2 text-gray-400"><BookOpen size={16} /></span>
                </div>
                <p className="text-xs text-gray-500 mt-1">{book.author || 'Автор не указан'}</p>
                <div className="mt-3 inline-flex items-center rounded-lg bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700">
                  Свободно: {book.available} из {book.total_copies}
                </div>
              </div>
              <div className="mt-5 pt-3 border-t border-gray-100 flex justify-end">
                {activeLoan ? (
                  <form action={cancelAction}>
                    <input type="hidden" name="loan_id" value={activeLoan.id} />
                    <button type="submit" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-red-600 hover:bg-red-100 transition flex items-center gap-1.5">
                      <X size={14} /> Отменить заявку
                    </button>
                  </form>
                ) : (
                  <form action={requestAction}>
                    <input type="hidden" name="book_id" value={book.id} />
                    <button type="submit" disabled={book.available <= 0} className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-40 transition flex items-center gap-1.5">
                      <Plus size={14} /> Запросить
                    </button>
                  </form>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
