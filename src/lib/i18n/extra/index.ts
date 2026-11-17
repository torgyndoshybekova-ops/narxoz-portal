import { log } from './log'
import { th } from './th'
import { ev } from './ev'
import { msg } from './msg'
import { adm } from './adm'
import { sched } from './sched'
import { grades } from './grades'
import { auth } from './auth'
import { prof } from './prof'
import { dberr } from './dberr'
import { ai } from './ai'
import { edu } from './edu'
import { cn } from './cn'
import { co } from './co'
import { lg } from './lg'
import { ev2 } from './ev2'
import { vk } from './vk'
import { tg } from './tg'
import { mfa } from './mfa'
import { robo } from './robo'
import { profSec } from './profsec'
import { weeks } from './weeks'
import { upd } from './upd'
import { chatx } from './chatx'
import { splash } from './splash'
import { health } from './health'
import { child } from './child'
import { poll } from './poll'
import { report } from './report'
import { tech } from './tech'
import { cleaning } from './cleaning'
import { story } from './story'
import { alertTexts } from './alert'
import { names } from './names'
import { record } from './record'
import { gradeKinds } from './gradekinds'
import { portfolio } from './portfolio'
import { practice } from './practice'
import { appeals } from './appeals'
import { push } from './push'
import { introInfo } from './introinfo'
import { authHelp } from './authhelp'
import { dberr2 } from './dberr2'
import { groupBase } from './groupbase'

// Все дополнительные строки: ключ -> [ru, kk, en]. Новые разделы подключаются здесь.
export const EXTRA = { ...cleaning, ...weeks, ...profSec, ...groupBase, ...dberr2, ...authHelp, ...introInfo, ...appeals, ...push, ...portfolio, ...practice, ...gradeKinds, ...record, ...names, ...alertTexts, ...story, ...tech, ...report, ...poll, ...child, ...health, ...splash, ...chatx, ...upd, ...robo, ...mfa, ...tg, ...ev2, ...vk, ...lg, ...co, ...cn, ...edu, ...ai, ...auth, ...prof, ...dberr, ...log, ...th, ...ev, ...msg, ...adm, ...sched, ...grades } as const
export type ExtraKey = keyof typeof EXTRA

const pick = (i: 0 | 1 | 2) =>
  Object.fromEntries(Object.entries(EXTRA).map(([k, v]) => [k, v[i]])) as Record<ExtraKey, string>
export const EXTRA_RU = pick(0)
export const EXTRA_KK = pick(1)
export const EXTRA_EN = pick(2)
