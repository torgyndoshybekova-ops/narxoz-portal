'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Upload } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'
import { dbMsg } from '@/lib/dbError'
import { docFileType, DOC_ACCEPT } from '@/lib/chatFiles'

export default function HomeworkFileUpload({
  homeworkId,
  studentId,
  submissionId,
}: {
  homeworkId: string
  studentId: string
  submissionId: string
}) {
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
    const path = `${homeworkId}/${studentId}/${crypto.randomUUID()}.${ext}`
    // прежний файл (если сдают заново) удалим после успешной замены — иначе он копится в хранилище
    const { data: prev } = await supabase.from('homework_submissions').select('storage_path').eq('id', submissionId).maybeSingle()

    const { error: upErr } = await supabase.storage
      .from('homework')
      .upload(path, file, { contentType: kind.mime })
    if (upErr) {
      setError(t('th.36') + dbMsg(upErr.message, t))
      setBusy(false)
      return
    }

    const { error: dbErr } = await supabase
      .from('homework_submissions')
      .update({ storage_path: path, file_name: file.name })
      .eq('id', submissionId)
    if (dbErr) {
      await supabase.storage.from('homework').remove([path])
      setError(t('th.37') + dbMsg(dbErr.message, t))
      setBusy(false)
      return
    }

    if (prev?.storage_path && prev.storage_path !== path) await supabase.storage.from('homework').remove([prev.storage_path])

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
        {busy ? t('th.38') : t('th.69')}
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
