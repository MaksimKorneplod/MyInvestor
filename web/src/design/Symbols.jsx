import { useState } from 'react'
import mark from './mark.svg'

export function Brand({ onClick }) {
  return <button className="brand" type="button" onClick={onClick} aria-label="MyInvestor, в начало">
    <img width="39" height="34" src={mark} alt="" />MyInvestor
  </button>
}

const stockLogos = import.meta.glob('../assets/stock-logos/*.png', {
  eager: true,
  import: 'default',
  query: '?url&no-inline',
})

const fallbackLogos = {
  SBER: <>
    <circle cx="20" cy="20" r="20" fill="#fff"/>
    <path d="M33 16.8A13.3 13.3 0 1 1 28 9.5" stroke="#27ac60" strokeWidth="4.3" fill="none"/>
    <path fill="#21a448" d="M11 14.5 20 20l13-10v4.3L20 24.9l-9-5.7z"/>
  </>,
  YDEX: <><circle cx="20" cy="20" r="20" fill="#fa3421"/><path fill="white" d="M27.5 7V33h-4.6V10.5h-2c-3.5 0-5.5 1.8-5.5 4.6 0 2.9 1.4 4.4 4.4 6.4l2 1.3L15.6 33h-5l5.7-9c-3.8-2.7-5.6-5-5.6-8.6 0-5.2 3.8-8.4 10-8.4z"/></>,
  LKOH: <><circle cx="20" cy="20" r="20" fill="#ee152c"/>
    <path d="m6 25 4-13 3.5 13m1-13v5q0 4 5 4m0-9v10q0 5-5 5m9-15v15m7-15-6.5 7 7 8M9 29h21" stroke="#fff" strokeWidth="2.45" strokeLinejoin="round" strokeLinecap="round" fill="none"/></>,
  GAZP: <><circle cx="20" cy="20" r="20" fill="#087bd3"/>
    <path fill="white" d="M23 3q8 11 1 20 2-7-1-12-3 6-1 12-6-8 1-20M11 24h9v7h-5v-4h-1v6h6v-8c4 0 7 1 9-4q2 12-9 14h-9z"/></>,
  T: <><circle cx="20" cy="20" r="20" fill="#ffdd2d"/><path d="M9 10h22v8l-3.8-3.8h-4.8V28l-2.4 3-2.4-3V14.2h-4.8L9 18z" fill="#181818"/></>,
  MOEX: <><circle cx="20" cy="20" r="20" fill="#e72836"/><path fill="white" d="M7 25h5v-7l5 7h6l5-7v7h5V14h-7l-6 7-6-7H7z"/></>,
  NVTK: <><circle cx="20" cy="20" r="20" fill="#147abd"/><path fill="white" d="M10 10h6v8h8v-8h6v20h-6v-8h-8v8h-6z"/></>,
}

export function Emblem({ ticker }) {
  const symbol = ticker?.trim().toUpperCase()
  const src = stockLogos[`../assets/stock-logos/${symbol}.png`]
  const [failedSrc, setFailedSrc] = useState(null)

  if (src && src !== failedSrc) {
    return <img className="emblem stock-logo" src={src} alt="" decoding="async" onError={() => setFailedSrc(src)}/>
  }

  if (!Object.hasOwn(fallbackLogos, symbol)) return <span aria-hidden="true" className="emblem monogram"
    style={{ '--hue': ((ticker?.charCodeAt(1) || 0) * 31 + (ticker?.charCodeAt(0) || 0) * 13) % 360 }}>{ticker?.slice(0, 2)}</span>
  return <svg className="emblem" viewBox="0 0 40 40" aria-hidden="true">{fallbackLogos[symbol]}</svg>
}

export function Chevron({ direction = 'right' }) {
  return <svg className={'chevron ' + direction} viewBox="0 0 16 16" fill="none" stroke="currentColor"
    strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.55" aria-hidden="true"><path d="m6 3.5 4.5 4.5L6 12.5"/></svg>
}

export function Arrow() {
  return <svg className="diagonal" viewBox="0 0 20 20" fill="none" stroke="currentColor"
    strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" aria-hidden="true">
    <path d="M4.5 15.5 15 5M5.5 5H15v9.5"/>
  </svg>
}
