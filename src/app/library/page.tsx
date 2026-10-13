import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import LibraryCatalog from '@/components/LibraryCatalog'
import { inputClass, inputStyle, cardStyle, buttonClass, buttonStyle } from '@/components/adminStyles'
import { CATEGORY_LABEL, CATEGORIES, LOAN_STATUS } from '@/lib/library'
import { fmtDate } from '@/lib/thesis'
import { BookMarked, Plus, Check, X as XIcon, AlertCircle } from 'lucide-react'

// Подключаем ООП-политики лимитов из нашего доменного модуля
import { StandardReaderPolicy, ExtendedReaderPolicy } from '@/lib/library-domain'

const RESERVED_STATUSES = ['approved', 'issued', 'active', 'borrowed', 'taken']
const ACTIVE_LOAN_STATUSES = ['requested', 'approved', 'issued', 'active', 'borrowed', 'taken']

// 1. СТРОГАЯ СЕРВЕРНАЯ ЗАЩИТА: ЗАПРОС КНИГИ СТУДЕНТОМ/ПРЕПОДАВАТЕЛЕМ
async function requestBook(formData: FormData) {
  'use server'
  const bookId = String(formData.get('book_id') || '')
  if (!bookId) return
  
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return

  // А) Определяем роль и допустимый лимит через ООП-политику
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  const userRole = profile?.role || 'student'
  const policy = userRole === 'teacher' ? new ExtendedReaderPolicy() : new StandardReaderPolicy()
  const maxAllowed = policy.getMaxBooks()

  // Б) Считаем активные книги в базе Supabase
  const { count } = await supabase
    .from('book_loans')
    .select('id', { count: 'exact', head: true })
    .eq('student_id', user.id)
    .in('status', ACTIVE_LOAN_STATUSES)

  const activeCount = count || 0

  // БЛОКИРОВКА №1: Проверка превышения лимита
  if (activeCount >= maxAllowed) {
    console.warn(`[Security Alert] Запрос отклонен: у пользователя ${activeCount} активных книг при лимите ${maxAllowed}`)
    return
  }

  // В) Проверяем наличие свободных экземпляров книги
  const { data: book } = await supabase.from('books').select('total_copies').eq('id', bookId).single()
  if (!book) return

  const { count: reservedCount } = await supabase
    .from('book_loans')
    .select('id', { count: 'exact', head: true })
    .eq('book_id', bookId)
    .in('status', RESERVED_STATUSES)

  const available = book.total_copies - (reservedCount || 0)

  // БЛОКИРОВКА №2: Проверка наличия книги в каталоге
  if (available <= 0) {
    console.warn(`[Security Alert] Запрос отклонен: нет свободных экземпляров книги ${bookId}`)
    return
  }

  // Г) Вставляем заявку только при полном прохождении всех проверок
  try {
    await supabase.from('book_loans').insert({ 
      book_id: bookId, 
      student_id: user.id, 
      status: 'requested' 
    })
  } catch (err) {
    console.error('Ошибка добавления заявки:', err)
  }
  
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

// 2. СТРОГАЯ СЕРВЕРНАЯ ЗАЩИТА: ВЫДАЧА КНИГИ БИБЛИОТЕКАРЕМ (ПРОВЕРКА ДАТЫ)
async function issueLoan(formData: FormData) {
  'use server'
  const loanId = String(formData.get('loan_id') || '')
  const dueDate = String(formData.get('due_date') || '')
  if (!loanId || !dueDate) return

  // БЛОКИРОВКА №3: Дата возврата не должна быть меньше сегодняшней
  const today = new Date().toISOString().slice(0, 10)
  if (dueDate < today) {
    console.warn(`[Security Alert] Ошибка выдачи: дата возврата (${dueDate}) находится в прошлом! Сегодня: ${today}`)
    return
  }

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
      <div
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
        style={{ background: 'var(--tint-blue)', color: '#1D4E89' }}
      >
        <BookMarked size={22} />
      </div>
      <div>
        <h1 className="text-2xl font-bold leading-tight" style={{ fontFamily: 'var(--font-display)' }}>
          Библиотека
        </h1>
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

  // ===== РОДИТЕЛЬ =====
  if (profile.role === 'parent') {
    if (!profile.child_id) {
      return (
        <AppShell {...shell}>
          <div className={wrap}>
            {header('Книги ребёнка')}
            <div className="rounded-xl border p-6 text-center text-sm text-gray-500" style={cardStyle}>
              Ребёнок не привязан к вашему профилю
            </div>
          </div>
        </AppShell>
      )
    }
    const { data: loans } = await supabase
      .from('book_loans')
      .select('*, books(title, author)')
      .eq('student_id', profile.child_id)
      .order('requested_at', { ascending: false })

    return (
      <AppShell {...shell}>
        <div className={wrap}>
          {header('Книги ребёнка')}
          {!loans || loans.length === 0 ? (
            <div className="rounded-xl border p-6 text-center text-sm text-gray-500" style={cardStyle}>
              Заявок пока нет
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {loans.map((l) => {
                const st = LOAN_STATUS[l.status] ?? LOAN_STATUS.requested
                const book = Array.isArray(l.books) ? l.books[0] : l.books
                return (
                  <div key={l.id} className="flex items-center justify-between gap-3 rounded-xl border p-4" style={cardStyle}>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold">{book?.title ?? '—'}</div>
                      <div className="text-xs text-gray-500">
                        {l.due_date ? `Вернуть до ${fmtDate(l.due_date)}` : fmtDate(l.requested_at)}
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full px-2.5 py-1 text-xs font-medium" style={{ background: st.bg, color: st.color }}>
                      {st.label}
                    </span>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </AppShell>
    )
  }

  // ===== БИБЛИОТЕКАРЬ / АДМИН =====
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
            <>
              <h2 className="mb-3 text-lg font-semibold" style={{ fontFamily: 'var(--font-display)' }}>Новые заявки</h2>
              <div className="mb-6 flex flex-col gap-3">
                {requested.map((l) => (
                  <form key={l.id} action={approveLoan} className="rounded-xl border p-4" style={cardStyle}>
                    <input type="hidden" name="loan_id" value={l.id} />
                    <div className="mb-2 text-sm">
                      <span className="font-semibold">{personOf(l)}</span>
                      <span className="text-gray-400"> · </span>
                      <span>{titleOf(l)}</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button type="submit" className="inline-flex items-center gap-1 rounded-lg px-3 py-2 text-xs font-medium text-white" style={{ background: '#15803D' }}>
                        <Check size={14} /> Одобрить
                      </button>
                      <button type="submit" formAction={rejectLoan} className="inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-xs font-medium" style={{ borderColor: 'var(--color-border)', color: '#C41230' }}>
                        <XIcon size={14} /> Отклонить
                      </button>
                    </div>
                  </form>
                ))}
              </div>
            </>
          )}

          {approved.length > 0 && (
            <>
              <h2 className="mb-3 text-lg font-semibold" style={{ fontFamily: 'var(--font-display)' }}>Ждут выдачи</h2>
              <div className="mb-6 flex flex-col gap-3">
                {approved.map((l) => (
                  <form key={l.id} action={issueLoan} className="flex flex-wrap items-center gap-3 rounded-xl border p-4" style={cardStyle}>
                    <input type="hidden" name="loan_id" value={l.id} />
                    <div className="min-w-0 flex-1 text-sm">
                      <span className="font-semibold">{personOf(l)}</span>
                      <span className="text-gray-400"> · </span>
                      <span>{titleOf(l)}</span>
                    </div>
                    
                    {/* ЗАЩИТА В ИНТЕРФЕЙСЕ: min={today} запрещает выбор прошедших дат */}
                    <input
                      type="date"
                      name="due_date"
                      min={today}
                      defaultValue={new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)}
                      className={inputClass + ' min-h-[40px] !w-40'}
                      style={inputStyle}
                      required
                    />
                    <button type="submit" className={buttonClass + ' !py-2 text-xs'} style={buttonStyle}>Выдать</button>
                  </form>
                ))}
              </div>
            </>
          )}

          {issued.length > 0 && (
            <>
              <h2 className="mb-3 text-lg font-semibold" style={{ fontFamily: 'var(--font-display)' }}>На руках</h2>
              <div className="mb-6 flex flex-col gap-3">
                {issued.map((l) => {
                  const overdue = l.due_date && l.due_date < today
                  return (
                    <form key={l.id} action={returnLoan} className="flex flex-wrap items-center gap-3 rounded-xl border p-4" style={cardStyle}>
                      <input type="hidden" name="loan_id" value={l.id} />
                      <div className="min-w-0 flex-1 text-sm">
                        <div><span className="font-semibold">{personOf(l)}</span><span className="text-gray-400"> · </span>{titleOf(l)}</div>
                        {l.due_date && (
                          <div className="text-xs" style={{ color: overdue ? '#C41230' : '#6B7280' }}>
                            {overdue ? 'Просрочено · ' : 'Вернуть до '}{fmtDate(l.due_date)}
                          </div>
                        )}
                      </div>
                      <button type="submit" className={buttonClass + ' !py-2 text-xs'} style={buttonStyle}>Принял возврат</button>
                    </form>
                  )
                })}
              </div>
            </>
          )}

          <details className="mb-6 rounded-xl border" style={cardStyle}>
            <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
              <Plus size={16} style={{ color: 'var(--color-primary)' }} /> Добавить книгу
            </summary>
            <form action={addBook} className="flex flex-col gap-3 border-t p-4" style={{ borderColor: 'var(--color-border)' }}>
              <input name="title" required placeholder="Название" className={inputClass + ' min-h-[44px]'} style={inputStyle} />
              <input name="author" placeholder="Автор" className={inputClass + ' min-h-[44px]'} style={inputStyle} />
              <div className="grid grid-cols-2 gap-3">
                <select name="category" className={inputClass + ' min-h-[44px]'} style={inputStyle}>
                  {CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
                </select>
                <input type="number" name="total_copies" min={1} defaultValue={1} className={inputClass + ' min-h-[44px]'} style={inputStyle} />
              </div>
              <button type="submit" className={buttonClass + ' min-h-[44px]'} style={buttonStyle}>Добавить</button>
            </form>
          </details>

          <h2 className="mb-3 text-lg font-semibold" style={{ fontFamily: 'var(--font-display)' }}>Каталог</h2>
          <div className="overflow-hidden rounded-xl border" style={cardStyle}>
            {catalog.map((b, i) => (
              <div key={b.id} className="flex items-center justify-between gap-3 px-4 py-3" style={i > 0 ? { borderTop: '1px solid var(--color-border)' } : undefined}>
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium">{b.title}</div>
                  <div className="text-xs text-gray-500">{b.author || '—'} · {CATEGORY_LABEL[b.category] || b.category}</div>
                </div>
                <span className="shrink-0 rounded-full px-2.5 py-1 text-xs font-medium" style={{ background: 'var(--tint-neutral)' }}>
                  {b.available} / {b.total_copies}
                </span>
              </div>
            ))}
          </div>
        </div>
      </AppShell>
    )
  }

  // ===== СТУДЕНТ / ПРЕПОДАВАТЕЛЬ =====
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

  // Рассчитываем лимит пользователя для предупреждения в баннере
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
              <span className="font-semibold">Достигнут лимит книг ({activeLoansCount} из {userMaxLimit}):</span> По правилам библиотеки ({currentPolicy.getPolicyName()}) вы не можете запрашивать новые книги, пока не вернете имеющиеся.
            </div>
          </div>
        )}

        <LibraryCatalog books={catalog} myLoans={activeByBook} requestAction={requestBook} cancelAction={cancelLoan} />

        {myLoans.length > 0 && (
          <>
            <h2 className="mb-3 mt-8 text-lg font-semibold" style={{ fontFamily: 'var(--font-display)' }}>Мои заявки</h2>
            <div className="overflow-hidden rounded-xl border" style={cardStyle}>
              {myLoans.map((l, i) => {
                const st = LOAN_STATUS[l.status] ?? LOAN_STATUS.requested
                const book = Array.isArray(l.books) ? l.books[0] : l.books
                return (
                  <div key={l.id} className="flex items-center justify-between gap-3 px-4 py-3" style={i > 0 ? { borderTop: '1px solid var(--color-border)' } : undefined}>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium">{book?.title ?? '—'}</div>
                      {l.status === 'rejected' && l.reject_reason && (
                        <div className="text-xs text-gray-500">{l.reject_reason}</div>
                      )}
                    </div>
                    <span className="shrink-0 rounded-full px-2.5 py-1 text-xs font-medium" style={{ background: st.bg, color: st.color }}>
                      {st.label}
                    </span>
                  </div>
                )
              })}
            </div>
          </>
        )}
      </div>
    </AppShell>
  )
}