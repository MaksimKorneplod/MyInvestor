import { useLayoutEffect, useRef, useState } from 'react'
import { Icon } from '../../src/icons'
import { money } from '../../src/format'
import { Arrow, Chevron, Emblem } from '../dashboard-v2/Symbols'
import { lastPrice } from '../dashboard/fixtures'
import { market, periods, priceMove } from '../dashboard-v2/demo'
import { amount, mask, rubles, weight } from './portfolio'

function Sparkline({ asset, expanded = false }) {
  const [index, setIndex] = useState(null)
  const { prices } = asset
  const peak = Math.max(...prices)
  const range = peak - Math.min(...prices) || 1
  const last = prices.length - 1
  const height = expanded ? 104 : 50
  const width = expanded ? 370 : 130
  const id = 'spark-' + asset.ticker + (expanded ? '-detail' : '')
  const line = prices.map((price, i) => [i * width / last, 4 + (height - 13) * (peak - price) / range])
  const path = 'M' + line.map(point => point.join(',')).join('L')
  function inspect(e) {
    const box = e.currentTarget.getBoundingClientRect()
    setIndex(Math.max(0, Math.min(last, Math.round((e.clientX - box.left) * last / box.width))))
  }
  return <div className={'spark ' + priceMove(asset).direction}>
    <svg viewBox={'0 0 ' + width + ' ' + height} preserveAspectRatio="none" aria-hidden="true"
      onPointerMove={expanded ? inspect : undefined} onPointerLeave={() => setIndex(null)}>
      <defs><linearGradient id={id} x2="0" y2="1">
        <stop stopColor="currentColor" stopOpacity=".24"/><stop offset="1" stopColor="currentColor" stopOpacity="0"/>
      </linearGradient></defs>
      <path d={path + 'V' + height + 'H0Z'} fill={'url(#' + id + ')'}/>
      <path d={path} fill="none" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.7" vectorEffect="non-scaling-stroke"/>
      {index != null && <g>
        <path d={'M' + line[index][0] + ' 0v' + height} stroke="currentColor" strokeDasharray="3 4"/>
        <circle cx={line[index][0]} cy={line[index][1]} r="3" fill="currentColor"/>
      </g>}
    </svg>
    {expanded && <div className="session">
      <span>{index == null ? 'Цена к концу сессии' : periods[0].points[index].label + ' МСК'}</span>
      <b>{money(prices[index ?? last])}</b>
    </div>}
  </div>
}

function Star({ asset, favorites, toggle }) {
  const saved = favorites.includes(asset.ticker)
  return <button className="star" title={saved ? 'Убрать из избранного' : 'В избранное'} aria-label={'Избранное · ' + asset.ticker} aria-pressed={saved}
    onClick={() => toggle(asset.ticker)}><Icon name="star"/></button>
}

function Instrument({ asset }) {
  return <span className="instrument"><Emblem ticker={asset.ticker}/>
    <span>{asset.name}<small>{asset.ticker}</small></span>
  </span>
}

export function Market({ open, favorites, toggle, refresh, refreshing }) {
  const strip = useRef(null)
  const [edges, setEdges] = useState({ start: true, end: true })
  const [savedOnly, saveOnly] = useState(false)
  const list = savedOnly ? market.filter(a => favorites.includes(a.ticker)) : market.slice(0, 5)
  function bounds() {
    const row = strip.current
    setEdges({ start: row.scrollLeft < 2, end: row.scrollLeft + row.clientWidth >= row.scrollWidth - 2 })
  }
  useLayoutEffect(() => {
    const observer = new ResizeObserver(bounds)
    observer.observe(strip.current)
    bounds()
    return () => observer.disconnect()
  }, [savedOnly, list.length])
  function move(direction) {
    const row = strip.current
    row.scrollBy({ left: direction * row.firstElementChild.offsetWidth })
  }
  return <section className="market" id="market" aria-label="Котировки Московской биржи">
    <div className="section-title">
      <div className="filters" role="group" aria-label="Отображение котировок">
        <button aria-pressed={!savedOnly} onClick={() => saveOnly(false)}>Рынок</button>
        <button aria-pressed={savedOnly} onClick={() => saveOnly(true)}>Избранное</button>
      </div>
      <div className="market-controls">
        <span>Демо · 14 дек., 17:20 МСК</span>
        <button className="refresh" aria-label="Обновить демоданные" disabled={refreshing} title="Перезагрузить демоснимок" onClick={refresh}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8">
            <path d="M21 11a9 9 0 1 0-1.6 6M21 4v7h-7"/>
          </svg>
        </button>
        {(!edges.start || !edges.end) && <>
          <button aria-label="Предыдущие акции" disabled={edges.start} onClick={() => move(-1)}><Chevron direction="left"/></button>
          <button aria-label="Следующие акции" disabled={edges.end} onClick={() => move(1)}><Chevron/></button>
        </>}
        <button className="more" onClick={() => open({ type: 'catalog' })}>Все акции <Arrow/></button>
      </div>
    </div>
    <div className="watchlist" key={String(savedOnly)} ref={strip} onScroll={bounds}>
      {list.map(asset => {
        const move = priceMove(asset)
        return <article className="quote" key={asset.ticker}>
          <button className="security" aria-haspopup="dialog" onClick={() => open({ type: 'asset', asset })}>
            <Instrument asset={asset}/>
            <span className="price">{money(lastPrice(asset))}</span>
            <span className={'move ' + move.direction}>{move.ratio} <small>за день</small></span>
            <Sparkline asset={asset}/>
          </button>
          <Star asset={asset} favorites={favorites} toggle={toggle}/>
        </article>
      })}
      {!list.length && <div className="empty">
        <Icon name="star"/> В избранном пока пусто
        <button onClick={() => saveOnly(false)}>Выбрать акции <Icon name="arrR"/></button>
      </div>}
    </div>
  </section>
}


export function Catalog({ open, favorites, toggle }) {
  const [query, setQuery] = useState('')
  const match = text => text.toLowerCase().includes(query.toLowerCase().trim())
  const stocks = market.filter(asset => match(asset.name + ' ' + asset.ticker))
  return <>
    <label className="query"><Icon name="search"/>
      <input type="search" value={query} onChange={event => setQuery(event.target.value)}
        placeholder="Название или тикер" aria-label="Текст поиска"/>
    </label>
    {stocks.map(asset => <div className="result" key={asset.ticker}>
      <button onClick={() => open({ type: 'asset', asset })}><Instrument asset={asset}/>
        <span>{money(lastPrice(asset))}<small className={priceMove(asset).direction}>{priceMove(asset).ratio}</small></span>
      </button>
      <Star asset={asset} favorites={favorites} toggle={toggle}/>
    </div>)}

    {!stocks.length && <p>По вашему запросу ничего не найдено</p>}
  </>
}


export function Stock({ account, asset, favorites, toggle, hidden }) {
  const item = account.layers.find(layer => layer.ticker === asset.ticker)
  const move = priceMove(asset)
  return <>
    <div className="stock-heading">
      <span>{asset.ticker} · {asset.industry}</span>
      <Star asset={asset} favorites={favorites} toggle={toggle}/>
    </div>
    <div className="last">{money(lastPrice(asset))} <small className={move.direction}>{move.ratio} за день</small></div>
    <Sparkline asset={asset} expanded/>
    {account.total != null && <p>В портфеле · {hidden ? '•••' : item?.quantity ?? 0} шт.</p>}
    {item && <div className={item.result.direction}>
      {amount(item.result, hidden)} · {item.result.ratio} к цене покупки
    </div>}
  </>
}

export function Portfolio({ account, hidden, open }) {
  if (!account.layers.length) return <p>Состав счёта пока недоступен.</p>
  return <>
    {account.result && <>
      <p>Прибыль по открытым позициям</p>
      <strong className={account.result.direction}>{amount(account.result, hidden)}</strong>
    </>}
    <div className="weights" aria-hidden="true">
      {account.layers.map(layer => <i key={layer.ticker} style={{ flex: layer.portion, background: layer.color }}/>)}
    </div>
    {account.layers.map(layer => {
      const content = <>
        {layer.quantity ? <Instrument asset={layer}/> : <span>Рубли</span>}
        <span className="weight">{weight(layer.portion)}</span>
        <b>{hidden ? mask : rubles(layer.value)}</b>
      </>
      return layer.quantity
        ? <button className="allocation" key={layer.ticker} onClick={() => open({ type: 'asset', asset: layer })}>{content}</button>
        : <div className="allocation" key={layer.ticker}>{content}</div>
    })}
  </>
}
