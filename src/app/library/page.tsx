import { done, failed } from '@/lib/feedback'
import { redirect } from 'next/navigation'
import { nowMs } from '@/lib/now'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import LibraryCatalog from '@/components/LibraryCatalog'
import BookQrButton from '@/components/BookQrButton'
import { CATEGORY_LABEL, CATEGORIES, LOAN_STATUS } from '@/lib/library'
import { fmtDate } from '@/lib/thesis'
import { BookMarked, Plus, Check, X as XIcon, AlertCircle, Calendar, User, BookOpen, Clock, Sparkles, FileText, QrCode, Hash } from 'lucide-react'
import { StandardReaderPolicy, ExtendedReaderPolicy } from '@/lib/library-domain'
import { getI18n } from '@/lib/i18n/server'
import { almatyToday } from '@/lib/dates'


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

  const today = almatyToday()

  const { data: loansCheck } = await supabase
    .from('book_loans')
    .select('due_date, status')
    .eq('student_id', user.id)
    .in('status', ['issued', 'active', 'borrowed', 'taken'])

  const hasOverdue = loansCheck?.some(l => l.due_date && l.due_date < today)
  if (hasOverdue) failed('/library', 'fb.lib_overdue')

  const { data: existingLoan } = await supabase
    .from('book_loans')
    .select('id')
    .eq('student_id', user.id)
    .eq('book_id', bookId)
    .in('status', ACTIVE_LOAN_STATUSES)
    .maybeSingle()

  if (existingLoan) failed('/library', 'fb.lib_already')

  const { count } = await supabase
    .from('book_loans')
    .select('id', { count: 'exact', head: true })
    .eq('student_id', user.id)
    .in('status', ACTIVE_LOAN_STATUSES)

  if ((count || 0) >= maxAllowed) failed('/library', 'fb.lib_limit')

  const { data: book } = await supabase.from('books').select('total_copies').eq('id', bookId).single()
  if (!book) return

  const { count: reservedCount } = await supabase
    .from('book_loans')
    .select('id', { count: 'exact', head: true })
    .eq('book_id', bookId)
    .in('status', RESERVED_STATUSES)

  if ((book.total_copies - (reservedCount || 0)) <= 0) failed('/library', 'fb.lib_no_copies')

  const { error: reqErr } = await supabase.from('book_loans').insert({
    book_id: bookId,
    student_id: user.id,
    status: 'requested'
  })
  if (reqErr) failed('/library', reqErr.message)
  
  revalidatePath('/library')
  done('/library', 'fb.book_requested', `book-${bookId}`)
}

async function cancelLoan(formData: FormData) {
  'use server'
  const loanId = String(formData.get('loan_id') || '')
  if (!loanId) return
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return
  const { data: cancelled, error } = await supabase
    .from('book_loans')
    .update({ status: 'cancelled' })
    .eq('id', loanId)
    .eq('student_id', user.id)
    .in('status', ['requested', 'approved'])
    .select('id')
  if (error) failed('/library', error.message)
  if (!cancelled?.length) failed('/library', 'fb.lib_cannot_cancel')
  revalidatePath('/library')
  done('/library', 'fb.request_cancelled')
}

async function addBook(formData: FormData) {
  'use server'
  let title = String(formData.get('title') || '').trim().slice(0, 200)
  let author = String(formData.get('author') || '').trim().slice(0, 200)
  const rawCategory = String(formData.get('category') || 'fiction')
  const category = (CATEGORIES as readonly string[]).includes(rawCategory) ? rawCategory : 'fiction'
  const totalCopies = Math.min(500, Math.max(1, Math.round(Number(formData.get('total_copies')) || 1)))
  const isbn = String(formData.get('isbn') || '').trim().replace(/[- ]/g, '').slice(0, 20)
  const pdfUrl = String(formData.get('pdf_url') || '').trim()
  let coverUrl = ''

  // данные по ISBN подтягиваются из Open Library, если есть интернет; без него — не ждём дольше 4 секунд
  if (isbn && (!title || !author)) {
    try {
      const res = await fetch(`https://openlibrary.org/api/books?bibkeys=ISBN:${encodeURIComponent(isbn)}&format=json&jscmd=data`, { next: { revalidate: 86400 }, signal: AbortSignal.timeout(4000) })
      if (res.ok) {
        const json = await res.json()
        const bookData = json[`ISBN:${isbn}`] as { title?: string; authors?: { name: string }[]; cover?: { medium?: string } } | undefined
        if (bookData) {
          if (!title && bookData.title) title = bookData.title.slice(0, 200)
          if (!author && bookData.authors?.length) author = bookData.authors.map((a) => a.name).join(', ').slice(0, 200)
          if (bookData.cover?.medium) coverUrl = bookData.cover.medium
        }
      }
    } catch {
      // нет интернета или сайт не ответил — продолжаем с тем, что ввёл библиотекарь
    }
  }

  if (!title) failed('/library', isbn ? 'fb.lib_isbn_not_found' : 'fb.lib_need_title')

  const supabase = await createClient()
  const { data: booksList } = await supabase.from('books').select('id, title, total_copies')
  const existingBook = booksList?.find((b) => b.title.trim().toLowerCase() === title.toLowerCase())

  if (existingBook) {
    const { error } = await supabase
      .from('books')
      .update({
        total_copies: existingBook.total_copies + totalCopies,
        ...(pdfUrl ? { pdf_url: pdfUrl } : {}),
        ...(isbn ? { isbn } : {}),
        ...(coverUrl ? { cover_url: coverUrl } : {}),
      })
      .eq('id', existingBook.id)
    if (error) failed('/library', error.message)
    revalidatePath('/library')
    done('/library', 'fb.lib_copies_added', `book-${existingBook.id}`)
  }

  const { data: created, error } = await supabase
    .from('books')
    .insert({
      title,
      author: author || null,
      category,
      total_copies: totalCopies,
      isbn: isbn || null,
      cover_url: coverUrl || null,
      pdf_url: pdfUrl || null,
    })
    .select('id')
    .single()
  if (error || !created) failed('/library', error?.message || 'fb.error')
  revalidatePath('/library')
  done('/library', 'fb.lib_book_added', `book-${created.id}`)
}

async function approveLoan(formData: FormData) {
  'use server'
  const loanId = String(formData.get('loan_id') || '')
  if (!loanId) return
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const { error } = await supabase
    .from('book_loans')
    .update({ status: 'approved', approved_at: new Date().toISOString(), librarian_id: user?.id })
    .eq('id', loanId)
    .eq('status', 'requested')
  if (error) failed('/library', error.message)
  revalidatePath('/library')
  done('/library', 'fb.loan_approved', `loan-${loanId}`)
}

async function rejectLoan(formData: FormData) {
  'use server'
  const loanId = String(formData.get('loan_id') || '')
  const reason = String(formData.get('reason') || '').trim().slice(0, 500)
  if (!loanId) return
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const { error } = await supabase
    .from('book_loans')
    .update({ status: 'rejected', reject_reason: reason || null, librarian_id: user?.id })
    .eq('id', loanId)
    .in('status', ['requested', 'approved'])
  if (error) failed('/library', error.message)
  revalidatePath('/library')
  done('/library', 'fb.loan_rejected')
}

async function issueLoan(formData: FormData) {
  'use server'
  const loanId = String(formData.get('loan_id') || '')
  const dueDate = String(formData.get('due_date') || '')
  if (!loanId || !dueDate) return

  const today = almatyToday()
  if (dueDate < today) return

  const supabase = await createClient()
  const { error } = await supabase
    .from('book_loans')
    .update({ status: 'issued', issued_at: new Date().toISOString(), due_date: dueDate })
    .eq('id', loanId)
    .eq('status', 'approved')
  if (error) failed('/library', error.message)
  revalidatePath('/library')
  done('/library', 'fb.book_issued', `loan-${loanId}`)
}

async function returnLoan(formData: FormData) {
  'use server'
  const loanId = String(formData.get('loan_id') || '')
  if (!loanId) return
  const supabase = await createClient()
  const { error } = await supabase.from('book_loans').update({ status: 'returned', returned_at: new Date().toISOString() }).eq('id', loanId).eq('status', 'issued')
  if (error) failed('/library', error.message)
  revalidatePath('/library')
  done('/library', 'fb.book_returned')
}

export default async function LibraryPage() {
  const { t } = await getI18n()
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
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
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

  const today = almatyToday()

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
          {header(t('ev.45'), t('ev.46'))}

          <div className="mb-8 grid grid-cols-3 gap-4">
            {[
              { label: t('adm.90'), value: requested.length, bg: 'bg-amber-50 border-amber-200 text-amber-800' },
              { label: t('ev.47'), value: approved.length, bg: 'bg-blue-50 border-blue-200 text-blue-800' },
              { label: t('ev.48'), value: issued.length, bg: 'bg-primary/5 border-primary/20 text-primary' },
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
                <span className="h-2.5 w-2.5 rounded-full bg-amber-500"></span> {t('ev.49')}
              </h2>
              <div className="grid grid-cols-1 gap-3.5">
                {requested.map((l) => (
                  <form key={l.id} id={`loan-${l.id}`} action={approveLoan} className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm hover:border-gray-300 transition">
                    <input type="hidden" name="loan_id" value={l.id} />
                    <div className="flex items-start gap-3.5">
                      <div className="mt-0.5 rounded-xl bg-gray-100 p-2 text-gray-600"><User size={18} /></div>
                      <div>
                        <div className="text-sm font-bold text-gray-900">{personOf(l)}</div>
                        <div className="text-sm text-gray-600 font-medium mt-0.5 flex items-center gap-1.5"><BookOpen size={14} className="text-gray-400" /> {titleOf(l)}</div>
                        <div className="text-xs text-gray-400 mt-1">{t('lib.requested', { date: fmtDate(l.requested_at) })}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5 self-end sm:self-center">
                      <button type="submit" formAction={rejectLoan} className="rounded-xl border border-gray-200 bg-white px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50 transition">
                        {t('ev.50')}
                      </button>
                      <button type="submit" className="rounded-xl bg-primary px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-primary-dark transition flex items-center gap-1.5">
                        <Check size={15} /> {t('ev.51')}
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
                <span className="h-2.5 w-2.5 rounded-full bg-blue-500"></span> {t('ev.52')}
              </h2>
              <div className="grid grid-cols-1 gap-3.5">
                {approved.map((l) => (
                  <form key={l.id} id={`loan-${l.id}`} action={issueLoan} className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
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
                        <span className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-1">{t('ev.53')}</span>
                        <input
                          type="date"
                          name="due_date"
                          min={today}
                          defaultValue={new Date(nowMs() + 14 * 86400000).toISOString().slice(0, 10)}
                          className="rounded-xl border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-800 shadow-sm focus:border-primary focus:outline-none"
                          required
                        />
                      </div>
                      <button type="submit" className="mt-5 rounded-xl bg-primary px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-primary-dark transition">
                        {t('ev.54')}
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
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500"></span> {t('ev.55')}
              </h2>
              <div className="grid grid-cols-1 gap-3.5">
                {issued.map((l) => {
                  const overdue = l.due_date && l.due_date < today
                  return (
                    <form key={l.id} id={`loan-${l.id}`} action={returnLoan} className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border p-5 shadow-sm ${overdue ? 'border-red-200 bg-red-50/40' : 'border-gray-200 bg-white'}`}>
                      <input type="hidden" name="loan_id" value={l.id} />
                      <div>
                        <div className="text-sm font-bold text-gray-900">{personOf(l)} <span className="text-gray-400 font-normal">· {titleOf(l)}</span></div>
                        <div className={`text-xs font-semibold mt-1 flex items-center gap-1 ${overdue ? 'text-red-600' : 'text-gray-500'}`}>
                          {overdue ? <Clock size={14} /> : null}
                          {overdue ? t('lib.overdue_due', { date: fmtDate(l.due_date) }) : t('lib.return_by', { date: l.due_date ? fmtDate(l.due_date) : '—' })}
                        </div>
                      </div>
                      <button type="submit" className="rounded-xl bg-gray-900 px-4 py-2 text-xs font-semibold text-white hover:bg-gray-800 transition">
                        {t('ev.56')}
                      </button>
                    </form>
                  )
                })}
              </div>
            </div>
          )}

          <details className="mb-8 rounded-2xl border border-gray-200 bg-white shadow-sm overflow-hidden group">
            <summary className="flex cursor-pointer list-none items-center justify-between px-6 py-4 text-sm font-bold text-gray-900 hover:bg-gray-50 transition">
              <span className="flex items-center gap-2 text-primary">
                <Sparkles size={18} /> {t('ev.57')}
              </span>
              <span className="text-xs text-gray-400 group-open:rotate-180 transition-transform">▼</span>
            </summary>
            <form action={addBook} className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-gray-100 p-6 bg-gray-50/50">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">{t('ev.58')}</label>
                <input name="isbn" placeholder={t('ev.59')} className="w-full rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-xs text-gray-900 shadow-sm focus:border-primary focus:outline-none" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">{t('ev.60')}</label>
                <input name="pdf_url" type="url" placeholder="https://example.com/book.pdf" className="w-full rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-xs text-gray-900 shadow-sm focus:border-primary focus:outline-none" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">{t('ev.61')}</label>
                <input name="title" placeholder={t('ev.62')} className="w-full rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-xs text-gray-900 shadow-sm focus:border-primary focus:outline-none" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">{t('ev.63')}</label>
                <input name="author" placeholder={t('ev.64')} className="w-full rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-xs text-gray-900 shadow-sm focus:border-primary focus:outline-none" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">{t('ev.65')}</label>
                <select name="category" className="w-full rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-xs text-gray-900 shadow-sm focus:border-primary focus:outline-none">
                  {CATEGORIES.map((c) => <option key={c} value={c}>{t(CATEGORY_LABEL[c])}</option>)}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">{t('ev.66')}</label>
                <input type="number" name="total_copies" min={1} defaultValue={1} className="w-full rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-xs text-gray-900 shadow-sm focus:border-primary focus:outline-none" />
              </div>
              <div className="sm:col-span-2 flex justify-end mt-2">
                <button type="submit" className="rounded-xl bg-primary px-6 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-primary-dark transition">
                  {t('ev.67')}
                </button>
              </div>
            </form>
          </details>

          <h2 className="mb-4 text-lg font-bold text-gray-900">{t('ev.68', { length: catalog.length })}</h2>
          <div className="rounded-2xl border border-gray-200 bg-white shadow-sm overflow-hidden">
            {catalog.map((b, i) => {
              return (
                <div key={b.id} id={`book-${b.id}`} className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 px-6 py-4 hover:bg-gray-50 transition" style={i > 0 ? { borderTop: '1px solid #F3F4F6' } : undefined}>
                  <div className="flex items-center gap-4 min-w-0">
                    {b.cover_url ? (
                      <img src={b.cover_url} alt="" className="h-14 w-10 object-cover rounded-md shadow-sm shrink-0 border border-gray-100" />
                    ) : (
                      <div className="flex h-14 w-10 shrink-0 items-center justify-center rounded-md bg-primary/5 text-primary">
                        <BookOpen size={20} />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-gray-900 truncate">{b.title}</div>
                      <div className="text-xs text-gray-500 mt-0.5 flex flex-wrap items-center gap-2">
                        <span>{b.author || t('ev.69')}</span>
                        <span>·</span>
                        <span className="font-medium text-primary">{CATEGORY_LABEL[b.category] ? t(CATEGORY_LABEL[b.category]) : b.category}</span>
                      </div>
                      
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px]">
                        {b.isbn && (
                          <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-0.5 font-semibold text-amber-800 border border-amber-200/60">
                            <Hash size={11} /> ISBN: {b.isbn}
                          </span>
                        )}
                        {b.pdf_url && (
                          <a href={b.pdf_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded bg-blue-50 px-2 py-0.5 font-bold text-blue-700 hover:bg-blue-100 transition">
                            <FileText size={11} /> {t('ev.70')}
                          </a>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0 self-end sm:self-center">
                    <BookQrButton bookId={b.id} title={b.title} author={b.author} />
                    <span className="rounded-full px-3 py-1 text-xs font-semibold bg-gray-100 text-gray-700">
                      {t('ev.73', { available: b.available, total_copies: b.total_copies })}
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
        {header(t('ev.74'), t('ev.75'))}

        {hasOverdueBooks && (
          <div className="mb-6 flex items-center gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-900 shadow-sm">
            <AlertCircle size={20} className="shrink-0 text-red-600" />
            <div>
              <span className="font-bold">{t('ev.76')}</span> {t('lib.debt')}
            </div>
          </div>
        )}

        {isLimitReached && !hasOverdueBooks && (
          <div className="mb-6 flex items-center gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-900 shadow-sm">
            <AlertCircle size={20} className="shrink-0 text-red-600" />
            <div>
              <span className="font-bold">{t('ev.77', { activeLoansCount, userMaxLimit })}</span> {t('ev.78')}
            </div>
          </div>
        )}

        <LibraryCatalog books={catalog} myLoans={activeByBook} requestAction={requestBook} cancelAction={cancelLoan} isLimitReached={isLimitReached} />

        {myLoans.length > 0 && (
          <div className="mt-10">
            <h2 className="mb-4 text-lg font-bold text-gray-900">{t('ev.79')}</h2>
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
                        {isOverdue ? <span className="text-red-600 font-semibold">{t('lib.overdue_short', { date: fmtDate(l.due_date) })}</span> : t('lib.req_date', { date: fmtDate(l.requested_at) })}
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full px-3 py-1 text-xs font-semibold shadow-sm" style={{ background: isOverdue ? '#FEE2E2' : st.bg, color: isOverdue ? '#991B1B' : st.color }}>
                      {isOverdue ? t('ev.80') : t(st.label)}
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
