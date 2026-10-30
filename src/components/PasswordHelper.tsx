'use client'

import { useEffect, useState } from 'react'
import { Check, Copy, Eye, EyeOff, RefreshCw, TriangleAlert } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'

const LOWER = 'abcdefghijkmnopqrstuvwxyz'
const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
const DIGITS = '23456789'
const SYMBOLS = '!@#$%^&*-_=+?'
const ALL = LOWER + UPPER + DIGITS + SYMBOLS

function rand(n: number) {
  // без смещения: отбрасываем значения из «хвоста»
  const max = Math.floor(0x100000000 / n) * n
  const buf = new Uint32Array(1)
  do crypto.getRandomValues(buf)
  while (buf[0] >= max)
  return buf[0] % n
}

export function generatePassword(length = 16) {
  const pick = (s: string) => s[rand(s.length)]
  const chars = [pick(LOWER), pick(UPPER), pick(DIGITS), pick(SYMBOLS)]
  while (chars.length < length) chars.push(pick(ALL))
  for (let i = chars.length - 1; i > 0; i--) {
    const j = rand(i + 1)
    ;[chars[i], chars[j]] = [chars[j], chars[i]]
  }
  return chars.join('')
}

function score(p: string) {
  if (!p) return 0
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(p)).length
  if (p.length < 8 || classes < 2) return 1
  if (p.length >= 12 && classes >= 3) return 3
  return 2
}

const TEXT = {
  ru: {
    weak: 'Слабый пароль',
    mid: 'Средний пароль',
    strong: 'Надёжный пароль',
    gen: 'Сгенерировать надёжный пароль',
    again: 'Другой',
    copy: 'Копировать',
    copied: 'Скопировано',
    show: 'Показать',
    hide: 'Скрыть',
    warn: 'Сохраните этот пароль в менеджере паролей или в надёжном месте. Простой пароль могут подобрать, а этот восстановить можно только через письмо на почту.',
    saved: 'Я сохранил(а) пароль',
  },
  kk: {
    weak: 'Әлсіз құпиясөз',
    mid: 'Орташа құпиясөз',
    strong: 'Сенімді құпиясөз',
    gen: 'Сенімді құпиясөз жасау',
    again: 'Басқасы',
    copy: 'Көшіру',
    copied: 'Көшірілді',
    show: 'Көрсету',
    hide: 'Жасыру',
    warn: 'Бұл құпиясөзді құпиясөз менеджерінде немесе сенімді жерде сақтаңыз. Оңай құпиясөзді бұзып алуы мүмкін, ал бұны тек поштаға келетін хат арқылы қалпына келтіруге болады.',
    saved: 'Құпиясөзді сақтадым',
  },
  en: {
    weak: 'Weak password',
    mid: 'Fair password',
    strong: 'Strong password',
    gen: 'Generate a strong password',
    again: 'Another',
    copy: 'Copy',
    copied: 'Copied',
    show: 'Show',
    hide: 'Hide',
    warn: 'Save this password in a password manager or somewhere safe. Simple passwords can be guessed, and this one can only be recovered by an email reset.',
    saved: 'I have saved the password',
  },
} as const

export default function PasswordHelper({
  password,
  onGenerate,
  onSavedChange,
}: {
  password: string
  onGenerate: (pw: string) => void
  onSavedChange?: (saved: boolean) => void
}) {
  const { lang } = useI18n()
  const x = TEXT[lang] ?? TEXT.ru
  const [generated, setGenerated] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [shown, setShown] = useState(true)
  const [copied, setCopied] = useState(false)

  // блок виден, пока в поле стоит именно сгенерированный пароль (ручная правка его скрывает)
  const active = generated !== null && password === generated

  useEffect(() => {
    onSavedChange?.(!active || saved)
  }, [active, saved, onSavedChange])

  function generate() {
    const pw = generatePassword(16)
    setGenerated(pw)
    setSaved(false)
    setCopied(false)
    onGenerate(pw)
  }

  async function copy() {
    if (!generated) return
    try {
      await navigator.clipboard.writeText(generated)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      /* буфер недоступен: пароль виден на экране, можно выделить вручную */
    }
  }

  const s = score(password)
  const colors = ['#E5E3DE', '#C62828', '#EF9A00', '#2E7D32']
  const label = [null, x.weak, x.mid, x.strong][s]

  return (
    <div className="space-y-2.5">
      {password && (
        <div>
          <div className="flex gap-1">
            {[1, 2, 3].map((i) => (
              <span key={i} className="h-1 flex-1 rounded-full" style={{ background: s >= i ? colors[s] : colors[0] }} />
            ))}
          </div>
          {label && <p className="text-xs mt-1" style={{ color: colors[s] }}>{label}</p>}
        </div>
      )}

      <button
        type="button"
        onClick={generate}
        className="inline-flex items-center gap-1.5 text-sm font-medium"
        style={{ color: 'var(--color-primary)' }}
      >
        <RefreshCw size={14} /> {active ? x.again : x.gen}
      </button>

      {active && generated && (
        <div className="rounded-md border p-3 space-y-2.5" style={{ borderColor: 'var(--color-border)', background: 'var(--color-bg)' }}>
          <div className="flex items-center gap-2">
            <code className="flex-1 min-w-0 break-all text-sm font-mono select-all">
              {shown ? generated : '•'.repeat(generated.length)}
            </code>
            <button type="button" onClick={() => setShown((v) => !v)} aria-label={shown ? x.hide : x.show} className="shrink-0 p-1.5 text-gray-500">
              {shown ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
            <button type="button" onClick={copy} aria-label={x.copy} className="shrink-0 inline-flex items-center gap-1 text-xs font-medium px-2 py-1.5 rounded-md border" style={{ borderColor: 'var(--color-border)' }}>
              {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? x.copied : x.copy}
            </button>
          </div>
          <p className="flex gap-2 text-xs" style={{ color: '#8A5A00' }}>
            <TriangleAlert size={14} className="shrink-0 mt-0.5" /> <span>{x.warn}</span>
          </p>
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={saved}
              onChange={(e) => setSaved(e.target.checked)}
            />
            {x.saved}
          </label>
        </div>
      )}
    </div>
  )
}
