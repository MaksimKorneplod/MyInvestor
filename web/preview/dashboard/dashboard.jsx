import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Icon } from '../../src/icons'
import { LESSONS, LESSON_ART } from '../../src/mock'
import { money, percent } from '../../src/format'
import { dispatches, invested, lastPrice, layers, profit, securities, snapshot, total } from './fixtures'
import { PortfolioPrint, StudyPrint } from './Engravings'
import './dashboard.css'

const integer = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 })
const rubles = value => integer.format(value) + ' ₽'
const share = value => Math.round(value / total * 100) + '%'
const sections = [['overview', 'Обзор'], ['market', 'Рынок'], ['learning', 'Обучение'], ['news', 'Новости']]

function Masthead() {
  const [section, setSection] = useState(location.hash.slice(1) || 'overview')
  useEffect(() => {
    const sync = () => setSection(location.hash.slice(1) || 'overview')
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])
  return <header className="mast"><div className="mast-inner">
    <a className="wordmark" href="#overview" aria-label="MyInvestor — обзор"><svg viewBox="0 0 34 29" aria-hidden="true"><path fill="currentColor" d="M1 26 10 5h5L6 26zm10 0L22 1h5L16 26zm10 0 8-18h5l-8 18z"/></svg>MyInvestor</a>
    <nav aria-label="Разделы обзора">{sections.map(([id, name]) => <a key={id} href={'#' + id} aria-current={section === id ? 'location' : undefined}>{name}</a>)}</nav>
    <div className="identity"><span className="avatar">АВ</span><div>{snapshot.student}<small>Кабинет ученика</small></div></div>
  </div></header>
}

function Account() {
  const [active, setActive] = useState(null)
  const layer = layers[active]
  return <section className="account" id="overview" aria-labelledby="account-title">
    <div className="account-copy">
      <div className="account-label"><span className="account-dot"/>Учебный счёт</div>
      <h1 id="account-title">Мой портфель</h1>
      <div className="balance">{integer.format(total)} <small>₽</small></div>
      <p className="performance"><strong>↗ +{rubles(profit)}</strong><span>прибыль по позициям</span></p>
      <dl className="allocation"><div><dt>В инструментах</dt><dd>{rubles(invested)}</dd></div><div><dt>Свободные средства</dt><dd>{rubles(snapshot.cash)}</dd></div></dl>
    </div>
    <figure className="portfolio-figure">
      <div className="plate-grid" aria-hidden="true"/>
      <PortfolioPrint active={active} />
      <figcaption><div className="figure-line"><span>Состав счёта</span><b aria-live="polite">{layer ? layer.label + ' · ' + share(layer.value) : '3 акции и рубли'}</b></div>
        <div className="keys">{layers.map((l,i) => <button key={l.symbol} aria-pressed={i === active} aria-label={l.label + ', ' + share(l.value)} onClick={() => setActive(active === i ? null : i)}><i/>{l.symbol}</button>)}</div>
      </figcaption>
    </figure>
  </section>
}

function dayChange(asset) {
  return percent((lastPrice(asset) / asset.prices[0] - 1) * 100)
}

function PriceLine({ asset, detail = false }) {
  const [point, setPoint] = useState(null)
  const width = detail ? 420 : 92, height = detail ? 112 : 28
  const min = Math.min(...asset.prices), max = Math.max(...asset.prices)
  const points = asset.prices.map((p,i) => [3 + (width-6)*i/(asset.prices.length-1), height-4 - (height-8)*(p-min)/(max-min || 1)])
  const setFromPointer = e => {
    const rect = e.currentTarget.getBoundingClientRect()
    setPoint(Math.max(0, Math.min(points.length-1, Math.round((e.clientX-rect.left)/rect.width*(points.length-1)))))
  }
  return <div className={'price-line ' + (dayChange(asset).n >= 0 ? 'gain' : 'loss')}>
    <svg viewBox={'0 0 ' + width + ' ' + height} preserveAspectRatio="none" aria-hidden="true" onPointerMove={detail ? setFromPointer : undefined} onPointerLeave={() => setPoint(null)}>
      <path d={'M0 '+(height-4)+'H'+width} fill="none" stroke="currentColor" strokeDasharray="1 4" opacity=".22"/>
      <polyline points={points.map(p => p.join(',')).join(' ')} fill="none" stroke="currentColor" strokeWidth={detail ? 2 : 1.5} vectorEffect="non-scaling-stroke" />
      {detail && point != null && <g><path d={'M'+points[point][0]+' 0v'+height} stroke="currentColor" strokeDasharray="3 4"/><circle cx={points[point][0]} cy={points[point][1]} r="4" fill="currentColor"/></g>}
    </svg>
    {detail && <div className="chart-caption"><span>Динамика за сессию</span><b>{money(asset.prices[point ?? asset.prices.length - 1])}</b></div>}
  </div>
}

function Market({ open }) {
  const [favorites, setFavorites] = useState(snapshot.favorites)
  const [filter, setFilter] = useState(false)
  const visible = filter ? securities.filter(a => favorites.includes(a.ticker)) : securities
  function toggle(ticker) {
    setFavorites(current => current.includes(ticker) ? current.filter(t => t !== ticker) : [...current, ticker])
  }
  return <section id="market" className="market" aria-labelledby="market-title">
    <div className="section-head"><h2 id="market-title">Рынок <small>MOEX</small></h2>
      <div className="switch" role="group" aria-label="Фильтр котировок"><button aria-pressed={!filter} onClick={() => setFilter(false)}>Все</button><button aria-pressed={filter} onClick={() => setFilter(true)}>Избранное <span>{favorites.length}</span></button></div>
    </div>
    <table><thead><tr><th>Инструмент</th><th className="spark-cell">За сессию</th><th>Цена</th><th>За день</th><th><span className="sr">Избранное</span></th></tr></thead>
      <tbody>{visible.map(asset => { const change = dayChange(asset), saved = favorites.includes(asset.ticker)
        return <tr key={asset.ticker}><td><button className="instrument" onClick={() => open({asset})}><span className="asset-mark" style={{'--ink':asset.ink}}>{asset.mark}</span><span>{asset.name}<small>{asset.ticker}</small></span></button></td><td className="spark-cell"><PriceLine asset={asset}/></td><td>{money(lastPrice(asset))}</td><td className={change.n >= 0 ? 'gain' : 'loss'}>{change.text}</td><td><button className={'star' + (saved ? ' saved' : '')} onClick={() => toggle(asset.ticker)} aria-pressed={saved} aria-label={'Избранное ' + asset.ticker}><Icon name="star"/></button></td></tr>
      })}</tbody></table>
      {!visible.length && <p className="empty">Выберите звезду рядом с инструментом на вкладке «Все».</p>}
  </section>
}

function Course({ completed, open }) {
  const lesson = LESSONS[completed]
  return <section className="course" id="learning" aria-labelledby="course-title">
    <div className="paper">
      <div className="paper-head"><span><Icon name="book"/> Практикум</span><span>{lesson ? String(completed + 1).padStart(2,'0') : completed} / {String(LESSONS.length).padStart(2,'0')}</span></div>
      <StudyPrint/>
      <div className="paper-content"><p>{lesson ? 'Текущий урок · ' + lesson.min + ' мин' : 'Обучение'}</p><h2 id="course-title">{lesson?.t || 'Курс пройден'}</h2></div>
      <button className="lesson-link" onClick={() => open({lesson: lesson || LESSONS[0]})}>{lesson ? 'Продолжить урок' : 'Повторить первый урок'} <Icon name="arrR"/></button>
    </div>
    <div className="course-foot"><span>Пройдено уроков</span><b>{completed} из {LESSONS.length}</b><div>{LESSONS.map((l,i) => <i key={l.id} className={i < completed ? 'done' : ''}/>)}</div></div>
  </section>
}

function News({ open }) {
  return <section className="news" id="news"><div className="section-head"><h2>Лента рынка</h2><span>14 декабря</span></div>
    <div className="dispatches">{dispatches.map(item => <button key={item.time} onClick={() => open({article:item})}><span className="dispatch-meta"><time>{item.time}</time> {item.category}</span><strong>{item.title}</strong><Icon name="arrR"/></button>)}</div>
  </section>
}

function Detail({ detail, close, complete, completed }) {
  const ref = useRef(null)
  useEffect(() => { ref.current.showModal() }, [])
  const { asset, article, lesson } = detail
  return <dialog ref={ref} onClose={close} onClick={e => { if(e.target === ref.current) ref.current.close() }} aria-labelledby="detail-title">
    <div className="detail-body"><button className="dismiss" onClick={() => ref.current.close()} aria-label="Закрыть"><Icon name="x"/></button>
      <p className="detail-label">{asset ? asset.ticker + ' · ' + asset.industry : article ? article.category + ' · ' + article.time : 'Урок ' + lesson.id + ' · ' + lesson.min + ' мин'}</p>
      <h2 id="detail-title">{asset?.name || article?.title || lesson.t}</h2>
      {asset && <><div className="detail-quote">{money(lastPrice(asset))} <small className={dayChange(asset).n >= 0 ? 'gain' : 'loss'}>{dayChange(asset).text}</small></div><PriceLine asset={asset} detail/><p>В портфеле · {asset.quantity} шт.</p></>}
      {article && <p>{article.body}</p>}
      {lesson && <><p>{lesson.d}</p>{LESSON_ART[lesson.id]?.map(([heading, body]) => <div key={heading}><h3>{heading}</h3><p>{body}</p></div>)}{lesson.id > completed && <button className="complete" onClick={() => { complete(); ref.current.close() }}>Отметить пройденным <Icon name="check"/></button>}</>}
    </div>
  </dialog>
}

function Dashboard() {
  const [detail, open] = useState(null)
  const [completed, setCompleted] = useState(2)
  return <><Masthead/><main>
    <div className="dateline"><span>Кабинет ученика <i>/</i> <b>Обзор</b></span><span>{snapshot.date} <i>·</i> Демо</span></div>
    <Account/>
    <div className="workspace"><Market open={open}/><Course completed={completed} open={open}/></div>
    <News open={open}/>
  </main>{detail && <Detail detail={detail} close={() => open(null)} completed={completed} complete={() => setCompleted(n => n + 1)}/>}</>
}

createRoot(document.getElementById('root')).render(<Dashboard/>)
