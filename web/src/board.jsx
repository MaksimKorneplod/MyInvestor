import { ErrorNotice } from './notifications'
import { useEffect, useRef, useState } from 'react'
import { ApiError, history, instruments, oneQuote } from './api'
import { money, when, PERIODS } from './format'
import { Icon } from './icons'
import { useStudio } from './studio'

import { Change, Favorite, Tabs } from './design/UI'
import { Emblem } from './design/Symbols'
export { MarketScreen } from './student/Market'

const CHART_TYPES = [
  ['candles', 'Свечи'],
  ['line', 'Линейный'],
  ['area', 'Область'],
  ['bars', 'Бары'],
  ['columns', 'Столбиковый'],
]

function ChartTypeIcon({ type }) {
  const shapes = {
    candles: <><path d="M6 3v18M12 2v20M18 5v15" /><path d="M4 7h4v8H4zM10 5h4v7h-4zM16 10h4v6h-4z" fill="var(--raised)" /></>,
    line: <path d="m3 17 5-6 4 3 4-8 5 3" />,
    area: <><path d="m3 17 5-6 4 3 4-8 5 3v12H3z" fill="currentColor" opacity=".18" /><path d="m3 17 5-6 4 3 4-8 5 3" /></>,
    bars: <path d="M6 3v17M3 8h3m0 7h3M12 2v20m-3-12h3m0-4h3M18 4v16m-3-7h3m0 4h3" />,
    columns: <path d="M3 21h18M5 11h3v10H5zM11 4h3v17h-3zM17 8h3v13h-3z" />,
  }
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{shapes[type]}</svg>
}

function ChartTypePicker({ value, onChange }) {
  const dropdown = useRef(null)
  const trigger = useRef(null)
  useEffect(() => {
    function close(event) {
      if (!dropdown.current?.contains(event.target)) dropdown.current.open = false
    }
    function escape(event) {
      if (event.key === 'Escape' && dropdown.current?.open) {
        dropdown.current.open = false
        trigger.current?.focus()
      }
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', escape)
    }
  }, [])
  return <details className="chart-type-picker" ref={dropdown}>
    <summary ref={trigger} aria-label="Вид графика"><ChartTypeIcon type={value} /><span>{CHART_TYPES.find(([id]) => id === value)?.[1]}</span><span className="chart-type-chevron" aria-hidden="true">⌄</span></summary>
    <div className="chart-type-options" role="group" aria-label="Выбор вида графика">
      {CHART_TYPES.map(([id, name]) => <button key={id} type="button" aria-pressed={id === value} onClick={() => {
        onChange(id)
        dropdown.current.open = false
        trigger.current?.focus()
      }}><ChartTypeIcon type={id} /><span>{name}</span>{id === value && <Icon name="check" />}</button>)}
    </div>
  </details>
}

function rub(value) {
  return money(value)
}

export function InstrumentIdentity({ symbol, name, quote, children }) {
  return <section className="instrument-summary">
    <Emblem ticker={symbol}/>
    <div className="instrument-identity"><h1>{name || symbol}</h1>
      <small>{symbol} · MOEX {quote && <>· {when(quote.quoteTime || quote.receivedAt)} МСК</>}</small>
    </div>
    <div className="quote-values"><b>{rub(quote?.last)}</b><Change value={quote?.changePercent}/></div>
    {children}
  </section>
}

export function TickerPage() {
  const { model, actions, student } = useStudio()
  const symbol = model.ticker
  const [name, setName] = useState(model.tickerName || '')
  const [isin, setIsin] = useState(model.isin || '')
  const [period, setPeriod] = useState('month')
  const [chartType, setChartType] = useState('candles')
  const [quote, setQuote] = useState(undefined)
  const [quoteErr, setQuoteErr] = useState('')
  const [candles, setCandles] = useState(null)
  const [histErr, setHistErr] = useState('')

  useEffect(() => {
    let live = true
    if (model.isin) return undefined
    instruments({ q: symbol, limit: 20, offset: 0 })
      .then(data => {
        if (!live) return
        const hit = (data?.items || []).find(item => String(item.ticker).toUpperCase() === symbol)
        if (hit?.name) setName(hit.name)
        if (hit?.id) setIsin(hit.id)
      })
      .catch(() => {})
    return () => { live = false }
  }, [symbol, model.isin])

  useEffect(() => {
    let live = true
    setQuote(undefined)
    setQuoteErr('')
    oneQuote(symbol)
      .then(data => { if (live) setQuote(data) })
      .catch(err => { if (live) { setQuote(null); setQuoteErr(err instanceof ApiError && err.status === 404 ? 'Бумага не найдена' : (err.message || 'Котировка недоступна')) } })
    return () => { live = false }
  }, [symbol, model.refreshVersion])

  useEffect(() => {
    let live = true
    setCandles(null)
    setHistErr('')
    history(symbol, period)
      .then(data => {
        if (!live) return
        const rows = Array.isArray(data?.candles) ? data.candles : []
        setCandles(rows)
        if (!rows.length) setHistErr('За выбранный период свечей нет.')
      })
      .catch(err => {
        if (!live) return
        setHistErr('История недоступна')
      })
    return () => { live = false }
  }, [symbol, period, model.refreshVersion])

  const favorite = student.favorites?.includes(symbol)
  return <>
    <button className="link instrument-back" type="button" onClick={actions.closeTicker}><Icon name="arrL"/> К рынку</button>
    <InstrumentIdentity symbol={symbol} name={name} quote={quote}>
      <Favorite full ticker={symbol} student={student} disabled={!isin && !favorite}/>
    </InstrumentIdentity>
    {quoteErr && <ErrorNotice message="Котировка недоступна"/>}
    {(student.errors.favorites || student.errors.home) && <ErrorNotice message="Избранное недоступно"/>}
    <div className="trading">
      <div className="chart-panel">
        <div className="chart-toolbar">
          <Tabs options={PERIODS} label="Период графика" value={period} onChange={setPeriod}/>
          <ChartTypePicker value={chartType} onChange={setChartType}/>
        </div>
        {histErr && <ErrorNotice message={histErr} />}
        {candles?.length ? <CandleBoard candles={candles} period={period} chartType={chartType} /> : (
          <div className="chartwrap tickerchart chart-placeholder" aria-busy={candles === null && !histErr}>
            <svg viewBox="0 0 960 420" aria-hidden="true" preserveAspectRatio="none">
              {[18, 109.5, 201, 292.5, 384].map(y => <line key={y} x1="72" x2="944" y1={y} y2={y} stroke="var(--line)" strokeDasharray="3 4" />)}
            </svg>
            {histErr && <button className="chart-loading btn btn-ghost" onClick={actions.tick}>Повторить запрос</button>}
            {candles === null && !histErr && <span className="chart-loading" role="status">Загружаем график…</span>}
          </div>
        )}
      </div>
      <TradeForm symbol={symbol} isin={isin} quote={quote?.last} student={student} />
    </div>
  </>
}

export function TradeEstimate({ estimated, cash, held }) {
  return (
    <div className="est">
      <div className="er"><span>Примерная сумма</span><b>{money(estimated)}</b></div>
      <div className="er"><span>Свободные средства</span><b>{money(cash)}</b></div>
      <div className="er"><span>В позиции</span><b>{held != null ? `${held} шт.` : '—'}</b></div>
    </div>
  )
}

function TradeForm({ symbol, isin, quote, student }) {
  const [quantity, setQuantity] = useState('1')
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const position = student.portfolio?.positions.find(item => item.isin === isin)
  const units = Number(quantity)
  const validQuantity = /^[0-9]+$/.test(quantity) && units >= 1 && units <= 1000000
  const [, whole, fraction = ''] = String(quote ?? '').match(/^(\d+)(?:\.(\d+))?$/) || []
  const decimals = fraction.padEnd(3, '0')
  const unitMinor = Number(whole) * 100 + Number(decimals.slice(0, 2)) + (Number(decimals[2]) >= 5 ? 1 : 0)
  const canSubmit = Boolean(isin && unitMinor > 0 && validQuantity && !student.trading)
  const estimated = validQuantity && unitMinor > 0 ? units * unitMinor / 100 : null

  async function submit(event) {
    event.preventDefault()
    const side = event.nativeEvent.submitter?.value
    if (!canSubmit || !['buy', 'sell'].includes(side)) return
    setResult(null)
    setError('')
    try {
      const completed = await student.trade(side, isin, units)
      if (completed) setResult({ ...completed, side })
    } catch (err) {
      setError(!err.status || err.status >= 500
        ? 'Сервер не подтвердил результат. Проверьте портфель перед повторной заявкой.'
        : err.status === 409
          ? side === 'buy' ? 'Недостаточно свободных средств для покупки.' : 'Сервер отклонил продажу. Проверьте количество акций и состояние счёта.'
          : 'Сделка отклонена. Проверьте инструмент и количество акций.')
    }
  }

  return <form className="card trade" onSubmit={submit}>
    <div className="sechead"><h2>Учебная сделка</h2><small>{symbol}</small></div>
    <div className="tradetabs">
      <button className="on-buy" type="submit" value="buy" disabled={!canSubmit}>Купить</button>
      <button className="on-sell" type="submit" value="sell" disabled={!canSubmit}>Продать</button>
    </div>
    {student.trading && <p role="status">Выполняем сделку…</p>}
    <label htmlFor="tradeQuantity">Количество акций</label>
    <div className="minput"><input id="tradeQuantity" type="text" inputMode="numeric" pattern="[0-9]+" required value={quantity} disabled={student.trading} onChange={event => setQuantity(event.target.value)} /><span>шт.</span></div>
    <TradeEstimate estimated={estimated} cash={student.portfolio ? student.portfolio.balance_minor / 100 : null}
      held={student.portfolio ? position?.quantity ?? 0 : null}/>
    <p className="dim">Сделка исполняется по актуальной цене сервера.</p>
    {!validQuantity && <ErrorNotice message="Введите целое число от 1 до 1 000 000." />}
    {error && <ErrorNotice message={error} />}
    {result && <p role="status">{result.side === 'buy' ? 'Куплено' : 'Продано'} {result.quantity} шт. по {money(result.price)}. Баланс после сделки: {money(result.balance_minor / 100)}.</p>}
    {student.errors.portfolio && <ErrorNotice message="Не удалось обновить портфель." />}
  </form>
}

export function CandleBoard({ candles, period, chartType }) {
  const bars = candles.map(candle => {
    if (candle.open == null || candle.close == null) return null
    const open = Number(candle.open)
    const close = Number(candle.close)
    if (!Number.isFinite(open) || !Number.isFinite(close)) return null
    const high = candle.high == null ? Math.max(open, close) : Number(candle.high)
    const low = candle.low == null ? Math.min(open, close) : Number(candle.low)
    return {
      o: open,
      c: close,
      h: Number.isFinite(high) ? high : Math.max(open, close),
      l: Number.isFinite(low) ? low : Math.min(open, close),
      t: candle.begin,
    }
  }).filter(Boolean)
  const [tip, setTip] = useState(null)
  const [size, setSize] = useState({ width:960, height:420 })
  const container = useRef(null)
  useEffect(() => {
    const node = container.current
    if (!node) return
    const resize = new ResizeObserver(([entry]) => {
      const { width,height } = entry.contentRect
      if (width && height) { setSize({width,height}); setTip(null) }
    })
    resize.observe(node)
    return () => resize.disconnect()
  },[Boolean(bars.length)])
  const tooltip = useRef(null)
  useEffect(() => { setTip(null) }, [candles, period, chartType])

  if (!bars.length) {
    return <div className="tickerchart"><span className="chart-loading">За этот период нет данных</span></div>
  }

  const { width:VW, height:VH } = size
  const R = VW - 12
  const T = 18
  const B = VH - 36
  const lo = chartType === 'columns' ? Math.min(0, ...bars.map(bar => bar.l)) : Math.min(...bars.map(bar => bar.l))
  const hi = Math.max(...bars.map(bar => bar.h))
  const L = Math.max(66, Math.max(rub(hi).length,rub(lo).length)*7.5 + 10)
  const span = (hi - lo) || 1
  const y = value => hi === lo ? (T+B)/2 : T + (1 - (value - lo) / span) * (B - T)
  const step = (R - L) / bars.length
  const bw = Math.max(.65, step * 0.62)
  const x = index => L + step * (index + 0.5)
  const grids = hi === lo ? [0] : [0, .25, .5, .75, 1]
  const vstep = Math.max(1, Math.round(bars.length / 6))

  function move(event) {
    const rect = event.currentTarget.getBoundingClientRect()
    const px = (event.clientX - rect.left) / rect.width * VW
    const py = (event.clientY - rect.top) / rect.height * VH
    if (px < L || px > R || py < T || py > B) {
      setTip(null)
      return
    }
    const index = Math.max(0, Math.min(bars.length - 1, Math.floor((px - L) / step)))
    const width = Math.max(190,tooltip.current?.offsetWidth || 0)
    const height = Math.max(150,tooltip.current?.offsetHeight || 0)
    const cursorLeft = event.clientX - rect.left
    const cursorTop = event.clientY - rect.top
    const left = cursorLeft < rect.width / 2 ? cursorLeft + 16 : cursorLeft - width - 16
    const top = Math.max(80 - rect.top, cursorTop - height - 16)
    setTip({ index, px, py, value: hi === lo ? hi : hi - (py - T) / (B - T) * span,
      left: Math.max(0, Math.min(rect.width - width, left)), top })
  }

  function inspectKey(event) {
    if (event.key === 'Escape') { setTip(null); return }
    const current = tip?.index ?? bars.length - 1
    const keys = { Home:0, End:bars.length-1, ArrowLeft:current-1, ArrowRight:current+1, ArrowUp:current+1, ArrowDown:current-1 }
    if (!Object.hasOwn(keys,event.key)) return
    event.preventDefault()
    const index = Math.max(0, Math.min(bars.length-1,keys[event.key]))
    const rect = event.currentTarget.getBoundingClientRect()
    move({currentTarget:event.currentTarget,clientX:rect.left+x(index),clientY:rect.top+y(bars[index].c)})
  }

  const hot = tip ? bars[tip.index] : null
  const path = bars.map((bar, index) => `${index ? 'L' : 'M'} ${x(index)} ${y(bar.c)}`).join(' ')
  const chartNames = { candles: 'Свечной график', line: 'Линейный график', area: 'График области', bars: 'Бары OHLC', columns: 'Столбиковый график' }

  return (
    <div ref={container} className="chartwrap tickerchart">
      <svg viewBox={`0 0 ${VW} ${VH}`} role="slider" tabIndex={0} aria-label={chartNames[chartType]}
        aria-valuemin={0} aria-valuemax={bars.length-1} aria-valuenow={hot ? tip.index : bars.length-1}
        aria-valuetext={axisLabel((hot || bars.at(-1)).t,period) + ', закрытие ' + rub((hot || bars.at(-1)).c)}
        onKeyDown={inspectKey} onBlur={() => setTip(null)} preserveAspectRatio="none" onPointerMove={move} onPointerLeave={() => setTip(null)}>
        {grids.map(part => {
          const value = hi - part * span
          const yy = y(value)
          return (
            <g key={part}>
              <line x1={L} x2={R} y1={yy} y2={yy} stroke="var(--line)" strokeDasharray="3 4" />
              <text x={L - 8} y={yy + 3} textAnchor="end" fontSize="11" fill="var(--muted)" fontFamily="Inter,sans-serif">{rub(value)}</text>
            </g>
          )
        })}
        {bars.map((bar, index) => index % vstep === 0 ? <line key={`v${bar.t || index}`} x1={x(index)} x2={x(index)} y1={T} y2={B} stroke="var(--line)" strokeDasharray="2 5" /> : null)}
        <line x1={L} x2={R} y1={B} y2={B} stroke="var(--line2)" />
        {(chartType === 'line' || chartType === 'area') ? <>
          {chartType === 'area' && <path d={`${path} L ${x(bars.length - 1)} ${B} L ${x(0)} ${B} Z`} fill="var(--violet)" opacity=".16" />}
          <path d={path} fill="none" stroke="var(--violet)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
          {bars.length === 1 && <circle cx={x(0)} cy={y(bars[0].c)} r="3" fill="var(--violet)" />}
        </> : bars.map((bar, index) => {
          const color = bar.c === bar.o ? 'var(--dim)' : bar.c > bar.o ? 'var(--up)' : 'var(--down)'
          if (chartType === 'columns') {
            return <rect key={bar.t || index} x={x(index) - bw / 2} y={Math.min(y(bar.c), y(0))} width={bw} height={Math.max(1, Math.abs(y(0) - y(bar.c)))} fill={color} rx="1" />
          }
          return <g key={bar.t || index}>
            <line x1={x(index)} x2={x(index)} y1={y(bar.h)} y2={y(bar.l)} stroke={color} strokeWidth="1.4" />
            {chartType === 'bars' ? <>
              <line x1={x(index) - bw / 2} x2={x(index)} y1={y(bar.o)} y2={y(bar.o)} stroke={color} strokeWidth="1.8" />
              <line x1={x(index)} x2={x(index) + bw / 2} y1={y(bar.c)} y2={y(bar.c)} stroke={color} strokeWidth="1.8" />
            </> : <rect x={x(index) - bw / 2} y={y(Math.max(bar.o, bar.c))} width={bw} height={Math.max(1.4, Math.abs(y(bar.o) - y(bar.c)))} fill={color} rx="1" />}
          </g>
        })}
        {[...new Set([0, Math.floor(bars.length / 2), bars.length - 1])].map(index => (
          <text key={index} x={Math.min(R - 24,Math.max(L+10,x(index)))} y={VH - 12} textAnchor="middle" fontSize="11" fill="var(--muted)" fontFamily="Inter,sans-serif">{axisLabel(bars[index].t, period)}</text>
        ))}
        {hot && <g className="chart-crosshair" pointerEvents="none">
          <line x1={tip.px} x2={tip.px} y1={T} y2={B} stroke="var(--text)" strokeDasharray="4 4" />
          <line x1={L} x2={R} y1={tip.py} y2={tip.py} stroke="var(--text)" strokeDasharray="4 4" />
        </g>}
      </svg>
      {hot && <>
        <span className="chart-axis-price" style={{ left: `${L / VW * 100}%`, top: `${tip.py / VH * 100}%` }}>{rub(tip.value)}</span>
        <span className="chart-axis-time" style={{ left: `${Math.min(R - 32, Math.max(L + 24, tip.px)) / VW * 100}%`, top: `${B / VH * 100}%` }}>{axisLabel(hot.t, period)}</span>
      </>}
      <div ref={tooltip} className="ctip candle-tooltip" style={{ opacity: hot ? 1 : 0, left: tip?.left ?? 0, top: tip?.top ?? 0 }}>
        {hot && <>
          <b>{axisLabel(hot.t, period)}</b>
          <div><span>Открытие</span><strong>{rub(hot.o)}</strong></div>
          <div><span>Максимум</span><strong>{rub(hot.h)}</strong></div>
          <div><span>Минимум</span><strong>{rub(hot.l)}</strong></div>
          <div><span>Закрытие</span><strong>{rub(hot.c)}</strong></div>
        </>}
      </div>
    </div>
  )
}

function axisLabel(iso, period) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  if (period === 'day') return date.toLocaleTimeString('ru-RU', { timeZone:'Europe/Moscow', hour:'2-digit', minute:'2-digit' })
  if (period === 'fiveYears') return date.toLocaleDateString('ru-RU', { timeZone:'Europe/Moscow', month:'short', year:'2-digit' })
  return date.toLocaleDateString('ru-RU', { timeZone:'Europe/Moscow', day: 'numeric', month: 'short' })
}
