'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Search, Plus, X, BookOpen, FileText } from 'lucide-react'

interface Book {
  id: string
  title: string
  author: string | null
  category: string
  total_copies: number
  available: number
  cover_url?: string | null
  isbn?: string | null
  pdf_url?: string | null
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
              className={`rounded-xl px-4 py-2 text-xs font-bold transition shadow-sm ${filter === tab.id ? 'bg-[#C41230] text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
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
            className="w-full rounded-xl border border-gray-200 bg-white pl-10 pr-4 py-2.5 text-xs text-gray-900 shadow-sm focus:border-[#C41230] focus:outline-none"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {filteredBooks.map((book) => {
          const activeLoan = myLoans[book.id]
          return (
            <div key={book.id} className="flex flex-col justify-between rounded-2xl border border-gray-200 bg-white p-5 shadow-sm transition hover:shadow-md">
              <div>
                <div className="flex items-start gap-3.5">
                  {book.cover_url ? (
                    <img src={book.cover_url} alt="" className="h-16 w-12 object-cover rounded-lg shadow-sm shrink-0 border border-gray-100" />
                  ) : (
                    <div className="flex h-16 w-12 shrink-0 items-center justify-center rounded-lg bg-[#C41230]/5 text-[#C41230]">
                      <BookOpen size={20} />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <h3 className="text-sm font-bold text-gray-900 line-clamp-2">{book.title}</h3>
                    <p className="text-xs text-gray-500 mt-1">{book.author || 'Автор не указан'}</p>
                  </div>
                </div>
                <div className="mt-3.5 flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center rounded-lg bg-gray-100 px-2.5 py-1 text-[11px] font-semibold text-gray-700">
                    Доступно: {book.available} из {book.total_copies}
                  </span>
                  {book.pdf_url && (
                    <a href={book.pdf_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-700 hover:bg-blue-100 transition">
                      <FileText size={13} /> Читать PDF
                    </a>
                  )}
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
                    <button type="submit" disabled={book.available <= 0} className="rounded-xl bg-[#C41230] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#A00E26] disabled:opacity-40 transition flex items-center gap-1.5">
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
