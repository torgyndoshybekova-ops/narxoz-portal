'use client'

import { useEffect, useMemo, useState } from 'react'
import { safeHttpUrl } from '@/lib/safePath'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Search, Plus, X, FileText, Camera, Lock, BookOpenCheck, Clock3, Hourglass, SearchX } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'
import { CATEGORIES, CATEGORY_LABEL } from '@/lib/library'
import BookScanner from './BookScanner'
import BookCover from './library/BookCover'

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
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [filter, setFilter] = useState<string>('all')
  const [search, setSearch] = useState<string>('')
  const [isScannerOpen, setIsScannerOpen] = useState(false)
  const [scanError, setScanError] = useState<string | null>(null)
  const [found, setFound] = useState<string | null>(null)
  const [shakingBookId, setShakingBookId] = useState<string | null>(null)
  const [today] = useState(() => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Almaty' }))

  // заявки меняет библиотекарь — каталог обновляется сам
  useEffect(() => {
    const channel = supabase
      .channel('realtime_library')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'book_loans' }, () => router.refresh())
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [supabase, router])

  function triggerLimitAnimation(bookId: string) {
    setShakingBookId(bookId)
    setTimeout(() => setShakingBookId(null), 600)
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

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: books.length }
    for (const b of books) c[b.category] = (c[b.category] ?? 0) + 1
    return c
  }, [books])

  const q = search.trim().toLowerCase()
  const filteredBooks = books.filter((b) => (filter === 'all' || b.category === filter)
    && (!q || b.title.toLowerCase().includes(q) || (b.author ?? '').toLowerCase().includes(q) || (b.isbn ?? '').includes(q)))

  const chips = [{ id: 'all', label: t('ev.81') }, ...CATEGORIES.map((c) => ({ id: c, label: t(CATEGORY_LABEL[c]) }))]

  return (
    <div>
      {/* фильтры, поиск, сканер */}
      <div className="lib-toolbar mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2" role="tablist">
          {chips.map((tab) => {
            const on = filter === tab.id
            return (
              <button key={tab.id} role="tab" aria-selected={on} onClick={() => setFilter(tab.id)}
                className={`lib-chip ${on ? 'is-on' : ''}`}>
                {tab.label}
                <span className="lib-chip-n">{counts[tab.id] ?? 0}</span>
              </button>
            )
          })}
        </div>

        <div className="flex w-full items-center gap-2 sm:w-auto">
          <button onClick={() => { setScanError(null); setIsScannerOpen(true) }} className="lib-scan-btn" aria-label={t('ev.85')}>
            <Camera size={16} /> <span className="hidden sm:inline">{t('ev.85')}</span>
          </button>
          <label className="lib-search">
            <Search size={16} className="shrink-0 opacity-50" />
            <input type="search" placeholder={t('ev.86')} value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
        </div>
      </div>

      {isScannerOpen && <BookScanner onCode={onCode} onClose={() => setIsScannerOpen(false)} error={scanError} />}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {filteredBooks.map((book, i) => {
          const activeLoan = myLoans[book.id]
          const isShaking = shakingBookId === book.id
          const pct = book.total_copies > 0 ? Math.round((book.available / book.total_copies) * 100) : 0
          const low = book.available > 0 && book.available <= Math.max(1, Math.floor(book.total_copies * 0.2))
          return (
            <article key={book.id} id={`book-${book.id}`}
              className={`lib-card ${isShaking ? 'animate-shake' : ''} ${found === book.id ? 'is-found' : ''}`}
              style={{ ['--i' as string]: Math.min(i, 14) }}>
              <div className="flex gap-4">
                <BookCover title={book.title} author={book.author} coverUrl={book.cover_url} size="md" />
                <div className="min-w-0 flex-1">
                  <span className="lib-tag">{CATEGORY_LABEL[book.category] ? t(CATEGORY_LABEL[book.category]) : book.category}</span>
                  <h3 className="mt-1.5 line-clamp-2 text-[15px] font-bold leading-snug" style={{ color: 'var(--color-ink)' }}>{book.title}</h3>
                  <p className="mt-0.5 truncate text-xs opacity-60">{book.author || t('ev.69')}</p>

                  {/* наличие: полоса заполняется при появлении карточки */}
                  <div className="mt-3">
                    <div className="flex items-center justify-between text-[11px] font-semibold">
                      <span className={book.available === 0 ? 'text-red-600' : low ? 'text-amber-600' : 'text-emerald-600'}>
                        {book.available === 0 ? t('lib.none_free') : t('lib.avail', { a: book.available, b: book.total_copies })}
                      </span>
                      {safeHttpUrl(book.pdf_url) && (
                        <a href={safeHttpUrl(book.pdf_url)!} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-blue-600 hover:underline">
                          <FileText size={12} /> PDF
                        </a>
                      )}
                    </div>
                    <div className="lib-bar mt-1.5"><span style={{ width: `${pct}%`, background: book.available === 0 ? '#dc2626' : low ? '#d97706' : '#16a34a' }} /></div>
                  </div>
                </div>
              </div>

              {/* состояние заявки и действие */}
              <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t pt-3" style={{ borderColor: 'var(--color-border)' }}>
                {activeLoan?.status === 'issued' ? (() => {
                  // книга у читателя: отменять нечего, возвращают её библиотекарю
                  const overdue = !!activeLoan.due_date && activeLoan.due_date < today
                  return (
                    <span className={`lib-state ${overdue ? 'is-bad' : 'is-good'}`}>
                      {overdue ? <Clock3 size={14} /> : <BookOpenCheck size={14} />}
                      {overdue ? t('lib.st_overdue', { d: fmtDay(activeLoan.due_date!) }) : activeLoan.due_date ? t('lib.st_issued_due', { d: fmtDay(activeLoan.due_date) }) : t('lib.st_issued')}
                    </span>
                  )
                })() : activeLoan ? (
                  <>
                    <span className={`lib-state mr-auto ${activeLoan.status === 'approved' ? 'is-info' : 'is-wait'}`}>
                      <Hourglass size={14} className={activeLoan.status === 'requested' ? 'lib-hourglass' : ''} />
                      {activeLoan.status === 'approved' ? t('lib.st_approved') : t('lib.st_requested')}
                    </span>
                    <form action={cancelAction}>
                      <input type="hidden" name="loan_id" value={activeLoan.id} />
                      <button type="submit" className="lib-btn is-ghost-red"><X size={14} /> {t('ev.89')}</button>
                    </form>
                  </>
                ) : isLimitReached ? (
                  <button type="button" onClick={() => triggerLimitAnimation(book.id)} className="lib-btn is-locked" title={t('ev.90')}>
                    <Lock size={14} /> {t('ev.91')}
                  </button>
                ) : (
                  <form action={requestAction}>
                    <input type="hidden" name="book_id" value={book.id} />
                    <button type="submit" disabled={book.available <= 0} className="lib-btn is-primary">
                      <Plus size={14} /> {t('ev.92')}
                    </button>
                  </form>
                )}
              </div>
            </article>
          )
        })}
      </div>

      {filteredBooks.length === 0 && (
        <div className="lib-empty">
          <SearchX size={36} className="opacity-40" />
          <p className="mt-3 font-semibold">{t('lib.empty')}</p>
          <p className="mt-1 text-sm opacity-60">{t('lib.empty_hint')}</p>
          {(q || filter !== 'all') && (
            <button onClick={() => { setSearch(''); setFilter('all') }} className="lib-btn is-ghost mt-4">{t('lib.reset')}</button>
          )}
        </div>
      )}
    </div>
  )
}
