'use client'

// Кнопка отправки формы с подтверждением: для действий, которые затрагивают сразу многое
export default function ConfirmSubmit({ message, className, style, children }: { message: string; className?: string; style?: React.CSSProperties; children: React.ReactNode }) {
  return (
    <button
      type="submit"
      className={className}
      style={style}
      onClick={(e) => {
        if (!window.confirm(message)) e.preventDefault()
      }}
    >
      {children}
    </button>
  )
}
