import { useEffect, useState } from 'react'
import { ApiError, history, instruments, oneQuote, quoteBatch } from './api'
import { money, percent, when } from './format'
import { Icon, Mark } from './icons'
import { useStudio } from './studio'

const PAGE = 48
const PERIODS = [
  ['day', '1Д'],
  ['week', '1Н'],
  ['month', '1М'],
  ['halfYear', '6М'],
  ['year', '1Г'],
  ['fiveYears', '5Л'],
]

function rub(value) {
  return money(value)
}

export function MarketScreen() {
  return (
    <>
      <div className="pagehead enter">
        <h1>Рынок</h1>
        <span className="sub">Акции MOEX · поиск по тикеру и названию идёт по всему каталогу</span>
      </div>
      <MoexBoard />
    </>
  )
}

export function MoexBoard() {
  const { actions, model } = useStudio()
  const [draft, setDraft] = useState('')
  const [query, setQuery] = useState('')
  const [offset, setOffset] = useState(0)
  const [page, setPage] = useState(null)
  const [quotes, setQuotes] = useState({})
  const [error, setError] = useState('')
  const [tip, setTip] = useState(null)

  useEffect(() => {
    const id = setTimeout(() => {
      setQuery(draft.trim())
      setOffset(0)
    }, 300)
    return () => clearTimeout(id)
  }, [draft])

  useEffect(() => {
    let live = true
    setError('')
    if ([...query].length > 100) {
      setPage({ items: [], total: 0 })
      setError('Запрос длиннее 100 символов')
      return
    }
    instruments({ q: query, limit: PAGE, offset })
      .then(async data => {
        if (!live) return
        const items = (data?.items || []).map(item => ({
          id: item.id,
          t: item.ticker,
          n: item.name || item.ticker,
          bg: '#3B2A36',
          logo: 'letter',
        }))
        setPage({ items, total: data?.total || 0 })
        if (!items.length) { setQuotes({}); return }
        try {
          const rows = await quoteBatch(items.map(item => item.t))
          if (!live) return
          const by = {}
          for (const row of rows || []) by[row.ticker] = row
          setQuotes(by)
        } catch {
          if (live) setQuotes({})
        }
      })
      .catch(() => {
        if (!live) return
        setPage({ items: [], total: 0 })
        setQuotes({})
        setError('Каталог MOEX сейчас недоступен. Попробуйте позже.')
      })
    return () => { live = false }
  }, [query, offset, model.refreshVersion])

  const items = page?.items || []
  const total = page?.total || 0

  return (
    <>
      <div className="toolbar enter" style={{ '--d': '.1s' }}>
        <div className="tsearch" style={{ flex: 1, maxWidth: 'none' }}>
          <Icon name="search" />
          <input value={draft} placeholder="Поиск по всем акциям: SBER, Газпром…" aria-label="Поиск по всем акциям" onChange={e => setDraft(e.target.value)} />
        </div>
        {page && <span className="dim">{total ? offset + 1 : 0}–{Math.min(offset + items.length, total)} из {total}</span>}
      </div>
      {page === null && !error && <p className="muted">Загружаем каталог MOEX…</p>}
      {error && <p className="aerr">{error}</p>}
      {page && !error && !items.length && <div className="emptybox"><Icon name="search" /><b>Ничего не найдено</b><p>Нет акций с таким тикером или названием.</p></div>}
      <div className="stockgrid">
        {items.map(item => {
          const quote = quotes[item.t]
          const pct = percent(quote?.changePercent)
          const price = rub(quote?.last)
          const open = tip === item.t
          return (
            <button key={item.t} type="button" className="favcard stockcard" onClick={() => actions.openTicker(item.t, item.n, item.id)} onMouseEnter={() => setTip(item.t)} onMouseLeave={() => setTip(null)} onFocus={() => setTip(item.t)} onBlur={() => setTip(null)}>
              <div className="fhead"><Mark asset={item} /><div><div className="fname">{item.n}</div><div className="ftick">{item.t} · MOEX</div></div></div>
              <div className="fprice">{price}</div>
              <div className={`fchange ${pct ? (pct.n < 0 ? 'down' : 'up') : ''}`}>{pct ? pct.text : '—'}</div>
              {open && (
                <div className="stocktip" role="tooltip">
                  <b>{item.n}</b>
                  <span>{item.t}</span>
                  <span>{price}{pct ? ` · ${pct.text}` : ''}</span>
                  {quote && <span>{when(quote.quoteTime || quote.receivedAt)}</span>}
                </div>
              )}
            </button>
          )
        })}
      </div>
      {page && total > PAGE && (
        <div className="pager">
          <button className="btn btn-ghost btn-sm" type="button" disabled={offset === 0} onClick={() => setOffset(value => Math.max(0, value - PAGE))}>Назад</button>
          <button className="btn btn-ghost btn-sm" type="button" disabled={offset + PAGE >= total} onClick={() => setOffset(value => value + PAGE)}>Дальше</button>
        </div>
      )}
    </>
  )
}

export function TickerPage() {
  const { model, actions, student } = useStudio()
  const symbol = model.ticker
  const [name, setName] = useState(model.tickerName || '')
  const [isin, setIsin] = useState(model.isin || '')
  const [period, setPeriod] = useState('month')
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
        setHistErr(err.message || 'История недоступна')
      })
    return () => { live = false }
  }, [symbol, period])

  const pct = percent(quote?.changePercent)
  const favorite = student.favorites?.includes(symbol) || false

  return (
    <>
      <div className="pagehead enter">
        <h1>{name ? `${name} · ${symbol}` : symbol}</h1>
        <div className="right">
          <button className="btn btn-ghost btn-sm" type="button" aria-pressed={favorite} disabled={student.favorites == null || student.savingFavorite || (!isin && !favorite)} onClick={() => student.toggleFavorite(symbol)}>
            <Icon name="star" />{favorite ? 'В избранном' : 'В избранное'}
          </button>
          <button className="btn btn-ghost btn-sm" type="button" onClick={() => actions.closeTicker()}><Icon name="arrL" /> К рынку</button>
        </div>
        <span className="sub">Акция MOEX · {when(quote?.quoteTime || quote?.receivedAt)}</span>
      </div>
      <div className="card quotehead enter">
        {quoteErr && <p className="aerr">{quoteErr}</p>}
        {!quoteErr && quote === undefined && <p className="muted">Загружаем цену…</p>}
        {quote && (
          <>
            <div className="qprice">{rub(quote.last)}</div>
            <div className={pct ? (pct.n < 0 ? 'down' : 'up') : 'dim'}>{pct ? pct.text : 'Изменение не пришло'}</div>
          </>
        )}
        {(student.errors.favorites || student.errors.home) && <p className="aerr" role="alert">{student.errors.favorites || student.errors.home}</p>}
      </div>
      <TradeForm symbol={symbol} isin={isin} quote={quote?.last} student={student} />
      <div className="card enter" style={{ marginTop: 16 }}>
        <div className="ctabs" style={{ marginBottom: 14 }}>
          {PERIODS.map(([id, label]) => (
            <button key={id} type="button" className={period === id ? 'on' : ''} onClick={() => setPeriod(id)}>{label}</button>
          ))}
        </div>
        {histErr && <p className="aerr">{histErr}</p>}
        {candles === null && !histErr && <p className="muted">Загружаем свечи…</p>}
        {candles && <CandleBoard candles={candles} period={period} />}
      </div>
    </>
  )
}

function TradeForm({ symbol, isin, quote, student }) {
  const [side, setSide] = useState('buy')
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
    if (!canSubmit) return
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
          : err.message)
    }
  }

  return <form className="card enter" style={{ marginTop: 16 }} onSubmit={submit}>
    <div className="sechead"><h2>Учебная сделка</h2></div>
    <div className="tradetabs">
      <button type="button" aria-pressed={side === 'buy'} className={side === 'buy' ? 'on-buy' : ''} disabled={student.trading} onClick={() => setSide('buy')}>Купить</button>
      <button type="button" aria-pressed={side === 'sell'} className={side === 'sell' ? 'on-sell' : ''} disabled={student.trading} onClick={() => setSide('sell')}>Продать</button>
    </div>
    <label htmlFor="tradeQuantity">Количество акций</label>
    <div className="minput"><input id="tradeQuantity" type="text" inputMode="numeric" pattern="[0-9]+" required value={quantity} disabled={student.trading} onChange={event => setQuantity(event.target.value)} /><span>шт.</span></div>
    <div className="est">
      <div className="er"><span>Примерная сумма</span><b>{money(estimated)}</b></div>
      <div className="er"><span>Свободные средства</span><b>{money(student.portfolio ? student.portfolio.balance_minor / 100 : null)}</b></div>
      <div className="er"><span>В позиции</span><b>{student.portfolio ? `${position?.quantity ?? 0} шт.` : '—'}</b></div>
    </div>
    <p className="dim">Сделка исполняется по актуальной цене сервера.</p>
    {!validQuantity && <p className="aerr">Введите целое число от 1 до 1 000 000.</p>}
    {error && <p className="aerr" role="alert">{error}</p>}
    {result && <p role="status">{result.side === 'buy' ? 'Куплено' : 'Продано'} {result.quantity} шт. по {money(result.price)}. Баланс после сделки: {money(result.balance_minor / 100)}.</p>}
    {student.errors.portfolio && <p className="aerr" role="alert">Портфель не удалось обновить. <button className="link" type="button" onClick={student.refresh}>Повторить</button></p>}
    <button className={`btn ${side === 'buy' ? 'btn-up' : 'btn-down'}`} disabled={!canSubmit} type="submit">{student.trading ? 'Выполняем…' : `${side === 'buy' ? 'Купить' : 'Продать'} ${symbol}`}</button>
  </form>
}

function CandleBoard({ candles, period }) {
  const bars = candles.map(candle => {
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

  if (!bars.length) {
    return <div className="emptybox"><b>Свечей за этот период нет</b><p>Пустой ряд — нормальный ответ, а не сбой биржи.</p></div>
  }

  const VW = 960
  const VH = 420
  const L = 72
  const R = VW - 16
  const T = 18
  const B = VH - 36
  const lo = Math.min(...bars.map(bar => bar.l))
  const hi = Math.max(...bars.map(bar => bar.h))
  const span = (hi - lo) || 1
  const y = value => T + (1 - (value - lo) / span) * (B - T)
  const step = (R - L) / bars.length
  const bw = Math.max(2, step * 0.62)
  const x = index => L + step * (index + 0.5)
  const grids = [0, .25, .5, .75, 1]
  const vstep = Math.max(1, Math.round(bars.length / 6))

  function move(event) {
    const rect = event.currentTarget.getBoundingClientRect()
    const px = (event.clientX - rect.left) / rect.width * VW
    const index = Math.max(0, Math.min(bars.length - 1, Math.floor((px - L) / step)))
    setTip({ index, left: x(index) / VW * 100, top: y(bars[index].h) / VH * 100 })
  }

  const hot = tip ? bars[tip.index] : null

  return (
    <div className="chartwrap tickerchart">
      <svg viewBox={`0 0 ${VW} ${VH}`} role="img" aria-label="Свечной график" onPointerMove={move} onPointerLeave={() => setTip(null)}>
        {grids.map(part => {
          const value = hi - part * span
          const yy = y(value)
          return (
            <g key={part}>
              <line x1={L} x2={R} y1={yy} y2={yy} stroke="#3B2A36" strokeDasharray="3 4" />
              <text x={L - 8} y={yy + 3} textAnchor="end" fontSize="11" fill="#BCA9B2" fontFamily="JetBrains Mono,monospace">{rub(value)}</text>
            </g>
          )
        })}
        {bars.map((bar, index) => index % vstep === 0 ? <line key={`v${bar.t || index}`} x1={x(index)} x2={x(index)} y1={T} y2={B} stroke="#3B2A36" strokeDasharray="2 5" /> : null)}
        <line x1={L} x2={R} y1={B} y2={B} stroke="#4E3644" />
        {bars.map((bar, index) => {
          const up = bar.c >= bar.o
          const top = y(Math.max(bar.o, bar.c))
          const height = Math.max(1.4, Math.abs(y(bar.o) - y(bar.c)))
          return (
            <g key={bar.t || index}>
              <line x1={x(index)} x2={x(index)} y1={y(bar.h)} y2={y(bar.l)} stroke={up ? 'var(--up)' : 'var(--down)'} strokeWidth="1.4" />
              <rect x={x(index) - bw / 2} y={top} width={bw} height={height} fill={up ? 'var(--up)' : 'var(--down)'} rx="1" />
            </g>
          )
        })}
        {[0, Math.floor(bars.length / 2), bars.length - 1].map(index => (
          <text key={index} x={x(index)} y={VH - 12} textAnchor="middle" fontSize="11" fill="#BCA9B2" fontFamily="JetBrains Mono,monospace">{axisLabel(bars[index].t, period)}</text>
        ))}
        {hot && <line x1={x(tip.index)} x2={x(tip.index)} y1={T} y2={B} stroke="#F6EEF1" strokeDasharray="3 3" />}
      </svg>
      <div className="ctip" style={{ opacity: hot ? 1 : 0, left: tip ? `${Math.min(82, Math.max(18, tip.left))}%` : '50%', top: tip ? `${Math.max(8, tip.top)}%` : '12%' }}>
        {hot ? `${axisLabel(hot.t, period)} · O ${rub(hot.o)} · H ${rub(hot.h)} · L ${rub(hot.l)} · C ${rub(hot.c)}` : ''}
      </div>
    </div>
  )
}

function axisLabel(iso, period) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  if (period === 'day') return date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })
}
