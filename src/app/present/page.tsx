import type { Metadata } from 'next'
import Present from './Present'

// Презентация для защиты курсовой — прямо в портале. Открывается без входа: личных данных здесь нет,
// и если на защите что-то случится со входом, презентация всё равно работает.
export const metadata: Metadata = { title: 'Narxoz Portal — презентация' }

export default function PresentPage() {
  return <Present />
}
