'use client'

import { useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'
import Avatar from '@/components/Avatar'
import { Camera } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'
import { dbMsg } from '@/lib/dbError'

export default function ProfileForm({
  userId,
  fullName,
  role,
  avatarUrl,
}: {
  userId: string
  fullName: string
  role: string
  avatarUrl: string | null
}) {
  const { t } = useI18n()
  const supabase = createClient()
  const router = useRouter()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState<string | null>(avatarUrl)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return

    if (file.size > 3 * 1024 * 1024) {
      setError(t('profile.err_file_big'))
      return
    }
    // только картинки; расширение берём из типа файла, а не из имени
    const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' }
    if (!EXT[file.type]) {
      setError(t('profile.err_file_type'))
      return
    }

    setError(null)
    setUploading(true)

    const ext = EXT[file.type]
    const path = `${userId}/avatar.${ext}`

    const { error: uploadError } = await supabase.storage
      .from('avatars')
      .upload(path, file, { upsert: true })

    if (uploadError) {
      setError(t('profile.err_upload') + dbMsg(uploadError.message, t))
      setUploading(false)
      return
    }

    const { data: publicUrlData } = supabase.storage.from('avatars').getPublicUrl(path)
    const url = `${publicUrlData.publicUrl}?t=${Date.now()}`

    const { error: updateError } = await supabase
      .from('profiles')
      .update({ avatar_url: url })
      .eq('id', userId)

    setUploading(false)

    if (updateError) {
      setError(t('profile.err_save') + dbMsg(updateError.message, t))
      return
    }

    setPreview(url)
    router.refresh()
  }

  return (
    <div className="rounded-md border p-6 space-y-4" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}>
      <div className="flex items-center gap-4">
        <div className="relative">
          <Avatar name={fullName} role={role} size={72} avatarUrl={preview} />
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full flex items-center justify-center text-white shadow"
            style={{ background: 'var(--color-primary)' }}
            aria-label={t('profile.photo_change')}
          >
            <Camera size={14} />
          </button>
        </div>
        <div>
          <p className="font-medium">{fullName}</p>
          <p className="text-sm text-gray-500">{uploading ? t('profile.photo_uploading') : t('profile.photo_hint')}</p>
        </div>
      </div>

      {error && (
        <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">{error}</p>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        className="hidden"
      />
    </div>
  )
}
