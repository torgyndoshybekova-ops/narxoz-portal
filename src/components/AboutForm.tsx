'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Globe, Users, Lock, Eye } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/client'
import { dbMsg } from '@/lib/dbError'
import { setPresenceVisible } from '@/lib/presence'

type Vis = 'college' | 'group' | 'private'
const MAX = 300

export default function AboutForm({
  userId,
  initialBio,
  initialVisibility,
  initialShowActivity,
  initialShowOnline,
}: {
  userId: string
  initialBio: string
  initialVisibility: Vis
  initialShowActivity: boolean
  initialShowOnline: boolean
}) {
  const { t } = useI18n()
  const supabase = createClient()
  const [bio, setBio] = useState(initialBio)
  const [vis, setVis] = useState<Vis>(initialVisibility)
  const [showActivity, setShowActivity] = useState(initialShowActivity)
  const [showOnline, setShowOnline] = useState(initialShowOnline)
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [error, setError] = useState<string | null>(null)

  const options: { key: Vis; Icon: typeof Globe; title: string; desc: string }[] = [
    { key: 'college', Icon: Globe, title: t('prof.vis_college'), desc: t('prof.vis_college_d') },
    { key: 'group', Icon: Users, title: t('prof.vis_group'), desc: t('prof.vis_group_d') },
    { key: 'private', Icon: Lock, title: t('prof.vis_private'), desc: t('prof.vis_private_d') },
  ]

  async function save() {
    setState('saving')
    setError(null)
    const { error: err } = await supabase
      .from('profile_about')
      .upsert({ id: userId, bio: bio.trim().slice(0, MAX), visibility: vis, show_activity: showActivity, show_online: showOnline })
    if (err) {
      setError(t('prof.err_save') + dbMsg(err.message, t))
      setState('idle')
      return
    }
    setPresenceVisible(showOnline)
    setState('saved')
    setTimeout(() => setState('idle'), 2000)
  }

  return (
    <div className="rounded-md border p-5 space-y-4" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}>
      <div>
        <h2 className="font-medium text-sm">{t('prof.form_title')}</h2>
        <p className="text-xs text-gray-500">{t('prof.form_desc')}</p>
      </div>

      <div>
        <div className="mb-1 flex items-center justify-between">
          <label className="text-xs font-medium text-gray-500">{t('prof.bio_label')}</label>
          <span className="text-[11px] text-gray-400">{bio.length}/{MAX}</span>
        </div>
        <textarea
          value={bio}
          onChange={(e) => setBio(e.target.value.slice(0, MAX))}
          rows={4}
          placeholder={t('prof.bio_ph')}
          className="w-full resize-none rounded-md border px-3 py-2 text-sm outline-none focus:border-[var(--color-primary)]"
          style={{ borderColor: 'var(--color-border)', background: 'var(--color-bg)' }}
        />
      </div>

      <div>
        <p className="mb-2 text-xs font-medium text-gray-500">{t('prof.who_sees')}</p>
        <div className="space-y-2">
          {options.map(({ key, Icon, title, desc }) => {
            const active = vis === key
            return (
              <button
                key={key}
                type="button"
                onClick={() => setVis(key)}
                className="flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors"
                style={{
                  borderColor: active ? 'var(--color-primary)' : 'var(--color-border)',
                  background: active ? 'var(--tint-red)' : 'transparent',
                }}
              >
                <span
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
                  style={{ background: active ? 'var(--color-primary)' : 'var(--color-bg)', color: active ? '#fff' : 'inherit' }}
                >
                  <Icon size={16} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{title}</span>
                  <span className="block text-xs text-gray-500">{desc}</span>
                </span>
                <span
                  className="h-4 w-4 shrink-0 rounded-full border-2"
                  style={{
                    borderColor: active ? 'var(--color-primary)' : 'var(--color-border)',
                    background: active ? 'radial-gradient(var(--color-primary) 45%, transparent 50%)' : 'transparent',
                  }}
                />
              </button>
            )
          })}
        </div>
      </div>

      <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-3 py-2.5" style={{ borderColor: 'var(--color-border)' }}>
        <span className="text-sm font-medium">{t('prof.show_activity')}</span>
        <input
          type="checkbox"
          checked={showActivity}
          onChange={(e) => setShowActivity(e.target.checked)}
          className="h-5 w-5 accent-[var(--color-primary)]"
        />
      </label>

      <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-3 py-2.5" style={{ borderColor: 'var(--color-border)' }}>
        <span className="min-w-0">
          <span className="block text-sm font-medium">{t('prof.show_online')}</span>
          <span className="block text-xs text-gray-500">{t('prof.show_online_d')}</span>
        </span>
        <input
          type="checkbox"
          checked={showOnline}
          onChange={(e) => setShowOnline(e.target.checked)}
          className="h-5 w-5 shrink-0 accent-[var(--color-primary)]"
        />
      </label>

      <p className="text-xs text-gray-400">{t('prof.always')}</p>

      {error && <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">{error}</p>}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={save}
          disabled={state === 'saving'}
          className="rounded-md px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
          style={{ background: 'var(--color-primary)' }}
        >
          {state === 'saving' ? t('prof.saving') : state === 'saved' ? t('prof.saved') : t('prof.save')}
        </button>
        <Link href={`/u/${userId}`} className="inline-flex items-center gap-1.5 text-sm font-medium" style={{ color: 'var(--color-primary)' }}>
          <Eye size={15} /> {t('prof.preview')}
        </Link>
      </div>
    </div>
  )
}
