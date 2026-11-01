// только для сервера (импортируется из route handlers)

// Обёртка над Google Gemini API. Ключ берётся только из переменных окружения сервера.
export type ChatMsg = { role: 'user' | 'assistant'; content: string }

const BASE = 'https://generativelanguage.googleapis.com/v1beta/models'

export function aiConfigured() {
  return !!process.env.GEMINI_API_KEY
}

function model() {
  return process.env.GEMINI_MODEL || 'gemini-2.5-flash'
}

function body(system: string, messages: ChatMsg[], extra: Record<string, unknown> = {}) {
  return JSON.stringify({
    systemInstruction: { parts: [{ text: system }] },
    contents: messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
    generationConfig: { temperature: 0.6, maxOutputTokens: 4096, ...extra },
  })
}

function headers() {
  return { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY! }
}

/** Потоковый ответ: возвращает ReadableStream с обычным текстом. */
export async function aiStream(system: string, messages: ChatMsg[]): Promise<ReadableStream<Uint8Array>> {
  const res = await fetch(`${BASE}/${model()}:streamGenerateContent?alt=sse`, {
    method: 'POST',
    headers: headers(),
    body: body(system, messages),
  })
  if (!res.ok || !res.body) {
    const txt = await res.text().catch(() => '')
    throw new Error(`Gemini ${res.status}: ${txt.slice(0, 300)}`)
  }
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
  const res = await fetch(`${BASE}/${model()}:generateContent`, {
    method: 'POST',
    headers: headers(),
    body: body(system, [{ role: 'user', content: prompt }], { responseMimeType: 'application/json', temperature: 0.3 }),
  })
  if (!res.ok) {
    const txt = await res.text().catch(() => '')
    throw new Error(`Gemini ${res.status}: ${txt.slice(0, 300)}`)
  }
  const j = await res.json()
  const text = (j?.candidates?.[0]?.content?.parts ?? [])
    .filter((p: { text?: string; thought?: boolean }) => !p.thought)
    .map((p: { text?: string }) => p.text ?? '')
    .join('')
  return JSON.parse(text.replace(/^```(json)?|```$/g, '').trim()) as T
}

export const LANG_NAME: Record<string, string> = { ru: 'русском', kk: 'казахском', en: 'английском' }
