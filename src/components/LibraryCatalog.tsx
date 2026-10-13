'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Search, Plus, X } from 'lucide-react'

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
          {['all', 'fiction', 'science', 'textbook'].map((tab) => (
            <button
              key={tab}
              onClick={() => setFilter(tab)}
              className={`rounded-xl px-4 py-2 text-xs font-semibold uppercase ${filter === tab ? 'bg-red-600 text-white' : 'bg-zinc-800 text-zinc-400'}`}
            >
              {tab}
            </button>
          ))}
        </div>
        <div className="relative min-w-[240px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" size={16} />
          <input
            type="text"
            placeholder="Поиск..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-xl border border-zinc-700 bg-zinc-900 pl-9 pr-4 py-2 text-xs text-white"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {filteredBooks.map((book) => {
          const activeLoan = myLoans[book.id]
          return (
            <div key={book.id} className="flex flex-col justify-between rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
              <div>
                <h3 className="text-base font-bold text-white">{book.title}</h3>
                <p className="text-xs text-zinc-400">{book.author || 'Автор не указан'}</p>
                <div className="mt-2 text-xs text-zinc-500">Свободно: {book.available} из {book.total_copies}</div>
              </div>
              <div className="mt-4 pt-2 border-t border-zinc-800 flex justify-end">
                {activeLoan ? (
                  <form action={cancelAction}>
                    <input type="hidden" name="loan_id" value={activeLoan.id} />
                    <button type="submit" className="rounded-lg bg-red-500/10 px-3 py-1.5 text-xs text-red-400 border border-red-500/30">
                      <X size={14} className="inline mr-1" /> Отменить
                    </button>
                  </form>
                ) : (
                  <form action={requestAction}>
                    <input type="hidden" name="book_id" value={book.id} />
                    <button type="submit" disabled={book.available <= 0} className="rounded-lg bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50">
                      <Plus size={14} className="inline mr-1" /> Запросить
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
