'use client'

import Link from 'next/link'
import { CheckCircle2, XCircle, Star } from 'lucide-react'
import Confetti from '@/app/ai/Confetti'
import { useI18n } from '@/lib/i18n/client'
import { dbMsg } from '@/lib/dbError'

export default function CheckinResult({ result, err }: { result: { title: string; points: number; already: boolean } | null; err: string }) {
  const { t } = useI18n()
  const ok = !!result && !err
  return (
    <div className="relative mx-auto flex min-h-[70vh] w-full max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
      {ok && !result!.already && <Confetti burst={1} count={40} />}
      {ok ? (
        <>
          <div className="ai-in flex h-20 w-20 items-center justify-center rounded-full" style={{ background: 'color-mix(in srgb, #16a34a 15%, transparent)' }}>
            <CheckCircle2 size={44} style={{ color: '#16a34a' }} />
          </div>
          <h1 className="ai-in font-display text-2xl font-bold">{result!.already ? t('edu.ci_already') : t('edu.ci_done')}</h1>
          <p className="ai-in text-gray-500">{result!.title}</p>
          {result!.points > 0 && (
            <p className="ai-in inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-semibold" style={{ background: 'color-mix(in srgb, #f59e0b 18%, transparent)', color: '#b45309' }}>
              <Star size={16} /> {t('edu.ci_plus', { n: result!.points })}
            </p>
          )}
        </>
      ) : (
        <>
          <div className="ai-in flex h-20 w-20 items-center justify-center rounded-full" style={{ background: 'color-mix(in srgb, #dc2626 12%, transparent)' }}>
            <XCircle size={44} style={{ color: '#dc2626' }} />
          </div>
          <h1 className="ai-in font-display text-2xl font-bold">{t('edu.ci_fail')}</h1>
          <p className="ai-in text-gray-500">{dbMsg(err, t)}</p>
        </>
      )}
      <Link href="/events" className="mt-2 rounded-full border px-4 py-2 text-sm font-medium" style={{ borderColor: 'var(--color-border)' }}>{t('edu.to_events')}</Link>
    </div>
  )
}
