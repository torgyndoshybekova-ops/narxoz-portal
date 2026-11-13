'use client'

// «Сообщить о проблеме»: короткая форма → таблица feedback_reports (+ скриншот в закрытое хранилище).
// Админы получают уведомление (и в Telegram), автор видит статус в «Мои обращения» (/feedback).
import { useRef, useState } from 'react'
import { Bug, Lightbulb, MessageCircle, ImagePlus, Loader2, X, Send, ChevronRight } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import { notify, notifyError } from '@/lib/notify'
import { dbMsg } from '@/lib/dbError'
import { Modal } from '@/components/chat/ChatExtras'

type Kind = 'bug' | 'idea' | 'other'
const KINDS: { k: Kind; icon: typeof Bug; label: 'rp.k_bug' | 'rp.k_idea' | 'rp.k_other' }[] = [
  { k: 'bug', icon: Bug, label: 'rp.k_bug' },
  { k: 'idea', icon: Lightbulb, label: 'rp.k_idea' },
  { k: 'other', icon: MessageCircle, label: 'rp.k_other' },
]
const MAX_FILE = 5 * 1024 * 1024
const VERSION = (process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA || '').slice(0, 7) || 'lan'

export default function FeedbackButton({ variant = 'sidebar', context }: {
  variant?: 'sidebar' | 'button'
  context?: string // например, код ошибки со страницы «Что-то пошло не так»
}) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const [kind, setKind] = useState<Kind>('bug')
  const [text, setText] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  function reset() {
    setKind('bug')
    setText('')
    setFile(null)
  }

  async function send() {
    const message = text.trim()
    if (message.length < 3 || busy) return
    setBusy(true)
    try {
      const sb = createClient()
      const { data: { user } } = await sb.auth.getUser()
      if (!user) throw new Error('auth')
      let screenshot_path: string | null = null
      if (file) {
        const ext = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'png'
        screenshot_path = `${user.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`
        const up = await sb.storage.from('feedback').upload(screenshot_path, file, { contentType: file.type || 'image/png' })
        if (up.error) throw up.error
      }
      const { error } = await sb.from('feedback_reports').insert({
        kind,
        message: (context ? `${message}\n\n[${context}]` : message).slice(0, 2000),
        page: window.location.pathname.slice(0, 300), // без ?параметров: в них бывают коды входа
        user_agent: navigator.userAgent.slice(0, 400),
        app_version: VERSION,
        screenshot_path,
      })
      if (error) {
        // запись не прошла — убираем уже загруженный скриншот, чтобы не копились лишние файлы
        if (screenshot_path) await sb.storage.from('feedback').remove([screenshot_path]).catch(() => {})
        throw error
      }
      notify(t('rp.sent'))
      reset()
      setOpen(false)
    } catch (e) {
      notifyError(dbMsg(e instanceof Error ? e.message : String(e), t))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      {variant === 'sidebar' ? (
        <button type="button" onClick={() => setOpen(true)} className="flex items-center gap-2 px-1 text-sm text-gray-500 transition-colors hover:text-[var(--color-primary)]">
          <Bug size={16} />
          {t('rp.btn')}
        </button>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-2 rounded-xl border px-5 py-2.5 text-sm font-medium">
          <Bug size={16} />
          {t('rp.btn')}
        </button>
      )}

      {open && (
        <Modal
          title={t('rp.title')}
          onClose={() => setOpen(false)}
          footer={
            <div className="space-y-2 border-t p-3" style={{ borderColor: 'var(--color-border)' }}>
              <button
                type="button"
                onClick={() => void send()}
                disabled={busy || text.trim().length < 3}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold text-white disabled:opacity-40"
                style={{ background: 'var(--color-primary)' }}
              >
                {busy ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />} {t('rp.send')}
              </button>
              <a href="/feedback" className="flex items-center justify-center gap-1 text-xs text-gray-500 hover:underline">
                {t('rp.mine')} <ChevronRight size={12} />
              </a>
            </div>
          }
        >
          <div className="space-y-4 p-4">
            <div className="grid grid-cols-3 gap-2">
              {KINDS.map(({ k, icon: Icon, label }) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setKind(k)}
                  className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border text-sm font-medium"
                  style={kind === k ? { borderColor: 'var(--color-primary)', color: 'var(--color-primary)', background: 'var(--tint-red)' } : { borderColor: 'var(--color-border)' }}
                  aria-pressed={kind === k}
                >
                  <Icon size={15} /> {t(label)}
                </button>
              ))}
            </div>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold opacity-70">{t('rp.what')}</span>
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value.slice(0, 1800))}
                placeholder={t('rp.what_ph')}
                rows={4}
                autoFocus
                className="w-full resize-none rounded-xl border bg-transparent px-3 py-2.5 text-base outline-none focus:ring-2 focus:ring-primary sm:text-sm"
                style={{ borderColor: 'var(--color-border)' }}
              />
            </label>
            <div>
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/heic"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null
                  e.target.value = ''
                  if (f && f.size > MAX_FILE) return notifyError(t('rp.shot_big'))
                  setFile(f)
                }}
              />
              {file ? (
                <div className="flex items-center gap-2 rounded-xl border px-3 py-2 text-sm" style={{ borderColor: 'var(--color-border)' }}>
                  <ImagePlus size={16} className="shrink-0 opacity-60" />
                  <span className="min-w-0 flex-1 truncate">{file.name}</span>
                  <button type="button" onClick={() => setFile(null)} className="rounded-full p-1 opacity-60 hover:opacity-100" aria-label="×"><X size={14} /></button>
                </div>
              ) : (
                <button type="button" onClick={() => fileRef.current?.click()} className="flex items-center gap-2 text-sm font-medium" style={{ color: 'var(--color-primary)' }}>
                  <ImagePlus size={16} /> {t('rp.shot')}
                </button>
              )}
              <p className="mt-1 text-xs opacity-60">{t('rp.shot_hint')}</p>
            </div>
            <p className="text-xs opacity-60">{t('rp.auto')}</p>
          </div>
        </Modal>
      )}
    </>
  )
}
