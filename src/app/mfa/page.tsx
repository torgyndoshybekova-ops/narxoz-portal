import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import MfaView from './MfaView'
import { safeInternalPath } from '@/lib/safePath'

// Второй шаг входа (код из приложения) или его настройка. Сюда перенаправляет proxy.ts.
export default async function MfaPage({ searchParams }: { searchParams: Promise<{ next?: string; setup?: string }> }) {
  const sp = await searchParams
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: required } = await supabase.rpc('mfa_my_required')
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
  // уже подтверждено — сразу дальше
  if (aal?.currentLevel === 'aal2') redirect(safeInternalPath(sp.next))
  // «Отмена» — только когда человек сам включает защиту в профиле и она для него необязательна
  const optional = sp.setup === '1' && !required && aal?.nextLevel !== 'aal2'
  return <MfaView required={!!required} next={sp.next ?? null} optional={optional} />
}
