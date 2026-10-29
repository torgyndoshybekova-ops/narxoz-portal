'use client'
export type { BackgroundType } from "./PortalBackground"
import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Sparkles, Moon, Sun, Gem, Check } from 'lucide-react'
import { BackgroundType } from './PortalBackground'
import { useI18n } from '@/lib/i18n/client'
import type { Key } from '@/lib/i18n/dict'

const OPTIONS: { id: BackgroundType; name: string; desc: string; icon: any; preview: string }[] = [
  {
    id: 'narxoz-x',
    name: 'bg.premium.name',
    desc: 'bg.premium.desc',
    icon: Sparkles,
    preview: 'bg-gradient-to-br from-[#C41230]/40 via-[#18080a] to-[#0c0a0b] border-[#C41230]',
  },
  {
    id: 'emerald',
    name: 'bg.emerald.name',
    desc: 'bg.emerald.desc',
    icon: Gem,
    preview: 'bg-gradient-to-br from-emerald-900/40 via-[#06120c] to-[#08130e] border-emerald-600',
  },
  {
    id: 'dark',
    name: 'bg.minimal.name',
    desc: 'bg.minimal.desc',
    icon: Moon,
    preview: 'bg-[#0d0d0e] border-gray-700',
  },
  {
    id: 'light',
    name: 'bg.light.name',
    icon: Sun,
    desc: 'bg.light.desc',
    preview: 'bg-[#f4f5f7] border-gray-300 text-black',
  },
]

export default function BackgroundSelector({
  userId,
  initialBg = 'narxoz-x',
}: {
  userId: string
  initialBg?: BackgroundType
}) {
  const { t } = useI18n()
  const supabase = createClient()
  const [selectedBg, setSelectedBg] = useState<BackgroundType>(initialBg)
  const [saving, setSaving] = useState(false)

  async function handleSelect(bgId: BackgroundType) {
    setSelectedBg(bgId)
    setSaving(true)

    const { error } = await supabase
      .from('profiles')
      .update({ chat_background: bgId })
      .eq('id', userId)

    setSaving(false)

    if (error) {
      alert(t('bg.err') + error.message)
    } else {
      window.location.reload()
    }
  }

  return (
    <div
      className="rounded-xl border p-5 space-y-4 shadow-sm"
      style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}
    >
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-semibold text-sm">{t('bg.title')}</h2>
          <p className="text-xs text-gray-500 mt-0.5">{t('bg.sub')}</p>
        </div>
        {saving && <span className="text-xs text-[#C41230] animate-pulse">{t('bg.applying')}</span>}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {OPTIONS.map((opt) => {
          const Icon = opt.icon
          const isSelected = selectedBg === opt.id
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleSelect(opt.id)}
              className={`relative p-3.5 rounded-xl border text-left flex flex-col justify-between h-22 transition-all ${
                opt.preview
              } ${
                isSelected
                  ? 'ring-2 ring-[#C41230] scale-[1.01]'
                  : 'opacity-75 hover:opacity-100'
              }`}
            >
              <div className="flex items-center justify-between w-full">
                <div className="flex items-center gap-2">
                  <Icon size={16} className={isSelected ? 'text-[#C41230]' : 'text-gray-300'} />
                  <span className="text-xs font-bold text-white drop-shadow-sm">
                    {t(opt.name as Key)}
                  </span>
                </div>
                {isSelected && (
                  <div className="w-4 h-4 rounded-full bg-[#C41230] flex items-center justify-center text-white">
                    <Check size={10} />
                  </div>
                )}
              </div>
              <p className="text-[11px] text-gray-400 mt-2">{t(opt.desc as Key)}</p>
            </button>
          )
        })}
      </div>
    </div>
  )
}
