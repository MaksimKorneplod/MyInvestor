import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Icon } from '../../src/icons'
import { money } from '../../src/format'
import { LESSONS, LESSON_ART } from '../../src/mock'
import { invested, lastPrice, layers, profit, snapshot, total } from '../dashboard/fixtures'
import { market, news, performance, periods, priceMove } from './demo'
import { Arrow, Brand, Chevron, Emblem } from './Symbols'
import { Horizon } from './Horizon'
import './dashboard.css'

const moneyShort = value => money(value).replace(',00', '')
const masked = '•••••• ₽'
const currentLesson = index => LESSONS[index] ?? LESSONS[0]

function Header({ open }) {
  const [active, setActive] = useState(location.hash || '#overview')
  useEffect(() => {
    const sync = () => setActive(location.hash || '#overview')
    const shortcut = e => {
      if ((e.metaKey || e.ctrlKey) && e.code === 'KeyK') {
        e.preventDefault()
        open({ type: 'search' })
      }
    }
    window.addEventListener('hashchange', sync)
    window.addEventListener('keydown', shortcut)
    return () => {
      window.removeEventListener('hashchange', sync)
      window.removeEventListener('keydown', shortcut)
    }
  }, [open])

  return <header><div className="wrap header-inner">
    <Brand/>
    <nav aria-label="Разделы кабинета">
      <a href="#overview" aria-current={active === '#overview' && 'location'}>Обзор</a>
      <button onClick={() => open({ type: 'portfolio' })}>Портфель</button>
      <a href="#market" aria-current={active === '#market' && 'location'}>Рынок</a>
      <a href="#learning" aria-current={active === '#learning' && 'location'}>Обучение</a>
      <a href="#news" aria-current={active === '#news' && 'location'}>Новости</a>
    </nav>
    <div className="tools">
      <button className="search" aria-label="Поиск по акциям и новостям" onClick={() => open({ type: 'search' })}>
        <Icon name="search"/><kbd>{navigator.platform.includes('Mac') ? '⌘' : 'Ctrl'} K</kbd>
      </button>
      <button className="profile" aria-label={'Профиль · ' + snapshot.student} onClick={() => open({ type: 'profile' })}>
        <span className="photo portrait"/><span>{snapshot.student}</span><Chevron direction="down"/>
      </button>
    </div>
  </div></header>
}

function Account({ hidden, toggle, open }) {
  const [period, select] = useState(periods[2])
  const result = performance(total, period.points[0].value)
  return <section className="account" aria-labelledby="account-label">
    <div className="wrap panorama">
      <div className="summary">
        <h1 id="account-label">Учебный портфель
          <button onClick={toggle} className={'eye' + (hidden ? ' concealed' : '')}
            aria-label={hidden ? 'Показать суммы' : 'Скрыть суммы'} aria-pressed={hidden}><Icon name="eye"/></button>
        </h1>
        <div className="balance">{hidden ? '••••••' : total.toLocaleString('ru-RU')}<span>₽</span></div>
        <div className="change" aria-live="polite">
          <strong className={result.direction}>{hidden ? masked : result.amount} <span>({result.ratio})</span></strong>
          <span>{period.label}</span>
        </div>
        <button className="breakdown" onClick={() => open({ type: 'portfolio' })} title="Посмотреть состав портфеля">
          <span><small>В акциях</small><b>{hidden ? masked : moneyShort(invested)}</b></span>
          <span><small>Свободные средства</small><b>{hidden ? masked : moneyShort(snapshot.cash)}</b></span>
          <Chevron/>
        </button>
      </div>
      <Horizon period={period} select={select} hidden={hidden}/>
    </div>
  </section>
}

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
  return <button className="star" aria-label={'Избранное · ' + asset.ticker} aria-pressed={saved}
    onClick={() => toggle(asset.ticker)}><Icon name="star"/></button>
}

function Instrument({ asset }) {
  return <span className="instrument"><Emblem ticker={asset.ticker}/>
    <span>{asset.name}<small>{asset.ticker}</small></span>
  </span>
}

function Market({ open, favorites, toggle }) {
  const [savedOnly, saveOnly] = useState(false)
  const list = savedOnly ? market.filter(a => favorites.includes(a.ticker)) : market.slice(0, 5)
  return <section className="market" id="market" aria-label="Котировки Московской биржи">
    <div className="section-title">
      <div className="filters" role="group" aria-label="Отображение котировок">
        <button aria-pressed={!savedOnly} onClick={() => saveOnly(false)}>Рынок</button>
        <button aria-pressed={savedOnly} onClick={() => saveOnly(true)}>Избранное</button>
      </div>
      <button className="more" onClick={() => open({ type: 'catalog' })}>Все акции <Arrow/></button>
    </div>
    <div className="watchlist">
      {list.map(asset => {
        const move = priceMove(asset)
        return <article className="quote" key={asset.ticker}>
          <button className="security" onClick={() => open({ type: 'asset', asset })}>
            <Instrument asset={asset}/>
            <span className="price">{money(lastPrice(asset))}</span>
            <span className={'move ' + move.direction}>{move.ratio}</span>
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

function Learning({ completed, open }) {
  const lesson = currentLesson(completed)
  const finished = completed === LESSONS.length
  return <section id="learning" className="learning" aria-labelledby="learn-title">
    <div className="section-title"><h2 id="learn-title">Обучение</h2>
      <div className="progress">
        <div aria-hidden="true">{LESSONS.map((l, i) => <i className={i < completed ? 'done' : ''} key={l.id}/>)}</div>
        <span>{completed} из {LESSONS.length} уроков</span>
      </div>
    </div>
    <div className="cover">
      <div className="cover-meta"><Icon name="book"/>
        {finished ? 'Курс пройден' : 'Урок ' + lesson.id} <i/> {lesson.min} мин
      </div>
      <h3>{lesson.id === 3 ? 'Диверсификация портфеля' : lesson.t}</h3>
      <button className="continue" onClick={() => open({ type: 'lesson', lesson })}>
        <svg width="13" height="14" viewBox="0 0 13 14" fill="currentColor" aria-hidden="true">
          <path d="M1 2.2Q1 .5 2.6 1.4l8.4 4.7q1.6.9 0 1.8l-8.4 4.7Q1 13.5 1 11.8Z"/>
        </svg>
        {finished ? 'Повторить первый урок' : 'Продолжить урок'}
      </button>
    </div>
  </section>
}

function News({ open }) {
  return <section id="news" className="news" aria-labelledby="news-title">
    <div className="section-title"><h2 id="news-title">Новости рынка</h2>
      <time dateTime="2026-12-14">14 декабря</time>
    </div>
    <div className="feed">{news.map(article =>
      <button key={article.time} onClick={() => open({ type: 'news', article })}>
        <span className={'photo ' + article.photo}/>
        <span><small>{article.time} <i/> {article.category}</small><strong>{article.title}</strong></span>
        <Chevron/>
      </button>
    )}</div>
  </section>
}

function Portfolio({ hidden, open }) {
  return <>
    <p>Прибыль по открытым позициям</p>
    <strong className="gain">{hidden ? masked : '+' + moneyShort(profit)}</strong>
    <div className="weights" aria-hidden="true">
      {layers.map(layer => <i key={layer.symbol} style={{ width: layer.value / total * 100 + '%' }}/>)}
    </div>
    {layers.map(layer => {
      const asset = market.find(a => a.ticker === layer.symbol)
      const content = <>
        {asset ? <Instrument asset={asset}/> : <span>Рубли</span>}
        <span className="weight">{(layer.value / total * 100).toLocaleString('ru-RU', { maximumFractionDigits: 1 })}%</span>
        <b>{hidden ? masked : moneyShort(layer.value)}</b>
      </>
      return asset
        ? <button className="allocation" key={layer.symbol} onClick={() => open({ type: 'asset', asset })}>{content}</button>
        : <div className="allocation" key={layer.symbol}>{content}</div>
    })}
  </>
}

function Catalog({ open, favorites, toggle, search }) {
  const [query, setQuery] = useState('')
  const match = text => text.toLowerCase().includes(query.toLowerCase().trim())
  const stocks = market.filter(asset => match(asset.name + ' ' + asset.ticker))
  const stories = search ? news.filter(item => match(item.title + ' ' + item.category)) : []
  return <>
    <label className="query"><Icon name="search"/>
      <input type="search" value={query} onChange={event => setQuery(event.target.value)}
        placeholder={search ? 'Название, тикер или новость' : 'Название или тикер'} aria-label="Текст поиска"/>
    </label>
    {stocks.map(asset => <div className="result" key={asset.ticker}>
      <button onClick={() => open({ type: 'asset', asset })}><Instrument asset={asset}/>
        <span>{money(lastPrice(asset))}<small className={priceMove(asset).direction}>{priceMove(asset).ratio}</small></span>
      </button>
      <Star asset={asset} favorites={favorites} toggle={toggle}/>
    </div>)}
    {stories.map(article => <button className="headline" key={article.time}
      onClick={() => open({ type: 'news', article })}>{article.title} <Arrow/></button>)}
    {!stocks.length && !stories.length && <p>По вашему запросу ничего не найдено</p>}
  </>
}

function Details({ view, open, close, favorites, toggle, hidden, completed, complete }) {
  const ref = useRef(null)
  const { type, asset, lesson, article } = view
  const title = {
    portfolio: 'Состав портфеля', profile: snapshot.student, search: 'Поиск', catalog: 'Акции MOEX',
    asset: asset?.name, lesson: lesson?.t, news: article?.title,
  }
  useEffect(() => {
    const dialog = ref.current
    const previous = document.activeElement
    dialog.showModal()
    return () => {
      dialog.close()
      previous?.focus({ preventScroll: true })
    }
  }, [])
  useEffect(() => {
    const target = ref.current.querySelector('input') || ref.current.querySelector('h2')
    ref.current.scrollTop = 0
    target.focus({ preventScroll: true })
  }, [view])
  return <dialog ref={ref} aria-labelledby="detail-title" onCancel={close}
    onClick={e => { if (e.target === ref.current) close() }}>
    <div className="detail">
      <button className="dismiss" aria-label="Закрыть" onClick={close}><Icon name="x"/></button>
      {type === 'profile' && <span className="photo portrait"/>}
      {asset && <Emblem ticker={asset.ticker}/>}
      {article && <p>{article.category} · {article.time}</p>}
      {lesson && <p>Урок {lesson.id} · {lesson.min} мин</p>}
      <h2 tabIndex="-1" id="detail-title">{title[type]}</h2>
      {type === 'profile' && <>
        <p>Ученик · Демонстрационный счёт</p>
        <p>В избранном — {favorites.length}. Пройдено уроков — {completed} из {LESSONS.length}.</p>
        <button className="action" onClick={() => open({ type: 'portfolio' })}>Мой портфель <Icon name="arrR"/></button>
      </>}
      {type === 'portfolio' && <Portfolio hidden={hidden} open={open}/>}
      {(type === 'search' || type === 'catalog') &&
        <Catalog open={open} favorites={favorites} toggle={toggle} search={type === 'search'}/>}
      {asset && <>
        <div className="stock-heading">
          <span>{asset.ticker} · {asset.industry}</span>
          <Star asset={asset} favorites={favorites} toggle={toggle}/>
        </div>
        <div className="last">{money(lastPrice(asset))} <small className={priceMove(asset).direction}>{priceMove(asset).ratio}</small></div>
        <Sparkline asset={asset} expanded/>
        <p>В портфеле · {hidden ? '•••' : asset.quantity} шт.</p>
      </>}
      {article && <p>{article.body}</p>}
      {lesson && <>
        <p>{lesson.d}</p>
        {LESSON_ART[lesson.id]?.map(([heading, body]) => <section key={heading}><h3>{heading}</h3><p>{body}</p></section>)}
        {lesson.id > completed && <button className="action" onClick={complete}>Завершить урок <Icon name="check"/></button>}
      </>}
    </div>
  </dialog>
}

function Dashboard() {
  const [view, open] = useState(null)
  const [completed, setCompleted] = useState(2)
  const [hidden, setHidden] = useState(false)
  const [favorites, setFavorites] = useState(snapshot.favorites)
  function toggle(ticker) {
    setFavorites(list => list.includes(ticker) ? list.filter(t => t !== ticker) : [...list, ticker])
  }
  function complete() {
    setCompleted(count => count + 1)
    open(null)
  }
  return <div id="overview">
    <Header open={open}/>
    <main>
      <Account hidden={hidden} toggle={() => setHidden(!hidden)} open={open}/>
      <div className="wrap">
        <Market open={open} favorites={favorites} toggle={toggle}/>
        <div className="journal">
          <Learning completed={completed} open={open}/>
          <News open={open}/>
        </div>
        <footer>Учебный счёт <i/> Демонстрационные данные на {snapshot.date} г.</footer>
      </div>
    </main>
    {view && <Details view={view} open={open} close={() => open(null)} hidden={hidden}
      favorites={favorites} toggle={toggle} completed={completed} complete={complete}/>}
  </div>
}

createRoot(document.getElementById('root')).render(<Dashboard/>)
