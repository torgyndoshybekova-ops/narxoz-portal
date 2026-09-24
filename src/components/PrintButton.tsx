'use client'

import { Printer } from 'lucide-react'

export default function PrintButton() {
  return (
    <button
      onClick={() => window.print()}
      className="no-print flex items-center gap-2 text-sm font-medium rounded-md border px-3 py-2 transition-colors hover:bg-black/[0.03]"
      style={{ borderColor: 'var(--color-border)' }}
    >
      <Printer size={16} />
      Распечатать
    </button>
  )
}
