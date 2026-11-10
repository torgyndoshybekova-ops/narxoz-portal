// Робот «нет связи»: покачивается, моргает, смотрит по сторонам, антенна мигает, отключённый провод болтается.
// Когда связь вернулась (класс .is-back у .offline-screen): втыкает вилку в розетку, радуется и убегает.
export default function OfflineRobot({ size = 220 }: { size?: number }) {
  return (
    <svg viewBox="0 0 240 240" width={size} height={size} aria-hidden className="offline-robot">
      <ellipse cx="120" cy="222" rx="62" ry="8" className="or-shadow" />
      <g className="or-body">
        {/* антенна */}
        <line x1="120" y1="44" x2="120" y2="22" stroke="#4B4A47" strokeWidth="5" strokeLinecap="round" />
        <circle cx="120" cy="18" r="8" className="or-bulb" />
        {/* голова */}
        <rect x="58" y="44" width="124" height="92" rx="28" fill="#fff" stroke="#1C1B1A" strokeWidth="5" />
        <rect x="74" y="62" width="92" height="56" rx="18" fill="#1C1B1A" />
        <g className="or-eyes">
          <g className="or-blink">
            <circle cx="100" cy="90" r="9" fill="#C41230" />
            <circle cx="140" cy="90" r="9" fill="#C41230" />
          </g>
        </g>
        {/* радостные глаза «^^» и улыбка — после починки */}
        <g className="or-happy" stroke="#22C55E" strokeWidth="5" fill="none" strokeLinecap="round">
          <path d="M91 94 q9 -12 18 0" />
          <path d="M131 94 q9 -12 18 0" />
        </g>
        <path className="or-mouth" d="M106 108 q14 -8 28 0" stroke="#C41230" strokeWidth="4" fill="none" strokeLinecap="round" />
        <path className="or-smile" d="M104 104 q16 14 32 0" stroke="#22C55E" strokeWidth="4" fill="none" strokeLinecap="round" />
        {/* уши */}
        <rect x="46" y="76" width="14" height="30" rx="6" fill="#C41230" />
        <rect x="180" y="76" width="14" height="30" rx="6" fill="#C41230" />
        {/* туловище */}
        <rect x="80" y="140" width="80" height="58" rx="18" fill="#fff" stroke="#1C1B1A" strokeWidth="5" />
        <circle cx="120" cy="168" r="11" fill="none" stroke="#C41230" strokeWidth="4" />
        <path d="M120 160 v7" stroke="#C41230" strokeWidth="4" strokeLinecap="round" />
        {/* руки: одна держит отключённый провод */}
        <path d="M80 152 q-22 6 -26 26" stroke="#1C1B1A" strokeWidth="6" fill="none" strokeLinecap="round" />
        <g className="or-arm">
          <path d="M160 152 q24 -4 30 -26" stroke="#1C1B1A" strokeWidth="6" fill="none" strokeLinecap="round" />
          <g className="or-plug">
            <path d="M190 126 q10 30 -8 52 q-14 18 4 34" stroke="#8C877F" strokeWidth="4" fill="none" strokeLinecap="round" />
            <rect x="182" y="110" width="16" height="18" rx="4" fill="#C41230" />
            <rect x="185" y="102" width="3" height="9" rx="1" fill="#4B4A47" />
            <rect x="192" y="102" width="3" height="9" rx="1" fill="#4B4A47" />
          </g>
        </g>
      </g>
      {/* связь вернулась: розетка на стене справа и вилка, вставленная в неё (вне туловища — не качается вместе с ним) */}
      <g className="or-connected">
        <path d="M190 122 q-6 34 6 56 q10 20 -4 36" stroke="#8C877F" strokeWidth="4" fill="none" strokeLinecap="round" />
        <rect x="203" y="111" width="10" height="3" rx="1" fill="#4B4A47" />
        <rect x="203" y="119" width="10" height="3" rx="1" fill="#4B4A47" />
        <rect x="186" y="107" width="19" height="19" rx="4" fill="#C41230" />
        <rect x="209" y="96" width="24" height="42" rx="7" fill="#fff" stroke="#1C1B1A" strokeWidth="3.5" />
        <circle cx="221" cy="104" r="2.5" className="or-led" />
      </g>
      {/* значок Wi-Fi с перечёркиванием */}
      <g className="or-wifi" transform="translate(18 18)">
        <path d="M2 18 a28 28 0 0 1 40 0" stroke="#C41230" strokeWidth="4.5" fill="none" strokeLinecap="round" />
        <path d="M10 26 a17 17 0 0 1 24 0" stroke="#C41230" strokeWidth="4.5" fill="none" strokeLinecap="round" />
        <circle cx="22" cy="34" r="3.5" fill="#C41230" />
        <line className="or-wifi-x" x1="4" y1="40" x2="40" y2="4" stroke="#1C1B1A" strokeWidth="4.5" strokeLinecap="round" />
      </g>
    </svg>
  )
}
