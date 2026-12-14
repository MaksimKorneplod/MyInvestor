import { useId, useLayoutEffect, useRef, useState } from 'react'
import { money } from '../../src/format'
import { periods } from './demo'

function spline(points, t) {
  const x = t * (points.length - 1)
  const i = Math.floor(x)
  const f = x - i
  const p = points[Math.max(0, i - 1)]
  const q = points[i]
  const r = points[Math.min(i + 1, points.length - 1)]
  const s = points[Math.min(i + 2, points.length - 1)]
  return q + .5 * f * ((r - p) + f * (2*p - 5*q + 4*r - s + f * (3*(q-r) + s-p)))
}

// A ridge of account values recedes into a field of finer contour lines.
// Only the bright leading edge is a price series.
function paint(canvas, points) {
  const { width, height } = canvas.getBoundingClientRect()
  if (!width || !height) return
  const scale = Math.min(window.devicePixelRatio || 1, 2)
  canvas.width = width * scale
  canvas.height = height * scale
  const ctx = canvas.getContext('2d')
  ctx.scale(scale, scale)
  const length = width / 1.48
  const start = length * .24
  const middle = height * .58
  const toY = value => height * (.20 + value * .48)
  const step = Math.ceil(length)
  const line = Array.from({ length: step + 1 }, (_, i) => toY(spline(points, i / step)))
  const trace = new Path2D()
  line.forEach((y, i) => trace.lineTo(start + i / step * length, y))

  const light = ctx.createLinearGradient(0, 0, width, 0)
  const colors = ['#310f76', '#7826cf', '#ff0f58', '#ff3019', '#fd1266', '#ff4b14', '#f60f39', '#9c165b']
  colors.forEach((color, i) => light.addColorStop(i / 7, color))
  ctx.globalCompositeOperation = 'lighter'
  ctx.lineJoin = 'round'

  // Let the account curve illuminate the surface directly beneath it.
  ctx.fillStyle = light
  for (let i = 0; i < line.length; i++) {
    const x = start + i / step * length
    const fade = Math.min(1, i / (step * .07), (step - i) / (step * .07))
    const intensity = fade * (.47 + .15 * Math.sin(i / step * 23))
    for (let k = 0; k < 18; k++) {
      ctx.globalAlpha = intensity * Math.pow(1 - k/18, 3)
      ctx.fillRect(x, line[i] + k * 5, 1, 5)
    }
  }
  ctx.strokeStyle = light
  // Offset each contour in depth and sideways so troughs open into fans.
  const contourCount = 90
  for (let layer = 0; layer < contourCount; layer++) {
    const z = layer / contourCount
    const drift = Math.pow(z, .86)
    ctx.beginPath()
    for (let i = -Math.ceil(step * .24); i <= step * 1.24; i += 2) {
      const t = i / step
      const u = t + drift * (.12 * Math.sin(7 * t) + .09 * Math.cos(13 * t) - .08)
      const boundary = Math.max(0, Math.min(1, u))
      const ridge = line[Math.round(boundary * step)]
      const side = Math.abs(u - boundary)
      const sweep = .12 * Math.sin(10 * t + 6*z) + .13 * Math.sin(17*t - 4*z)
      const wave = .04 * Math.cos(29 * t + 8*z) + .012 * Math.sin(68*t - 7*z)
      const depth = z * height * (.62 + sweep + wave)
      const outside = side * height * (1.45 + .62 * Math.sin(23*t + 5*z))
      const y = ridge + outside + depth + drift * (middle - ridge) * .53
      ctx.lineTo(start + t * length, y)
    }
    ctx.lineWidth = layer % 8 === 0 ? 1.25 : .85
    ctx.globalAlpha = (.98 - .72 * z) * (layer % 4 === 0 ? 1 : .82)
    ctx.stroke()
  }
  // Fine, lower-frequency threads in front of the ridge.
  ctx.strokeStyle = light
  for (let thread = 0; thread < 42; thread++) {
    const f = thread / 42
    ctx.beginPath()
    for (let i = -100; i <= step + 150; i += 3) {
      const t = i / step
      const crest = Math.sin(11*t - 2*f) + .4*Math.cos(21*t + f)
      const y = height * (.86 - .33*t + .105*crest + .18*f)
      ctx.lineTo(start + t * length, y)
    }
    ctx.globalAlpha = .47 * (1 - thread / 48)
    ctx.lineWidth = thread % 7 === 0 ? 1.3 : .68
    ctx.stroke()
  }
  ctx.globalAlpha = 1
  for (const [blur, thick, color] of [[45, 10, '#9d0d28'], [18, 3, '#ff102b'], [5, 1.7, '#ff5726']]) {
    ctx.shadowColor = color
    ctx.shadowBlur = blur * scale
    ctx.strokeStyle = color + '50'
    ctx.lineWidth = thick
    ctx.stroke(trace)
  }
  ctx.shadowBlur = 0
  ctx.strokeStyle = '#fff2df'
  ctx.lineWidth = 2.15
  ctx.stroke(trace)

  let seed = 172
  const random = () => {
    seed = Math.imul(48271, seed) >>> 0
    return seed / 4294967296
  }
  for (let i = 0; i < length * 2.5; i++) {
    const x = random()
    const offset = (random() - .55) * random() * height * .8
    ctx.fillStyle = i % 4 === 0 ? '#ffc482' : '#ff4856'
    ctx.globalAlpha = random() * .6
    const size = .4 + random() * 1.1
    ctx.fillRect(start + x * length, line[Math.round(x * step)] + offset, size, size)
  }
}

function Landscape({ values }) {
  const canvas = useRef(null)
  useLayoutEffect(() => {
    const element = canvas.current
    const redraw = () => paint(element, values)
    const observer = new ResizeObserver(redraw)
    observer.observe(element)
    return () => observer.disconnect()
  }, [values])
  return <canvas className="landscape" ref={canvas} aria-hidden="true"/>
}

export function Horizon({ period, select, hidden }) {
  const [cursor, setCursor] = useState(null)
  const description = useId()
  const { points } = period
  const last = points.length - 1
  const index = cursor ?? last
  const current = points[index]
  function inspect(e) {
    const box = e.currentTarget.getBoundingClientRect()
    setCursor(Math.max(0, Math.min(last, Math.round((e.clientX - box.left) * last / box.width))))
  }
  const position = {
    '--x': index / last * 100 + '%',
    '--y': (20 + 48 * period.levels[index]) + '%',
  }
  return <div className="horizon">
    <div className="timeframes" role="group" aria-label="Период оценки портфеля">
      {periods.map(p => <button key={p.key} aria-pressed={p === period}
        onClick={() => { setCursor(null); select(p) }}>{p.key}</button>)}
    </div>
    <div className="plot" key={period.key} style={position}>
      <Landscape values={period.levels}/>
      <div className="guides" aria-hidden="true">
        {Array.from({ length: 5 }, (_, i) => <span key={i} style={{ left: Math.round(last * i / 4) / last * 100 + '%' }}/>)}
      </div>
      <div className="inspector" onPointerMove={inspect} onPointerDown={inspect}
        onPointerLeave={() => setCursor(null)}>
        <input type="range" min="0" max={last} value={index} aria-label="Стоимость счёта по датам"
          aria-valuetext={current.label + (hidden ? '' : ', ' + money(current.value))}
          aria-describedby={description} onChange={event => setCursor(Number(event.target.value))}
          onFocus={() => setCursor(index)} onBlur={() => setCursor(null)}
          onKeyDown={e => { if (e.key === 'Escape') e.currentTarget.blur() }}/>
        <div className="crosshair"/><div className="beacon"/>
        {cursor != null && <output className={'readout' + (index > last / 2 ? ' left' : '')}>
          <span>{current.label}</span><b>{hidden ? '••••••' : money(current.value)}</b>
        </output>}
      </div>
      <div className="axis" id={description}>
        {Array.from({ length: 5 }, (_, i) => {
          const tick = Math.round(last * i / 4)
          return <span key={i} style={{ left: tick / last * 100 + '%' }}>{points[tick].label}</span>
        })}
      </div>
    </div>
  </div>
}
