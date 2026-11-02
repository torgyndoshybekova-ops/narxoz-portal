'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Search, Plus, X, BookOpen, FileText, Camera, Lock } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'
import BookScanner from './BookScanner'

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
  isLimitReached?: boolean
}

// дата ГГГГ-ММ-ДД → «12.11»
const fmtDay = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}`

export default function LibraryCatalog({ books, myLoans, requestAction, cancelAction, isLimitReached = false }: Props) {
  const { t } = useI18n()
  const [filter, setFilter] = useState<string>('all')
  const [search, setSearch] = useState<string>('')
  const [isScannerOpen, setIsScannerOpen] = useState<boolean>(false)
  const [scanError, setScanError] = useState<string | null>(null)
  const [found, setFound] = useState<string | null>(null)
  const [today] = useState(() => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Almaty' }))
  const [shakingBookId, setShakingBookId] = useState<string | null>(null)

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

  const triggerLimitAnimation = (bookId: string) => {
    setShakingBookId(bookId)
    setTimeout(() => {
      setShakingBookId(null)
    }, 600)
  }

  // код из QR (NARXOZ_BOOK_<id>), ISBN со штрихкода или ручной ввод → книга подсвечивается в каталоге
  function onCode(raw: string) {
    const code = raw.replace(/^NARXOZ_BOOK_/, '')
    const digits = code.replace(/[^0-9Xx]/g, '')
    const book = books.find((b) => b.id === code || (b.isbn && digits.length >= 8 && b.isbn.replace(/[^0-9Xx]/g, '') === digits))
      ?? (code.length >= 3 ? books.find((b) => b.title.toLowerCase().includes(code.toLowerCase())) : undefined)
    if (!book) { setScanError(t('lib.scan_none')); return }
    setIsScannerOpen(false)
    setFilter('all')
    setSearch('')
    setFound(book.id)
    setTimeout(() => document.getElementById(`book-${book.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80)
    setTimeout(() => setFound(null), 3500)
  }

  const filteredBooks = books.filter((b) => {
    const matchesFilter = filter === 'all' || b.category === filter
    const matchesSearch = b.title.toLowerCase().includes(search.toLowerCase()) || (b.author && b.author.toLowerCase().includes(search.toLowerCase()))
    return matchesFilter && matchesSearch
  })

  return (
    <div>
      {/* Стили анимации встряхивания Shake */}
      <style jsx global>{`
        @keyframes shake {
          0%, 100% { transform: translateX(0); }
          20%, 60% { transform: translateX(-6px); }
          40%, 80% { transform: translateX(6px); }
        }
        .animate-shake {
          animation: shake 0.5s cubic-bezier(.36,.07,.19,.97) both;
          border-color: #EF4444 !important;
          box-shadow: 0 0 0 2px rgba(239, 68, 68, 0.2) !important;
        }
      `}</style>

      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'all', label: t('ev.81') },
            { id: 'fiction', label: t('ev.82') },
            { id: 'science', label: t('ev.83') },
            { id: 'textbook', label: t('ev.84') },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFilter(tab.id)}
              className={`rounded-xl px-4 py-2 text-xs font-bold transition shadow-sm ${filter === tab.id ? 'bg-primary text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              setScanError(null)
              setIsScannerOpen(true)
            }}
            className="flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700 transition"
          >
            <Camera size={16} /> {t('ev.85')}
          </button>

          <div className="relative min-w-[220px]">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
            <input
              type="text"
              placeholder={t('ev.86')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-xl border border-gray-200 bg-white pl-10 pr-4 py-2.5 text-xs text-gray-900 shadow-sm focus:border-primary focus:outline-none"
            />
          </div>
        </div>
      </div>

      {isScannerOpen && <BookScanner onCode={onCode} onClose={() => setIsScannerOpen(false)} error={scanError} />}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {filteredBooks.map((book) => {
          const activeLoan = myLoans[book.id]
          const isShaking = shakingBookId === book.id
          const isDisabled = book.available <= 0 || (isLimitReached && !activeLoan)

          return (
            <div
              key={book.id}
              id={`book-${book.id}`}
              className={`flex flex-col justify-between rounded-2xl border border-gray-200 bg-white p-5 shadow-sm transition-all duration-200 ${
                isShaking ? 'animate-shake' : found === book.id ? 'ring-4 ring-emerald-400 shadow-lg' : 'hover:shadow-md'
              }`}
            >
              <div>
                <div className="flex items-start gap-3.5">
                  {book.cover_url ? (
                    <img src={book.cover_url} alt="" className="h-16 w-12 object-cover rounded-lg shadow-sm shrink-0 border border-gray-100" />
                  ) : (
                    <div className="flex h-16 w-12 shrink-0 items-center justify-center rounded-lg bg-primary/5 text-primary">
                      <BookOpen size={20} />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <h3 className="text-sm font-bold text-gray-900 line-clamp-2">{book.title}</h3>
                    <p className="text-xs text-gray-500 mt-1">{book.author || t('ev.69')}</p>
                  </div>
                </div>
                <div className="mt-3.5 flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center rounded-lg bg-gray-100 px-2.5 py-1 text-[11px] font-semibold text-gray-700">
                    {t('ev.87', { available: book.available, total_copies: book.total_copies })}
                  </span>
                  {book.pdf_url && (
                    <a href={book.pdf_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-700 hover:bg-blue-100 transition">
                      <FileText size={13} /> {t('ev.88')}
                    </a>
                  )}
                </div>
              </div>

              <div className="mt-5 pt-3 border-t border-gray-100 flex flex-wrap items-center justify-end gap-2">
                {activeLoan?.status === 'issued' ? (
                  // книга у читателя: отменять нечего, возвращают её библиотекарю
                  (() => {
                    const overdue = !!activeLoan.due_date && activeLoan.due_date < today
                    return (
                      <span className={`rounded-xl px-3 py-2 text-xs font-semibold ${overdue ? 'bg-red-50 text-red-700 border border-red-200' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'}`}>
                        {overdue ? t('lib.st_overdue', { d: fmtDay(activeLoan.due_date!) }) : activeLoan.due_date ? t('lib.st_issued_due', { d: fmtDay(activeLoan.due_date) }) : t('lib.st_issued')}
                      </span>
                    )
                  })()
                ) : activeLoan ? (
                  <>
                    <span className={`mr-auto rounded-xl px-3 py-2 text-xs font-semibold ${activeLoan.status === 'approved' ? 'bg-blue-50 text-blue-700' : 'bg-amber-50 text-amber-800'}`}>
                      {activeLoan.status === 'approved' ? t('lib.st_approved') : t('lib.st_requested')}
                    </span>
                    <form action={cancelAction}>
                      <input type="hidden" name="loan_id" value={activeLoan.id} />
                      <button type="submit" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-red-600 hover:bg-red-100 transition flex items-center gap-1.5">
                        <X size={14} /> {t('ev.89')}
                      </button>
                    </form>
                  </>
                ) : isLimitReached ? (
                  <button
                    type="button"
                    onClick={() => triggerLimitAnimation(book.id)}
                    className="rounded-xl bg-gray-100 px-4 py-2 text-xs font-semibold text-gray-400 transition flex items-center gap-1.5 cursor-not-allowed hover:bg-red-50 hover:text-red-600 border border-transparent hover:border-red-200"
                    title={t('ev.90')}
                  >
                    <Lock size={14} /> {t('ev.91')}
                  </button>
                ) : (
                  <form action={requestAction}>
                    <input type="hidden" name="book_id" value={book.id} />
                    <button
                      type="submit"
                      disabled={book.available <= 0}
                      className="rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-primary-dark disabled:opacity-40 transition flex items-center gap-1.5"
                    >
                      <Plus size={14} /> {t('ev.92')}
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
