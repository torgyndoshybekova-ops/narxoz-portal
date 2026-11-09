import { getI18n } from '@/lib/i18n/server'
import { COLLEGE } from '@/lib/college'
import CollegeSocials from '@/components/CollegeSocials'

// Тонкая строка внизу главной: © колледж · сайт · телефон · соцсети. Статичный текст, без запросов к базе.
export default async function CollegeFooter() {
  const { t } = await getI18n()
  const phone = COLLEGE.phones[0]
  return (
    // те же отступы и ширина, что у содержимого главной; снизу место под плавающую кнопку на телефоне
    <div className="relative z-10 max-w-3xl px-5 pb-24 sm:px-8 sm:pb-8">
      <footer className="college-footer flex flex-col items-center gap-3 border-t pt-5 text-center text-xs sm:flex-row sm:justify-between sm:text-left">
        <p className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 sm:justify-start">
          <span>© {new Date().getFullYear()} {t('college.name')}</span>
          <span aria-hidden="true">·</span>
          <a href={COLLEGE.site} target="_blank" rel="noopener noreferrer" className="college-footer-link">{COLLEGE.siteLabel}</a>
          <span aria-hidden="true">·</span>
          <a href={`tel:${phone.tel}`} className="college-footer-link whitespace-nowrap">{phone.label}</a>
        </p>
        <CollegeSocials size={32} className="college-footer-social" />
      </footer>
    </div>
  )
}
