'use client'

import { useEffect, useRef, useState } from 'react'
import { Send, Loader2, Unlink } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import { notify, notifyError } from '@/lib/notify'
import { dbMsg } from '@/lib/dbError'

export type TgLink = {
  username: string | null
  enabled: boolean
  detailed: boolean
  morning: boolean
  reminders: boolean
  quiet_from: string | null
  quiet_to: string | null
  muted: string[]
  lang?: 'ru' | 'kk' | 'en'
}
const CATS = ['study', 'homework', 'messages', 'events', 'services', 'other'] as const
const TG_LANGS = [['ru', 'Русский'], ['kk', 'Қазақша'], ['en', 'English']] as const
const surface = { borderColor: 'var(--color-border)', background: 'var(--color-surface)' }

function Switch({ on, onChange, label, hint, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled?: boolean }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-3 py-2">
      <span className="min-w-0">
        <span className="block text-sm font-medium">{label}</span>
        {hint && <span className="mt-0.5 block text-xs text-gray-500">{hint}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!on)}
        className="relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50"
        style={{ background: on ? 'var(--color-primary)' : 'var(--color-border)' }}
      >
        <span className="absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-[left]" style={{ left: on ? 22 : 2 }} />
      </button>
    </label>
  )
}

// Подключение Telegram-бота и настройки уведомлений. Привязка — одноразовой ссылкой t.me/<бот>?start=<код>.
export default function TelegramCard({ userId, bot, initial }: { userId: string; bot: string | null; initial: TgLink | null }) {
  const { t, lang } = useI18n()
  const [link, setLink] = useState<TgLink | null>(initial)
  const [busy, setBusy] = useState(false)
  const [waitUrl, setWaitUrl] = useState<string | null>(null)
  const poll = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => () => {
    if (poll.current) clearInterval(poll.current)
  }, [])

  async function connect() {
    if (!bot) return
    setBusy(true)
    const supabase = createClient()
    // язык портала → язык бота; старая база без параметра — подключаем без него (будет русский)
    let { data: code, error } = await supabase.rpc('telegram_link_start', { p_lang: lang })
    if (error && /function|schema cache|PGRST202/i.test(error.message)) ({ data: code, error } = await supabase.rpc('telegram_link_start'))
    setBusy(false)
    if (error || !code) return notifyError(dbMsg(error?.message || '', t))
    const url = `https://t.me/${bot}?start=${code}`
    setWaitUrl(url)
    window.open(url, '_blank', 'noopener')
    // ждём, пока человек нажмёт «Старт» в боте (код живёт 10 минут)
    const started = Date.now()
    if (poll.current) clearInterval(poll.current)
    poll.current = setInterval(async () => {
      const { data } = await supabase.from('telegram_links').select('username, enabled, detailed, morning, reminders, quiet_from, quiet_to, muted, lang').eq('user_id', userId).maybeSingle()
      if (data) {
        clearInterval(poll.current!)
        setLink(data as TgLink)
        setWaitUrl(null)
        notify(t('tg.linked_ok'))
      } else if (Date.now() - started > 10 * 60_000) {
        clearInterval(poll.current!)
        setWaitUrl(null)
      }
    }, 3000)
  }

  async function save(patch: Partial<TgLink>) {
    if (!link) return
    const prev = link
    setLink({ ...link, ...patch })
    const { data, error } = await createClient().from('telegram_links').update(patch).eq('user_id', userId).select('user_id')
    if (error || !data?.length) {
      setLink(prev)
      notifyError(dbMsg(error?.message || 'dberr.no_rights', t))
    } else notify(t('tg.saved'))
  }

  async function unlink() {
    const { error } = await createClient().from('telegram_links').delete().eq('user_id', userId)
    if (error) return notifyError(dbMsg(error.message, t))
    setLink(null)
    notify(t('tg.unlinked'))
  }

  const quietOn = !!(link?.quiet_from && link?.quiet_to)

  return (
    <section id="telegram" className="space-y-3 rounded-md border p-5" style={surface}>
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-white" style={{ background: '#229ED9' }}>
          <Send size={17} />
        </div>
        <div className="min-w-0">
          <h2 className="text-sm font-medium">{t('tg.title')}</h2>
          <p className="text-xs text-gray-500">{link ? t('tg.linked', { who: link.username ? ` · @${link.username}` : '' }) : t('tg.desc')}</p>
        </div>
      </div>

      {!link && (
        <div className="space-y-2">
          {!bot ? (
            <p className="text-xs text-gray-500">{t('tg.no_bot')}</p>
          ) : waitUrl ? (
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <span className="inline-flex items-center gap-2 text-gray-600">
                <Loader2 size={15} className="animate-spin" /> {t('tg.waiting')}
              </span>
              <a href={waitUrl} target="_blank" rel="noopener" className="font-medium" style={{ color: '#229ED9' }}>
                {t('tg.open_again')}
              </a>
            </div>
          ) : (
            <button
              type="button"
              onClick={connect}
              disabled={busy}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-md px-4 text-sm font-medium text-white disabled:opacity-60"
              style={{ background: '#229ED9' }}
            >
              {busy ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />} {t('tg.connect')}
            </button>
          )}
        </div>
      )}

      {link && (
        <div className="divide-y" style={{ borderColor: 'var(--color-border)' }}>
          <Switch on={link.enabled} onChange={(v) => save({ enabled: v })} label={t('tg.enabled')} />
          <Switch on={link.detailed} onChange={(v) => save({ detailed: v })} label={t('tg.detailed')} hint={t('tg.detailed_hint')} disabled={!link.enabled} />
          <Switch on={link.morning} onChange={(v) => save({ morning: v })} label={t('tg.morning')} disabled={!link.enabled} />
          <Switch on={link.reminders} onChange={(v) => save({ reminders: v })} label={t('tg.reminders')} disabled={!link.enabled} />
          <div className="py-2">
            <Switch
              on={quietOn}
              onChange={(v) => save(v ? { quiet_from: '22:00', quiet_to: '07:00' } : { quiet_from: null, quiet_to: null })}
              label={t('tg.quiet')}
              hint={t('tg.quiet_hint')}
              disabled={!link.enabled}
            />
            {quietOn && (
              <div className="flex items-center gap-2 pb-1 text-sm">
                <input type="time" value={link.quiet_from!.slice(0, 5)} onChange={(e) => e.target.value && save({ quiet_from: e.target.value })} className="rounded-md border px-2 py-1.5" style={surface} aria-label={t('tg.quiet')} />
                <span className="text-gray-400">—</span>
                <input type="time" value={link.quiet_to!.slice(0, 5)} onChange={(e) => e.target.value && save({ quiet_to: e.target.value })} className="rounded-md border px-2 py-1.5" style={surface} aria-label={t('tg.quiet')} />
              </div>
            )}
          </div>
          {/* язык бота и уведомлений */}
          <div className="py-3">
            <p className="text-sm font-medium">{t('tg.lang')}</p>
            <p className="mb-2 mt-0.5 text-xs text-gray-500">{t('tg.lang_hint')}</p>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('tg.lang')}>
              {TG_LANGS.map(([code, name]) => {
                const on = (link.lang ?? 'ru') === code
                return (
                  <button
                    key={code}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => !on && save({ lang: code })}
                    className="rounded-full border px-3 py-1.5 text-sm font-medium transition-colors"
                    style={on ? { background: '#229ED9', borderColor: '#229ED9', color: '#fff' } : { borderColor: 'var(--color-border)', color: 'var(--color-gray-500, #6B6760)' }}
                  >
                    {name}
                  </button>
                )
              })}
            </div>
          </div>
          <div className="py-3">
            <p className="mb-2 text-sm font-medium">{t('tg.cats')}</p>
            <div className="flex flex-wrap gap-2">
              {CATS.map((c) => {
                const on = !link.muted.includes(c)
                return (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={on}
                    disabled={!link.enabled}
                    onClick={() => save({ muted: on ? [...link.muted, c] : link.muted.filter((x) => x !== c) })}
                    className="rounded-full border px-3 py-1.5 text-sm font-medium transition-colors disabled:opacity-50"
                    style={on ? { background: 'var(--color-primary)', borderColor: 'var(--color-primary)', color: '#fff' } : { borderColor: 'var(--color-border)', color: 'var(--color-gray-500, #6B6760)' }}
                  >
                    {t(`tg.cat_${c}`)}
                  </button>
                )
              })}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3">
            <p className="text-xs text-gray-500">{t('tg.commands')}</p>
            <button type="button" onClick={unlink} className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-500 hover:text-red-600">
              <Unlink size={15} /> {t('tg.unlink')}
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
