import { useEffect, useRef, useState } from 'react'
import { ErrorNotice } from '../notifications'
import { history, instruments, quoteBatch } from '../api'
import { useStudio } from '../studio'
import { money, when } from '../format'
import { Icon } from '../icons'
import { Arrow } from '../design/Symbols'
import { Change, Empty, Favorite, Heading, Identity, Loading, Pager, Tabs, tone } from '../design/UI'
import { candlesToSeries } from '../portfolio/model'
import './market.css'

function useCarousel(count, motion) {
  const carousel = useRef(null)
  const [carouselEdges, setCarouselEdges] = useState({ start: true, end: true })
  useEffect(() => {
    const node = carousel.current
    if (!node) return undefined
    const update = () => setCarouselEdges({
      start: node.scrollLeft <= 1,
      end: node.scrollLeft + node.clientWidth >= node.scrollWidth - 1,
    })
    update()
    const observer = new ResizeObserver(update)
    observer.observe(node)
    node.addEventListener('scroll', update, { passive: true })
    return () => { observer.disconnect(); node.removeEventListener('scroll', update) }
  }, [count])
  function scroll(direction) {
    const node = carousel.current
    if (node) node.scrollBy({ left: direction * node.clientWidth, behavior: motion === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
  }
  return { ref: carousel, edges: carouselEdges, scroll }
}

function Spark({ ticker, version }) {
  const ref = useRef(null)
  const [values, setValues] = useState([])
  useEffect(() => {
    let live = true
    if (!window.IntersectionObserver) return
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      observer.disconnect()
      history(ticker,'day').then(payload => {
        if (live) setValues(candlesToSeries(payload?.candles).map(p => p.value))
      }).catch(() => { if (live) setValues([]) })
    })
    observer.observe(ref.current)
    return () => { live = false; observer.disconnect() }
  }, [ticker,version])
  const low = Math.min(...values)
  const range = Math.max(...values) - low
  const path = values.map((n,i) => (i ? 'L' : 'M') + (i*98/(values.length-1)) + ' ' + (range ? 36-32*(n-low)/range : 20)).join(' ')
  return <svg ref={ref} className={'spark ' + tone(values.at(-1)-values[0])} viewBox="0 0 100 40" aria-hidden="true">
    {values.length > 1 && <><path d={path+' V40 H0 Z'} fill="currentColor" opacity=".12"/>
      <path d={path} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/></>}
  </svg>
}

function saved(student) {
  return (student.favorites || []).map(ticker => student.home?.instruments?.find(i => i.ticker === ticker) || {ticker})
}

export function MarketStrip() {
  const { student, model, actions } = useStudio()
  const [fav, setFav] = useState(false)
  const { home, favorites, errors } = student
  const list = fav ? saved(student) : home?.instruments || []
  const { ref, scroll, edges } = useCarousel(list.length, model.account.settings.motion)
  const quotes = new Map((home?.quotes || []).map(q => [q.ticker,q]))
  const failed = fav ? favorites == null && (errors.home || home) : errors.home || home?.unavailable?.includes('catalog')
  const loading = !failed && (fav ? favorites === null : !home)
  return <section className="watch">
    <div className="between">
      <div className="watch-tabs">{['Рынок','Избранное'].map((title,i) =>
        <button key={title} aria-pressed={fav === !!i} onClick={() => { setFav(!!i); ref.current.scrollLeft = 0 }}>{title}</button>)}</div>
      <div className="right">
        {(!edges.start || !edges.end) && <>
          <button className="icobtn" aria-label="Предыдущие акции" disabled={edges.start} onClick={() => scroll(-1)}><Icon name="arrL"/></button>
          <button className="icobtn" aria-label="Следующие акции" disabled={edges.end} onClick={() => scroll(1)}><Icon name="arrR"/></button>
        </>}
        <button className="link" onClick={actions.openMarket}>Все акции <Arrow/></button>
      </div>
    </div>
    {errors.home && <ErrorNotice message="Не удалось обновить рынок и избранное."/>}
    {errors.favorites && <ErrorNotice message="Не удалось обновить избранное."/>}
    {home?.unavailable?.includes('quotes') && (!student.portfolio || student.portfolio.total_value != null) && <ErrorNotice message="Котировки временно недоступны."/>}
    <div ref={ref} className="watch-list" role="region" aria-label="Котировки акций">
      {list.length ? list.map(({ ticker, id, name }) => {
        const quote = quotes.get(ticker)
        return <div key={ticker} className="quote">
          <button className="quote-open" onClick={() => actions.openTicker(ticker,name,id)}>
            <Identity ticker={ticker} name={name}/>
            <b>{money(quote?.last)}</b><small><Change value={quote?.changePercent}/> за день</small>
            {quote?.last != null && <Spark ticker={ticker} version={model.refreshVersion}/>}
          </button>
          <Favorite ticker={ticker} student={student}/>
        </div>
      }) : loading ? <Loading/> : failed ? <Empty title="Данные недоступны" retry={actions.tick}/> :
        <Empty title={fav ? 'Избранное пока пусто' : 'Нет инструментов'} icon={fav ? 'star' : 'trend'}>
          {fav && 'Добавляйте акции звёздочкой рядом с названием.'}
        </Empty>}
    </div>
  </section>
}

const PAGE = 48
export function MarketScreen() {
  const { actions, model, student } = useStudio()
  const [offset, setOffset] = useState(0)
  const [fav, setFav] = useState(false)
  const [page, setPage] = useState(null)
  const [quotes, setQuotes] = useState({})
  const [error, setError] = useState(false)
  const [quotesError, setQuotesError] = useState(false)
  const favorites = student.favorites
  const filter = fav ? favorites?.join(',') : null
  useEffect(() => {
    let live = true
    setError(false)
    setQuotesError(false)
    setPage(null)
    setQuotes({})
    async function load() {
      if (fav && !favorites) return
      const data = fav ? { total:favorites.length, items:saved(student).slice(offset,offset+PAGE) } : await instruments({ limit: PAGE, offset })
      if (!live) return
      const items = data?.items || []
      setPage({items, total:data?.total || 0})
      if (!items.length) return
      try {
        const rows = await quoteBatch(items.map(item => item.ticker))
        if (live) setQuotes(Object.fromEntries((rows || []).map(row => [row.ticker,row])))
      } catch { if (live) setQuotesError(true) }
    }
    load().catch(() => { if (live) setError(true) })
    return () => { live = false }
  }, [offset,fav,model.refreshVersion,filter])
  useEffect(() => {
    if (fav && favorites && offset > 0 && offset >= favorites.length) setOffset(offset - PAGE)
  }, [fav, favorites, offset])
  const failure = error || (fav && !favorites && student.errors.home)
  return <>
    <Heading title="Рынок" sub="Акции Московской биржи · TQBR">
      <Tabs options={[[false,'Все акции'],[true,'Избранное','star']]} label="Список акций" value={fav} onChange={value => { setOffset(0); setFav(value) }}/>
    </Heading>
    {quotesError && <ErrorNotice message="Не удалось загрузить котировки."/>}
    {student.errors.favorites && <ErrorNotice message="Не удалось изменить избранное."/>}
    {failure ? <><ErrorNotice message="Список акций недоступен."/><Empty title="Нет данных" retry={actions.tick}/></>
      : !page ? <Loading/> : !page.items.length ? <Empty title={fav ? 'В избранном пока нет акций' : 'Каталог пуст'}/> :
      <><div className="market-table">
        <div className="market-row labels"><span>Инструмент · {page.total}</span><span>Время котировки, МСК</span><span>Цена</span><span>За день</span></div>
        {page.items.map(item => {
          const quote = quotes[item.ticker]
          return <div key={item.ticker} className="instrument-row">
            <button className="market-row" onClick={() => actions.openTicker(item.ticker,item.name,item.id)}>
              <Identity ticker={item.ticker} name={item.name}/>
              <small>{when(quote?.quoteTime || quote?.receivedAt)}</small>
              <b>{money(quote?.last)}</b><Change value={quote?.changePercent}/>
            </button>
            <Favorite ticker={item.ticker} student={student}/>
          </div>
        })}
      </div><Pager size={PAGE} offset={offset} total={page.total} onChange={value => { setOffset(value); window.scrollTo(0,0) }}/></>}
  </>
}
