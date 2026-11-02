// только для сервера (импортируется из route handlers)

// Обёртка над Google Gemini API. Ключ берётся только из переменных окружения сервера.
export type ChatMsg = { role: 'user' | 'assistant'; content: string }

const BASE = 'https://generativelanguage.googleapis.com/v1beta/models'

let reach: { ok: boolean; at: number } | null = null
/** Доступен ли Google Gemini с сервера (результат запоминается на 30 секунд). */
export async function aiReachable(): Promise<boolean> {
  if (reach && Date.now() - reach.at < 30000) return reach.ok
  let ok = false
  try {
    const ctrl = new AbortController()
    const tm = setTimeout(() => ctrl.abort(), 3000)
    // любой HTTP-ответ (даже 400/403) значит, что интернет и Google доступны
    await fetch('https://generativelanguage.googleapis.com/', { method: 'HEAD', signal: ctrl.signal, cache: 'no-store' })
    clearTimeout(tm)
    ok = true
  } catch {
    ok = false
  }
  reach = { ok, at: Date.now() }
  return ok
}

export function aiConfigured() {
  return !!process.env.GEMINI_API_KEY
}

// Модели по очереди: сначала быстрая lite, если Google снял модель (404) или она зависла — следующая.
function models() {
  return [...new Set([process.env.GEMINI_MODEL, 'gemini-flash-lite-latest', 'gemini-flash-latest', 'gemini-3.8-flash'].filter(Boolean) as string[])]
}

// Варианты отключения «размышлений»: у Gemini 3 это thinkingLevel, у 2.5 — thinkingBudget.
// Без них модель может думать больше минуты, а учителю нужен быстрый ответ.
type Think = Record<string, unknown> | null
const THINK: Think[] = [{ thinkingLevel: 'minimal' }, { thinkingBudget: 0 }, { thinkingLevel: 'low' }, null]
const working = new Map<string, number>() // какая модель с каким вариантом уже сработала

// Длина ответа под задачу: чат и отчёт короткие, шаг урока чуть длиннее. Без запаса на «роман».
export const MAX_OUT = { chat: 1200, review: 600, lesson: 1600, report: 1500 } as const

function body(system: string, messages: ChatMsg[], extra: Record<string, unknown>, think: Think) {
  return JSON.stringify({
    systemInstruction: { parts: [{ text: system }] },
    contents: messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
    generationConfig: { temperature: 0.6, maxOutputTokens: 1500, ...(think ? { thinkingConfig: think } : {}), ...extra },
  })
}

// Не больше нескольких одновременных обращений к Gemini с одного сервера и не больше 4 попыток на запрос:
// поток запросов от одного скрипта не съест квоту всего колледжа.
const MAX_CONCURRENT = 6
const MAX_ATTEMPTS = 4
let active = 0

/** Убирает ключ из текста ошибки перед записью в лог. */
export function redact(s: string) {
  const key = process.env.GEMINI_API_KEY
  let out = key && key.length > 8 ? s.split(key).join('***') : s
  out = out.replace(/AIza[0-9A-Za-z_-]{20,}/g, '***').replace(/ya29\.[0-9A-Za-z._-]+/g, '***').replace(/([?&]key=)[^&\s]+/gi, '$1***')
  return out
}

/** Запись ошибки ИИ в лог сервера без ключей и без тела запроса. */
export function logAiError(tag: string, e: unknown) {
  const st = e instanceof AiError ? e.status : ''
  console.error(tag, st, redact(String((e as Error)?.message ?? e)).slice(0, 300))
}

/** Запрос с перебором моделей и способов отключить «размышления». */
async function request(method: string, system: string, messages: ChatMsg[], extra: Record<string, unknown> = {}): Promise<Response> {
  if (active >= MAX_CONCURRENT) throw new AiError(429, 'busy: too many concurrent AI calls')
  active++
  try {
    return await requestInner(method, system, messages, extra)
  } finally {
    active--
  }
}

async function requestInner(method: string, system: string, messages: ChatMsg[], extra: Record<string, unknown>): Promise<Response> {
  let last = ''
  let attempts = 0
  for (const m of models()) {
    const start = working.get(m) ?? 0
    for (let i = start; i < THINK.length; i++) {
      if (++attempts > MAX_ATTEMPTS) throw new AiError(504, last || 'Gemini timeout (attempts)')
      const t0 = Date.now()
      let res: Response
      const ctrl = new AbortController()
      // ждём начала ответа не дольше 25 секунд, иначе пробуем следующий вариант
      const timer = setTimeout(() => ctrl.abort(new Error('timeout')), 25000)
      try {
        res = await fetch(`${BASE}/${m}:${method}`, {
          method: 'POST',
          headers: headers(),
          body: body(system, messages, extra, THINK[i]),
          signal: ctrl.signal,
        })
        clearTimeout(timer) // заголовки пришли — дальше поток читается без ограничения
      } catch (e) {
        clearTimeout(timer)
        // таймаут — модель долго думает; иначе сервер вообще не достучался до Google (нет интернета)
        last = (e as Error)?.message === 'timeout' || ctrl.signal.aborted ? `Gemini timeout (${m})` : `Gemini offline (${m}): ${(e as Error)?.message}`
        if (!/timeout/.test(last)) throw new AiError(503, last)
        if (process.env.NODE_ENV === 'development') console.log(`[ai] ${m} think=${JSON.stringify(THINK[i])} → нет ответа за ${Date.now() - t0} мс`)
        break
      }
      const dev = process.env.NODE_ENV === 'development'
      if (res.ok) {
        if (dev) console.log(`[ai] ${m} think=${JSON.stringify(THINK[i])} → 200 за ${Date.now() - t0} мс`)
        working.set(m, i)
        return res
      }
      const txt = await res.text().catch(() => '')
      if (dev) console.log(`[ai] ${m} think=${JSON.stringify(THINK[i])} → ${res.status}: ${txt.replace(/\s+/g, ' ').slice(0, 200)}`)
      last = `Gemini ${res.status} (${m}): ${redact(txt).slice(0, 400)}`
      if (res.status === 400 && /think/i.test(txt)) continue
      if (res.status === 404) break
      throw new AiError(res.status, last)
    }
  }
  throw new AiError(/timeout/.test(last) ? 504 : 404, last)
}

export class AiError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

/** Понятная причина для экрана (без ключа и лишних деталей). */
export function aiReason(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e)
  const st = e instanceof AiError ? e.status : 0
  if (st === 400 && /API key|API_KEY/i.test(msg)) return 'bad_key'
  if (st === 403) return /location|region|country/i.test(msg) ? 'region' : 'bad_key'
  if (st === 429) return /busy/.test(msg) ? 'busy' : 'quota'
  if (st === 503 || /offline|fetch failed|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ENETUNREACH/i.test(msg)) return 'offline'
  if (st === 504) return 'timeout'
  if (st === 404) return 'model'
  if (/JSON|Unexpected|bad json/i.test(msg)) return 'format'
  return 'other'
}

function headers() {
  return { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY! }
}

/** Потоковый ответ: возвращает ReadableStream с обычным текстом. */
export async function aiStream(system: string, messages: ChatMsg[], maxOut: number = MAX_OUT.chat): Promise<ReadableStream<Uint8Array>> {
  const res = await request('streamGenerateContent?alt=sse', system, messages, { maxOutputTokens: maxOut })
  if (!res.body) throw new AiError(502, 'empty body')
  const reader = res.body.getReader()
  const dec = new TextDecoder()
  const enc = new TextEncoder()
  let buf = ''
  return new ReadableStream({
    async pull(ctrl) {
      const { done, value } = await reader.read()
      if (done) {
        ctrl.close()
        return
      }
      buf += dec.decode(value, { stream: true })
      const lines = buf.split('\n')
      buf = lines.pop() ?? ''
      for (const line of lines) {
        if (!line.startsWith('data:')) continue
        try {
          const j = JSON.parse(line.slice(5).trim())
          const parts = j?.candidates?.[0]?.content?.parts ?? []
          for (const p of parts) if (typeof p.text === 'string' && !p.thought) ctrl.enqueue(enc.encode(p.text))
        } catch {
          /* неполная строка — пропускаем */
        }
      }
    },
    cancel() {
      void reader.cancel()
    },
  })
}

/** Один ответ в формате JSON. */
export async function aiJSON<T>(system: string, prompt: string, maxOut = 1500): Promise<T> {
  const res = await request('generateContent', system, [{ role: 'user', content: prompt }], { responseMimeType: 'application/json', temperature: 0.4, maxOutputTokens: maxOut })
  const j = await res.json()
  const text = (j?.candidates?.[0]?.content?.parts ?? [])
    .filter((p: { text?: string; thought?: boolean }) => !p.thought)
    .map((p: { text?: string }) => p.text ?? '')
    .join('')
  const clean = text.replace(/^\s*```(json)?/i, '').replace(/```\s*$/, '').trim()
  try {
    return JSON.parse(clean) as T
  } catch {
    // на всякий случай вырезаем первый JSON-объект из текста
    const a = clean.indexOf('{'), b = clean.lastIndexOf('}')
    if (a >= 0 && b > a) return JSON.parse(clean.slice(a, b + 1)) as T
    throw new Error('bad json: ' + clean.slice(0, 200))
  }
}

/** Один ответ обычным текстом (markdown). */
export async function aiText(system: string, prompt: string, maxOut = 1500): Promise<string> {
  const res = await request('generateContent', system, [{ role: 'user', content: prompt }], { temperature: 0.4, maxOutputTokens: maxOut })
  const j = await res.json()
  const text = (j?.candidates?.[0]?.content?.parts ?? [])
    .filter((p: { text?: string; thought?: boolean }) => !p.thought)
    .map((p: { text?: string }) => p.text ?? '')
    .join('')
    .trim()
  if (!text) throw new Error('empty answer')
  return text
}

export const LANG_NAME: Record<string, string> = { ru: 'русском', kk: 'казахском', en: 'английском' }
