import { createClient } from '@/lib/supabase/client'

// Перед выходом: подписку на уведомления этого браузера отвязываем от аккаунта и отменяем в браузере,
// иначе на общем компьютере следующий человек получал бы уведомления предыдущего.
// Не дольше 1,5 с: выход не должен зависать из-за сети или старого браузера.
export async function dropPushForThisDevice(): Promise<void> {
  const work = (async () => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return
    const reg = await navigator.serviceWorker.getRegistration('/sw.js').catch(() => undefined)
    const sub = await reg?.pushManager.getSubscription().catch(() => null)
    if (!sub) return
    await createClient().rpc('push_unsubscribe', { p_endpoint: sub.endpoint })
    await sub.unsubscribe().catch(() => {})
  })().catch(() => {})
  await Promise.race([work, new Promise((r) => setTimeout(r, 1500))])
}
