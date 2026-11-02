// Декоративная книжная полка для шапки: книги поднимаются по очереди, одна иногда «выдвигается».
const BOOKS: { h: number; w: number; c: string }[] = [
  { h: 74, w: 16, c: '#b91c1c' }, { h: 88, w: 20, c: '#1e3a8a' }, { h: 66, w: 14, c: '#b45309' },
  { h: 92, w: 22, c: '#15803d' }, { h: 80, w: 18, c: '#7e22ce' }, { h: 70, w: 15, c: '#0f766e' },
  { h: 86, w: 19, c: '#be185d' }, { h: 62, w: 13, c: '#475569' }, { h: 78, w: 17, c: '#C41230' },
]

export default function Shelf() {
  return (
    <div className="lib-shelf" aria-hidden="true">
      <div className="flex items-end gap-[3px] px-3">
        {BOOKS.map((b, i) => (
          <span key={i} className={`lib-shelf-book${i === 4 ? ' lib-shelf-pull' : ''}`}
            style={{ height: b.h, width: b.w, background: `linear-gradient(90deg, ${b.c}, color-mix(in srgb, ${b.c} 70%, #fff))`, animationDelay: `${0.15 + i * 0.07}s` }}>
            <i />
          </span>
        ))}
        {/* наклонённая книга в конце ряда */}
        <span className="lib-shelf-book lib-shelf-lean" style={{ height: 82, width: 18, background: 'linear-gradient(90deg,#1d4ed8,#60a5fa)', animationDelay: '0.85s' }}><i /></span>
      </div>
      <div className="lib-shelf-board" />
    </div>
  )
}
