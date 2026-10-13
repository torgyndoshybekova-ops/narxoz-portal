import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import LibraryCatalog from '@/components/LibraryCatalog'
import { CATEGORY_LABEL, CATEGORIES, LOAN_STATUS } from '@/lib/library'
import { fmtDate } from '@/lib/thesis'
import { BookMarked, Plus, Check, X as XIcon, AlertCircle, Calendar, User, BookOpen, Clock, Sparkles, FileText, QrCode, Hash } from 'lucide-react'
import { StandardReaderPolicy, ExtendedReaderPolicy } from '@/lib/library-domain'

const RESERVED_STATUSES = ['approved', 'issued', 'active', 'borrowed', 'taken']
const ACTIVE_LOAN_STATUSES = ['requested', 'approved', 'issued', 'active', 'borrowed', 'taken']

async function requestBook(formData: FormData) {
  'use server'
  const bookId = String(formData.get('book_id') || '')
  if (!bookId) return
  
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return

  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  const userRole = profile?.role || 'student'
  const policy = userRole === 'teacher' ? new ExtendedReaderPolicy() : new StandardReaderPolicy()
  const maxAllowed = policy.getMaxBooks()

  const today = new Date().toISOString().slice(0, 10)

  const { data: loansCheck } = await supabase
    .from('book_loans')
    .select('due_date, status')
    .eq('student_id', user.id)
    .in('status', ['issued', 'active', 'borrowed', 'taken'])

  const hasOverdue = loansCheck?.some(l => l.due_date && l.due_date < today)
  if (hasOverdue) return

  const { data: existingLoan } = await supabase
    .from('book_loans')
    .select('id')
    .eq('student_id', user.id)
    .eq('book_id', bookId)
    .in('status', ACTIVE_LOAN_STATUSES)
    .maybeSingle()

  if (existingLoan) return

  const { count } = await supabase
    .from('book_loans')
    .select('id', { count: 'exact', head: true })
    .eq('student_id', user.id)
    .in('status', ACTIVE_LOAN_STATUSES)

  if ((count || 0) >= maxAllowed) return

  const { data: book } = await supabase.from('books').select('total_copies').eq('id', bookId).single()
  if (!book) return

  const { count: reservedCount } = await supabase
    .from('book_loans')
    .select('id', { count: 'exact', head: true })
    .eq('book_id', bookId)
    .in('status', RESERVED_STATUSES)

  if ((book.total_copies - (reservedCount || 0)) <= 0) return

  await supabase.from('book_loans').insert({ 
    book_id: bookId, 
    student_id: user.id, 
    status: 'requested' 
  })
  
  revalidatePath('/library')
}

async function cancelLoan(formData: FormData) {
  'use server'
  const loanId = String(formData.get('loan_id') || '')
  if (!loanId) return
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return
  await supabase.from('book_loans').update({ status: 'cancelled' }).eq('id', loanId).eq('student_id', user.id)
  revalidatePath('/library')
}

async function addBook(formData: FormData) {
  'use server'
  let title = String(formData.get('title') || '').trim().slice(0, 200)
  let author = String(formData.get('author') || '').trim().slice(0, 200)
  const category = String(formData.get('category') || 'fiction')
  const totalCopies = Math.max(1, Math.round(Number(formData.get('total_copies')) || 1))
  const isbn = String(formData.get('isbn') || '').trim().replace(/[- ]/g, '')
  const pdfUrl = String(formData.get('pdf_url') || '').trim()
  let coverUrl = ''

  if (isbn) {
    try {
      const res = await fetch(`https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data`, { next: { revalidate: 86400 } })
      if (res.ok) {
        const json = await res.json()
        const bookData = json[`ISBN:${isbn}`]
        if (bookData) {
          if (!title && bookData.title) title = bookData.title
          if (!author && bookData.authors && bookData.authors.length > 0) {
            author = bookData.authors.map((a: any) => a.name).join(', ')
          }
          if (bookData.cover && bookData.cover.medium) {
            coverUrl = bookData.cover.medium
          }
        }
      }
    } catch (e) {
      console.warn('[ISBN Fetch Warning]', e)
    }
  }

  if (!title) return

  const supabase = await createClient()
  const { data: booksList } = await supabase.from('books').select('id, title, total_copies')
  const existingBook = booksList?.find(b => b.title.trim().toLowerCase() === title.toLowerCase())

  if (existingBook) {
    await supabase
      .from('books')
      .update({ 
        total_copies: existingBook.total_copies + totalCopies,
        ...(pdfUrl ? { pdf_url: pdfUrl } : {}),
        ...(isbn ? { isbn: isbn } : {}),
        ...(coverUrl ? { cover_url: coverUrl } : {})
      })
      .eq('id', existingBook.id)
  } else {
    await supabase
      .from('books')
      .insert({ 
        title, 
        author: author || null, 
        category, 
        total_copies: totalCopies,
        isbn: isbn || null,
        cover_url: coverUrl || null,
        pdf_url: pdfUrl || null
      })
  }

  revalidatePath('/library')
}

async function approveLoan(formData: FormData) {
  'use server'
  const loanId = String(formData.get('loan_id') || '')
  if (!loanId) return
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  await supabase
    .from('book_loans')
    .update({ status: 'approved', approved_at: new Date().toISOString(), librarian_id: user?.id })
    .eq('id', loanId)
  revalidatePath('/library')
}

async function rejectLoan(formData: FormData) {
  'use server'
  const loanId = String(formData.get('loan_id') || '')
  const reason = String(formData.get('reason') || '').trim().slice(0, 500)
  if (!loanId) return
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  await supabase
    .from('book_loans')
    .update({ status: 'rejected', reject_reason: reason || null, librarian_id: user?.id })
    .eq('id', loanId)
  revalidatePath('/library')
}

async function issueLoan(formData: FormData) {
  'use server'
  const loanId = String(formData.get('loan_id') || '')
  const dueDate = String(formData.get('due_date') || '')
  if (!loanId || !dueDate) return

  const today = new Date().toISOString().slice(0, 10)
  if (dueDate < today) return

  const supabase = await createClient()
  await supabase
    .from('book_loans')
    .update({ status: 'issued', issued_at: new Date().toISOString(), due_date: dueDate })
    .eq('id', loanId)
    
  revalidatePath('/library')
}

async function returnLoan(formData: FormData) {
  'use server'
  const loanId = String(formData.get('loan_id') || '')
  if (!loanId) return
  const supabase = await createClient()
  await supabase.from('book_loans').update({ status: 'returned', returned_at: new Date().toISOString() }).eq('id', loanId)
  revalidatePath('/library')
}

export default async function LibraryPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).single()
  if (!profile) redirect('/login')
  if (profile.role === 'guard') redirect('/guard/keys')

  const shell = { role: profile.role, userName: profile.full_name || profile.email, avatarUrl: profile.avatar_url }
  const wrap = 'mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-8'

  const header = (title: string, subtitle: string) => (
    <div className="mb-8 flex items-center justify-between border-b border-gray-200 pb-5">
      <div className="flex items-center gap-3.5">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#C41230]/10 text-[#C41230]">
          <BookMarked size={24} />
        </div>
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900" style={{ fontFamily: 'var(--font-display)' }}>
            {title}
          </h1>
          <p className="text-sm text-gray-500">{subtitle}</p>
        </div>
      </div>
    </div>
  )

  const [booksRes, reservedRes] = await Promise.all([
    supabase.from('books').select('id, title, author, category, total_copies, cover_url, isbn, pdf_url').order('title'),
    supabase.from('book_loans').select('book_id, status').in('status', RESERVED_STATUSES),
  ])
  const books = booksRes.data ?? []
  const reservedCount = new Map<string, number>()
  for (const l of reservedRes.data ?? []) reservedCount.set(l.book_id, (reservedCount.get(l.book_id) ?? 0) + 1)
  const catalog = books.map((b) => ({ ...b, available: Math.max(0, b.total_copies - (reservedCount.get(b.id) ?? 0)) }))

  const today = new Date().toISOString().slice(0, 10)

  if (profile.role === 'library' || profile.role === 'admin') {
    const { data: loans } = await supabase
      .from('book_loans')
      .select('*, books(title), profiles!book_loans_student_id_fkey(full_name, email)')
      .order('requested_at', { ascending: false })

    const all = loans ?? []
    const requested = all.filter((l) => l.status === 'requested')
    const approved = all.filter((l) => l.status === 'approved')
    const issued = all.filter((l) => ['issued', 'active', 'borrowed', 'taken'].includes(l.status))

    const personOf = (l: (typeof all)[number]) => {
      const p = Array.isArray(l.profiles) ? l.profiles[0] : l.profiles
      return p?.full_name || p?.email || '—'
    }
    const titleOf = (l: (typeof all)[number]) => {
      const b = Array.isArray(l.books) ? l.books[0] : l.books
      return b?.title || '—'
    }

    return (
      <AppShell {...shell}>
        <div className={wrap}>
          {header('Панель Библиотеки Narxoz', 'Управление фондом, детальная информация о книгах и QR')}

          <div className="mb-8 grid grid-cols-3 gap-4">
            {[
              { label: 'Заявки', value: requested.length, bg: 'bg-amber-50 border-amber-200 text-amber-800' },
              { label: 'Ждут выдачи', value: approved.length, bg: 'bg-blue-50 border-blue-200 text-blue-800' },
              { label: 'На руках', value: issued.length, bg: 'bg-[#C41230]/5 border-[#C41230]/20 text-[#C41230]' },
            ].map((s) => (
              <div key={s.label} className={`rounded-2xl border p-5 shadow-sm ${s.bg}`}>
                <div className="text-3xl font-extrabold" style={{ fontFamily: 'var(--font-display)' }}>{s.value}</div>
                <div className="text-xs font-semibold opacity-80 mt-1">{s.label}</div>
              </div>
            ))}
          </div>

          {requested.length > 0 && (
            <div className="mb-8">
              <h2 className="mb-4 text-lg font-bold text-gray-900 flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-500"></span> Новые заявки от студентов
              </h2>
              <div className="grid grid-cols-1 gap-3.5">
                {requested.map((l) => (
                  <form key={l.id} action={approveLoan} className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm hover:border-gray-300 transition">
                    <input type="hidden" name="loan_id" value={l.id} />
                    <div className="flex items-start gap-3.5">
                      <div className="mt-0.5 rounded-xl bg-gray-100 p-2 text-gray-600"><User size={18} /></div>
                      <div>
                        <div className="text-sm font-bold text-gray-900">{personOf(l)}</div>
                        <div className="text-sm text-gray-600 font-medium mt-0.5 flex items-center gap-1.5"><BookOpen size={14} className="text-gray-400" /> {titleOf(l)}</div>
                        <div className="text-xs text-gray-400 mt-1">Запрошено: {fmtDate(l.requested_at)}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5 self-end sm:self-center">
                      <button type="submit" formAction={rejectLoan} className="rounded-xl border border-gray-200 bg-white px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50 transition">
                        Отклонить
                      </button>
                      <button type="submit" className="rounded-xl bg-[#C41230] px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#A00E26] transition flex items-center gap-1.5">
                        <Check size={15} /> Одобрить
                      </button>
                    </div>
                  </form>
                ))}
              </div>
            </div>
          )}

          {approved.length > 0 && (
            <div className="mb-8">
              <h2 className="mb-4 text-lg font-bold text-gray-900 flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-blue-500"></span> Ожидают выдачи (укажите срок)
              </h2>
              <div className="grid grid-cols-1 gap-3.5">
                {approved.map((l) => (
                  <form key={l.id} action={issueLoan} className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                    <input type="hidden" name="loan_id" value={l.id} />
                    <div className="flex items-center gap-3.5">
                      <div className="rounded-xl bg-blue-50 p-2.5 text-blue-600"><Calendar size={18} /></div>
                      <div>
                        <div className="text-sm font-bold text-gray-900">{personOf(l)}</div>
                        <div className="text-sm text-gray-600 font-medium mt-0.5">{titleOf(l)}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 self-end sm:self-center">
                      <div className="flex flex-col">
                        <span className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-1">Вернуть до</span>
                        <input
                          type="date"
                          name="due_date"
                          min={today}
                          defaultValue={new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)}
                          className="rounded-xl border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-800 shadow-sm focus:border-[#C41230] focus:outline-none"
                          required
                        />
                      </div>
                      <button type="submit" className="mt-5 rounded-xl bg-[#C41230] px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#A00E26] transition">
                        Выдать книгу
                      </button>
                    </div>
                  </form>
                ))}
              </div>
            </div>
          )}

          {issued.length > 0 && (
            <div className="mb-8">
              <h2 className="mb-4 text-lg font-bold text-gray-900 flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500"></span> Выданные книги на руках
              </h2>
              <div className="grid grid-cols-1 gap-3.5">
                {issued.map((l) => {
                  const overdue = l.due_date && l.due_date < today
                  return (
                    <form key={l.id} action={returnLoan} className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border p-5 shadow-sm ${overdue ? 'border-red-200 bg-red-50/40' : 'border-gray-200 bg-white'}`}>
                      <input type="hidden" name="loan_id" value={l.id} />
                      <div>
                        <div className="text-sm font-bold text-gray-900">{personOf(l)} <span className="text-gray-400 font-normal">· {titleOf(l)}</span></div>
                        <div className={`text-xs font-semibold mt-1 flex items-center gap-1 ${overdue ? 'text-red-600' : 'text-gray-500'}`}>
                          {overdue ? <Clock size={14} /> : null}
                          {overdue ? `⚠️ Просрочено! Срок сдачи был до: ${fmtDate(l.due_date)}` : `Срок возврата: ${l.due_date ? fmtDate(l.due_date) : '—'}`}
                        </div>
                      </div>
                      <button type="submit" className="rounded-xl bg-gray-900 px-4 py-2 text-xs font-semibold text-white hover:bg-gray-800 transition">
                        Принять возврат
                      </button>
                    </form>
                  )
                })}
              </div>
            </div>
          )}

          {/* Форма добавления книги */}
          <details className="mb-8 rounded-2xl border border-gray-200 bg-white shadow-sm overflow-hidden group">
            <summary className="flex cursor-pointer list-none items-center justify-between px-6 py-4 text-sm font-bold text-gray-900 hover:bg-gray-50 transition">
              <span className="flex items-center gap-2 text-[#C41230]">
                <Sparkles size={18} /> Добавить новую книгу (ISBN + PDF)
              </span>
              <span className="text-xs text-gray-400 group-open:rotate-180 transition-transform">▼</span>
            </summary>
            <form action={addBook} className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-gray-100 p-6 bg-gray-50/50">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">ISBN (автозаполнение)</label>
                <input name="isbn" placeholder="Например: 9785170801152..." className="w-full rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-xs text-gray-900 shadow-sm focus:border-[#C41230] focus:outline-none" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">Ссылка на PDF e-book (URL)</label>
                <input name="pdf_url" type="url" placeholder="https://example.com/book.pdf" className="w-full rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-xs text-gray-900 shadow-sm focus:border-[#C41230] focus:outline-none" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">Название книги</label>
                <input name="title" placeholder="Введите название..." className="w-full rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-xs text-gray-900 shadow-sm focus:border-[#C41230] focus:outline-none" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">Автор</label>
                <input name="author" placeholder="Автор книги..." className="w-full rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-xs text-gray-900 shadow-sm focus:border-[#C41230] focus:outline-none" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">Категория</label>
                <select name="category" className="w-full rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-xs text-gray-900 shadow-sm focus:border-[#C41230] focus:outline-none">
                  {CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">Количество печатных экземпляров</label>
                <input type="number" name="total_copies" min={1} defaultValue={1} className="w-full rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-xs text-gray-900 shadow-sm focus:border-[#C41230] focus:outline-none" />
              </div>
              <div className="sm:col-span-2 flex justify-end mt-2">
                <button type="submit" className="rounded-xl bg-[#C41230] px-6 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-[#A00E26] transition">
                  Сохранить в фонд
                </button>
              </div>
            </form>
          </details>

          {/* Полная детальная таблица фонда с отображением ISBN, PDF и Обложки */}
          <h2 className="mb-4 text-lg font-bold text-gray-900">Книжный фонд ({catalog.length} наименований)</h2>
          <div className="rounded-2xl border border-gray-200 bg-white shadow-sm overflow-hidden">
            {catalog.map((b, i) => {
              const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${encodeURIComponent(`NARXOZ_BOOK_${b.id}`)}`
              return (
                <div key={b.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 px-6 py-4 hover:bg-gray-50 transition" style={i > 0 ? { borderTop: '1px solid #F3F4F6' } : undefined}>
                  <div className="flex items-center gap-4 min-w-0">
                    {b.cover_url ? (
                      <img src={b.cover_url} alt="" className="h-14 w-10 object-cover rounded-md shadow-sm shrink-0 border border-gray-100" />
                    ) : (
                      <div className="flex h-14 w-10 shrink-0 items-center justify-center rounded-md bg-[#C41230]/5 text-[#C41230]">
                        <BookOpen size={20} />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-gray-900 truncate">{b.title}</div>
                      <div className="text-xs text-gray-500 mt-0.5 flex flex-wrap items-center gap-2">
                        <span>{b.author || 'Автор не указан'}</span>
                        <span>·</span>
                        <span className="font-medium text-[#C41230]">{CATEGORY_LABEL[b.category] || b.category}</span>
                      </div>
                      
                      {/* Строка с метаданными: ISBN, PDF ссылка и ID */}
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px]">
                        {b.isbn && (
                          <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-0.5 font-semibold text-amber-800 border border-amber-200/60">
                            <Hash size={11} /> ISBN: {b.isbn}
                          </span>
                        )}
                        {b.pdf_url && (
                          <a href={b.pdf_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded bg-blue-50 px-2 py-0.5 font-bold text-blue-700 hover:bg-blue-100 transition">
                            <FileText size={11} /> Электронная версия (PDF)
                          </a>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0 self-end sm:self-center">
                    <a
                      href={qrUrl}
                      target="_blank"
                      rel="noreferrer"
                      title="Открыть и скачать QR-код книги"
                      className="flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-100 transition shadow-sm"
                    >
                      <QrCode size={15} className="text-[#C41230]" /> QR-код
                    </a>
                    <span className="rounded-full px-3 py-1 text-xs font-semibold bg-gray-100 text-gray-700">
                      Свободно: {b.available} из {b.total_copies}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </AppShell>
    )
  }

  const { data: myLoansRaw } = await supabase
    .from('book_loans')
    .select('*, books(title)')
    .eq('student_id', user.id)
    .order('requested_at', { ascending: false })

  const myLoans = myLoansRaw ?? []
  const activeByBook: Record<string, { id: string; status: 'requested' | 'approved' | 'issued'; due_date: string | null }> = {}
  
  let activeLoansCount = 0
  let hasOverdueBooks = false

  for (const l of myLoans) {
    if (ACTIVE_LOAN_STATUSES.includes(l.status)) {
      activeLoansCount++
      activeByBook[l.book_id] = { id: l.id, status: (l.status as any), due_date: l.due_date }
      if (l.due_date && l.due_date < today) {
        hasOverdueBooks = true
      }
    }
  }

  const currentPolicy = profile.role === 'teacher' ? new ExtendedReaderPolicy() : new StandardReaderPolicy()
  const userMaxLimit = currentPolicy.getMaxBooks()
  const isLimitReached = activeLoansCount >= userMaxLimit || hasOverdueBooks

  return (
    <AppShell {...shell}>
      <div className={wrap}>
        {header('Библиотека Narxoz', 'Каталог учебной, научной и электронно-цифровой литературы')}

        {hasOverdueBooks && (
          <div className="mb-6 flex items-center gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-900 shadow-sm">
            <AlertCircle size={20} className="shrink-0 text-red-600" />
            <div>
              <span className="font-bold">Внимание — есть просроченные книги:</span> У вас есть задолженность по возврату литературы. Запрос новых книг временно заблокирован до сдачи книг в библиотеку.
            </div>
          </div>
        )}

        {isLimitReached && !hasOverdueBooks && (
          <div className="mb-6 flex items-center gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-900 shadow-sm">
            <AlertCircle size={20} className="shrink-0 text-red-600" />
            <div>
              <span className="font-bold">Достигнут лимит книг ({activeLoansCount} из {userMaxLimit}):</span> Согласно правилам библиотеки вы не можете запрашивать новые книги, пока не вернете имеющиеся.
            </div>
          </div>
        )}

        <LibraryCatalog books={catalog} myLoans={activeByBook} requestAction={requestBook} cancelAction={cancelLoan} />

        {myLoans.length > 0 && (
          <div className="mt-10">
            <h2 className="mb-4 text-lg font-bold text-gray-900">Мои запросы и полученные книги</h2>
            <div className="rounded-2xl border border-gray-200 bg-white shadow-sm overflow-hidden">
              {myLoans.map((l, i) => {
                const st = LOAN_STATUS[l.status] ?? LOAN_STATUS.requested
                const book = Array.isArray(l.books) ? l.books[0] : l.books
                const isOverdue = l.due_date && l.due_date < today && ['issued', 'active', 'borrowed', 'taken'].includes(l.status)
                return (
                  <div key={l.id} className="flex items-center justify-between px-6 py-4" style={i > 0 ? { borderTop: '1px solid #F3F4F6' } : undefined}>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-gray-900 truncate">{book?.title ?? '—'}</div>
                      <div className="text-xs text-gray-400 mt-0.5">
                        {isOverdue ? <span className="text-red-600 font-semibold">⚠️ Просрочено (срок был до {fmtDate(l.due_date)})</span> : `Дата запроса: ${fmtDate(l.requested_at)}`}
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full px-3 py-1 text-xs font-semibold shadow-sm" style={{ background: isOverdue ? '#FEE2E2' : st.bg, color: isOverdue ? '#991B1B' : st.color }}>
                      {isOverdue ? 'Просрочено' : st.label}
                    </span>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  )
}
