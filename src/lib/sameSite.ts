// Запрос пришёл с нашего же сайта? Для POST-маршрутов API: чужая страница (в том числе соседний порт
// того же адреса в локальной сети — для браузера это «тот же сайт», cookie уходят) не должна вызывать их от имени человека.
export function sameSite(req: Request): boolean {
  const site = req.headers.get('sec-fetch-site')
  if (site && site !== 'same-origin' && site !== 'none') return false
  const origin = req.headers.get('origin')
  if (!origin) return true // не браузер (браузер на POST всегда шлёт Origin) — подделать чужую форму так нельзя
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host')
  try {
    return new URL(origin).host === host
  } catch {
    return false
  }
}

export const crossSiteResponse = () => Response.json({ error: 'forbidden' }, { status: 403 })
