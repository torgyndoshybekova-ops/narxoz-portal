import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import { done, failed } from '@/lib/feedback'
import { inputClass, inputStyle, buttonClass, buttonStyle } from '@/components/adminStyles'
import { getI18n } from '@/lib/i18n/server'
import { surface } from '@/lib/health'
import { EQUIP_EMOJI, EQUIP_KINDS, EQUIP_STATUSES, EQUIP_TONE, type EquipKind, type EquipStatus, type Equipment, type Room } from '@/lib/tech'
import { Building2, Plus, Trash2 } from 'lucide-react'
import { nowMs } from '@/lib/now'

const BACK = '/tech/rooms'

async function techOnly() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (!['tech', 'admin'].includes(data?.role ?? '')) redirect('/dashboard')
  return supabase
}

async function addRoom(fd: FormData) {
  'use server'
  const supabase = await techOnly()
  const name = String(fd.get('name') || '').trim().slice(0, 40)
  const building = String(fd.get('building') || '').trim().slice(0, 60) || null
  if (!name) return
  const { error } = await supabase.from('rooms').insert({ name, building })
  if (error) failed(BACK, error.message)
  revalidatePath(BACK)
  done(BACK)
}

async function addEquipment(fd: FormData) {
  'use server'
  const supabase = await techOnly()
  const room_id = String(fd.get('room_id') || '')
  const kind = String(fd.get('kind') || '') as EquipKind
  const name = String(fd.get('name') || '').trim().slice(0, 100)
  const inv_number = String(fd.get('inv') || '').trim().slice(0, 40) || null
  if (!room_id || !name || !EQUIP_KINDS.includes(kind)) return
  const { error } = await supabase.from('equipment').insert({ room_id, kind, name, inv_number })
  if (error) failed(BACK, error.message)
  revalidatePath(BACK)
  done(BACK, 'fb.saved', `room-${room_id}`)
}

async function setStatus(fd: FormData) {
  'use server'
  const supabase = await techOnly()
  const id = String(fd.get('id') || '')
  const status = String(fd.get('status') || '') as EquipStatus
  if (!EQUIP_STATUSES.includes(status)) return
  const { data, error } = await supabase.from('equipment').update({ status }).eq('id', id).select('room_id').single()
  if (error) failed(BACK, error.message)
  revalidatePath(BACK)
  done(BACK, 'fb.saved', `room-${data?.room_id}`)
}

async function deleteEquipment(fd: FormData) {
  'use server'
  const supabase = await techOnly()
  const id = String(fd.get('id') || '')
  const { error } = await supabase.from('equipment').delete().eq('id', id)
  if (error) failed(BACK, error.message)
  revalidatePath(BACK)
  done(BACK)
}

// Кабинеты и оборудование: сверху — где за 90 дней было больше всего заявок
export default async function TechRoomsPage() {
  const { t } = await getI18n()
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('role, full_name, email, avatar_url').eq('id', user.id).single()
  if (!profile) redirect('/login')
  if (!['tech', 'admin'].includes(profile.role)) redirect('/dashboard')

  const since = new Date(nowMs() - 90 * 86400000).toISOString()
  const [{ data: rs }, { data: es }, { data: ts }] = await Promise.all([
    supabase.from('rooms').select('id, name, building, note').order('name'),
    supabase.from('equipment').select('id, room_id, kind, name, inv_number, status, note').order('name'),
    supabase.from('tech_tickets').select('room').gte('created_at', since).neq('status', 'cancelled').limit(2000),
  ])
  const rooms = (rs || []) as Room[]
  const equipment = (es || []) as Equipment[]
  const count = new Map<string, number>()
  for (const r of ts || []) count.set(String(r.room).toLowerCase(), (count.get(String(r.room).toLowerCase()) ?? 0) + 1)
  const n = (r: Room) => count.get(r.name.toLowerCase()) ?? 0
  const sorted = [...rooms].sort((a, b) => n(b) - n(a) || a.name.localeCompare(b.name, 'ru', { numeric: true }))

  return (
    <AppShell role={profile.role} userName={profile.full_name || profile.email} avatarUrl={profile.avatar_url}>
      <div className="mx-auto w-full max-w-3xl space-y-5 px-4 py-5 sm:px-6 sm:py-8">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl text-white" style={{ background: '#2563EB' }}>
            <Building2 size={22} />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold">{t('tc.r_title')}</h1>
            <p className="text-sm text-gray-500">{t('tc.r_hint')}</p>
          </div>
        </div>

        <form action={addRoom} className="flex flex-col gap-2 rounded-xl border p-4 sm:flex-row" style={surface}>
          <input name="name" required maxLength={40} placeholder={t('tc.r_name')} className={inputClass + ' min-h-[42px] flex-1'} style={inputStyle} />
          <input name="building" maxLength={60} placeholder={t('tc.r_building')} className={inputClass + ' min-h-[42px] sm:w-48'} style={inputStyle} />
          <button className={buttonClass + ' inline-flex min-h-[42px] items-center justify-center gap-1.5'} style={buttonStyle}><Plus size={16} /> {t('tc.r_add_room')}</button>
        </form>

        <div className="space-y-3">
          {sorted.map((r) => {
            const items = equipment.filter((e) => e.room_id === r.id)
            const issues = n(r)
            return (
              <details key={r.id} id={`room-${r.id}`} className="group rounded-xl border" style={surface} open={issues > 0 || items.some((e) => e.status !== 'ok' && e.status !== 'written_off')}>
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3">
                  <span className="min-w-0">
                    <span className="font-semibold">{r.name}</span>
                    {r.building && <span className="ml-2 text-xs text-gray-500">{r.building}</span>}
                  </span>
                  <span className="flex shrink-0 items-center gap-2 text-xs">
                    {items.length > 0 && <span className="text-gray-500">{items.map((e) => EQUIP_EMOJI[e.kind]).join(' ')}</span>}
                    {issues > 0 && <span className="rounded-full px-2 py-0.5 font-semibold" style={{ background: 'rgba(220,38,38,.1)', color: '#B91C1C' }}>{t('tc.r_tickets', { n: issues })}</span>}
                  </span>
                </summary>
                <div className="space-y-3 border-t px-4 py-3" style={{ borderColor: 'var(--color-border)' }}>
                  {items.length === 0 ? (
                    <p className="text-sm text-gray-500">{t('tc.r_empty')}</p>
                  ) : (
                    <ul className="space-y-2">
                      {items.map((e) => (
                        <li key={e.id} className="flex flex-wrap items-center gap-2 text-sm">
                          <span className="min-w-0 flex-1">
                            {EQUIP_EMOJI[e.kind]} {e.name}
                            {e.inv_number && <span className="ml-1.5 font-mono text-xs text-gray-500">#{e.inv_number}</span>}
                          </span>
                          <form action={setStatus} className="flex items-center gap-1.5">
                            <input type="hidden" name="id" value={e.id} />
                            <select name="status" defaultValue={e.status} className="rounded-md border bg-transparent px-2 py-1.5 text-xs font-medium"
                              style={{ borderColor: 'var(--color-border)', background: EQUIP_TONE[e.status].bg, color: EQUIP_TONE[e.status].fg }}>
                              {EQUIP_STATUSES.map((s) => <option key={s} value={s}>{t(`tc.es_${s}`)}</option>)}
                            </select>
                            <button className="rounded-md border px-2 py-1.5 text-xs" style={{ borderColor: 'var(--color-border)' }}>{t('rp.adm_save')}</button>
                          </form>
                          <form action={deleteEquipment}>
                            <input type="hidden" name="id" value={e.id} />
                            <button className="rounded-md p-1.5 text-gray-400 hover:text-red-600" aria-label={t('tc.r_del')} title={t('tc.r_del')}><Trash2 size={14} /></button>
                          </form>
                        </li>
                      ))}
                    </ul>
                  )}
                  <form action={addEquipment} className="grid gap-2 sm:grid-cols-[150px_1fr_110px_auto]">
                    <input type="hidden" name="room_id" value={r.id} />
                    <select name="kind" className={inputClass + ' min-h-[40px]'} style={inputStyle}>
                      {EQUIP_KINDS.map((k) => <option key={k} value={k}>{EQUIP_EMOJI[k]} {t(`tc.eq_${k}`)}</option>)}
                    </select>
                    <input name="name" required maxLength={100} placeholder={t('tc.r_eq_name')} className={inputClass + ' min-h-[40px]'} style={inputStyle} />
                    <input name="inv" maxLength={40} placeholder={t('tc.r_inv')} className={inputClass + ' min-h-[40px]'} style={inputStyle} />
                    <button className="inline-flex min-h-[40px] items-center justify-center gap-1 rounded-md border px-3 text-sm font-medium" style={{ borderColor: 'var(--color-border)' }}><Plus size={14} /> {t('tc.r_add_eq')}</button>
                  </form>
                </div>
              </details>
            )
          })}
        </div>
      </div>
    </AppShell>
  )
}
