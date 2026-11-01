// Лёгкая разметка ответов ИИ: **жирный**, `код`, ```блоки```, списки, заголовки.
export default function Rich({ text }: { text: string }) {
  const inline = (s: string, k: number | string): React.ReactNode[] =>
    s.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*)/g).map((part, i) => {
      const key = `${k}-${i}`
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={key}>{inline(part.slice(2, -2), key)}</strong>
      if (part.startsWith('`') && part.endsWith('`') && part.length > 2)
        return <code key={key} className="rounded px-1 text-[0.9em]" style={{ background: 'color-mix(in srgb, var(--color-primary) 12%, transparent)' }}>{part.slice(1, -1)}</code>
      if (part.startsWith('*') && part.endsWith('*') && part.length > 2) return <em key={key}>{part.slice(1, -1)}</em>
      return part
    })
  const blocks = text.split(/```[a-zA-Z]*\n?/)
  return (
    <div className="space-y-1.5">
      {blocks.map((block, bi) =>
        bi % 2 === 1 ? (
          <pre key={bi} className="overflow-x-auto rounded-lg p-2.5 text-[12px] leading-snug" style={{ background: 'color-mix(in srgb, var(--color-ink, #000) 8%, transparent)' }}><code>{block.replace(/\n$/, '')}</code></pre>
        ) : (
          block.split('\n').map((line, i) => {
            const k = `${bi}-${i}`
            const t = line.trimEnd()
            if (!t.trim()) return <div key={k} className="h-1" />
            const li = t.match(/^\s*([-*•]|\d+[.)])\s+(.*)$/)
            if (li)
              return (
                <div key={k} className="flex gap-2 pl-1">
                  <span className="shrink-0 opacity-60">{/\d/.test(li[1]) ? li[1] : '•'}</span>
                  <span>{inline(li[2], k)}</span>
                </div>
              )
            const h = t.match(/^#{1,4}\s+(.*)$/)
            if (h) return <p key={k} className="font-semibold">{inline(h[1], k)}</p>
            return <p key={k}>{inline(t, k)}</p>
          })
        ),
      )}
    </div>
  )
}
