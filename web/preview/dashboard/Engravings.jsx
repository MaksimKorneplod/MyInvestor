import { useId } from 'react'
import { layers, total } from './fixtures'

const sheets = [
  ['#41444b', '#25272d', '#888c96'],
  ['#787a84', '#474955', '#a8abb7'],
  ['#b2b1bc', '#686976', '#d2d1d8'],
  ['#ff7b82', '#983a48', '#ffafb0'],
]
const plane = z => 'matrix(1,-0.25,0.68,0.68,52,' + (153 - z) + ')'
const project = (u, v, z) => [52 + u + .68 * v, 153 - .25 * u + .68 * v - z].join(',')
const wave = (u, v) => 12 * Math.sin(u / 45 + v / 55) + 10 * Math.cos(u / 33 - v / 58) + 4 * Math.sin(u / 15 + v / 27)
const engraving = Array.from({ length: 64 }, (_, i) => {
  const y = i * 3.2 - 30
  return Array.from({ length: 80 }, (_, k) => {
    const x = k * 4
    return (k ? 'L' : 'M') + x + ' ' + (y + wave(x, y)).toFixed(2)
  }).join(' ')
})

export function PortfolioPrint({ active }) {
  const clip = useId()
  let elevation = 0
  return <svg className="portfolio-print" viewBox="0 -22 530 285" role="img" aria-label="Объёмная схема структуры счёта. Толщина слоя соответствует его доле.">
    <defs><clipPath id={clip}><rect x="7" y="6" width="292" height="124" rx="1" /></clipPath></defs>
    <g className="datum" fill="none" stroke="#48494e" strokeWidth=".65">
      <path d="M31 162l105 98 352-88M40 156l99 94 339-84" strokeDasharray="2 5"/>
      <path d="M25 162h12m-6-4v8m451 10h12m-6-4v8"/>
    </g>
    {layers.map((layer, i) => {
      const bottom = elevation
      const top = bottom + layer.value / total * 59
      elevation = top + 8
      const [face, side, edge] = sheets[i]
      return <g key={layer.symbol} className={'folio' + (active === i ? ' selected' : '')} opacity={active != null && active !== i ? .42 : 1}>
        <polygon points={[project(0,136,bottom), project(306,136,bottom), project(306,136,top), project(0,136,top)].join(' ')} fill={side} stroke={edge} strokeWidth=".7" />
        <polygon points={[project(0,136,bottom), project(0,0,bottom), project(0,0,top), project(0,136,top)].join(' ')} fill={side} stroke={edge} strokeWidth=".7" />
        <g transform={plane(top)}>
          <rect width="306" height="136" fill={face} stroke={edge} strokeWidth="1.5"/>
          <g clipPath={'url(#' + clip + ')'} stroke={i === 3 ? '#6d182d' : '#373841'} strokeWidth="1.15" fill="none">
            {engraving.map((d, k) => <path key={k} d={d} />)}
          </g>
          <rect x="7" y="6" width="292" height="124" fill="none" stroke={edge} strokeWidth=".8" />
        </g>
        {[.22,.45,.68].map(f => <path key={f} d={'M' + project(0,0,bottom+(top-bottom)*f) + 'L' + project(0,136,bottom+(top-bottom)*f) + 'L' + project(306,136,bottom+(top-bottom)*f)} fill="none" stroke={edge} opacity=".35" strokeWidth=".65"/>)}
      </g>
    })}
  </svg>
}

// A folded sheet divided into sectors, printed as a single colour on the lesson cover.
export function StudyPrint() {
  return <svg className="study-print" viewBox="0 0 220 140" aria-hidden="true">
    {Array.from({ length: 45 }, (_, i) => {
      const t = i / 44
      return <path key={i} d={`M${8 + 50*t} ${137 - 13*t} Q${103 - 30*t} ${133 - 120*t} 108 63 Q${131 + 68*t} ${118 - 130*t} ${211 - 18*t} ${7 + 108*t}`} fill="none" stroke="currentColor" strokeWidth="1.15" />
    })}
  </svg>
}
