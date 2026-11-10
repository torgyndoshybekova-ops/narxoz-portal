'use client'

// Окно «Новый опрос»: вопрос, от 2 до 12 вариантов (новое поле появляется само, как в WhatsApp), галочка «несколько ответов».
import { useState } from 'react'
import { Loader2, BarChart3, X } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'
import { Modal } from '@/components/chat/ChatExtras'

const MAX = 12

export default function PollCreator({ onClose, onCreate }: {
  onClose: () => void
  onCreate: (question: string, options: string[], multi: boolean) => Promise<boolean>
}) {
  const { t } = useI18n()
  const [question, setQuestion] = useState('')
  const [options, setOptions] = useState(['', ''])
  const [multi, setMulti] = useState(false)
  const [sending, setSending] = useState(false)

  const clean = options.map((o) => o.trim()).filter(Boolean)
  const unique = new Set(clean.map((o) => o.toLowerCase())).size === clean.length
  const ready = question.trim().length > 0 && clean.length >= 2 && unique

  function setOption(i: number, v: string) {
    setOptions((prev) => {
      const next = prev.map((o, j) => (j === i ? v : o))
      // заполнили последнее поле — добавляем пустое следующее
      if (i === next.length - 1 && v.trim() && next.length < MAX) next.push('')
      return next
    })
  }
  function removeOption(i: number) {
    setOptions((prev) => {
      const next = prev.filter((_, j) => j !== i)
      while (next.length < 2) next.push('')
      return next
    })
  }

  async function submit() {
    if (!ready || sending) return
    setSending(true)
    const ok = await onCreate(question.trim(), clean, multi)
    setSending(false)
    if (ok) onClose()
  }

  const field = 'w-full rounded-xl border bg-transparent px-3 py-2.5 text-base sm:text-sm outline-none focus:ring-2 focus:ring-primary'

  return (
    <Modal
      title={t('poll.new')}
      onClose={onClose}
      footer={
        <div className="border-t p-3" style={{ borderColor: 'var(--color-border)' }}>
          {clean.length >= 2 && !unique && <p className="mb-2 text-xs text-red-500">{t('poll.err_dup')}</p>}
          <button
            type="button"
            onClick={() => void submit()}
            disabled={!ready || sending}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold text-white disabled:opacity-40"
            style={{ background: 'var(--color-primary)' }}
          >
            {sending ? <Loader2 size={16} className="animate-spin" /> : <BarChart3 size={16} />} {t('poll.send')}
          </button>
        </div>
      }
    >
      <div className="space-y-4 p-4">
        <label className="block">
          <span className="mb-1 block text-xs font-semibold opacity-70">{t('poll.question')}</span>
          <textarea
            value={question}
            onChange={(e) => setQuestion(e.target.value.slice(0, 300))}
            placeholder={t('poll.question_ph')}
            rows={2}
            className={`${field} resize-none`}
            style={{ borderColor: 'var(--color-border)' }}
            autoFocus
          />
        </label>
        <div>
          <span className="mb-1 block text-xs font-semibold opacity-70">{t('poll.options')}</span>
          <div className="space-y-2">
            {options.map((o, i) => (
              <div key={i} className="flex items-center gap-2">
                <input
                  value={o}
                  onChange={(e) => setOption(i, e.target.value.slice(0, 100))}
                  placeholder={t('poll.option_ph', { n: i + 1 })}
                  className={field}
                  style={{ borderColor: 'var(--color-border)' }}
                />
                {options.length > 2 && (
                  <button type="button" onClick={() => removeOption(i)} className="shrink-0 rounded-full p-1.5 opacity-60 hover:opacity-100" aria-label="×">
                    <X size={16} />
                  </button>
                )}
              </div>
            ))}
          </div>
          {clean.length < 2 && <p className="mt-1.5 text-xs opacity-60">{t('poll.need2')}</p>}
        </div>
        <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-sm" style={{ borderColor: 'var(--color-border)' }}>
          <span>{t('poll.multi')}</span>
          <input type="checkbox" checked={multi} onChange={(e) => setMulti(e.target.checked)} className="h-5 w-5 accent-[var(--color-primary)]" />
        </label>
      </div>
    </Modal>
  )
}
