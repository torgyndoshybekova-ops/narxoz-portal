'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Upload } from 'lucide-react'

export default function HomeworkFileUpload({
  homeworkId,
  studentId,
  submissionId,
}: {
  homeworkId: string
  studentId: string
  submissionId: string
}) {
  const router = useRouter()
  const inputRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function onChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setError('')
    if (file.size > 20 * 1024 * 1024) {
      setError('Файл больше 20 МБ')
      if (inputRef.current) inputRef.current.value = ''
      return
    }
    setBusy(true)
    const supabase = createClient()
    const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10) || 'bin'
    const path = `${homeworkId}/${studentId}/${crypto.randomUUID()}.${ext}`

    const { error: upErr } = await supabase.storage
      .from('homework')
      .upload(path, file, { contentType: file.type || undefined })
    if (upErr) {
      setError('Не удалось загрузить: ' + upErr.message)
      setBusy(false)
      return
    }

    const { error: dbErr } = await supabase
      .from('homework_submissions')
      .update({ storage_path: path, file_name: file.name })
      .eq('id', submissionId)
    if (dbErr) {
      await supabase.storage.from('homework').remove([path])
      setError('Не удалось сохранить запись: ' + dbErr.message)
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
        {busy ? 'Загрузка…' : 'Прикрепить файл (до 20 МБ)'}
        <input ref={inputRef} type="file" className="hidden" onChange={onChange} disabled={busy} />
      </label>
      {error && (
        <p className="mt-2 text-sm" style={{ color: '#C41230' }}>
          {error}
        </p>
      )}
    </div>
  )
}
