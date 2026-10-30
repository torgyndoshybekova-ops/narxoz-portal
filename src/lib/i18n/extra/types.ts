// Одна строка словаря: [русский, казахский, английский]
export type Row = readonly [ru: string, kk: string, en: string]
export type Rows = Record<string, Row>
