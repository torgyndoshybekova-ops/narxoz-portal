'use client'

import { notifyError } from '@/lib/notify'
import { useI18n } from '@/lib/i18n/client'

type Props = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'min'> & { min: string }

// Поле даты «не раньше min». Календарь на iPhone ограничение min не показывает и даёт выбрать
// прошедший день — поэтому такую дату сразу заменяем на min и показываем подсказку.
export default function DateField({ min, onChange, ...rest }: Props) {
  const { t } = useI18n()
  return (
    <input
      {...rest}
      type="date"
      min={min}
      onChange={(e) => {
        if (e.target.value && e.target.value < min) {
          e.target.value = min
          notifyError(t('date.no_past'))
        }
        onChange?.(e)
      }}
    />
  )
}
