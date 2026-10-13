'use client'

import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Search, Plus, X, BookOpen, FileText, Camera, CheckCircle2, AlertTriangle } from 'lucide-react'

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
  const [isScannerOpen, setIsScannerOpen] = useState<boolean>(false)
  const [scannedBook, setScannedBook] = useState<Book | null>(null)
  const [scanError, setScanError] = useState<string | null>(null)
  const [manualCode, setManualCode] = useState<string>('')
  
  const scannerRef = useRef<any>(null)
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

  useEffect(() => {
    if (!isScannerOpen) {
      if (scannerRef.current) {
        scannerRef.current.clear().catch(() => {})
        scannerRef.current = null
      }
      return
    }

    const loadScriptAndStart = async () => {
      try {
        if (!(window as any).Html5QrcodeScanner) {
          await new Promise((resolve, reject) => {
            const script = document.createElement('script')
            script.src = 'https://unpkg.com/html5-qrcode'
            script.onload = resolve
            script.onerror = () => reject(new Error('Не удалось загрузить скрипт сканера'))
            document.body.appendChild(script)
          })
        }

        const Html5QrcodeScanner = (window as any).Html5QrcodeScanner
        if (!Html5QrcodeScanner) {
          setScanError('Модуль сканирования недоступен')
          return
        }

        const scanner = new Html5QrcodeScanner(
          'qr-reader-container',
          { fps: 10, qrbox: { width: 220, height: 220 } },
          false
        )

        scannerRef.current = scanner

        scanner.render(
          (decodedText: string) => {
            let bookId = decodedText
            if (decodedText.startsWith('NARXOZ_BOOK_')) {
              bookId = decodedText.replace('NARXOZ_BOOK_', '')
            }

            const foundBook = books.find((b) => b.id === bookId || b.isbn === decodedText)
            if (foundBook) {
              setScannedBook(foundBook)
              scanner.clear().catch(() => {})
              scannerRef.current = null
              setIsScannerOpen(false)
            } else {
              setScanError('Книга по этому коду не найдена в фонде')
            }
          },
          (err: any) => {
            // Ошибки сканирования кадра не выводим, они происходят постоянно при поиске QR
          }
        )
      } catch (e: any) {
        setScanError('Ошибка доступа к камере. Убедитесь, что разрешили доступ в браузере.')
      }
    }

    loadScriptAndStart()

    return () => {
      if (scannerRef.current) {
        scannerRef.current.clear().catch(() => {})
        scannerRef.current = null
      }
    }
  }, [isScannerOpen, books])

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    let bookId = manualCode.trim()
    if (bookId.startsWith('NARXOZ_BOOK_')) {
      bookId = bookId.replace('NARXOZ_BOOK_', '')
    }
    const foundBook = books.find((b) => b.id === bookId || b.isbn === bookId || b.title.toLowerCase().includes(bookId.toLowerCase()))
    if (foundBook) {
      setScannedBook(foundBook)
      setIsScannerOpen(false)
      setManualCode('')
    } else {
      setScanError('Книга не найдена по введенному коду/названию')
    }
  }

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

        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              setScanError(null)
              setIsScannerOpen(true)
            }}
            className="flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700 transition"
          >
            <Camera size={16} /> Сканировать QR
          </button>

          <div className="relative min-w-[220px]">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
            <input
              type="text"
              placeholder="Поиск..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-xl border border-gray-200 bg-white pl-10 pr-4 py-2.5 text-xs text-gray-900 shadow-sm focus:border-[#C41230] focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Модальное окно сканера с запасным ручным вводом */}
      {isScannerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                <Camera size={20} className="text-[#C41230]" /> Сканирование QR-кода
              </h3>
              <button
                onClick={() => setIsScannerOpen(false)}
                className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
              >
                <X size={20} />
              </button>
            </div>

            <div className="mb-3 flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-800 border border-amber-200">
              <AlertTriangle size={16} className="shrink-0 text-amber-600 mt-0.5" />
              <span>Если камера заблокирована браузером или отсутствует, вы можете ввести ID или ISBN вручную ниже.</span>
            </div>

            {scanError && (
              <div className="mb-3 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700">
                {scanError}
              </div>
            )}

            <div id="qr-reader-container" className="overflow-hidden rounded-xl border border-gray-200 bg-gray-50 mb-4"></div>

            {/* Запасной ручной ввод при проблемах с камерой */}
            <form onSubmit={handleManualSubmit} className="flex gap-2 border-t border-gray-100 pt-4">
              <input
                type="text"
                placeholder="Введите ID или ISBN..."
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                className="flex-1 rounded-xl border border-gray-300 px-3 py-2 text-xs focus:border-[#C41230] focus:outline-none"
              />
              <button type="submit" className="rounded-xl bg-gray-900 px-4 py-2 text-xs font-semibold text-white hover:bg-gray-800">
                Найти
              </button>
            </form>
          </div>
        </div>
      )}

      {scannedBook && (
        <div className="mb-6 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-5 shadow-sm">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-3">
              <CheckCircle2 size={24} className="text-emerald-600 shrink-0" />
              <div>
                <span className="text-xs font-bold text-emerald-800 uppercase tracking-wider">Книга успешно найдена</span>
                <h4 className="text-base font-bold text-gray-900 mt-0.5">{scannedBook.title}</h4>
                <p className="text-xs text-gray-600">{scannedBook.author || 'Автор не указан'}</p>
              </div>
            </div>
            <button onClick={() => setScannedBook(null)} className="text-gray-400 hover:text-gray-600"><X size={18} /></button>
          </div>

          <div className="mt-4 flex items-center justify-end gap-3 pt-3 border-t border-emerald-200/60">
            <button
              onClick={() => setScannedBook(null)}
              className="rounded-xl border border-gray-300 bg-white px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
            >
              Закрыть
            </button>
            <form action={requestAction}>
              <input type="hidden" name="book_id" value={scannedBook.id} />
              <button
                type="submit"
                onClick={() => setScannedBook(null)}
                className="rounded-xl bg-[#C41230] px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#A00E26]"
              >
                Отправить заявку на книгу
              </button>
            </form>
          </div>
        </div>
      )}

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
