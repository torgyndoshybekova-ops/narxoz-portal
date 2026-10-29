'use client'

import { useState } from 'react'
import { Copy, Check } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'

export default function CopyCodeButton({ code }: { code: string }) {
  const { t } = useI18n()
  const [copied, setCopied] = useState(false)

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // тихо игнорируем — на некоторых мобильных браузерах clipboard недоступен без HTTPS
    }
  }

  return (
    <button
      onClick={handleCopy}
      className="inline-flex items-center gap-1.5 text-sm font-medium px-3 py-1.5 rounded-md border transition-colors"
      style={{ borderColor: 'var(--color-border)', color: copied ? '#16803D' : 'var(--color-primary)' }}
    >
      {copied ? <Check size={14} /> : <Copy size={14} />}
      {copied ? t('copy.copied') : t('copy.copy')}
    </button>
  )
}
