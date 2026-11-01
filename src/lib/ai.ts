// только для сервера (импортируется из route handlers)

// Обёртка над Google Gemini API. Ключ берётся только из переменных окружения сервера.
export type ChatMsg = { role: 'user' | 'assistant'; content: string }

const BASE = 'https://generativelanguage.googleapis.com/v1beta/models'

export function aiConfigured() {
  return !!process.env.GEMINI_API_KEY
}

// Модели по очереди: если Google снял одну с поддержки (404), берём следующую.
function models() {
  return [...new Set([process.env.GEMINI_MODEL, 'gemini-2.5-flash', 'gemini-flash-latest', 'gemini-2.0-flash'].filter(Boolean) as string[])]
}

function body(system: string, messages: ChatMsg[], extra: Record<string, unknown>, noThinking: boolean) {
  return JSON.stringify({
    systemInstruction: { parts: [{ text: system }] },
    contents: messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
    // «размышления» модели тратят лимит токенов и обрезают JSON — для учителя они не нужны
    generationConfig: { temperature: 0.6, maxOutputTokens: 8192, ...(noThinking ? { thinkingConfig: { thinkingBudget: 0 } } : {}), ...extra },
  })
}

/** Запрос с перебором моделей и повтором без thinkingConfig, если модель его не принимает. */
async function request(method: string, system: string, messages: ChatMsg[], extra: Record<string, unknown> = {}): Promise<Response> {
  let last = ''
  for (const m of models()) {
    for (const noThinking of [true, false]) {
      const res = await fetch(`${BASE}/${m}:${method}`, { method: 'POST', headers: headers(), body: body(system, messages, extra, noThinking) })
      if (res.ok) return res
      const txt = await res.text().catch(() => '')
      last = `Gemini ${res.status} (${m}): ${txt.slice(0, 400)}`
      if (res.status === 400 && /thinking/i.test(txt) && noThinking) continue
      if (res.status === 404) break
      throw new AiError(res.status, last)
    }
  }
  throw new AiError(404, last)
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
  if (st === 429) return 'quota'
  if (st === 404) return 'model'
  if (/JSON|Unexpected|bad json/i.test(msg)) return 'format'
  return 'other'
}

function headers() {
  return { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY! }
}

/** Потоковый ответ: возвращает ReadableStream с обычным текстом. */
export async function aiStream(system: string, messages: ChatMsg[]): Promise<ReadableStream<Uint8Array>> {
  const res = await request('streamGenerateContent?alt=sse', system, messages)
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
export async function aiJSON<T>(system: string, prompt: string): Promise<T> {
  const res = await request('generateContent', system, [{ role: 'user', content: prompt }], { responseMimeType: 'application/json', temperature: 0.4 })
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

export const LANG_NAME: Record<string, string> = { ru: 'русском', kk: 'казахском', en: 'английском' }
