'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Upload } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'
import { dbMsg } from '@/lib/dbError'
import { docFileType, DOC_ACCEPT } from '@/lib/chatFiles'

export default function FileUpload({ thesisId, userId }: { thesisId: string; userId: string }) {
  const { t } = useI18n()
  const router = useRouter()
  const inputRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function onChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setError('')
    if (file.size > 20 * 1024 * 1024) {
      setError(t('th.35'))
      if (inputRef.current) inputRef.current.value = ''
      return
    }
    const kind = docFileType(file.name)
    if (!kind) {
      setError(t('th.file_type'))
      if (inputRef.current) inputRef.current.value = ''
      return
    }
    setBusy(true)
    const supabase = createClient()
    const ext = kind.ext
    const path = `${thesisId}/${crypto.randomUUID()}.${ext}`

    const { error: upErr } = await supabase.storage
      .from('theses')
      .upload(path, file, { contentType: kind.mime })
    if (upErr) {
      setError(t('th.36') + dbMsg(upErr.message, t))
      setBusy(false)
      return
    }

    const { error: dbErr } = await supabase.from('thesis_files').insert({
      thesis_id: thesisId,
      uploaded_by: userId,
      file_name: file.name,
      storage_path: path,
      size_bytes: file.size,
    })
    if (dbErr) {
      await supabase.storage.from('theses').remove([path])
      setError(t('th.37') + dbMsg(dbErr.message, t))
      setBusy(false)
      return
    }

    if (inputRef.current) inputRef.current.value = ''
    setBusy(false)
    router.refresh()
  }

  return (
    <div>
      <label
        className="flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed px-4 text-sm font-medium"
        style={{ borderColor: 'var(--color-border)', opacity: busy ? 0.6 : 1 }}
      >
        <Upload size={16} style={{ color: 'var(--color-primary)' }} />
        {busy ? t('th.38') : t('th.39')}
        <input ref={inputRef} type="file" accept={DOC_ACCEPT} className="hidden" onChange={onChange} disabled={busy} />
      </label>
      {error && (
        <p className="mt-2 text-sm" style={{ color: '#C41230' }}>
          {error}
        </p>
      )}
    </div>
  )
}
