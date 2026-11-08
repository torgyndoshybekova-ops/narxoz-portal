import Link from 'next/link'
import { GraduationCap, ChevronRight } from 'lucide-react'
import type { TFn } from '@/lib/i18n/dict'

// Вход в «После колледжа» (вузы) из раздела «Диплом»
export default function AfterCollegeLink({ t }: { t: TFn }) {
  return (
    <Link href="/thesis/universities" className="mb-5 flex items-center gap-3 rounded-2xl border p-4 transition-colors hover:border-[var(--color-primary)]" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl" style={{ background: 'var(--tint-amber)', color: '#B45309' }}>
        <GraduationCap size={20} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{t('uni.title')}</span>
        <span className="block text-xs text-gray-500">{t('uni.link_hint')}</span>
      </span>
      <ChevronRight size={18} className="shrink-0 text-gray-400" />
    </Link>
  )
}
