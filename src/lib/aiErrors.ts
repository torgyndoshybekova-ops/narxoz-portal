import type { TFn } from '@/lib/i18n/dict'

// Понятный текст ошибки ИИ по причине, которую вернул сервер.
export function aiFail(reason: string | undefined, t: TFn): string {
  switch (reason) {
    case 'bad_key': return t('ai.e_key')
    case 'region': return t('ai.e_region')
    case 'quota': return t('ai.e_quota')
    case 'busy': return t('ai.e_busy')
    case 'model': return t('ai.e_model')
    case 'offline': return t('ai.e_offline')
    case 'timeout': return t('ai.e_timeout')
    case 'format': return t('ai.e_format')
    default: return t('ai.failed')
  }
}
