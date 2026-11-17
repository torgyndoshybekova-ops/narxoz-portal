'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import { Sparkles } from 'lucide-react'
import { useI18n } from '@/lib/i18n/client'
import { greetNow } from '@/components/SplashIntro'
import { PALETTE, useRoboSkin, type RoboSkin } from '@/lib/robotSkin'
import type { RoboFeed, RoboEventKind } from '@/lib/robotFeed'
import Confetti from '@/app/ai/Confetti'
import { POEMS, lineMs, canSpeak, speakPoem, stopSpeaking } from '@/lib/robotPoems'
import { foundSecrets, goldenVisit, holidayOnce, holidayToday, individState, isWinter, markSecret, owlHour, secretKeyTracker, setIndivid, SECRETS, type SecretId } from '@/lib/robotSecrets'
import Individ from '@/components/Individ'
import dynamic from 'next/dynamic'
import { startMusic, type Music } from '@/lib/nocturne'
// пьеса грузится только когда её запустили (и так нет круговой зависимости: она сама берёт RobotSvg отсюда)
const IndividPlay = dynamic(() => import('@/components/IndividPlay'), { ssr: false })

// После пьесы (досмотрели до конца) робот и Индивид в профиле иногда переговариваются:
// мысли в духе экзистенциалистов — своими словами и без имён. r — робот, i — Индивид.
// порядок: по очереди одна мысль «про выбор», другая «про абсурд»
const TALK_START = [1, 12, 3, 14, 6, 17, 8, 19, 10, 21]
const TALK_LEN = [2, 2, 3, 3, 2, 2, 2, 2, 2, 2]
const talkKeys = (n: number) => Array.from({ length: TALK_LEN[n] }, (_, j) => `ind.e${String(TALK_START[n] + j).padStart(2, '0')}`)
const TALK_WHO: ('r' | 'i')[][] = TALK_START.map((st, n) => {
  // кто говорит каждую реплику (по тексту): e01 р, e02 и; e03 и, e04 р, e05 и; …
  const who: Record<number, 'r' | 'i'> = { 1: 'r', 2: 'i', 3: 'i', 4: 'r', 5: 'i', 6: 'r', 7: 'i', 8: 'i', 9: 'r', 10: 'r', 11: 'i', 12: 'r', 13: 'i', 14: 'i', 15: 'r', 16: 'i', 17: 'r', 18: 'i', 19: 'i', 20: 'r', 21: 'r', 22: 'i' }
  return Array.from({ length: TALK_LEN[n] }, (_, j) => who[st + j])
})

// Робот-талисман портала (тот же, что на экране «Нет связи», только объёмный).
//   mode="hide"   — главная: приходит, прячется за карточками, стесняется, если к нему подвести курсор;
//                   потом осторожно выглядывает и иногда перебегает к другой карточке.
//                   Прятки: от курсора убегает дважды, на третий раз «сдаётся» — счётчик «нашёл N раз»
//                   (на этом устройстве), на 3/5/10/25/50/100 — «достижение». Новое укрытие — игра заново.
//   mode="stroll" — профиль: гуляет вдоль низа экрана, иногда останавливается и машет.
//                   Перетащить пальцем/мышкой — болтает ногами, падает и подпрыгивает; быстрая прокрутка —
//                   подпрыгивает; без дела ~25 с (ночью ~10 с) — засыпает в ночном колпаке, любое касание будит.
//                   Держится над панелью Safari и не заходит под кнопки справа; при открытой клавиатуре прячется.
// Жесты (оба режима): одно нажатие — меню с личными подсказками (feed с сервера: уроки, ДЗ, непрочитанные,
//   заказ в столовой) и, если роли доступен ИИ, кнопка «Спросить ИИ»; два нажатия — танец; три — щекотно;
//   долгое нажатие — «дай пять». Ответили «Пока» — следующие нажатия просто «привет», на 5-е снова меню.
// Реакции: свежая оценка (радуется / подбадривает), похвала, готовый заказ — один раз на событие
//   (feed.events, отметка в localStorage), а также живые уведомления (событие окна «robo-react»).
// Внешний вид (шапка, очки, цвет) — lib/robotSkin, выбирается в профиле.
// Пасхалки (lib/robotSecrets): 6 секретов со счётчиком «найдено N из 6» — код ↑↑↓↓←→←→BA (дискотека),
//   слово «narxoz» на клавиатуре, 7 быстрых нажатий (кружится голова), бросок в профиле, редкий золотой
//   робот, ночной визит. Плюс поздравления с праздниками и снег зимой. Конфетти — только в режиме «Все».
// Стихи и мысли (lib/robotPoems): кнопка «📖 Стих» в меню — робот достаёт книжку, строки проявляются по одной,
//   «🔊 Послушать» читает вслух голосом браузера (только по кнопке). Без дела робот иногда задумывается и философствует.
// Печатают в поле ввода — робот тихо надевает капюшон, открывает ноутбук и «печатает» вместе с человеком (отсылка
//   к сериалу «Мистер Робот»): не говорит, не ходит, только раз за визит «Hello, friend». Текст не читается — только
//   сам факт нажатия; в поле пароля робот не печатает, а отворачивается.
// Не показывается, если анимации выключены кнопкой или в настройках системы.

type Mode = 'hide' | 'stroll'
type RState = 'wait' | 'enter' | 'walk' | 'peek' | 'shy' | 'wave' | 'pause' | 'cheer' | 'carry' | 'fall' | 'sleep' | 'dance' | 'five' | 'sad' | 'dizzy' | 'think' | 'read' | 'hack'
type Brain = { x: number; y: number; tx: number; ty: number; dir: 1 | -1; look: number; state: RState; after: RState; until: number; spot: Spot | null; spots: Spot[]; last: number; nextMove: number; vy: number; act: number; hopAt: number; wokeAt: number }
type Spot = { x: number; y: number; hideX: number; dir: 1 | -1 }
// живые события: приходят из колокольчика уведомлений
type ReactKind = RoboEventKind | 'grade_new' | 'task'
export type RoboReact = { kind: ReactKind; href?: string }

const W = 84 // ширина робота, px
const H = 112
const SPEED = 95 // px/с при ходьбе

function animOff() {
  if (typeof window === 'undefined') return true
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true
  try {
    return localStorage.getItem('portal-anim') === 'off'
  } catch {
    return false
  }
}

export function RobotSvg({ skin: forced }: { skin?: RoboSkin } = {}) {
  const stored = useRoboSkin()
  const skin = forced ?? stored
  const [c0, c1, c2, c3] = PALETTE[skin.color]
  const hand = { fill: 'var(--rc2)' }
  // антенна прячется под шапками, которые закрывают макушку
  const noAntenna = skin.hat === 'beanie' || skin.hat === 'crown' || skin.hat === 'party' || skin.hat === 'grad'
  return (
    <svg
      viewBox="0 0 120 160"
      width={W}
      height={H}
      aria-hidden
      className="robo-svg"
      data-hat={skin.hat}
      style={{ '--rc0': c0, '--rc1': c1, '--rc2': c2, '--rc3': c3 } as React.CSSProperties}
    >
      <defs>
        <linearGradient id="roboShell" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset=".55" stopColor="#F1EEE9" />
          <stop offset="1" stopColor="#CFC9C1" />
        </linearGradient>
        <linearGradient id="roboDepth" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#B9B3AB" />
          <stop offset="1" stopColor="#8C877F" />
        </linearGradient>
        <linearGradient id="roboVisor" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#34312E" />
          <stop offset="1" stopColor="#121110" />
        </linearGradient>
        <linearGradient id="roboLimb" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#4B4843" />
          <stop offset=".5" stopColor="#2A2826" />
          <stop offset="1" stopColor="#1C1B1A" />
        </linearGradient>
        <radialGradient id="roboGlow">
          <stop offset="0" style={{ stopColor: 'var(--rc0)' }} />
          <stop offset=".55" style={{ stopColor: 'var(--rc1)' }} />
          <stop offset="1" style={{ stopColor: 'var(--rc1)', stopOpacity: 0 }} />
        </radialGradient>
      </defs>

      {/* тень на полу */}
      <ellipse className="robo-shadow" cx="60" cy="154" rx="30" ry="5" />

      {/* ноги */}
      <g className="robo-leg robo-leg-l"><rect x="43" y="120" width="13" height="30" rx="6.5" fill="url(#roboLimb)" /><rect x="40" y="144" width="19" height="8" rx="4" fill="#1C1B1A" /></g>
      <g className="robo-leg robo-leg-r"><rect x="64" y="120" width="13" height="30" rx="6.5" fill="url(#roboLimb)" /><rect x="61" y="144" width="19" height="8" rx="4" fill="#1C1B1A" /></g>

      <g className="robo-torso">
        {/* руки */}
        <g className="robo-arm robo-arm-l"><rect x="20" y="88" width="11" height="30" rx="5.5" fill="url(#roboLimb)" /><circle cx="25.5" cy="119" r="6" style={hand} /></g>
        <g className="robo-arm robo-arm-r">
          <rect x="89" y="88" width="11" height="30" rx="5.5" fill="url(#roboLimb)" />
          <rect className="robo-finger" x="92.5" y="121" width="4" height="10" rx="2" style={hand} />
          <circle cx="94.5" cy="119" r="6" style={hand} />
          {/* раскрытая ладонь — для «дай пять» */}
          <g className="robo-palm" style={hand}>
            <circle cx="94.5" cy="122" r="7.5" />
            <rect x="87.5" y="122" width="3.4" height="9" rx="1.7" />
            <rect x="92" y="124" width="3.4" height="10" rx="1.7" />
            <rect x="96.5" y="124" width="3.4" height="9.5" rx="1.7" />
            <rect x="100.5" y="121" width="3.4" height="8" rx="1.7" />
          </g>
        </g>

        {/* корпус: «толщина» сбоку + светлая передняя грань = объём */}
        <rect className="robo-depth" x="33" y="84" width="56" height="42" rx="15" fill="url(#roboDepth)" />
        <rect x="30" y="82" width="56" height="42" rx="15" fill="url(#roboShell)" />
        <ellipse cx="44" cy="90" rx="10" ry="4" fill="#fff" opacity=".8" />
        <circle className="robo-core" cx="58" cy="104" r="7" fill="url(#roboGlow)" />
        <circle cx="58" cy="104" r="3" fill="#FFF4F0" />

        {/* шея */}
        <rect x="51" y="74" width="16" height="10" rx="4" fill="#4B4843" />

        {/* аксессуар на шее */}
        {skin.neck === 'bow' && (
          <g className="robo-acc" style={{ fill: 'var(--rc1)' }}>
            <path d="M58 82 L46 75 Q44 82 46 89 Z" />
            <path d="M60 82 L72 75 Q74 82 72 89 Z" />
            <circle cx="59" cy="82" r="3.6" style={{ fill: 'var(--rc3)' }} />
          </g>
        )}
        {skin.neck === 'scarf' && (
          <g className="robo-acc">
            <rect x="44" y="75" width="31" height="10" rx="5" style={{ fill: 'var(--rc1)' }} />
            <path d="M50 76 v8 M57 76 v8 M64 76 v8 M71 76 v8" stroke="#fff" strokeOpacity=".55" strokeWidth="2.2" />
            <rect className="robo-scarf-tail" x="66" y="80" width="9" height="22" rx="3.5" style={{ fill: 'var(--rc2)' }} />
            <path d="M67 99 v5 M70.5 99 v5 M74 99 v5" stroke="var(--rc2)" strokeWidth="1.6" strokeLinecap="round" />
          </g>
        )}

        {/* худи — только когда «хакерствует»: мягкая толстовка с карманом-«кенгуру» */}
        <g className="robo-hoodie">
          <path d="M30 96 Q30 82 44 80 L76 80 Q90 82 90 96 L90 120 Q90 128 82 128 L38 128 Q30 128 30 120 Z" fill="#34343F" />
          <path d="M42 108 Q42 104 46 104 L74 104 Q78 104 78 108 L80 122 L40 122 Z" fill="#2B2B34" stroke="#3E3E4A" strokeWidth="1.2" />
          <path d="M30 100 Q34 90 44 86 M90 100 Q86 90 76 86" fill="none" stroke="#2A2A33" strokeWidth="2" strokeLinecap="round" />
        </g>
        {/* ноутбук на коленях: крышка сзади, зелёный огонёк, руки стучат; над ним всплывают 0 и 1 */}
        <g className="robo-laptop">
          <rect x="40" y="105" width="40" height="21" rx="3" fill="#4B5260" />
          <path d="M43 108 h34" stroke="#fff" strokeOpacity=".12" strokeWidth="1.4" strokeLinecap="round" />
          <circle className="robo-laptop-led" cx="60" cy="115.5" r="2.2" fill="#22C55E" />
          <rect x="35" y="125.5" width="50" height="4" rx="2" fill="#A3AAB5" />
          <circle className="robo-type-l" cx="47" cy="126" r="4.6" style={hand} />
          <circle className="robo-type-r" cx="73" cy="126" r="4.6" style={hand} />
          <g className="robo-bits" fill="#22C55E" fontFamily="ui-monospace, monospace" fontSize="7" fontWeight="700">
            <text x="52" y="103">1</text>
            <text x="58" y="101">0</text>
            <text x="64" y="103">1</text>
          </g>
        </g>
        {/* книжка со стихами — в руках, только когда читает */}
        <g className="robo-book">
          <path d="M36 100 Q48 96 60 101 L60 124 Q48 119 36 123 Z" fill="#FFF8EC" stroke="#C41230" strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M84 100 Q72 96 60 101 L60 124 Q72 119 84 123 Z" fill="#FFF8EC" stroke="#C41230" strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M41 106 h14 M41 111 h12 M65 106 h14 M65 111 h11 M41 116 h13 M65 116 h12" stroke="#C9C2B8" strokeWidth="1.6" strokeLinecap="round" />
        </g>
        <g className="robo-head">
          {/* пар из ушей — когда злится */}
          <g className="robo-steam" fill="#fff" stroke="#D6D1CA" strokeWidth="1.5">
            <circle cx="12" cy="30" r="5" />
            <circle cx="108" cy="30" r="5" />
            <circle cx="8" cy="20" r="3.5" />
            <circle cx="112" cy="20" r="3.5" />
          </g>
          {/* антенна */}
          <g className={`robo-antenna${noAntenna ? ' robo-antenna-hidden' : ''}`}>
            <path d="M60 22 V9" stroke="#4B4843" strokeWidth="3.5" strokeLinecap="round" />
            <circle className="robo-bulb" cx="60" cy="8" r="6" fill="url(#roboGlow)" />
          </g>
          {/* уши */}
          <rect className="robo-ear" x="11" y="40" width="10" height="22" rx="5" style={{ fill: 'var(--rc2)' }} />
          <rect className="robo-ear" x="99" y="40" width="10" height="22" rx="5" style={{ fill: 'var(--rc3)' }} />
          {/* голова: тёмная «толщина» позади и светлая передняя грань */}
          <rect className="robo-depth robo-head-depth" x="22" y="24" width="80" height="54" rx="22" fill="url(#roboDepth)" />
          <rect x="17" y="20" width="80" height="54" rx="22" fill="url(#roboShell)" />
          <ellipse cx="36" cy="27" rx="13" ry="4.5" fill="#fff" opacity=".9" />
          {/* стекло-визор с глазами */}
          <g className="robo-visor">
            <rect x="26" y="32" width="62" height="32" rx="13" fill="url(#roboVisor)" />
            <path d="M31 37 q12 -4 26 -2" stroke="#fff" strokeOpacity=".22" strokeWidth="3" fill="none" strokeLinecap="round" />
            <g className="robo-eyes">
              <g className="robo-eyes-open">
                <ellipse cx="45" cy="48" rx="6" ry="7" fill="url(#roboGlow)" />
                <ellipse cx="69" cy="48" rx="6" ry="7" fill="url(#roboGlow)" />
                <circle cx="46.5" cy="45.5" r="1.8" fill="#fff" />
                <circle cx="70.5" cy="45.5" r="1.8" fill="#fff" />
              </g>
              {/* смущённые глаза ^ ^ */}
              <g className="robo-eyes-shy" fill="none" style={{ stroke: 'var(--rc0)' }} strokeWidth="3" strokeLinecap="round">
                <path d="M39 50 l6 -6 l6 6" />
                <path d="M63 50 l6 -6 l6 6" />
              </g>
              {/* грустные глаза: брови домиком и опущенные веки */}
              <g className="robo-eyes-sad" fill="none" style={{ stroke: 'var(--rc0)' }} strokeWidth="3" strokeLinecap="round">
                <path d="M39 47 q6 5 12 0" />
                <path d="M63 47 q6 5 12 0" />
                <path d="M38 41 l10 -3" />
                <path d="M76 41 l-10 -3" />
              </g>
            </g>
            {/* голова кружится: глаза-спиральки */}
            <g className="robo-eyes-dizzy" fill="none" style={{ stroke: 'var(--rc0)' }} strokeWidth="2.6" strokeLinecap="round">
              <path className="robo-spiral" d="M45 48 m-1 0 a1 1 0 1 1 2 0 a3 3 0 1 1 -6 0 a5 5 0 1 1 10 0" />
              <path className="robo-spiral" d="M69 48 m-1 0 a1 1 0 1 1 2 0 a3 3 0 1 1 -6 0 a5 5 0 1 1 10 0" />
            </g>
            {/* слеза */}
            <path className="robo-tear" d="M44 54 q-3 5 0 7 q3 -2 0 -7 z" fill="#7CC4FF" />
            {/* очки */}
            {skin.glasses === 'sun' && (
              <g className="robo-acc robo-glasses">
                <rect x="35" y="40" width="20" height="15" rx="6" fill="#0B0B0C" fillOpacity=".93" />
                <rect x="59" y="40" width="20" height="15" rx="6" fill="#0B0B0C" fillOpacity=".93" />
                <path d="M55 45 h4" stroke="#0B0B0C" strokeWidth="2.6" />
                <path d="M38 44 l6 -2 M62 44 l6 -2" stroke="#fff" strokeOpacity=".55" strokeWidth="2" strokeLinecap="round" />
              </g>
            )}
            {skin.glasses === 'round' && (
              <g className="robo-acc robo-glasses" fill="none" stroke="#D4A62A" strokeWidth="2.4">
                <circle cx="45" cy="48" r="9.5" />
                <circle cx="69" cy="48" r="9.5" />
                <path d="M54.5 47 q2.5 -2 5 0" />
              </g>
            )}
            {/* улыбка — видна только в жестах «привет» и «смотри» */}
            <path className="robo-mouth" d="M50 56 q7 6 14 0" style={{ stroke: 'var(--rc0)' }} strokeWidth="3" strokeLinecap="round" fill="none" />
            {/* румянец */}
            <ellipse className="robo-blush" cx="33" cy="57" rx="5" ry="2.6" fill="#FF8FA3" />
            <ellipse className="robo-blush" cx="81" cy="57" rx="5" ry="2.6" fill="#FF8FA3" />
            {/* злые брови (видны только когда робот сердится) */}
            <g className="robo-brows" style={{ stroke: 'var(--rc0)' }} strokeWidth="3.4" strokeLinecap="round">
              <path d="M37 37 l14 5" />
              <path d="M77 37 l-14 5" />
            </g>
          </g>

          {/* капюшон — поверх головы: мягкий, с пиком сверху, лицо в глубине и в тени; шнурки снизу */}
          <g className="robo-hood">
            <defs>
              <linearGradient id="roboHood" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#3A3A46" />
                <stop offset="1" stopColor="#24242C" />
              </linearGradient>
            </defs>
            {/* ткань капюшона с вырезом для лица (evenodd) */}
            <path
              fillRule="evenodd"
              fill="url(#roboHood)"
              d="M8 88 C6 56 14 26 34 14 C44 8 52 5 58 4 C64 5 72 8 82 14 C102 26 110 56 108 88 C100 92 88 92 80 88 L36 88 C28 92 16 92 8 88 Z
                 M23 46 C23 32 36 26 58 26 C80 26 93 32 93 46 L93 62 C93 74 80 79 58 79 C36 79 23 74 23 62 Z"
            />
            {/* тень внутри капюшона по краю лица — глубина */}
            <path d="M23 46 C23 32 36 26 58 26 C80 26 93 32 93 46 L93 62 C93 74 80 79 58 79 C36 79 23 74 23 62 Z" fill="none" stroke="#0E0E13" strokeOpacity=".55" strokeWidth="4" />
            {/* складки ткани */}
            <path d="M58 6 Q57 16 58 25 M16 70 Q20 80 30 86 M100 70 Q96 80 86 86" fill="none" stroke="#000" strokeOpacity=".22" strokeWidth="1.8" strokeLinecap="round" />
            {/* шнурки */}
            <path d="M47 78 Q46 85 47 91 M69 78 Q70 85 69 91" fill="none" stroke="#E5E7EB" strokeWidth="1.8" strokeLinecap="round" />
            <rect x="45.6" y="90" width="2.8" height="4.5" rx="1.2" fill="#9CA3AF" />
            <rect x="67.6" y="90" width="2.8" height="4.5" rx="1.2" fill="#9CA3AF" />
            {/* лицо в тени и зелёный отсвет экрана */}
            <path d="M23 46 C23 32 36 26 58 26 C80 26 93 32 93 46 L93 62 C93 74 80 79 58 79 C36 79 23 74 23 62 Z" fill="#000" opacity=".18" />
            <rect className="robo-screen-glow" x="26" y="32" width="62" height="32" rx="12" fill="#22C55E" />
          </g>

          {/* шапки */}
          <g className="robo-hat">
            {skin.hat === 'grad' && (
              <g>
                <path d="M36 21 h42 v8 q-21 6 -42 0 z" fill="#1F1E1C" />
                <path d="M20 15 L57 3 L94 15 L57 27 Z" fill="#2A2826" />
                <path d="M20 15 L57 3 L94 15" stroke="#fff" strokeOpacity=".18" strokeWidth="1.6" fill="none" />
                <circle cx="57" cy="15" r="2.4" fill="#D4A62A" />
                <path className="robo-tassel" d="M57 15 L86 19 V31" stroke="#D4A62A" strokeWidth="2" fill="none" strokeLinecap="round" />
                <rect className="robo-tassel" x="83.5" y="30" width="5" height="8" rx="2" fill="#D4A62A" />
              </g>
            )}
            {skin.hat === 'beanie' && (
              <g>
                <path d="M21 32 Q22 3 57 3 Q92 3 93 32 Z" style={{ fill: 'var(--rc1)' }} />
                <path d="M35 8 Q34 20 34 30 M57 4 V30 M79 8 Q80 20 80 30" stroke="#000" strokeOpacity=".12" strokeWidth="2.4" fill="none" />
                <rect x="18" y="26" width="78" height="11" rx="5.5" style={{ fill: 'var(--rc2)' }} />
                <path d="M26 28 v7 M34 28 v7 M42 28 v7 M50 28 v7 M58 28 v7 M66 28 v7 M74 28 v7 M82 28 v7 M90 28 v7" stroke="#000" strokeOpacity=".14" strokeWidth="2" />
                <circle className="robo-pompom" cx="57" cy="3" r="7.5" fill="#FFFFFF" stroke="#E8E2DA" strokeWidth="1.5" />
              </g>
            )}
            {skin.hat === 'cap' && (
              <g>
                <path d="M22 31 Q24 6 57 6 Q90 6 92 31 Z" style={{ fill: 'var(--rc1)' }} />
                <path d="M84 29 Q104 27 112 34 Q98 36 82 33 Z" style={{ fill: 'var(--rc2)' }} />
                <path d="M57 7 V30" stroke="#000" strokeOpacity=".14" strokeWidth="2" />
                <circle cx="57" cy="7" r="2.8" style={{ fill: 'var(--rc2)' }} />
                <text x="44" y="25" fontSize="9" fontWeight="800" fill="#fff" fontFamily="system-ui, sans-serif">N</text>
              </g>
            )}
            {skin.hat === 'crown' && (
              <g>
                <path d="M30 24 L33 6 L44 16 L57 1 L70 16 L81 6 L84 24 Z" fill="#F5C542" stroke="#C9971C" strokeWidth="1.6" strokeLinejoin="round" />
                <rect x="30" y="20" width="54" height="7" rx="2.5" fill="#E2AE2A" />
                <circle cx="57" cy="23.5" r="2.6" fill="#E11D48" />
                <circle cx="42" cy="23.5" r="2" fill="#2563EB" />
                <circle cx="72" cy="23.5" r="2" fill="#16A34A" />
                <circle className="robo-sparkle" cx="57" cy="1" r="2" fill="#fff" />
              </g>
            )}
            {skin.hat === 'party' && (
              <g>
                <path d="M42 26 L58 -14 L74 26 Z" style={{ fill: 'var(--rc1)' }} />
                <path d="M47 14 L69 14 M51 4 L65 4 M54.5 -5 L61.5 -5" stroke="#fff" strokeOpacity=".75" strokeWidth="3" strokeLinecap="round" />
                <circle className="robo-pompom" cx="58" cy="-15" r="5" fill="#F5C542" />
              </g>
            )}
          </g>
          {/* ночной колпак — только во сне */}
          <g className="robo-nightcap">
            <path d="M22 30 Q30 4 60 6 Q86 8 104 26 Q108 30 104 36 Q100 24 92 22 Q94 28 92 31 Z" fill="#3B4A8C" />
            <rect x="19" y="25" width="76" height="10" rx="5" fill="#F4F1EC" />
            <circle cx="105" cy="37" r="6" fill="#F4F1EC" />
            <circle cx="40" cy="17" r="1.6" fill="#FDE68A" />
            <circle cx="62" cy="13" r="1.3" fill="#FDE68A" />
            <circle cx="78" cy="19" r="1.5" fill="#FDE68A" />
          </g>
        </g>
      </g>

      {/* «…» — задумался */}
      <g className="robo-think-dots" fill="var(--color-ink, #1C1B1A)">
        <circle cx="94" cy="14" r="2.6" />
        <circle cx="102" cy="6" r="3.4" />
        <circle cx="111" cy="-3" r="4.4" />
      </g>

      {/* звёздочки кружатся над головой */}
      <g className="robo-stars" fill="#F5C542">
        <path d="M30 2 l2 4 4 .6 -3 3 .8 4 -3.8 -2 -3.8 2 .8 -4 -3 -3 4 -.6z" />
        <path d="M84 0 l1.6 3.2 3.4 .5 -2.5 2.4 .6 3.4 -3.1 -1.6 -3.1 1.6 .6 -3.4 -2.5 -2.4 3.4 -.5z" />
        <path d="M58 -10 l1.4 2.8 3 .4 -2.2 2.1 .5 3 -2.7 -1.4 -2.7 1.4 .5 -3 -2.2 -2.1 3 -.4z" />
      </g>

      {/* «Z-z-z» над головой во сне */}
      <g className="robo-zzz" fill="var(--color-ink, #1C1B1A)" fontFamily="system-ui, sans-serif" fontWeight="800">
        <text x="96" y="14" fontSize="12">z</text>
        <text x="104" y="2" fontSize="15">z</text>
        <text x="113" y="-12" fontSize="18">Z</text>
      </g>
    </svg>
  )
}

// Уход со страницы: копия робота (обычный DOM в body, не React) прыгает по дуге в нажатую вкладку/ссылку,
// уменьшается и исчезает с «пуф». Переход не задерживаем — копия доигрывает поверх новой страницы и удаляется.
// target = null — робот просто подпрыгивает и улетает вверх (переход из его же меню/реплики).
function jumpInto(el: HTMLElement, target: DOMRect | null) {
  const r = el.getBoundingClientRect()
  if (r.width === 0 || r.bottom < 0 || r.top > window.innerHeight || r.right < 0 || r.left > window.innerWidth) return
  const ghost = el.cloneNode(true) as HTMLElement
  ghost.classList.add('robo-ghost')
  ghost.removeAttribute('data-front')
  ghost.dataset.state = 'cheer'
  Object.assign(ghost.style, { position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, transform: 'none', visibility: '' })
  document.body.appendChild(ghost)
  el.style.visibility = 'hidden' // чтобы не было двух роботов, пока страница меняется
  setTimeout(() => (el.style.visibility = ''), 1200) // если перехода не случилось (та же страница)
  const cx = r.left + r.width / 2
  const cy = r.top + r.height / 2
  const tx = target ? target.left + target.width / 2 : cx
  const ty = target ? target.top + target.height / 2 : -r.height
  const dx = tx - cx
  const dy = ty - cy
  const lift = Math.min(140, 60 + Math.abs(dx) * 0.15) // выше дуга — если прыгать далеко
  const turn = dx < 0 ? -1 : 1
  const anim = ghost.animate(
    [
      { transform: 'translate(0, 0) scale(1, 1)', offset: 0 },
      { transform: 'translate(0, 6px) scale(1.18, .8)', offset: 0.14 }, // присел перед прыжком
      { transform: `translate(${dx * 0.45}px, ${dy * 0.45 - lift}px) scale(.92, 1.1) rotate(${turn * 12}deg)`, offset: 0.55 },
      { transform: `translate(${dx}px, ${dy}px) scale(.12) rotate(${turn * 40}deg)`, opacity: 0.2, offset: 1 },
    ],
    { duration: target ? 620 : 520, easing: 'cubic-bezier(.45,.05,.55,.95)', fill: 'forwards' },
  )
  anim.onfinish = () => {
    ghost.remove()
    if (!target) return
    // «пуф» в том месте, куда запрыгнул
    const poof = document.createElement('span')
    poof.className = 'robo-poof'
    poof.setAttribute('aria-hidden', 'true')
    Object.assign(poof.style, { left: `${tx}px`, top: `${ty}px` })
    for (let i = 0; i < 8; i++) {
      const dot = document.createElement('i')
      dot.style.setProperty('--a', `${i * 45}deg`)
      poof.appendChild(dot)
    }
    document.body.appendChild(poof)
    setTimeout(() => poof.remove(), 600)
  }
  anim.oncancel = () => ghost.remove()
}

const FOUND_BADGES = [3, 5, 10, 25, 50, 100]
const SEEN_KEY = 'robo-seen'

function night() {
  const h = new Date().getHours()
  return h >= 22 || h < 6
}

function readSeen(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(SEEN_KEY) || '[]')
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []
  } catch {
    return []
  }
}

function markSeen(id: string) {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify([id, ...readSeen().filter((x) => x !== id)].slice(0, 40)))
  } catch {}
}

// только внутренние ссылки портала — на всякий случай, даже если feed когда-нибудь придёт извне
const safeHref = (h?: string) => (h && h.startsWith('/') && !h.startsWith('//') ? h : undefined)

type Bubble = { text: string; x: number; y: number; href?: string; ms: number; id: number; below: boolean }

export default function PortalRobot({ mode, ai = false, feed }: { mode: Mode; ai?: boolean; feed?: RoboFeed }) {
  const { t } = useI18n()
  const router = useRouter()
  // меню с подсказками (кнопки внутри, поэтому отдельно от обычной реплики)
  const [menu, setMenu] = useState<{ x: number; y: number; below: boolean } | null>(null)
  const [tipIdx, setTipIdx] = useState(0)
  const menuOpen = useRef(false)
  const hinted = useRef(false)
  const escapes = useRef(0) // сколько раз уже спрятался от курсора на этом месте
  // ответили «Пока» — дальше по нажатию просто «привет»; на 5-е нажатие снова меню
  const declined = useRef(false)
  const pokes = useRef(0)
  const root = useRef<HTMLDivElement>(null)
  const [on, setOn] = useState(false)
  const [away, setAway] = useState(false)
  const [burst, setBurst] = useState(0) // «искры» после «дай пять»
  const [confetti, setConfetti] = useState(0) // конфетти на весь экран (пасхалки, праздники)
  const [golden, setGolden] = useState(false) // редкий золотой робот в этом визите
  const [winter, setWinter] = useState(false)
  const [secretsN, setSecretsN] = useState(0)
  const [individ, setIndividOn] = useState(false) // секретный второй питомец (пасхалка «индивид»)
  const [play, setPlay] = useState(false) // пьеса «Робот и Индивид» идёт
  const [music, setMusic] = useState<Music | null>(null) // ноктюрн Шопена — запускаем прямо в нажатии
  const [playDone, setPlayDone] = useState(false) // пьесу досмотрели — в профиле они переговариваются
  const [indLine, setIndLine] = useState<{ text: string; id: number } | null>(null)
  const rapid = useRef<number[]>([]) // быстрые нажатия подряд: 7 за 2,5 с — кружится голова
  const dizzyTaps = useRef(0) // тапать дальше, пока кружится голова: ещё 5 (всего 12) — Индивид (пасхалка для телефона)
  const flung = useRef(false) // в профиле бросили с размаху — приземлится с кружащейся головой
  const fling = useRef<{ x: number; y: number; t: number }[]>([])
  const discoUntil = useRef(0)
  const glitchUntil = useRef(0) // «сбой» как у старого компьютера (пасхалка OK Computer)
  const hackGreeted = useRef(false) // «Hello, friend» — один раз за визит
  // стих на экране: какой, где карточка; озвучка; когда в следующий раз задуматься
  const [poem, setPoem] = useState<{ idx: number; x: number; y: number; below: boolean; id: number } | null>(null)
  const [speaking, setSpeaking] = useState(false)
  const poemOpen = useRef(false)
  const poemIdx = useRef(-1)
  const thinkAt = useRef(0)
  // реплика рисуется поверх всего (в body), иначе её закрыли бы карточки, за которыми прячется робот
  const [bubble, setBubble] = useState<Bubble | null>(null)
  const st = useRef<Brain>({
    x: -W - 20, y: 0, tx: 0, ty: 0, dir: 1, look: 0, state: 'wait', after: 'peek',
    until: 0, spot: null, spots: [], last: 0, nextMove: 0, vy: 0, act: 0, hopAt: 0, wokeAt: 0,
  })
  const taps = useRef<number[]>([]) // время последних нажатий: одно / два / три
  const tapTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const press = useRef<{ timer?: ReturnType<typeof setTimeout>; five: boolean }>({ five: false })
  const drag = useRef<{ sx: number; sy: number; moved: boolean } | null>(null)
  const justDragged = useRef(false)
  const arrived = useRef(false) // дошёл до первого места — можно реагировать на события
  const queue = useRef<{ kind: ReactKind; text: string; href?: string; secret?: SecretId }[]>([])

  // подсказки: с сервера, а если их нет — хотя бы про жесты
  const baseTips = feed?.tips?.length ? feed.tips : [{ text: t('robo.tip_dance') }, { text: t('robo.tip_five') }, { text: t('robo.tip_style'), href: '/profile#robot-style' }]
  const tips = [...baseTips, { text: secretsN >= SECRETS.length ? t('robo.secrets_all_tip') : t('robo.secrets_tip', { n: secretsN, total: SECRETS.length }) }]
  const tip = tips[tipIdx % tips.length]

  // показывать ли вообще (анимации включены)
  useEffect(() => {
    const read = () => setOn(!animOff())
    read()
    window.addEventListener('portal-anim-change', read)
    return () => window.removeEventListener('portal-anim-change', read)
  }, [])

  // золотой робот, снег зимой и сколько секретов уже найдено — читаем после монтирования (браузерные данные)
  useEffect(() => {
    if (!on) return
    const id = setTimeout(() => {
      setGolden(goldenVisit())
      setWinter(isWinter())
      setSecretsN(foundSecrets().length)
      setIndividOn(individState() === true)
      try {
        setPlayDone(localStorage.getItem('individ-play-done') === '1')
      } catch {}
    }, 0)
    return () => clearTimeout(id)
  }, [on])

  // пока обиженный робот стоит у кнопки анимации, этот прячется, чтобы не было двух роботов
  useEffect(() => {
    const f = (e: Event) => setAway(!!(e as CustomEvent<boolean>).detail)
    window.addEventListener('robo-guard', f)
    return () => window.removeEventListener('robo-guard', f)
  }, [])

  const bubbleId = useRef(0)
  const sayText = useCallback((text: string, opts: { href?: string; ms?: number } = {}) => {
    const r = root.current?.getBoundingClientRect()
    if (!r) return
    const ms = opts.ms ?? (opts.href ? 4800 : 2600)
    const id = ++bubbleId.current
    // длинная реплика у верхнего края не влезет — тогда под роботом
    const below = r.top < (opts.href || text.length > 26 ? 90 : 48)
    setBubble({ text, href: safeHref(opts.href), ms, id, below, x: Math.min(Math.max(r.left + r.width / 2, 110), window.innerWidth - 110), y: below ? r.bottom + 8 : r.top + 6 })
    setTimeout(() => setBubble((b) => (b?.id === id ? null : b)), ms)
  }, [])

  const say = useCallback(
    (keys: string[], vars?: Record<string, string | number>, opts?: { href?: string; ms?: number }) => {
      const k = keys[Math.floor(Math.random() * keys.length)]
      sayText(t(k as Parameters<typeof t>[0], vars), opts)
    },
    [t, sayText],
  )

  const sayRef = useRef(say)
  const sayTextRef = useRef(sayText)
  useEffect(() => {
    sayRef.current = say
    sayTextRef.current = sayText
  }, [say, sayText])

  // эмоция робота на событие: радость, взмах или грусть, затем возвращается к своим делам
  const react = useCallback((kind: ReactKind, text: string, href?: string) => {
    const s = st.current
    const now = performance.now()
    if (['carry', 'fall', 'wait', 'enter', 'walk'].includes(s.state) || menuOpen.current) {
      queue.current.push({ kind, text, href })
      return
    }
    s.act = now
    if (kind === 'grade_good' || kind === 'praise') {
      s.state = 'cheer'
      s.until = now + 1800
    } else if (kind === 'grade_bad') {
      s.state = 'sad'
      s.until = now + 3200
    } else {
      s.state = 'wave'
      s.until = now + 2200
    }
    if (mode === 'hide') s.tx = s.x // выходит из-за карточки и стоит на виду
    sayTextRef.current(text, { href, ms: 5200 })
  }, [mode])
  const reactRef = useRef(react)
  useEffect(() => {
    reactRef.current = react
  }, [react])

  // конфетти — только в режиме «Все» (в «Спокойно» лишнее движение по экрану не показываем)
  const party = useCallback(() => {
    if (document.documentElement.dataset.anim === 'calm') return
    setConfetti((c) => c + 1)
  }, [])
  // найден секрет: после основной реплики — «Секрет найден: N из 6», за все — праздник
  const secret = useCallback((id: SecretId) => {
    const r = markSecret(id)
    if (!r.isNew) return
    setSecretsN(r.n)
    setTimeout(() => {
      if (r.n >= r.total) {
        sayRef.current(['robo.secrets_all'], undefined, { ms: 4800 })
        party()
      } else sayRef.current(['robo.secret_found'], { n: r.n, total: r.total }, { ms: 3200 })
    }, 2900)
  }, [party])
  const secretRef = useRef(secret)
  const partyRef = useRef(party)
  const tRef = useRef(t)
  useEffect(() => {
    secretRef.current = secret
    partyRef.current = party
    tRef.current = t
  }, [secret, party, t])

  // печатают в поле ввода — робот в капюшоне печатает на ноутбуке; пароль — отворачивается (shy).
  // Содержимое не читаем: только то, что нажата клавиша. Робот не говорит и не ходит — чтобы не отвлекать.
  useEffect(() => {
    if (!on) return
    const onType = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (!el) return
      // печать в текстовом поле или просто на странице (курсор не в поле); не считаем кнопки, ссылки,
      // списки и галочки — там пробел/Enter нажимают кнопку, а не «печатают»
      const isField = el.isContentEditable || el.tagName === 'TEXTAREA' ||
        (el.tagName === 'INPUT' && /^(text|search|email|url|tel|number|password|)$/.test((el as HTMLInputElement).type))
      const isPage = el === document.body || el === document.documentElement || !el.closest('button, a, select, input, [role="button"], [role="menuitem"], [role="dialog"]')
      if (!(isField || isPage) || e.metaKey || e.ctrlKey || e.altKey || (e.key.length !== 1 && e.key !== 'Backspace')) return
      const s = st.current
      const now = performance.now()
      if (!arrived.current || menuOpen.current || poemOpen.current) return
      // гуляет, спит, задумался — всё бросает и садится за ноутбук; не трогаем только, пока его несут,
      // он падает, ещё не пришёл, даёт пять или читает стих
      if (['wait', 'enter', 'carry', 'fall', 'five', 'read'].includes(s.state)) return
      if (s.state === 'walk') {
        s.tx = s.x
        s.ty = s.y
      }
      thinkAt.current = Math.max(thinkAt.current, now + 30000) // пока печатают — не философствует
      s.act = now
      if ((el as HTMLInputElement).type === 'password') {
        // пароль: на главной закрывает глаза руками (с места не убегает); в профиле просто не подглядывает
        if (mode === 'hide' && s.spot && s.state !== 'shy') {
          s.state = 'shy'
          s.until = now + 1800
          s.tx = s.x
        }
        return
      }
      if (s.state !== 'hack') {
        s.state = 'hack'
        if (!hackGreeted.current) {
          hackGreeted.current = true
          sayRef.current(['robo.hack_hi'], undefined, { ms: 2200 })
        }
      }
      s.until = now + 2600 // перестали печатать ~2,6 с — снимает капюшон
    }
    window.addEventListener('keydown', onType, true)
    return () => window.removeEventListener('keydown', onType, true)
  }, [on, mode])

  // клавиатура: ↑↑↓↓←→←→BA — дискотека, «narxoz» — радость (не считаем набор в полях ввода)
  useEffect(() => {
    if (!on) return
    const track = secretKeyTracker()
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return
      const hit = track(e.key, e.code)
      if (!hit || !arrived.current) return
      const s = st.current
      const now = performance.now()
      menuOpen.current = false
      setMenu(null)
      s.act = now
      if (mode === 'hide') s.tx = s.x
      if (hit === 'individ') {
        // Индивид: первый раз — робот удивляется, дальше — позвать / отпустить
        const was = individState()
        const next = was !== true
        setIndivid(next)
        setIndividOn(next)
        s.state = next ? 'think' : 'sad'
        s.until = now + 2600
        sayRef.current([next ? (was === null ? 'robo.individ_hi' : 'robo.individ_back') : 'robo.individ_bye'], undefined, { ms: 4200 })
        return
      }
      if (hit === 'konami') {
        s.state = 'dance'
        s.until = now + 6000
        discoUntil.current = now + 6000
        sayRef.current(['robo.disco'], undefined, { ms: 4000 })
      } else if (hit === 'okc') {
        // OK Computer: робот «сбоит», потом отвечает фразой с названием песни; без конфетти — настроение другое
        s.state = 'think'
        s.until = now + 3800
        glitchUntil.current = now + 1400
        sayRef.current(['robo.okc1', 'robo.okc2', 'robo.okc3', 'robo.okc4'], undefined, { ms: 4200 })
        secretRef.current(hit)
        return
      } else {
        s.state = 'cheer'
        s.until = now + 2200
        sayRef.current(['robo.word1', 'robo.word2'], undefined, { ms: 3200 })
      }
      party()
      secretRef.current(hit)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [on, mode, party])

  // события с сервера: показываем то, что ещё не видели на этом устройстве
  useEffect(() => {
    if (!on || !feed?.events?.length) return
    const seen = new Set(readSeen())
    for (const e of feed.events) {
      if (seen.has(e.id)) continue
      markSeen(e.id)
      queue.current.push({ kind: e.kind, text: e.text, href: e.href })
    }
  }, [on, feed])

  // живые уведомления (колокольчик шлёт «robo-react») и смена внешнего вида
  useEffect(() => {
    if (!on) return
    const texts: Record<ReactKind, Parameters<typeof t>[0]> = {
      grade_good: 'robo.ev_grade_new', grade_ok: 'robo.ev_grade_new', grade_bad: 'robo.ev_grade_new', grade_new: 'robo.ev_grade_new',
      praise: 'robo.ev_praise', canteen: 'robo.ev_canteen', task: 'robo.ev_task',
    }
    const onReact = (e: Event) => {
      const d = (e as CustomEvent<RoboReact>).detail
      if (!d || !(d.kind in texts)) return
      const kind = d.kind === 'grade_new' ? 'grade_ok' : d.kind
      if (arrived.current) reactRef.current(kind, t(texts[d.kind]), d.href)
      else queue.current.push({ kind, text: t(texts[d.kind]), href: d.href })
    }
    const onSkin = () => {
      const s = st.current
      if (!arrived.current || !['peek', 'pause', 'wave', 'sleep'].includes(s.state)) return
      s.state = 'cheer'
      s.until = performance.now() + 1000
      s.act = performance.now()
      if (mode === 'hide') s.tx = s.x
      sayRef.current(['robo.style1', 'robo.style2', 'robo.style3'])
    }
    window.addEventListener('robo-react', onReact)
    window.addEventListener('robo-skin-change', onSkin)
    return () => {
      window.removeEventListener('robo-react', onReact)
      window.removeEventListener('robo-skin-change', onSkin)
    }
  }, [on, t, mode])

  // меню: закрыть по Esc или по нажатию мимо
  const closeMenu = useCallback(() => {
    menuOpen.current = false
    setMenu(null)
  }, [])
  useEffect(() => {
    if (!menu) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeMenu()
    const onDown = (e: PointerEvent) => {
      const el = e.target as HTMLElement
      if (!el.closest('.robo-help') && !el.closest('.robo-hit')) closeMenu()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onDown)
    const tm = setTimeout(closeMenu, 15000)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onDown)
      clearTimeout(tm)
    }
  }, [menu, tipIdx, closeMenu])

  // места, где можно спрятаться: края карточек на главной
  const findSpots = useCallback((): Spot[] => {
    const el = root.current
    const stage = el?.parentElement
    if (!el || !stage) return []
    const sr = stage.getBoundingClientRect()
    const cards = Array.from(stage.querySelectorAll<HTMLElement>('[class*="rounded"]')).filter((c) => {
      if (c.closest('.robo')) return false
      const r = c.getBoundingClientRect()
      const bg = getComputedStyle(c).backgroundColor
      return r.width >= 150 && r.height >= 64 && r.height <= 520 && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent'
    })
    const spots: Spot[] = []
    for (const c of cards) {
      const r = c.getBoundingClientRect()
      const y = r.bottom - sr.top - H + 6 // стоит на уровне низа карточки
      if (y < 0) continue
      // выглядывает из-за правого края / из-за левого края
      spots.push({ x: r.right - sr.left - W * 0.42, y, hideX: r.right - sr.left - W * 0.95, dir: 1 })
      if (r.left - sr.left > W * 0.5) spots.push({ x: r.left - sr.left - W * 0.58, y, hideX: r.left - sr.left - W * 0.05, dir: -1 })
    }
    return spots.slice(0, 14)
  }, [])

  useEffect(() => {
    if (!on) return
    const el = root.current
    if (!el) return
    const s = st.current
    let raf = 0
    let alive = true
    let px = -9999
    let greeted = false
    let py = -9999

    const vw = () => window.innerWidth
    // низ видимой области: на iPhone панель Safari перекрывает часть innerHeight — берём visualViewport
    const groundY = () => {
      const vv = window.visualViewport
      const h = vv ? Math.min(window.innerHeight, vv.offsetTop + vv.height) : window.innerHeight
      return h - H - (vw() < 640 ? 12 : 6)
    }
    // не останавливаться под плавающими кнопками справа (анимации/тема)
    const blocked = (x: number) => {
      const r = document.querySelector('.floating-tools')?.getBoundingClientRect()
      return !!r && r.bottom > groundY() - 10 && x < r.right + 8 && x + W > r.left - 8
    }
    const strollX = () => {
      for (let i = 0; i < 8; i++) {
        const x = 12 + Math.random() * Math.max(10, vw() - W - 24)
        if (!blocked(x)) return x
      }
      return 12
    }

    const pickSpot = () => {
      s.spots = findSpots()
      if (!s.spots.length) return null
      const others = s.spots.filter((p) => p !== s.spot)
      return others[Math.floor(Math.random() * others.length)] || s.spots[0]
    }

    const goto = (x: number, y: number, next: RState) => {
      s.tx = x
      s.ty = y
      s.state = 'walk'
      s.until = 0
      s.after = next
      s.dir = x >= s.x ? 1 : -1
    }

    // старт: до выхода робот стоит за краем и никуда не идёт
    s.state = 'wait'
    if (mode === 'hide') {
      setTimeout(() => {
        const all = findSpots()
        if (!all.length || !alive) return
        // приходит справа, из-за края колонки, и сразу прячется за ближайшую карточку
        const right = all.filter((p) => p.dir === 1)
        const sp = (right.length ? right : all)[Math.floor(Math.random() * Math.min(2, (right.length ? right : all).length))]
        s.spots = all
        s.spot = sp
        s.x = (el.parentElement?.clientWidth ?? window.innerWidth) + 24
        s.y = sp.y
        goto(sp.x, sp.y, 'peek')
      }, 1200)
    } else {
      s.x = -W - 10
      s.y = groundY()
      goto(strollX(), groundY(), 'pause')
    }

    let sr = el.parentElement?.getBoundingClientRect() ?? new DOMRect()
    const updSr = () => {
      if (mode === 'hide') sr = el.parentElement?.getBoundingClientRect() ?? sr
    }
    const srTimer = setInterval(updSr, 700)
    window.addEventListener('scroll', updSr, { passive: true, capture: true })

    const onMove = (e: PointerEvent) => {
      px = e.clientX
      py = e.clientY
      if (e.pointerType === 'mouse') activity()
    }
    window.addEventListener('pointermove', onMove, { passive: true })

    // любое действие человека: будит спящего робота
    const activity = () => {
      const now = performance.now()
      s.act = now
      if (s.state === 'sleep') {
        s.wokeAt = now
        s.state = 'wave'
        s.until = now + 1800
        sayRef.current(['robo.wake1', 'robo.wake2'])
      }
    }
    const onDown = () => activity()
    window.addEventListener('pointerdown', onDown, { passive: true })
    window.addEventListener('keydown', onDown)
    // быстрая прокрутка — подпрыгивает
    let lastScroll = window.scrollY
    let lastScrollT = performance.now()
    const onScrollHop = () => {
      const now = performance.now()
      const v = Math.abs(window.scrollY - lastScroll) / Math.max(16, now - lastScrollT)
      lastScroll = window.scrollY
      lastScrollT = now
      activity()
      if (mode === 'stroll' && v > 2.2 && now > s.hopAt && (s.state === 'pause' || s.state === 'walk')) {
        s.hopAt = now + 4000
        s.state = 'cheer'
        s.until = now + 650
      }
    }
    window.addEventListener('scroll', onScrollHop, { passive: true })
    s.act = performance.now()
    thinkAt.current = performance.now() + 15000 + Math.random() * 10000

    // засчитать «нашёл» в прятках (счётчик на этом устройстве)
    const found = () => {
      let n = 1
      try {
        n = (Number(localStorage.getItem('robo-found')) || 0) + 1
        localStorage.setItem('robo-found', String(n))
      } catch {}
      if (FOUND_BADGES.includes(n)) {
        s.state = 'cheer'
        s.until = performance.now() + 1800
        sayRef.current(['robo.found_badge'], { n }, { ms: 3600 })
      } else sayRef.current(['robo.found_n'], { n })
    }

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      // вкладка скрыта, идёт заставка или открыто окно логотипа — робот ждёт и не тратит кадры
      const html = document.documentElement
      if (document.hidden || html.dataset.splash === 'play' || html.classList.contains('intro-open')) {
        s.last = now
        return
      }
      const dt = Math.min(0.05, (now - (s.last || now)) / 1000)
      s.last = now
      if (s.state === 'wait') return
      const ox = mode === 'hide' ? sr.left : 0
      const oy = mode === 'hide' ? sr.top : 0
      const cx = ox + s.x + W / 2
      const cy = oy + s.y + H * 0.35

      // глаза и голова следят за курсором
      const target = px > -999 ? Math.max(-1, Math.min(1, (px - cx) / 260)) : Math.sin(now / 1700) * 0.6
      s.look += (target - s.look) * Math.min(1, dt * 6)

      // прятки: курсор слишком близко (на главной)
      if (!menuOpen.current && mode === 'hide' && (s.state === 'peek' || s.state === 'pause') && s.spot && Math.hypot(px - cx, py - cy) < 120) {
        const caught = escapes.current >= 2
        s.state = 'shy'
        s.until = now + (caught ? 1600 : 2600)
        if (caught) {
          // сдался: смущается на месте и ждёт нажатия
          s.tx = s.x
          if (!hinted.current) {
            hinted.current = true
            found()
          }
        } else {
          s.tx = s.spot.hideX
          escapes.current++
        }
      }
      // пока открыто меню — стоит и машет, никуда не уходит
      if (menuOpen.current) {
        s.state = 'wave'
        s.until = now + 1000
        s.nextMove = now + 6000
      }

      if (mode === 'stroll') {
        const g = groundY()
        // открыта клавиатура (видимая область сильно меньше окна) — прячемся, чтобы не мешать
        const vv = window.visualViewport
        el.style.visibility = vv && vv.height < window.innerHeight * 0.72 && s.state !== 'carry' ? 'hidden' : ''
        if (s.state === 'fall') {
          // падение после того, как отпустили
          s.vy += 2600 * dt
          s.y += s.vy * dt
          if (s.y >= g) {
            s.y = g
            s.vy = 0
            if (flung.current) {
              // бросили с размаху — приземлился, но голова кружится
              flung.current = false
              s.state = 'dizzy'
              s.until = now + 3200
              sayRef.current(['robo.dizzy1', 'robo.dizzy2'])
              secretRef.current('fling')
            } else {
              s.state = 'cheer'
              s.until = now + 900
              sayRef.current(['robo.drop1', 'robo.drop2'])
            }
          }
        } else if (s.state !== 'carry') {
          // земля могла сдвинуться (панель Safari, поворот) — плавно встаём на неё
          s.ty = g
          if (s.state !== 'walk' && Math.abs(s.y - g) > 0.5) s.y += (g - s.y) * Math.min(1, dt * 8)
          // ушёл за край (поворот экрана и т. п.) — возвращается
          if (s.state === 'pause' && (s.x < 0 || s.x > vw() - W)) goto(Math.min(Math.max(12, s.x), vw() - W - 12), g, 'pause')
          // без дела долго — засыпает (ночью быстрее)
          if (s.state === 'pause' && now - s.act > (night() ? 10000 : 25000)) {
            s.state = 'sleep'
            sayRef.current(['robo.zzz'])
          }
        }
      }

      // короткие эмоции закончились — возвращаемся к своим делам
      if ((s.state === 'cheer' || s.state === 'wave' || s.state === 'sad' || s.state === 'dance' || s.state === 'dizzy' || s.state === 'think' || s.state === 'hack' || (s.state === 'read' && !poemOpen.current)) && now > s.until && !menuOpen.current) {
        if (mode === 'hide') {
          // выходил из-за карточки целиком — возвращается в укрытие шагом
          if (s.spot && Math.abs(s.x - s.spot.x) > 2) goto(s.spot.x, s.spot.y, 'peek')
          else {
            s.state = s.spot ? 'peek' : 'pause'
            if (s.spot) s.dir = s.spot.dir
          }
        } else if (s.state !== 'wave') {
          s.state = 'pause'
          s.until = now + 1200
        }
      }

      if (s.state === 'carry' || s.state === 'fall' || s.state === 'sleep' || s.state === 'five') {
        // позицию задаёт палец/падение; во сне и с поднятой ладонью стоит на месте
      } else if (s.state === 'walk' || s.state === 'enter' || s.state === 'shy') {
        const dx = s.tx - s.x
        const dy = s.ty - s.y
        const dist = Math.hypot(dx, dy)
        const sp = (s.state === 'shy' ? SPEED * 2.2 : SPEED) * dt
        if (dist > 1) {
          s.x += (dx / dist) * Math.min(sp, dist)
          s.y += (dy / dist) * Math.min(sp, dist)
          if (s.state !== 'shy') s.dir = dx >= 0 ? 1 : -1
        } else if (s.state === 'walk' || s.state === 'enter') {
          s.state = s.after
          s.until = now + 2500 + Math.random() * 3000
          s.nextMove = now + 9000 + Math.random() * 9000
          if (s.state === 'peek' && s.spot) s.dir = s.spot.dir
        }
        if (s.state === 'shy' && now > s.until && s.spot) {
          // осторожно выглядывает обратно
          s.state = 'walk'
          s.tx = s.spot.x
          s.ty = s.spot.y
          s.after = 'peek'
        }
      } else if (mode === 'hide' && s.state === 'peek' && now > s.nextMove && !queue.current.length) {
        const sp = pickSpot()
        if (sp) {
          s.spot = sp
          escapes.current = 0 // новое укрытие — прятки заново
          hinted.current = false
          goto(sp.x, sp.y, 'peek')
        }
      } else if (mode === 'stroll' && (s.state === 'pause' || s.state === 'wave') && now > s.until && !queue.current.length) {
        goto(strollX(), groundY(), Math.random() < 0.3 ? 'wave' : 'pause')
      }

      // дошёл до места — можно реагировать на накопившиеся события (по одному, с паузой)
      if ((s.state === 'peek' || s.state === 'pause') && !menuOpen.current) {
        if (!arrived.current) {
          arrived.current = true
          s.hopAt = Math.max(s.hopAt, now + 700)
          // особые поводы — в очередь, как события: по одному, с паузой
          const h = holidayToday()
          if (h && holidayOnce(h)) {
            queue.current.unshift({ kind: 'praise', text: tRef.current(`robo.hol_${h}` as Parameters<typeof t>[0]) })
            setTimeout(() => partyRef.current(), 900)
          }
          if (owlHour()) queue.current.push({ kind: 'grade_ok', text: tRef.current('robo.owl'), secret: 'owl' })
          if (goldenVisit()) queue.current.push({ kind: 'praise', text: tRef.current('robo.golden'), secret: 'golden' })
        }
        if (queue.current.length && now > s.hopAt) {
          const ev = queue.current.shift()!
          s.hopAt = now + 5600
          reactRef.current(ev.kind, ev.text, ev.href)
          if (ev.secret) secretRef.current(ev.secret)
        }
      }

      // первый раз дошёл — здоровается по времени суток (раз за визит)
      if (mode === 'stroll' && s.state === 'pause' && !greeted && !queue.current.length) {
        greeted = true
        try {
          if (!sessionStorage.getItem('robo-greet')) {
            sessionStorage.setItem('robo-greet', '1')
            setTimeout(() => sayRef.current([night() ? 'robo.night' : `splash.${greetNow()}`]), 400)
          }
        } catch {}
      }

      // без дела — иногда задумывается и философствует (не во сне, не при меню и не во время стиха)
      if (arrived.current && !menuOpen.current && !poemOpen.current && !queue.current.length && (s.state === 'peek' || s.state === 'pause') && now > thinkAt.current) {
        thinkAt.current = now + 45000 + Math.random() * 45000
        s.state = 'think'
        s.until = now + 4600
        sayRef.current(['robo.think1', 'robo.think2', 'robo.think3', 'robo.think4', 'robo.think5', 'robo.think6', 'robo.think7', 'robo.think8', 'robo.think9'], undefined, { ms: 4400 })
      }

      // на главной: при меню и эмоциях робот целиком выходит из-за карточки (а не стоит обрезанный на её краю);
      // куда — в сторону, где выглядывал; не дальше краёв видимой области
      if (mode === 'hide' && s.spot && (menuOpen.current || ['dance', 'five', 'cheer', 'sad', 'wave', 'dizzy', 'read'].includes(s.state))) {
        const out = s.spot.dir === 1 ? s.spot.x + W * 0.5 : s.spot.x - W * 0.5
        const minX = 0
        const maxX = Math.max(minX, window.innerWidth - sr.left - W - 8)
        const fx = Math.min(Math.max(out, minX), maxX)
        s.x += (fx - s.x) * Math.min(1, dt * 9)
        s.tx = s.x
        s.dir = s.spot.dir
      }

      const walking = s.state === 'walk' || s.state === 'enter' || (s.state === 'shy' && Math.abs(s.tx - s.x) > 1)
      el.style.transform = `translate3d(${s.x}px, ${s.y}px, 0)`
      el.style.setProperty('--look', (s.look * (s.dir === -1 ? -1 : 1)).toFixed(3))
      el.dataset.dir = s.dir === -1 ? 'l' : 'r'
      el.dataset.state = s.state === 'enter' ? 'walk' : walking ? 'walk' : s.state
      el.toggleAttribute('data-disco', now < discoUntil.current)
      el.toggleAttribute('data-glitch', now < glitchUntil.current)
      // на главной во время эмоций и меню робот выходит перед карточкой, иначе танца не видно
      el.toggleAttribute('data-front', mode === 'hide' && (menuOpen.current || ['dance', 'five', 'cheer', 'sad', 'wave', 'dizzy', 'think', 'read'].includes(s.state)))
    }
    raf = requestAnimationFrame(frame)

    let lastW = window.innerWidth
    const onResize = () => {
      updSr()
      if (mode === 'hide') {
        if (s.state === 'wait') return
        const spots = findSpots()
        if (!spots.length) return
        s.spots = spots
        const cur = s.spot
        const near = cur ? spots.reduce((a, b) => (Math.hypot(b.x - cur.x, b.y - cur.y) < Math.hypot(a.x - cur.x, a.y - cur.y) ? b : a)) : spots[0]
        const moved = !cur || Math.abs(near.x - cur.x) > 2 || Math.abs(near.y - cur.y) > 2
        s.spot = near
        if (moved && window.innerWidth !== lastW) goto(near.x, near.y, 'peek')
        else if (moved && (s.state === 'peek' || s.state === 'pause')) {
          s.x = near.x
          s.y = near.y
        } else if (s.state === 'walk') {
          s.tx = near.x
          s.ty = near.y
        }
        lastW = window.innerWidth
      } else {
        // высоту подхватывает сам кадр (плавно); по ширине — не выходить за край
        s.x = Math.min(Math.max(8, s.x), vw() - W - 8)
        if (s.state === 'walk') s.tx = Math.min(Math.max(8, s.tx), vw() - W - 8)
      }
    }
    window.addEventListener('resize', onResize)
    return () => {
      alive = false
      cancelAnimationFrame(raf)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('keydown', onDown)
      window.removeEventListener('scroll', onScrollHop)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('scroll', updSr, { capture: true })
      clearInterval(srTimer)
    }
  }, [on, mode, findSpots])

  // стих: робот достаёт книжку, карточка со строками — над ним (или под ним, если сверху мало места)
  const poemTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const closePoem = useCallback((thanks = false) => {
    clearTimeout(poemTimer.current)
    stopSpeaking()
    setSpeaking(false)
    poemOpen.current = false
    setPoem(null)
    const s = st.current
    if (s.state === 'read') {
      s.state = thanks ? 'cheer' : 'wave'
      s.until = performance.now() + 1400
    }
    if (thanks) sayRef.current(['robo.poem_done'])
  }, [])
  useEffect(() => {
    if (!poem) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closePoem()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [poem, closePoem])

  // нажали на вкладку/ссылку портала — робот запрыгивает в неё (переход идёт как обычно, без задержки)
  useEffect(() => {
    if (!on) return
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = (e.target as HTMLElement | null)?.closest?.('a[href]') as HTMLAnchorElement | null
      if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return
      const href = a.getAttribute('href') || ''
      if (!href.startsWith('/') || href.startsWith('//')) return // только страницы портала
      const path = href.split(/[?#]/)[0]
      if (path === window.location.pathname) return // та же страница (якорь, фильтр) — робот остаётся
      const el = root.current
      if (!el || away || st.current.state === 'wait' || st.current.state === 'carry') return
      closeMenu()
      setBubble(null)
      if (poemOpen.current) closePoem()
      jumpInto(el, a.getBoundingClientRect())
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [on, away, closeMenu, closePoem])

  // переход из меню робота или из его реплики: он подпрыгивает и улетает вверх
  const leaveTo = (href: string) => {
    if (root.current && href.split(/[?#]/)[0] !== window.location.pathname) jumpInto(root.current, null)
    if (href.split('#')[0] !== location.pathname + location.search) window.dispatchEvent(new Event('nav-start')) // полоска загрузки сверху
    router.push(href)
  }

  // после пьесы: в профиле (робот гуляет) раз в 45–80 с — короткий разговор с Индивидом
  useEffect(() => {
    if (!on || mode !== 'stroll' || !individ || !playDone || play || away) return
    const timers: ReturnType<typeof setTimeout>[] = []
    let lineId = 0
    const run = () => {
      if (!arrived.current || menuOpen.current || poemOpen.current) return
      let n = 0
      try {
        n = Number(localStorage.getItem('individ-talk') || 0) % TALK_START.length
        localStorage.setItem('individ-talk', String(n + 1))
      } catch {}
      const keys = talkKeys(n)
      keys.forEach((k, j) => {
        timers.push(
          setTimeout(() => {
            if (TALK_WHO[n][j] === 'r') sayRef.current([k], undefined, { ms: 4200 })
            else {
              lineId += 1
              const id = lineId
              setIndLine({ text: tRef.current(k as Parameters<typeof t>[0]), id })
              timers.push(setTimeout(() => setIndLine((l) => (l?.id === id ? null : l)), 4200))
            }
          }, j * 4600),
        )
      })
    }
    const loop = () => {
      timers.push(
        setTimeout(() => {
          run()
          loop()
        }, 45000 + Math.random() * 35000),
      )
    }
    timers.push(setTimeout(run, 12000)) // первый разговор — вскоре после захода
    loop()
    return () => timers.forEach(clearTimeout)
  }, [on, mode, individ, playDone, play, away])

  // таймеры нажатий не должны пережить робота; голос — тоже
  useEffect(() => () => {
    clearTimeout(tapTimer.current)
    clearTimeout(press.current.timer)
    stopSpeaking()
  }, [])


  if (!on) return null

  function readPoem() {
    const s = st.current
    closeMenu()
    setBubble(null)
    stopSpeaking()
    setSpeaking(false)
    const r = root.current?.getBoundingClientRect()
    if (!r) return
    // по очереди: каждый раз следующий стих (первый — случайный)
    poemIdx.current = poemIdx.current < 0 ? Math.floor(Math.random() * POEMS.length) : (poemIdx.current + 1) % POEMS.length
    const p = POEMS[poemIdx.current]
    poemOpen.current = true
    s.state = 'read'
    s.act = performance.now()
    s.until = performance.now() + 60000
    thinkAt.current = performance.now() + 60000 // после стиха не философствует сразу
    const below = r.top < 260
    const id = Date.now()
    setPoem({ idx: poemIdx.current, id, below, x: Math.min(Math.max(r.left + r.width / 2, 170), window.innerWidth - 170), y: below ? r.bottom + 10 : r.top + 4 })
    // сам закрывается через ~8 с после последней строки (если не включили голос)
    clearTimeout(poemTimer.current)
    poemTimer.current = setTimeout(() => closePoem(true), 900 + p.lines.length * lineMs(p) + 8000)
  }

  // одно нажатие: меню с подсказками (или просто «привет», если недавно сказали «Пока»)
  function poke() {
    const s = st.current
    if (declined.current) {
      pokes.current++
      if (pokes.current >= 5) {
        declined.current = false
        pokes.current = 0
      } else {
        if (mode === 'hide' && s.spot && s.state === 'peek') {
          say(['robo.shy1', 'robo.shy2', 'robo.shy3', 'robo.shy4'])
          s.state = 'shy'
          s.until = performance.now() + 3200
          s.tx = s.spot.hideX
        } else {
          say(['robo.hi1', 'robo.hi2', 'robo.hi3'])
          s.state = 'wave'
          s.until = performance.now() + 2200
        }
        return
      }
    }
    if (menuOpen.current) return closeMenu()
    const r = root.current?.getBoundingClientRect()
    if (!r) return
    setBubble(null)
    menuOpen.current = true
    s.state = 'wave'
    s.until = performance.now() + 1000
    if (mode === 'hide') {
      // выходит из-за карточки, чтобы его было видно рядом с меню
      s.tx = s.x
      s.ty = s.y
    }
    // меню над роботом, а если сверху мало места — под ним
    const below = r.top < 230
    setMenu({ x: Math.min(Math.max(r.left + r.width / 2, 162), window.innerWidth - 162), y: below ? r.bottom + 10 : r.top + 4, below })
  }

  // два нажатия — танец, три — щекотно
  function dance() {
    const s = st.current
    closeMenu()
    s.state = 'dance'
    s.until = performance.now() + 2600
    s.act = performance.now()
    if (mode === 'hide') s.tx = s.x
    say(['robo.dance1', 'robo.dance2', 'robo.dance3'])
  }
  function tickle() {
    const s = st.current
    closeMenu()
    s.state = 'cheer'
    s.until = performance.now() + 1500
    say(['robo.tickle1', 'robo.tickle2', 'robo.tickle3'])
  }

  function onTap() {
    const s = st.current
    const now = performance.now()
    // только что разбудили этим же касанием (pointerdown) — само нажатие уже «потрачено» на пробуждение
    if (s.state === 'sleep' || now - s.wokeAt < 400) return
    // открыт стих — нажатие на робота просто закрывает его
    if (poemOpen.current) return closePoem()
    // 7 нажатий за 2,5 с — голова кружится (поверх танца и щекотки)
    rapid.current = [...rapid.current.filter((x) => now - x < 2500), now]
    if (rapid.current.length >= 7) {
      rapid.current = []
      dizzyTaps.current = 0
      taps.current = []
      clearTimeout(tapTimer.current)
      closeMenu()
      s.state = 'dizzy'
      s.until = now + 3200
      s.act = now
      if (mode === 'hide') s.tx = s.x
      say(['robo.dizzy1', 'robo.dizzy2'])
      secret('dizzy')
      return
    }
    if (s.state === 'dizzy') {
      // на телефоне нельзя набрать «индивид» — зато можно не останавливаться: 12 быстрых нажатий подряд
      dizzyTaps.current += 1
      if (dizzyTaps.current >= 5) {
        dizzyTaps.current = 0
        rapid.current = []
        const was = individState()
        const next = was !== true
        setIndivid(next)
        setIndividOn(next)
        s.state = next ? 'think' : 'sad'
        s.until = now + 2600
        say([next ? (was === null ? 'robo.individ_hi' : 'robo.individ_back') : 'robo.individ_bye'])
      }
      return
    }
    const last = taps.current[taps.current.length - 1]
    if (last && now - last > 420) taps.current = []
    taps.current.push(now)
    clearTimeout(tapTimer.current)
    const n = taps.current.length
    if (n === 1) {
      // ждём чуть-чуть: вдруг это двойное нажатие
      tapTimer.current = setTimeout(() => {
        taps.current = []
        poke()
      }, 280)
    } else if (n === 2) dance()
    else {
      taps.current = []
      tickle()
    }
  }

  // «дай пять»: держат палец на роботе — он поднимает ладонь; отпустили — хлопок
  function startPress() {
    clearTimeout(press.current.timer)
    press.current.timer = setTimeout(() => {
      const s = st.current
      if (drag.current?.moved || s.state === 'sleep' || s.state === 'carry') return
      press.current.five = true
      closeMenu()
      s.state = 'five'
      if (mode === 'hide') s.tx = s.x
      say(['robo.five_wait'], undefined, { ms: 6000 })
    }, 480)
  }
  function endPress(cancel = false) {
    clearTimeout(press.current.timer)
    if (!press.current.five) return false
    press.current.five = false
    const s = st.current
    justDragged.current = true // click после отпускания — это не нажатие
    setTimeout(() => (justDragged.current = false), 400)
    if (cancel) {
      s.state = mode === 'hide' && s.spot ? 'peek' : 'pause'
      setBubble(null)
      return true
    }
    s.state = 'cheer'
    s.until = performance.now() + 1100
    s.act = performance.now()
    setBurst((b) => b + 1)
    say(['robo.five_done1', 'robo.five_done2'])
    return true
  }

  const hrefOf = safeHref(tip?.href)

  return (
    <div
      ref={root}
      className={`robo robo-${mode}${away ? ' robo-away' : ''}${golden ? ' robo-golden' : ''}`}
      style={{ position: mode === 'hide' ? 'absolute' : 'fixed', left: 0, top: 0, width: W, height: H, transform: `translate3d(${-W - 40}px, 0, 0)` }}
    >
      <button
        type="button"
        className="robo-hit"
        onClick={() => {
          if (justDragged.current) return void (justDragged.current = false) // это был перенос или «пять», а не нажатие
          onTap()
        }}
        onContextMenu={(e) => e.preventDefault()} // долгое нажатие на телефоне — «пять», а не меню браузера
        onPointerDown={(e) => {
          drag.current = { sx: e.clientX, sy: e.clientY, moved: false }
          e.currentTarget.setPointerCapture(e.pointerId)
          startPress()
        }}
        onPointerMove={(e) => {
          const d = drag.current
          if (!d) return
          const s = st.current
          if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 8) {
            d.moved = true
            if (press.current.five) endPress(true)
            clearTimeout(press.current.timer)
            if (mode !== 'stroll') return
            s.state = 'carry'
            closeMenu()
            setBubble(null)
          }
          if (d.moved && mode === 'stroll') {
            fling.current = [...fling.current.filter((p) => e.timeStamp - p.t < 120), { x: e.clientX, y: e.clientY, t: e.timeStamp }]
            s.x = Math.min(Math.max(0, e.clientX - W / 2), window.innerWidth - W)
            s.y = Math.min(Math.max(56, e.clientY - H * 0.3), window.innerHeight - H)
          }
        }}
        onPointerUp={() => {
          const d = drag.current
          drag.current = null
          if (endPress()) return
          if (!d?.moved || mode !== 'stroll') return
          justDragged.current = true
          setTimeout(() => (justDragged.current = false), 400) // если click так и не пришёл
          // скорость за последние ~0,1 с: больше 1,8 px/мс — это бросок
          const pts = fling.current
          fling.current = []
          if (pts.length > 1) {
            const a = pts[0]
            const b = pts[pts.length - 1]
            flung.current = Math.hypot(b.x - a.x, b.y - a.y) / Math.max(1, b.t - a.t) > 1.8
          }
          const s = st.current
          s.state = 'fall'
          s.vy = 0
          s.act = performance.now()
        }}
        onPointerCancel={() => {
          endPress(true)
          if (drag.current?.moved && mode === 'stroll') {
            st.current.state = 'fall'
            st.current.vy = 0
          }
          drag.current = null
        }}
        aria-label={t('robo.label')}
        aria-haspopup="dialog"
        aria-expanded={!!menu}
      >
        <span className="robo-3d">
          <RobotSvg />
        </span>
        {winter && (
          <span className="robo-snow" aria-hidden>
            {Array.from({ length: 6 }, (_, i) => <i key={i} style={{ '--i': i } as React.CSSProperties} />)}
          </span>
        )}
        {burst > 0 && (
          <span key={burst} className="robo-burst" aria-hidden>
            {Array.from({ length: 8 }, (_, i) => <i key={i} style={{ '--a': `${i * 45}deg` } as React.CSSProperties} />)}
          </span>
        )}
      </button>
      {confetti > 0 && createPortal(<Confetti burst={confetti} count={34} />, document.body)}
      {poem &&
        createPortal(
          <div key={poem.id} className="robo-help robo-poem" data-below={poem.below || undefined} style={{ left: poem.x, top: poem.y }} role="dialog" aria-label={POEMS[poem.idx].title}>
            <p className="robo-help-k">{t('robo.poem_k')}</p>
            <p className="robo-poem-title">«{POEMS[poem.idx].title}»</p>
            {POEMS[poem.idx].author && <p className="robo-poem-author">{POEMS[poem.idx].author}</p>}
            <div className="robo-poem-lines">
              {POEMS[poem.idx].lines.map((line, i) => (
                <p key={i} className="robo-poem-line" style={{ animationDelay: `${0.5 + (i * lineMs(POEMS[poem.idx])) / 1000}s` }}>{line}</p>
              ))}
            </div>
            <div className="robo-help-row">
              {canSpeak() && (
                <button
                  type="button"
                  className="robo-help-yes"
                  onClick={() => {
                    if (speaking) {
                      stopSpeaking()
                      setSpeaking(false)
                      return
                    }
                    clearTimeout(poemTimer.current) // пока читает вслух — карточку не закрываем
                    setSpeaking(true)
                    speakPoem(POEMS[poem.idx], () => {
                      setSpeaking(false)
                      clearTimeout(poemTimer.current)
                      poemTimer.current = setTimeout(() => closePoem(true), 4000)
                    })
                  }}
                >
                  {t(speaking ? 'robo.poem_stop' : 'robo.poem_listen')}
                </button>
              )}
              <button type="button" className="robo-help-no" onClick={readPoem}>{t('robo.poem_next')}</button>
              <button type="button" className="robo-help-no" onClick={() => closePoem()} aria-label={t('robo.poem_close')}>✕</button>
            </div>
          </div>,
          document.body,
        )}
      {bubble &&
        createPortal(
          bubble.href ? (
            <button
              type="button"
              key={bubble.id}
              className="robo-bubble robo-bubble-link"
              data-below={bubble.below || undefined}
              style={{ left: bubble.x, top: bubble.y, animationDuration: `${bubble.ms}ms` }}
              onClick={() => {
                setBubble(null)
                leaveTo(bubble.href!)
              }}
            >
              {bubble.text} <span aria-hidden>→</span>
            </button>
          ) : (
            <span key={bubble.id} className="robo-bubble" role="status" data-below={bubble.below || undefined} style={{ left: bubble.x, top: bubble.y, animationDuration: `${bubble.ms}ms` }}>
              {bubble.text}
            </span>
          ),
          document.body,
        )}
      {menu &&
        tip &&
        createPortal(
          <div className="robo-help" data-below={menu.below || undefined} style={{ left: menu.x, top: menu.y }} role="dialog" aria-label={t('robo.menu_title')}>
            <p className="robo-help-k">
              {t('robo.menu_title')}
              {tips.length > 1 && <span>{(tipIdx % tips.length) + 1}/{tips.length}</span>}
            </p>
            <p key={tipIdx} className="robo-help-q robo-help-tip">{tip.text}</p>
            <div className="robo-help-row">
              {hrefOf && (
                <button
                  type="button"
                  className={ai ? 'robo-help-no robo-help-open' : 'robo-help-yes'}
                  autoFocus
                  onClick={() => {
                    closeMenu()
                    // якорь на этой же странице (подсказка «шапку можно выбрать в профиле») — просто меняем hash,
                    // тогда раздел профиля сам раскроется; иначе обычный переход
                    const [path, hash] = hrefOf.split('#')
                    if (hash && path === window.location.pathname) window.location.hash = hash
                    else leaveTo(hrefOf)
                  }}
                >
                  {t('robo.menu_open')} →
                </button>
              )}
              {tips.length > 1 && (
                <button type="button" className="robo-help-no" autoFocus={!hrefOf} onClick={() => setTipIdx((i) => i + 1)}>
                  {t('robo.menu_more')}
                </button>
              )}
              <button type="button" className="robo-help-no" onClick={readPoem}>
                {t('robo.menu_poem')}
              </button>
            </div>
            <div className="robo-help-row">
              {ai && (
                <button
                  type="button"
                  className="robo-help-yes"
                  onClick={() => {
                    closeMenu()
                    leaveTo('/ai')
                  }}
                >
                  <Sparkles size={15} /> {t('robo.menu_ai')}
                </button>
              )}
              <button
                type="button"
                className="robo-help-no"
                onClick={() => {
                  closeMenu()
                  setTipIdx((i) => i + 1) // в следующий раз — новая подсказка
                  declined.current = true
                  pokes.current = 0
                  say(['robo.help_bye'])
                }}
              >
                {t('robo.menu_bye')}
              </button>
            </div>
          </div>,
          document.body,
        )}
      {individ && !away && !play && (
        <Individ
          line={indLine}
          onPlay={() => {
            setMusic(startMusic())
            setPlay(true)
          }}
        />
      )}
      {play && (
        <IndividPlay
          music={music}
          onClose={(finished) => {
            setPlay(false)
            setMusic(null)
            if (finished) {
              setPlayDone(true)
              try {
                localStorage.setItem('individ-play-done', '1')
              } catch {}
            }
          }}
        />
      )}
    </div>
  )
}
