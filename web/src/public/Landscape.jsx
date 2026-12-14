import { useEffect, useRef } from 'react'

// An invented relief for the public cover. No account data or market requests.
const heights = [.6,.56,.63,.54,.49,.5,.37,.31,.4,.34,.45,.48,.41,.38,.42,.3,.34,.23,.19,.24,.14,.12,.19,.08,.2,.26,.23,.37,.39,.45,.52,.57,.53,.42,.51,.47,.45,.47,.38,.3,.33]
function ridge(x) {
  const offset = Math.max(0, Math.min(heights.length-1.001, x * (heights.length - 1)))
  const i = Math.floor(offset)
  const f = offset-i
  return heights[i] + (heights[i+1] - heights[i]) * f
}

function render(canvas) {
  const { width:w, height:h } = canvas.getBoundingClientRect()
  if (!w || !h) return
  const scale = Math.min(2,devicePixelRatio || 1, 2950/w)
  canvas.width = w * scale
  canvas.height = h * scale
  const ctx = canvas.getContext('2d')
  if (!ctx || !window.Path2D) { canvas.parentElement.classList.add('static'); return }
  ctx.scale(scale,scale)
  ctx.globalCompositeOperation = 'lighter'
  const light = ctx.createLinearGradient(0,0,w,h*.18)
  ;['#512cfa','#9d2bec','#fe1379','#ff2037','#ff350f','#ff6c24','#cc113e','#711775','#e42542'].forEach((color,i) => light.addColorStop(i/8,color))
  let seed = 155
  const random = () => { seed = Math.imul(48271,seed) >>> 0; return seed / 4294967296 }
  const sin = Math.sin
  function altitude(x,z) {
    const shift = .075*sin(9*x+2*z) + .051*sin(18*x-3*z)
    const land = ridge(x + z*shift) + .085
    const front = .68 + .16*sin(13*x-6*z) + .12*sin(24*x+z*2)
    return h*(land*(1-z) + z*front + .24*z + .045*sin(x*32+4*z)*z + .046*sin(x*6-z*8)*z)
  }
  ctx.fillStyle = ctx.strokeStyle = light
  ctx.lineJoin = 'round'
  // Perspective rulings and tapering price columns behind the ridge.
  for (let i=0;i<160;i++) {
    const x = i/160
    const base = altitude(x,0)
    const peak = base - h * (.02+random()*.23)
    ctx.globalAlpha = random()*.21
    ctx.fillRect(x*w,peak,.8,base-peak+30)
    ctx.fillRect(x*w-1.6,peak+7,3.8,(base-peak)*.32)
  }
  const edge = new Path2D()
  heights.forEach((v,i) => edge.lineTo(w*i/(heights.length-1),h*(v+.085)))
  for (let i=0;i<=w;i++) {
    const x = i/w
    const top = altitude(x,0)
    const glow = .18+.085*sin(24*x)
    for (let k=0;k<20;k++) {
      ctx.globalAlpha = glow * (1-k/20)**3
      ctx.fillRect(i,top+k*7,1,7)
    }
  }
  for (let layer=0;layer<138;layer++) {
    const z = layer/138
    ctx.beginPath()
    for (let i=0;i<=w;i+=3) ctx.lineTo(i,altitude(i/w,z))
    ctx.globalAlpha = (.65-.45*z)*(layer%9 ? .63 : 1)
    ctx.lineWidth = layer%9 ? .76 : 1.4
    ctx.stroke()
  }
  for (let i=0;i<=150;i++) {
    ctx.beginPath()
    for (let n=0;n<100;n++) {
      const z = n/100
      const x = i/150 + z*(i/150-.48)*.3
      ctx.lineTo(x*w,altitude(x,z))
    }
    ctx.lineWidth = .55
    ctx.globalAlpha = .19
    ctx.stroke()
  }
  for (const [width,blur,color] of [[10,42,'#ed0341'],[3.5,15,'#fe391d'],[1.1,5,'#ffb080']]) {
    ctx.globalAlpha = .68
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.shadowColor = color
    ctx.shadowBlur = blur*scale
    ctx.stroke(edge)
  }
  ctx.shadowBlur = 0
  ctx.strokeStyle = '#fff6db'
  ctx.lineWidth = 1.6
  ctx.stroke(edge)
  for (let n=0;n<5200;n++) {
    const x = random()
    const y = altitude(x,0) + (random()-.6)*random()*h*.82
    const size = .35+random()**3*1.65
    ctx.fillStyle = n%5 ? light : '#ffd283'
    ctx.globalAlpha = random()*.8
    ctx.fillRect(x*w,y,size,size)
  }
}

export default function Landscape() {
  const ref = useRef(null)
  useEffect(() => {
    const node = ref.current
    let frame
    if (!window.ResizeObserver || !window.IntersectionObserver) { render(node); return }
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => render(node))
    })
    observer.observe(node)
    const visible = new IntersectionObserver(([entry]) => {
      node.parentNode?.classList.toggle('moving',entry.isIntersecting)
    })
    visible.observe(node)
    return () => { observer.disconnect(); visible.disconnect(); cancelAnimationFrame(frame) }
  },[])
  return <div className="terrain" aria-hidden="true">
    <canvas ref={ref}/>
    <svg viewBox="0 0 1000 500" preserveAspectRatio="none" fill="none">
      <polyline points={heights.map((v,i) => [i/(heights.length-1)*1000,(v+.085)*500].join(',')).join(' ')}
        pathLength="1000" stroke="white" strokeWidth="2"/>
    </svg>
    <i/>
  </div>
}
