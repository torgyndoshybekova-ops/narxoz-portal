import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import LibraryCatalog from '@/components/LibraryCatalog'
import { inputClass, inputStyle, cardStyle, buttonClass, buttonStyle } from '@/components/adminStyles'
import { CATEGORY_LABEL, CATEGORIES, LOAN_STATUS } from '@/lib/library'
import { fmtDate } from '@/lib/thesis'
import { BookMarked, Plus, Check, X as XIcon, AlertCircle } from 'lucide-react'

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
  const title = String(formData.get('title') || '').trim().slice(0, 200)
  const author = String(formData.get('author') || '').trim().slice(0, 200)
  const category = String(formData.get('category') || 'fiction')
  const totalCopies = Math.max(1, Math.round(Number(formData.get('total_copies')) || 1))
  if (!title) return
  const supabase = await createClient()
  await supabase.from('books').insert({ title, author: author || null, category, total_copies: totalCopies })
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
  const wrap = 'mx-auto w-full max-w-4xl px-4 py-5 sm:px-6 sm:py-8'

  const header = (subtitle: string) => (
    <div className="mb-5 flex items-center gap-3">
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl" style={{ background: 'var(--tint-blue)', color: '#1D4E89' }}>
        <BookMarked size={22} />
      </div>
      <div>
        <h1 className="text-2xl font-bold leading-tight" style={{ fontFamily: 'var(--font-display)' }}>Библиотека</h1>
        <p className="text-sm text-gray-500">{subtitle}</p>
      </div>
    </div>
  )

  const [booksRes, reservedRes] = await Promise.all([
    supabase.from('books').select('id, title, author, category, total_copies').order('title'),
    supabase.from('book_loans').select('book_id, status').in('status', RESERVED_STATUSES),
  ])
  const books = booksRes.data ?? []
  const reservedCount = new Map<string, number>()
  for (const l of reservedRes.data ?? []) reservedCount.set(l.book_id, (reservedCount.get(l.book_id) ?? 0) + 1)
  const catalog = books.map((b) => ({ ...b, available: Math.max(0, b.total_copies - (reservedCount.get(b.id) ?? 0)) }))

  if (profile.role === 'parent') {
    return <AppShell {...shell}><div className={wrap}>{header('Книги ребёнка')}</div></AppShell>
  }

  if (profile.role === 'library' || profile.role === 'admin') {
    const { data: loans } = await supabase
      .from('book_loans')
      .select('*, books(title), profiles!book_loans_student_id_fkey(full_name, email)')
      .order('requested_at', { ascending: false })

    const all = loans ?? []
    const requested = all.filter((l) => l.status === 'requested')
    const approved = all.filter((l) => l.status === 'approved')
    const issued = all.filter((l) => ['issued', 'active', 'borrowed', 'taken'].includes(l.status))
    const today = new Date().toISOString().slice(0, 10)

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
          {header(`${catalog.length} книг в каталоге`)}
          <div className="mb-6 grid grid-cols-3 gap-3">
            {[
              { label: 'Заявки', value: requested.length },
              { label: 'Ждут выдачи', value: approved.length },
              { label: 'На руках', value: issued.length },
            ].map((s) => (
              <div key={s.label} className="rounded-xl border px-3 py-3 text-center" style={cardStyle}>
                <div className="text-2xl font-bold" style={{ fontFamily: 'var(--font-display)' }}>{s.value}</div>
                <div className="text-xs text-gray-500">{s.label}</div>
              </div>
            ))}
          </div>

          {requested.length > 0 && (
            <div className="mb-6 flex flex-col gap-3">
              <h2 className="text-lg font-semibold">Новые заявки</h2>
              {requested.map((l) => (
                <form key={l.id} action={approveLoan} className="rounded-xl border p-4" style={cardStyle}>
                  <input type="hidden" name="loan_id" value={l.id} />
                  <div className="mb-2 text-sm"><span className="font-semibold">{personOf(l)}</span> · <span>{titleOf(l)}</span></div>
                  <div className="flex gap-2">
                    <button type="submit" className="rounded-lg px-3 py-2 text-xs font-medium text-white bg-green-700"><Check size={14} /> Одобрить</button>
                    <button type="submit" formAction={rejectLoan} className="rounded-lg border px-3 py-2 text-xs font-medium text-red-600"><XIcon size={14} /> Отклонить</button>
                  </div>
                </form>
              ))}
            </div>
          )}

          {approved.length > 0 && (
            <div className="mb-6 flex flex-col gap-3">
              <h2 className="text-lg font-semibold">Ждут выдачи</h2>
              {approved.map((l) => (
                <form key={l.id} action={issueLoan} className="flex flex-wrap items-center gap-3 rounded-xl border p-4" style={cardStyle}>
                  <input type="hidden" name="loan_id" value={l.id} />
                  <div className="min-w-0 flex-1 text-sm"><span className="font-semibold">{personOf(l)}</span> · <span>{titleOf(l)}</span></div>
                  <input type="date" name="due_date" min={today} defaultValue={new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)} className={inputClass + ' !w-40'} style={inputStyle} required />
                  <button type="submit" className={buttonClass + ' !py-2 text-xs'} style={buttonStyle}>Выдать</button>
                </form>
              ))}
            </div>
          )}

          {issued.length > 0 && (
            <div className="mb-6 flex flex-col gap-3">
              <h2 className="text-lg font-semibold">На руках</h2>
              {issued.map((l) => (
                <form key={l.id} action={returnLoan} className="flex flex-wrap items-center gap-3 rounded-xl border p-4" style={cardStyle}>
                  <input type="hidden" name="loan_id" value={l.id} />
                  <div className="min-w-0 flex-1 text-sm"><div><span className="font-semibold">{personOf(l)}</span> · {titleOf(l)}</div></div>
                  <button type="submit" className={buttonClass + ' !py-2 text-xs'} style={buttonStyle}>Принял возврат</button>
                </form>
              ))}
            </div>
          )}
          
          <h2 className="mb-3 text-lg font-semibold">Каталог книг</h2>
          <LibraryCatalog books={catalog} myLoans={{}} requestAction={requestBook} cancelAction={cancelLoan} />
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
  for (const l of myLoans) {
    if (ACTIVE_LOAN_STATUSES.includes(l.status)) {
      activeLoansCount++
      activeByBook[l.book_id] = { id: l.id, status: (l.status as any), due_date: l.due_date }
    }
  }

  const currentPolicy = profile.role === 'teacher' ? new ExtendedReaderPolicy() : new StandardReaderPolicy()
  const userMaxLimit = currentPolicy.getMaxBooks()
  const isLimitReached = activeLoansCount >= userMaxLimit

  return (
    <AppShell {...shell}>
      <div className={wrap}>
        {header('Каталог и ваши заявки')}

        {isLimitReached && (
          <div className="mb-6 flex items-center gap-3 rounded-xl border p-4 text-sm" style={{ background: '#FEF2F2', borderColor: '#FCA5A5', color: '#991B1B' }}>
            <AlertCircle size={20} className="shrink-0 text-red-600" />
            <div>
              <span className="font-semibold">Достигнут лимит книг ({activeLoansCount} из {userMaxLimit}):</span> По правилам библиотеки вы не можете запрашивать новые книги, пока не вернете имеющиеся.
            </div>
          </div>
        )}

        <LibraryCatalog books={catalog} myLoans={activeByBook} requestAction={requestBook} cancelAction={cancelLoan} />
      </div>
    </AppShell>
  )
}
