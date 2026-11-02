'use client'

import { useEffect, useRef, useState } from 'react'
import qrcode from 'qrcode-generator'
import { ImageDown, X, Download, CalendarPlus } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'
import { KIND, kindOf } from '@/lib/eventKinds'
import { downloadIcs } from '@/lib/ics'

type PosterEvent = { id: string; title: string; starts_at: string; location: string | null; description: string | null; kind: string; capacity: number | null; points: number; emoji: string }
type Results = { came: number; going: number; rating: number | null; ratings: number }
type Format = 'post' | 'story'

const SIZE: Record<Format, [number, number]> = { post: [1080, 1350], story: [1080, 1920] }
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'

// перенос текста по словам в пределах ширины, не больше maxLines строк
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number, maxLines: number) {
  const words = text.split(/\s+/)
  const lines: string[] = []
  let cur = ''
  for (const w of words) {
    const next = cur ? cur + ' ' + w : w
    if (ctx.measureText(next).width <= width) cur = next
    else { if (cur) lines.push(cur); cur = w }
    if (lines.length === maxLines) break
  }
  if (lines.length < maxLines && cur) lines.push(cur)
  if (lines.length === maxLines && words.join(' ') !== lines.join(' ')) {
    let last = lines[maxLines - 1]
    while (ctx.measureText(last + '…').width > width && last.length) last = last.slice(0, -1)
    lines[maxLines - 1] = last + '…'
  }
  return lines
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath()
}

function drawPoster(canvas: HTMLCanvasElement, e: PosterEvent, fmt: Format, url: string, labels: Record<string, string>, results?: Results) {
  const [W, H] = SIZE[fmt]
  canvas.width = W; canvas.height = H
  const ctx = canvas.getContext('2d')!
  const k = KIND[kindOf(e.kind)]
  const story = fmt === 'story'

  // фон: цвет типа мероприятия + мягкие круги
  const bg = ctx.createLinearGradient(0, 0, W, H)
  bg.addColorStop(0, k.dark); bg.addColorStop(1, k.color)
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H)
  ctx.globalAlpha = 0.14; ctx.fillStyle = '#fff'
  ctx.beginPath(); ctx.arc(W * 0.92, H * 0.08, 360, 0, Math.PI * 2); ctx.fill()
  ctx.beginPath(); ctx.arc(W * 0.05, H * 0.72, 260, 0, Math.PI * 2); ctx.fill()
  ctx.globalAlpha = 0.1
  ctx.font = `${story ? 560 : 460}px ${FONT}`; ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic'
  ctx.fillText(e.emoji || k.emoji, W + 40, story ? 1180 : 900)
  ctx.globalAlpha = 1

  const pad = 84
  let y = story ? 170 : 120
  // шапка: колледж и тип
  ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(255,255,255,.85)'
  ctx.font = `800 34px ${FONT}`
  ctx.fillText('NARXOZ COLLEGE', pad, y)
  const tag = `${k.emoji}  ${labels.kind}`
  ctx.font = `700 32px ${FONT}`
  const tw = ctx.measureText(tag).width + 48
  ctx.fillStyle = 'rgba(255,255,255,.18)'; roundRect(ctx, W - pad - tw, y - 42, tw, 60, 30); ctx.fill()
  ctx.fillStyle = '#fff'; ctx.fillText(tag, W - pad - tw + 24, y)

  // эмодзи и название
  y += story ? 230 : 180
  ctx.font = `${story ? 150 : 130}px ${FONT}`
  ctx.fillText(e.emoji || k.emoji, pad, y)
  y += story ? 150 : 120
  ctx.font = `800 ${story ? 96 : 84}px ${FONT}`
  for (const line of wrap(ctx, e.title, W - pad * 2, story ? 5 : 4)) { ctx.fillText(line, pad, y); y += story ? 108 : 96 }

  // дата, место / итоги
  y += 24
  if (results) {
    ctx.font = `700 40px ${FONT}`; ctx.fillStyle = 'rgba(255,255,255,.85)'
    ctx.fillText(labels.resultsTitle, pad, y); y += 40
    const stats: [string, string][] = [[String(results.came || results.going), labels.came], [results.rating ? `${results.rating.toFixed(1)}★` : '—', labels.rating]]
    let x = pad
    for (const [num, cap] of stats) {
      y += 0
      ctx.fillStyle = '#fff'; ctx.font = `900 ${story ? 150 : 130}px ${FONT}`
      ctx.fillText(num, x, y + (story ? 150 : 130))
      ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.font = `600 34px ${FONT}`
      ctx.fillText(cap, x, y + (story ? 200 : 178))
      x += (W - pad * 2) / 2
    }
    y += story ? 260 : 230
  } else {
    ctx.fillStyle = '#fff'; ctx.font = `700 46px ${FONT}`
    ctx.fillText(`🗓  ${labels.date}`, pad, y); y += 70
    if (e.location) { ctx.font = `600 42px ${FONT}`; for (const line of wrap(ctx, `📍  ${e.location}`, W - pad * 2, 2)) { ctx.fillText(line, pad, y); y += 60 } }
    const extras = [e.capacity ? labels.seats : '', e.points > 0 ? labels.points : ''].filter(Boolean)
    if (extras.length) { ctx.font = `600 38px ${FONT}`; ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.fillText(extras.join('   ·   '), pad, y); y += 60 }
  }

  // низ: белая карточка с QR
  const cardH = story ? 420 : 340
  const cy = H - cardH - (story ? 150 : 84)
  ctx.fillStyle = '#fff'; roundRect(ctx, pad, cy, W - pad * 2, cardH, 40); ctx.fill()
  const qr = qrcode(0, 'M'); qr.addData(url); qr.make()
  const n = qr.getModuleCount()
  const qs = cardH - 80
  const cell = Math.floor(qs / n)
  const qx = pad + 40, qy = cy + (cardH - cell * n) / 2
  ctx.fillStyle = '#111'
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) ctx.fillRect(qx + c * cell, qy + r * cell, cell, cell)
  const tx = qx + cell * n + 48
  const tW = W - pad - 40 - tx
  ctx.fillStyle = k.dark; ctx.font = `800 ${story ? 52 : 46}px ${FONT}`
  let ty = cy + (story ? 130 : 110)
  for (const line of wrap(ctx, results ? labels.ctaResults : labels.cta, tW, 3)) { ctx.fillText(line, tx, ty); ty += story ? 64 : 56 }
  ctx.fillStyle = '#6b7280'; ctx.font = `600 30px ${FONT}`
  ctx.fillText(new URL(url).host, tx, ty + 20)
}

export default function EventPoster({ event, results, dateLabel }: { event: PosterEvent; results?: Results; dateLabel: string }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const [fmt, setFmt] = useState<Format>('post')
  const [src, setSrc] = useState('')
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  const url = typeof window === 'undefined' ? '' : `${window.location.origin}/events#event-${event.id}`

  useEffect(() => {
    if (!open) return
    const c = canvasRef.current ?? document.createElement('canvas')
    canvasRef.current = c
    const id = requestAnimationFrame(() => {
      drawPoster(c, event, fmt, url, {
        kind: t(KIND[kindOf(event.kind)].label),
        date: dateLabel,
        seats: t('ev2.p_seats', { n: event.capacity ?? 0 }),
        points: t('ev2.p_points', { n: event.points }),
        cta: t('ev2.p_cta'),
        ctaResults: t('ev2.p_cta_results'),
        resultsTitle: t('ev2.p_results'),
        came: t('ev2.p_came'),
        rating: t('ev2.p_rating'),
      }, results)
      setSrc(c.toDataURL('image/png'))
    })
    return () => cancelAnimationFrame(id)
  }, [open, fmt, event, results, url, dateLabel, t])

  function download() {
    const a = document.createElement('a')
    a.href = src
    a.download = `${results ? 'itogi' : 'afisha'}-${fmt}-${event.title.replace(/[^\p{L}\p{N}]+/gu, '_').slice(0, 30)}.png`
    a.click()
  }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="ev-tool">
        <ImageDown size={15} /> {results ? t('ev2.results_card') : t('ev2.poster')}
      </button>
      {!results && (
        <button type="button" onClick={() => downloadIcs(event, url)} className="ev-tool">
          <CalendarPlus size={15} /> {t('ev2.to_calendar')}
        </button>
      )}
      {open && (
        <div className="app-modal fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" onClick={() => setOpen(false)}>
          <div className="flex max-h-[94dvh] w-full max-w-sm flex-col gap-3 overflow-y-auto rounded-2xl p-4" style={{ background: 'var(--color-surface)' }} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <p className="font-semibold">{results ? t('ev2.results_card') : t('ev2.poster')}</p>
              <button onClick={() => setOpen(false)} className="p-1 text-gray-400" aria-label="×"><X size={20} /></button>
            </div>
            <div className="flex rounded-full border p-1 text-sm" style={{ borderColor: 'var(--color-border)' }}>
              {(['post', 'story'] as const).map((f) => (
                <button key={f} onClick={() => setFmt(f)} className="flex-1 rounded-full py-1.5 font-medium"
                  style={fmt === f ? { background: 'var(--color-primary)', color: '#fff' } : undefined}>
                  {f === 'post' ? t('ev2.f_post') : t('ev2.f_story')}
                </button>
              ))}
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {src ? <img src={src} alt={event.title} className="ev-poster-preview mx-auto w-full rounded-xl shadow-lg" style={{ maxHeight: '60dvh', objectFit: 'contain' }} /> : <div className="h-80 animate-pulse rounded-xl bg-black/10" />}
            <button onClick={download} disabled={!src} className="flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-semibold text-white disabled:opacity-50" style={{ background: 'var(--color-primary)' }}>
              <Download size={16} /> {t('ev2.download_png')}
            </button>
            <p className="text-center text-xs text-gray-500">{t('ev2.poster_hint')}</p>
          </div>
        </div>
      )}
    </>
  )
}
