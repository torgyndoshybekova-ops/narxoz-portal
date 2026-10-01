export default function TypingIndicator() {
  return (
    <div className="flex items-end gap-2.5 mt-1">
      <div
        className="typing-bubble px-3.5 py-3 inline-flex items-center"
        style={{
          background: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
          borderRadius: '14px 14px 14px 4px',
        }}
      >
        <span className="flex items-center gap-1.5">
          <span
            className="typing-dot h-2 w-2 rounded-full"
            style={{ background: 'var(--color-primary)', animationDelay: '0ms' }}
          />
          <span
            className="typing-dot h-2 w-2 rounded-full"
            style={{ background: 'var(--color-primary)', animationDelay: '150ms' }}
          />
          <span
            className="typing-dot h-2 w-2 rounded-full"
            style={{ background: 'var(--color-primary)', animationDelay: '300ms' }}
          />
        </span>
      </div>
    </div>
  )
}
