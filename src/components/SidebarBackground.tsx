'use client'

const P_X =
  'M436 12H465L512.7 82.9L541.5 40H571L527.4 104.8L616 236.5H587L513 126.4L480.2 175H450.7L498.1 104.4Z'

const CSS = `
.sb-x{position:absolute;right:-45%;bottom:-6%;width:135%;opacity:.14;
animation:sbDrift 44s ease-in-out infinite alternate;will-change:transform}
.sb-glow{position:absolute;inset:0;
background:radial-gradient(circle at 85% 80%,rgba(200,50,59,.10) 0%,transparent 60%)}
@keyframes sbDrift{
0%{transform:translate3d(0,0,0) rotate(-8deg) scale(1)}
50%{transform:translate3d(-9%,-5%,0) rotate(2deg) scale(1.06)}
100%{transform:translate3d(-14%,-9%,0) rotate(7deg) scale(1.1)}}
@media (prefers-reduced-motion:reduce){.sb-x{animation:none}}
`

export default function SidebarBackground() {
  return (
    <div aria-hidden="true" className="absolute inset-0 overflow-hidden pointer-events-none z-0">
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <div className="sb-glow" />
      <div className="sb-x">
        <svg viewBox="430 8 190 233" className="block w-full h-auto">
          <path d={P_X} style={{ fill: 'var(--color-primary)' }} />
        </svg>
      </div>
    </div>
  )
}
