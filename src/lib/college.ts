// Публичные контакты колледжа (с официального сайта collegenarxoz.edu.kz).
// Один источник для заставки и подвала портала — менять только здесь.
export const COLLEGE = {
  site: 'https://collegenarxoz.edu.kz/',
  siteLabel: 'collegenarxoz.edu.kz',
  phones: [
    { label: '+7 (727) 313-20-28', tel: '+77273132028' },
    { label: '+7 (706) 808-00-02', tel: '+77068080002' },
  ],
  email: 'info@college-narxoz.kz',
  map: 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent('Экономический колледж Нархоз, 10-й микрорайон 7А, Алматы'),
  // соцсети: пустая ссылка — иконка не показывается
  socials: [
    { id: 'whatsapp', label: 'WhatsApp', url: 'https://wa.me/77068080002' },
    { id: 'instagram', label: 'Instagram', url: 'https://www.instagram.com/narxozcollege/' },
    { id: 'tiktok', label: 'TikTok', url: 'https://www.tiktok.com/@narxozcollege' },
  ] as { id: 'whatsapp' | 'instagram' | 'tiktok'; label: string; url: string }[],
}
