import { requireActionRole } from '@/lib/actionRole'
import { done, failed } from '@/lib/feedback'
import { safeHttpUrl } from '@/lib/safePath'
import { redirect } from 'next/navigation'
import { nowMs } from '@/lib/now'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import LibraryCatalog from '@/components/LibraryCatalog'
import BookQrButton from '@/components/BookQrButton'
import { CATEGORY_LABEL, CATEGORIES, LOAN_STATUS } from '@/lib/library'
import { fmtDate } from '@/lib/thesis'
import { Check, AlertCircle, Clock3, Sparkles, FileText, Hash, ChevronDown, Inbox, PackageCheck, BookOpenCheck, Undo2 } from 'lucide-react'
import LibraryHero from '@/components/library/LibraryHero'
import BookCover, { clothOf } from '@/components/library/BookCover'
import { StandardReaderPolicy, ExtendedReaderPolicy } from '@/lib/library-domain'
import { getI18n } from '@/lib/i18n/server'
import { almatyToday } from '@/lib/dates'


const ACTIVE_LOAN_STATUSES = ['requested', 'approved', 'issued', 'active', 'borrowed', 'taken']

async function requestBook(formData: FormData) {
  'use server'
  const bookId = String(formData.get('book_id') || '')
  if (!bookId) return
  
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return

  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  // брать книги могут студенты и преподаватели (как и показывает страница)
  if (!profile || !['student', 'teacher'].includes(profile.role)) failed('/library', 'dberr.no_rights')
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

  // чужие выдачи студенту не видны (RLS) — сколько занято, считает база
  const { data: taken } = await supabase.rpc('book_taken_counts')
  const reservedCount = (taken ?? []).find((r: { book_id: string; taken: number }) => r.book_id === bookId)?.taken ?? 0

  if ((book.total_copies - reservedCount) <= 0) failed('/library', 'fb.lib_no_copies')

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
  // сначала права — до любых внешних запросов
  const supabase = await createClient()
  await requireActionRole(supabase, '/library', ['library', 'admin'])
  let title = String(formData.get('title') || '').trim().slice(0, 200)
  let author = String(formData.get('author') || '').trim().slice(0, 200)
  const rawCategory = String(formData.get('category') || 'fiction')
  const category = (CATEGORIES as readonly string[]).includes(rawCategory) ? rawCategory : 'fiction'
  const totalCopies = Math.min(500, Math.max(1, Math.round(Number(formData.get('total_copies')) || 1)))
  const isbn = String(formData.get('isbn') || '').trim().replace(/[- ]/g, '').slice(0, 20)
  const rawPdf = String(formData.get('pdf_url') || '').trim()
  const pdfUrl = rawPdf ? safeHttpUrl(rawPdf) : null
  if (rawPdf && !pdfUrl) failed('/library', 'fb.lib_bad_url')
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
          if (bookData.cover?.medium) coverUrl = safeHttpUrl(bookData.cover.medium) ?? ''
        }
      }
    } catch {
      // нет интернета или сайт не ответил — продолжаем с тем, что ввёл библиотекарь
    }
  }

  if (!title) failed('/library', isbn ? 'fb.lib_isbn_not_found' : 'fb.lib_need_title')

  const { data: booksList } = await supabase.from('books').select('id, title, author, total_copies, isbn')
  // та же книга — то же название и автор (или тот же ISBN), а не просто совпавшее название
  const norm = (x: string | null | undefined) => (x ?? '').trim().toLowerCase()
  const existingBook = booksList?.find((b) =>
    (isbn && b.isbn && b.isbn === isbn) || (norm(b.title) === norm(title) && norm(b.author) === norm(author)))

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
  const user = await requireActionRole(supabase, '/library', ['library', 'admin'])
  const { data: changed, error } = await supabase
    .from('book_loans')
    .update({ status: 'approved', approved_at: new Date().toISOString(), librarian_id: user.id })
    .eq('id', loanId)
    .eq('status', 'requested')
    .select('id')
  if (error) failed('/library', error.message)
  if (!changed?.length) failed('/library', 'fb.lib_stale')
  revalidatePath('/library')
  done('/library', 'fb.loan_approved', `loan-${loanId}`)
}

async function rejectLoan(formData: FormData) {
  'use server'
  const loanId = String(formData.get('loan_id') || '')
  const reason = String(formData.get('reason') || '').trim().slice(0, 500)
  if (!loanId) return
  const supabase = await createClient()
  const user = await requireActionRole(supabase, '/library', ['library', 'admin'])
  const { data: changed, error } = await supabase
    .from('book_loans')
    .update({ status: 'rejected', reject_reason: reason || null, librarian_id: user.id })
    .eq('id', loanId)
    .in('status', ['requested', 'approved'])
    .select('id')
  if (error) failed('/library', error.message)
  if (!changed?.length) failed('/library', 'fb.lib_stale')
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
  await requireActionRole(supabase, '/library', ['library', 'admin'])
  const { data: changed, error } = await supabase
    .from('book_loans')
    .update({ status: 'issued', issued_at: new Date().toISOString(), due_date: dueDate })
    .eq('id', loanId)
    .eq('status', 'approved')
    .select('id')
  if (error) failed('/library', error.message)
  if (!changed?.length) failed('/library', 'fb.lib_stale')
  revalidatePath('/library')
  done('/library', 'fb.book_issued', `loan-${loanId}`)
}

async function returnLoan(formData: FormData) {
  'use server'
  const loanId = String(formData.get('loan_id') || '')
  if (!loanId) return
  const supabase = await createClient()
  await requireActionRole(supabase, '/library', ['library', 'admin'])
  const { data: changed, error } = await supabase
    .from('book_loans')
    .update({ status: 'returned', returned_at: new Date().toISOString() })
    .eq('id', loanId)
    .eq('status', 'issued')
    .select('id')
  if (error) failed('/library', error.message)
  if (!changed?.length) failed('/library', 'fb.lib_stale')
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

  const [booksRes, reservedRes] = await Promise.all([
    supabase.from('books').select('id, title, author, category, total_copies, cover_url, isbn, pdf_url').order('title'),
    supabase.rpc('book_taken_counts'),
  ])
  const books = booksRes.data ?? []
  // занятые экземпляры по всем читателям (сама таблица выдач показывает студенту только его записи)
  const reservedCount = new Map<string, number>()
  for (const l of (reservedRes.data ?? []) as { book_id: string; taken: number }[]) reservedCount.set(l.book_id, l.taken)
  const catalog = books.map((b) => ({ ...b, available: Math.max(0, b.total_copies - (reservedCount.get(b.id) ?? 0)) }))
  const freeTotal = catalog.reduce((s, b) => s + b.available, 0)

  const today = almatyToday()
  // сколько дней до срока (отрицательное — просрочка)
  const daysTo = (d: string) => Math.round((Date.parse(d + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 86400000)
  const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?'

  // ======================= БИБЛИОТЕКАРЬ =======================
  if (profile.role === 'library' || profile.role === 'admin') {
    const { data: loans } = await supabase
      .from('book_loans')
      .select('*, books(title, author, cover_url), profiles!book_loans_student_id_fkey(full_name, email)')
      .order('requested_at', { ascending: false })

    const all = loans ?? []
    const requested = all.filter((l) => l.status === 'requested')
    const approved = all.filter((l) => l.status === 'approved')
    const issued = all.filter((l) => ['issued', 'active', 'borrowed', 'taken'].includes(l.status))
      .sort((a, b) => (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999'))
    const overdueCount = issued.filter((l) => l.due_date && l.due_date < today).length

    const personOf = (l: (typeof all)[number]) => {
      const p = Array.isArray(l.profiles) ? l.profiles[0] : l.profiles
      return p?.full_name || p?.email || '—'
    }
    const bookOf = (l: (typeof all)[number]) => {
      const b = Array.isArray(l.books) ? l.books[0] : l.books
      return { title: b?.title || '—', author: b?.author ?? null, cover: b?.cover_url ?? null }
    }
    // строка очереди: обложка, книга, читатель
    const who = (l: (typeof all)[number], extra?: React.ReactNode) => {
      const b = bookOf(l)
      const name = personOf(l)
      return (
        <div className="flex min-w-0 items-center gap-3.5">
          <BookCover title={b.title} author={b.author} coverUrl={b.cover} size="sm" />
          <div className="min-w-0">
            <div className="truncate text-sm font-bold" style={{ color: 'var(--color-ink)' }}>{b.title}</div>
            <div className="mt-1 flex items-center gap-1.5 text-xs opacity-75">
              <span className="lib-avatar" style={{ background: clothOf(name)[1] }}>{initials(name)}</span>
              <span className="truncate">{name}</span>
            </div>
            {extra}
          </div>
        </div>
      )
    }
    const section = (dot: string, title: string, n: number) => (
      <h2 className="lib-section-title"><span className="lib-dot" style={{ background: dot }} /> {title} <small>{n}</small></h2>
    )

    return (
      <AppShell {...shell}>
        <div className={wrap}>
          <LibraryHero kicker={t('lib.kicker')} title={t('ev.45')} subtitle={t('ev.46')} stats={[
            { value: requested.length, label: t('adm.90'), tone: 'amber' },
            { value: approved.length, label: t('ev.47'), tone: 'blue' },
            { value: issued.length, label: overdueCount ? t('lib.issued_overdue', { n: overdueCount }) : t('ev.48'), tone: overdueCount ? 'red' : 'green' },
          ]} />

          {requested.length + approved.length + issued.length === 0 && (
            <div className="lib-empty mb-8"><Inbox size={34} className="opacity-40" /><p className="mt-3 font-semibold">{t('lib.queue_empty')}</p></div>
          )}

          {requested.length > 0 && (
            <section className="mb-8">
              {section('#f59e0b', t('ev.49'), requested.length)}
              <div className="grid gap-3">
                {requested.map((l, i) => (
                  <form key={l.id} id={`loan-${l.id}`} action={approveLoan} className="lib-row" style={{ ['--i' as string]: i }}>
                    <input type="hidden" name="loan_id" value={l.id} />
                    {who(l, <div className="mt-1 text-[11px] opacity-50">{t('lib.requested', { date: fmtDate(l.requested_at) })}</div>)}
                    <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
                      <button type="submit" formAction={rejectLoan} className="lib-btn is-ghost">{t('ev.50')}</button>
                      <button type="submit" className="lib-btn is-primary"><Check size={15} /> {t('ev.51')}</button>
                    </div>
                  </form>
                ))}
              </div>
            </section>
          )}

          {approved.length > 0 && (
            <section className="mb-8">
              {section('#3b82f6', t('ev.52'), approved.length)}
              <div className="grid gap-3">
                {approved.map((l, i) => (
                  <form key={l.id} id={`loan-${l.id}`} action={issueLoan} className="lib-row" style={{ ['--i' as string]: i }}>
                    <input type="hidden" name="loan_id" value={l.id} />
                    {who(l)}
                    <div className="flex shrink-0 items-end gap-2 self-end sm:self-center">
                      <label className="flex flex-col">
                        <span className="lib-label" style={{ marginBottom: 4 }}>{t('ev.53')}</span>
                        <input type="date" name="due_date" min={today} required className="lib-date"
                          defaultValue={new Date(nowMs() + 14 * 86400000).toISOString().slice(0, 10)} />
                      </label>
                      <button type="submit" className="lib-btn is-primary"><PackageCheck size={15} /> {t('ev.54')}</button>
                    </div>
                  </form>
                ))}
              </div>
            </section>
          )}

          {issued.length > 0 && (
            <section className="mb-8">
              {section('#10b981', t('ev.55'), issued.length)}
              <div className="grid gap-3">
                {issued.map((l, i) => {
                  const left = l.due_date ? daysTo(l.due_date) : null
                  const overdue = left !== null && left < 0
                  return (
                    <form key={l.id} id={`loan-${l.id}`} action={returnLoan} className={`lib-row ${overdue ? 'is-overdue' : ''}`} style={{ ['--i' as string]: i }}>
                      <input type="hidden" name="loan_id" value={l.id} />
                      {who(l, (
                        <div className={`mt-1 flex items-center gap-1 text-[11px] font-semibold ${overdue ? 'text-red-600' : left !== null && left <= 2 ? 'text-amber-600' : 'opacity-60'}`}>
                          <Clock3 size={12} />
                          {overdue ? t('lib.overdue_days', { n: -left!, date: fmtDate(l.due_date) })
                            : left === 0 ? t('lib.due_today')
                            : l.due_date ? t('lib.days_left', { n: left!, date: fmtDate(l.due_date) }) : '—'}
                        </div>
                      ))}
                      <button type="submit" className="lib-btn is-dark shrink-0 self-end sm:self-center"><Undo2 size={15} /> {t('ev.56')}</button>
                    </form>
                  )
                })}
              </div>
            </section>
          )}

          {/* добавление книги */}
          <details className="lib-panel mb-8">
            <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-4 text-sm font-bold" style={{ color: 'var(--color-primary)' }}>
              <span className="flex items-center gap-2"><Sparkles size={18} /> {t('ev.57')}</span>
              <ChevronDown size={18} className="lib-chev opacity-60" />
            </summary>
            <form action={addBook} className="grid grid-cols-1 gap-4 border-t p-5 sm:grid-cols-2" style={{ borderColor: 'var(--color-border)' }}>
              <label><span className="lib-label">{t('ev.58')}</span><input name="isbn" inputMode="numeric" placeholder={t('ev.59')} className="lib-field" /></label>
              <label><span className="lib-label">{t('ev.60')}</span><input name="pdf_url" type="url" placeholder="https://example.com/book.pdf" className="lib-field" /></label>
              <label className="sm:col-span-2"><span className="lib-label">{t('ev.61')}</span><input name="title" placeholder={t('ev.62')} className="lib-field" /></label>
              <label><span className="lib-label">{t('ev.63')}</span><input name="author" placeholder={t('ev.64')} className="lib-field" /></label>
              <label><span className="lib-label">{t('ev.65')}</span>
                <select name="category" className="lib-field">{CATEGORIES.map((c) => <option key={c} value={c}>{t(CATEGORY_LABEL[c])}</option>)}</select>
              </label>
              <label><span className="lib-label">{t('ev.66')}</span><input type="number" name="total_copies" min={1} max={500} defaultValue={1} className="lib-field" /></label>
              <div className="flex items-end justify-end"><button type="submit" className="lib-btn is-primary w-full sm:w-auto"><Sparkles size={15} /> {t('ev.67')}</button></div>
              <p className="text-xs opacity-55 sm:col-span-2">{t('lib.isbn_hint')}</p>
            </form>
          </details>

          {/* фонд */}
          <h2 className="lib-section-title"><BookOpenCheck size={18} style={{ color: 'var(--color-primary)' }} /> {t('lib.fund')} <small>{catalog.length}</small></h2>
          <div className="grid gap-3">
            {catalog.map((b, i) => {
              const pct = b.total_copies > 0 ? Math.round((b.available / b.total_copies) * 100) : 0
              return (
                <div key={b.id} id={`book-${b.id}`} className="lib-row" style={{ ['--i' as string]: Math.min(i, 14) }}>
                  <div className="flex min-w-0 items-center gap-3.5">
                    <BookCover title={b.title} author={b.author} coverUrl={b.cover_url} size="sm" />
                    <div className="min-w-0">
                      <div className="truncate text-sm font-bold" style={{ color: 'var(--color-ink)' }}>{b.title}</div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs opacity-70">
                        <span>{b.author || t('ev.69')}</span>
                        <span className="lib-tag" style={{ fontSize: 10 }}>{CATEGORY_LABEL[b.category] ? t(CATEGORY_LABEL[b.category]) : b.category}</span>
                        {b.isbn && <span className="inline-flex items-center gap-0.5"><Hash size={11} />{b.isbn}</span>}
                        {safeHttpUrl(b.pdf_url) && <a href={safeHttpUrl(b.pdf_url)!} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 font-bold text-blue-600 hover:underline"><FileText size={11} /> PDF</a>}
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-3 self-end sm:self-center">
                    <div className="w-28">
                      <div className="text-right text-[11px] font-semibold opacity-70">{t('lib.avail', { a: b.available, b: b.total_copies })}</div>
                      <div className="lib-bar mt-1"><span style={{ width: `${pct}%`, background: b.available === 0 ? '#dc2626' : '#16a34a' }} /></div>
                    </div>
                    <BookQrButton bookId={b.id} title={b.title} author={b.author} />
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </AppShell>
    )
  }

  // ======================= ЧИТАТЕЛЬ =======================
  const { data: myLoansRaw } = await supabase
    .from('book_loans')
    .select('*, books(title, author, cover_url)')
    .eq('student_id', user.id)
    .order('requested_at', { ascending: false })

  const myLoans = myLoansRaw ?? []
  const activeByBook: Record<string, { id: string; status: 'requested' | 'approved' | 'issued'; due_date: string | null }> = {}

  let activeLoansCount = 0
  let hasOverdueBooks = false
  let onHands = 0

  for (const l of myLoans) {
    if (ACTIVE_LOAN_STATUSES.includes(l.status)) {
      activeLoansCount++
      activeByBook[l.book_id] = { id: l.id, status: l.status as 'requested' | 'approved' | 'issued', due_date: l.due_date }
      if (['issued', 'active', 'borrowed', 'taken'].includes(l.status)) onHands++
      if (l.due_date && l.due_date < today) hasOverdueBooks = true
    }
  }

  const currentPolicy = profile.role === 'teacher' ? new ExtendedReaderPolicy() : new StandardReaderPolicy()
  const userMaxLimit = currentPolicy.getMaxBooks()
  const isLimitReached = activeLoansCount >= userMaxLimit || hasOverdueBooks

  return (
    <AppShell {...shell}>
      <div className={wrap}>
        <LibraryHero kicker={t('lib.kicker')} title={t('ev.74')} subtitle={t('ev.75')} stats={[
          { value: catalog.length, label: t('lib.stat_books'), tone: 'ink' },
          { value: freeTotal, label: t('lib.stat_free'), tone: 'green' },
          { value: onHands, label: t('lib.stat_mine', { max: userMaxLimit }), tone: hasOverdueBooks ? 'red' : 'blue' },
        ]} />

        {(hasOverdueBooks || isLimitReached) && (
          <div className="lib-row is-overdue is-inline is-start mb-6 gap-3 text-sm" style={{ ['--i' as string]: 0 }}>
            <AlertCircle size={20} className="shrink-0 text-red-600" />
            <div style={{ color: 'var(--color-ink)' }}>
              {hasOverdueBooks
                ? <><span className="font-bold">{t('ev.76')}</span> {t('lib.debt')}</>
                : <><span className="font-bold">{t('ev.77', { activeLoansCount, userMaxLimit })}</span> {t('ev.78')}</>}
            </div>
          </div>
        )}

        <LibraryCatalog books={catalog} myLoans={activeByBook} requestAction={requestBook} cancelAction={cancelLoan} isLimitReached={isLimitReached} />

        {myLoans.length > 0 && (
          <section className="mt-10">
            <h2 className="lib-section-title"><BookOpenCheck size={18} style={{ color: 'var(--color-primary)' }} /> {t('ev.79')} <small>{myLoans.length}</small></h2>
            <div className="grid gap-2.5">
              {myLoans.map((l, i) => {
                const st = LOAN_STATUS[l.status] ?? LOAN_STATUS.requested
                const book = Array.isArray(l.books) ? l.books[0] : l.books
                const isOverdue = !!l.due_date && l.due_date < today && ['issued', 'active', 'borrowed', 'taken'].includes(l.status)
                return (
                  <div key={l.id} className={`lib-row is-inline ${isOverdue ? 'is-overdue' : ''}`} style={{ ['--i' as string]: Math.min(i, 10) }}>
                    <div className="flex min-w-0 items-center gap-3">
                      <BookCover title={book?.title ?? '—'} author={book?.author} coverUrl={book?.cover_url} size="sm" />
                      <div className="min-w-0">
                        <div className="truncate text-sm font-bold" style={{ color: 'var(--color-ink)' }}>{book?.title ?? '—'}</div>
                        <div className="mt-0.5 text-xs opacity-55">
                          {isOverdue ? <span className="font-semibold text-red-600">{t('lib.overdue_short', { date: fmtDate(l.due_date) })}</span> : t('lib.req_date', { date: fmtDate(l.requested_at) })}
                        </div>
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full px-3 py-1 text-xs font-semibold" style={{ background: isOverdue ? '#FEE2E2' : st.bg, color: isOverdue ? '#991B1B' : st.color }}>
                      {isOverdue ? t('ev.80') : t(st.label)}
                    </span>
                  </div>
                )
              })}
            </div>
          </section>
        )}
      </div>
    </AppShell>
  )
}
