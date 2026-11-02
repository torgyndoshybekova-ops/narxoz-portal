// Какие файлы можно прикреплять в чатах: только безопасные типы (без .html, .svg, .js и т. п.,
// которые браузер мог бы выполнить). Тип берём по расширению из белого списка, а не из файла.
export const CHAT_FILES: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', heic: 'image/heic',
  pdf: 'application/pdf', txt: 'text/plain',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  zip: 'application/zip', mp3: 'audio/mpeg', m4a: 'audio/mp4', mp4: 'video/mp4', mov: 'video/quicktime',
}
// Сданные работы и файлы дипломов: документы, фото и архивы (без аудио и видео)
const DOC_EXT = ['jpg', 'jpeg', 'png', 'webp', 'heic', 'pdf', 'txt', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'zip']
export const DOC_ACCEPT = DOC_EXT.map((e) => '.' + e).join(',')
export function docFileType(name: string): { ext: string; mime: string } | null {
  const ext = (name.split('.').pop() || '').toLowerCase()
  return DOC_EXT.includes(ext) ? { ext, mime: CHAT_FILES[ext] } : null
}

export const CHAT_ACCEPT = Object.keys(CHAT_FILES).map((e) => '.' + e).join(',')

export function chatFileType(name: string): { ext: string; mime: string; image: boolean } | null {
  const ext = (name.split('.').pop() || '').toLowerCase()
  const mime = CHAT_FILES[ext]
  return mime ? { ext, mime, image: mime.startsWith('image/') && ext !== 'heic' } : null
}
