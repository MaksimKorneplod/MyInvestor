import { useLayoutEffect, useRef, useState } from 'react'
import { amount, mask, rubles, change } from './model'

function ridgeSamples(points, steps) {
  let segment = 1
  return Array.from({ length: steps + 1 }, (_, i) => {
    const x = i / steps
    while (x > points[segment].x) segment++
    const a = points[segment - 1]
    const b = points[segment]
    return a.y + (b.y - a.y) * (x - a.x) / (b.x - a.x)
  })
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
  if (!ctx) return
  ctx.scale(scale, scale)
  const length = width / 1.48
  const start = length * .24
  const middle = height * .58
  const toY = value => height * (.17 + value * .52)
  const step = Math.ceil(length)
  const line = ridgeSamples(points, step).map(toY)
  const trace = new Path2D()
  points.forEach(p => trace.lineTo(start + p.x * length, toY(p.y)))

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
    const intensity = fade * (.36 + .15 * Math.sin(i / step * 23))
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
    ctx.globalAlpha = (.82 - .68 * z) * (layer % 4 === 0 ? 1 : .82)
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
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 2.1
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
    if (!window.IntersectionObserver || !window.ResizeObserver) { paint(element, values); return }
    const observer = new ResizeObserver(() => paint(element, values))
    const visible = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) observer.observe(element)
      else observer.unobserve(element)
    }, {rootMargin:'240px'})
    visible.observe(element)
    return () => { observer.disconnect(); visible.disconnect() }
  }, [values])
  return <canvas className="landscape" ref={canvas} aria-hidden="true"/>
}


const calendar = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Europe/Moscow', day:'numeric', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit',
})

function nearest(points, x) {
  return points.reduce((best, point, i) =>
    Math.abs(x - point.x) < Math.abs(x - points[best].x) ? i : best, 0)
}

export function Performance({ period, hidden }) {
  const [cursor, setCursor] = useState(null)
  const { points, low, high } = period
  const index = Math.min(cursor ?? points.length - 1, points.length - 1)
  const current = points[index]
  const delta = change(current.value - points[0].value, points[0].value)
  const date = calendar.format(current.time)
  const ticks = [...new Set(Array.from({ length: 5 }, (_, i) => points[nearest(points, i / 4)]))]
    .filter((p,i,all) => i === 0 || p.x === 1 || (p.x < .85 && p.x - all[i-1].x > .15))
  function inspect(e) {
    const box = e.currentTarget.getBoundingClientRect()
    setCursor(nearest(points, (e.clientX - box.left) / box.width))
  }
  function keyboard(e) {
    const targets = {
      Home: 0, End: points.length - 1, ArrowLeft: index - 1,
      ArrowRight: index + 1, ArrowDown: index - 1, ArrowUp: index + 1,
    }
    if (e.key === 'Escape') e.currentTarget.blur()
    if (!(e.key in targets)) return
    e.preventDefault()
    setCursor(Math.max(0, Math.min(points.length - 1, targets[e.key])))
  }
  const position = { '--x': current.x * 100 + '%', '--y': (17 + current.y * 52) + '%' }
  return <div className="plot" style={position}>
    <Landscape values={points}/>
    <div className="guides" aria-hidden="true">
      {ticks.map(tick => <span key={tick.time} style={{ left: tick.x * 100 + '%' }}/>)}
    </div>
    {!hidden && <div className="scale" aria-hidden="true">
      <span style={{ top: high === low ? '43%' : '17%' }}>{rubles(high)}</span>
      {high !== low && <span style={{ top: '69%' }}>{rubles(low)}</span>}
    </div>}
    <div className="inspector" role="slider" tabIndex="0" aria-label="Динамика по датам"
      aria-valuemin={0} aria-valuemax={points.length - 1} aria-valuenow={index}
      aria-valuetext={date + (hidden ? '' : ', ' + rubles(current.value))}
      onPointerMove={inspect} onPointerDown={inspect}
      onPointerLeave={e => { if (e.pointerType === 'mouse') setCursor(null) }}
      onFocus={() => setCursor(n => n ?? points.length - 1)}
      onBlur={() => setCursor(null)} onKeyDown={keyboard}>
      <div className="crosshair"/><div className="beacon"/>
      {cursor != null && <output className={'readout' + (current.x > .5 ? ' left' : '')}>
        <span>{date}</span>
        <b>{hidden ? mask : rubles(current.value)}</b>
        <small className={delta.direction}>{amount(delta, hidden)} {delta.ratio}</small>
        <span>Изменение за период</span>
      </output>}
    </div>
    <div className="axis" aria-hidden="true">
      {ticks.map(tick => <span key={tick.time} style={{ left: tick.x * 100 + '%' }}>{tick.label}</span>)}
    </div>
  </div>
}
