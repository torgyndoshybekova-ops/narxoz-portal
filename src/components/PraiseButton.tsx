'use client'

import { notifyError } from '@/lib/notify'
import { useState, useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Sparkles, X, Check } from 'lucide-react'
import { PRAISE_TYPES, type PraiseKind } from '@/lib/praises'
import { useI18n } from '@/lib/i18n/client'
import { dbMsg } from '@/lib/dbError'

export default function PraiseButton({
  studentId,
  studentName,
}: {
  studentId: string
  studentName?: string
}) {
  const { t } = useI18n()
  const supabase = createClient()
  const [open, setOpen] = useState(false)
  const [kind, setKind] = useState<PraiseKind | null>(null)
  const [comment, setComment] = useState('')
  const [saving, setSaving] = useState(false)
  const [sent, setSent] = useState(false)

  function close() {
    setOpen(false)
    setKind(null)
    setComment('')
    setSent(false)
  }

  useEffect(() => {
    if (!open) return
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') close()
    }
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [open])

  async function send() {
    if (!kind) return
    setSaving(true)
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { setSaving(false); return }

    const { error } = await supabase.from('praises').insert({
      student_id: studentId,
      sender_id: user.id,
      kind,
      comment: comment.trim() || null,
    })

    setSaving(false)
    if (error) {
      notifyError(t('msg.107') + dbMsg(error.message, t))
      return
    }

    setSent(true)
    setTimeout(close, 900)
  }

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        aria-label={studentName ? t('msg.108', { studentName }) : t('msg.109')}
        title={t('msg.110')}
        className="flex h-8 w-8 items-center justify-center rounded-md text-gray-400 transition-colors hover:bg-[var(--tint-red)] hover:text-[var(--color-primary)]"
      >
        <Sparkles size={16} />
      </button>

      {open && (
        <div
          className="app-modal fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={close}
        >
          <div
            className="praise-pop w-full max-w-sm rounded-2xl border p-5 shadow-xl"
            style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}
            onClick={(e) => e.stopPropagation()}
          >
            {sent ? (
              <div className="flex flex-col items-center gap-2 py-6 text-sm font-medium" style={{ color: '#15803D' }}>
                <Check size={28} />
                {t('msg.111')}
              </div>
            ) : (
              <>
                <div className="mb-3 flex items-center justify-between">
                  <p className="text-sm font-semibold">
                    {studentName ? t('msg.112', { studentName }) : t('msg.110')}
                  </p>
                  <button onClick={close} className="text-gray-400 hover:text-gray-600" aria-label={t('msg.47')}>
                    <X size={18} />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {(Object.entries(PRAISE_TYPES) as [PraiseKind, (typeof PRAISE_TYPES)[PraiseKind]][]).map(([k, v]) => {
                    const Icon = v.Icon
                    const active = kind === k
                    return (
                      <button
                        key={k}
                        onClick={() => setKind(k)}
                        className="flex items-center gap-2 rounded-xl border p-3 text-left transition-transform hover:scale-[1.02]"
                        style={
                          active
                            ? { background: v.bg, color: v.color, borderColor: v.color }
                            : { borderColor: 'var(--color-border)', color: '#4B4A47' }
                        }
                      >
                        <Icon size={18} className="shrink-0" />
                        <span className="text-xs font-medium leading-tight">{t(v.label)}</span>
                      </button>
                    )
                  })}
                </div>

                <textarea
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder={t('msg.113')}
                  rows={2}
                  maxLength={300}
                  className="mt-3 w-full rounded-lg border px-3 py-2 text-sm"
                  style={{ borderColor: 'var(--color-border)' }}
                />

                <button
                  onClick={send}
                  disabled={!kind || saving}
                  className="mt-3 flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg text-sm font-medium text-white disabled:opacity-40"
                  style={{ background: 'var(--color-primary)' }}
                >
                  <Sparkles size={15} />
                  {saving ? t('adm.97') : t('msg.110')}
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </>
  )
}
