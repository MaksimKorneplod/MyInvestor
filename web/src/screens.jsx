import Trajectory from './Trajectory'
import { ErrorNotice } from './notifications'
import { useEffect, useRef, useState } from 'react'
import { Bull, Icon, Mark } from './icons'
import { TRADERS, fmtMoney, fmtPct, levelOf } from './mock'
import { money, percent } from './format'
import { lessonAvailable, useStudio } from './studio'
import { ApiError, news } from './api'

const tiny = { width: 12, height: 12 }

function activateOnKey(event, action) {
  if (event.key !== 'Enter' && event.key !== ' ') return
  event.preventDefault()
  action()
}

export function NewsFeed() {
  const { actions } = useStudio()
  const pageSize = 50
  const [offset, setOffset] = useState(0)
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    let live = true
    setError('')
    news(pageSize, offset)
      .then(payload => { if (live) setData(payload) })
      .catch(err => { if (live) { setData(null); setError(err instanceof ApiError ? err.message : 'Лента новостей недоступна') } })
    return () => { live = false }
  }, [offset, refresh])

  const items = data?.items || []
  const total = data?.total || 0
  const from = total ? offset + 1 : 0
  const to = Math.min(offset + items.length, total)

  return (
    <>
      <div className="pagehead enter">
        <h1>Новости</h1>
        <span className="sub">Лента Интерфакс · актуальные новости рынка и экономики</span>
        <div className="right">
          <button className="btn btn-ghost btn-sm" type="button" onClick={() => setRefresh(value => value + 1)}><Icon name="trend" /> Обновить</button>
        </div>
      </div>
      <div className="card news-page">
        {data === null && !error && <p className="muted">Загружаем ленту новостей…</p>}
        {error && <ErrorNotice message={error} />}
        {data && !items.length && <div className="emptybox"><Icon name="news" /><b>Новостей нет</b><p>Источник сейчас не вернул новости.</p></div>}
        {!!items.length && (
          <>
            <div className="news-page-meta dim">{from}–{to} из {total}</div>
            <div className="news-page-list">
              {items.map((item, index) => (
                <article className="nitem news-page-item" key={item.link || `${item.title}-${index}`}>
                  {item.image && (
                    <div className="nthumb">
                      <img className="news-image" src={item.image} alt="" loading="lazy" onError={event => { event.currentTarget.closest('.nthumb')?.remove() }} />
                    </div>
                  )}
                  <div className="ntxt">
                    {item.category && <span className="nchip2">{item.category}</span>}
                    <h4>{item.title}</h4>
                    {item.description && <p>{item.description}</p>}
                    <div className="nmeta">
                      <span>{item.pubDate || 'Интерфакс'}</span>
                      <a href={item.link} target="_blank" rel="noreferrer" onClick={event => event.stopPropagation()}>Источник</a>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
        {total > pageSize && (
          <div className="pager">
            <button className="btn btn-ghost btn-sm" type="button" disabled={offset === 0} onClick={() => setOffset(value => Math.max(0, value - pageSize))}>Назад</button>
            <button className="btn btn-ghost btn-sm" type="button" disabled={offset + pageSize >= total} onClick={() => setOffset(value => value + pageSize)}>Дальше</button>
          </div>
        )}
      </div>
    </>
  )
}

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
    if (node) node.scrollBy({ left: direction * node.clientWidth, behavior: motion === 'off' ? 'instant' : 'smooth' })
  }
  return { ref: carousel, edges: carouselEdges, scroll }
}

export function Home({ name }) {
  const { model, actions, student, lessons } = useStudio()
  const { account } = model
  const { portfolio, home, favorites, savingFavorite, errors } = student
  const favoriteCarousel = useCarousel(favorites?.length, account.settings.motion)
  const marketCarousel = useCarousel(home?.instruments?.length, account.settings.motion)
  const byTicker = new Map((home?.instruments || []).map(item => [item.ticker, item]))
  const quotes = new Map((home?.quotes || []).map(item => [item.ticker, item]))
  const available = portfolio ? portfolio.balance_minor / 100 : null
  const invested = portfolio?.total_value == null ? null : Number(portfolio.total_value) - available
  const news = account.news
  const done = account.lessons.length
  const nextLesson = lessons.find(lesson => !account.lessons.includes(lesson.id) && lessonAvailable(account.lessons, lesson.id))
  const accountTotal = Number(portfolio?.total_value)
  const cashPercent = invested != null && accountTotal > 0 ? Math.max(0, Math.min(100, available / accountTotal * 100)) : null
  const display = value => value == null ? '—' : fmtMoney(Number(value), account.settings.compact)
  function cards(tickers) {
    return tickers.map(ticker => {
      const instrument = byTicker.get(ticker)
      const quote = quotes.get(ticker)
      const change = percent(quote?.changePercent)
      const name = instrument?.name || ticker
      return <div key={ticker} className="favcard enter">
        <div className="fhead"><Mark asset={{ t: ticker, n: name, bg: '#3B2A36', logo: 'letter' }} />
          <div><button className="link" onClick={() => actions.openTicker(ticker, name, instrument?.id)}>{name}</button><div className="ftick">{ticker} · MOEX</div></div>
          {<div className="fctrl"><button className={`icobtn star ${favorites?.includes(ticker) ? 'on' : ''}`} type="button" disabled={favorites == null || savingFavorite} aria-pressed={favorites?.includes(ticker) || false} aria-label={`Избранное ${ticker}`} onClick={() => student.toggleFavorite(ticker)}><Icon name="star" /></button></div>}
        </div>
        <div className="fprice">{money(quote?.last)}</div>
        {change && <div className={`fchange ${change.n >= 0 ? 'up' : 'down'}`}>{change.text}</div>}
      </div>
    })
  }
  return (
    <div className="home-dashboard">
      <div className="pagehead home-title enter"><div><p className="section-label">Главная</p><h1>{name ? `Привет, ${name}` : 'Ваш кабинет'}</h1></div><div className="right">
        <button className="btn btn-ghost btn-sm" onClick={actions.tick}><Icon name="trend" /> Обновить данные</button>
      </div><span className="sub">Учебный портфель, избранные инструменты и свежие новости рынка.</span></div>
      {errors.portfolio && <ErrorNotice message={`Не удалось обновить портфель. ${errors.portfolio}`} />}
      <div className="home-overview"><section className="balance home-balance enter" style={{ '--d': '.05s' }}>
        <div className="bleft"><div className="lbl"><span className="live" />Ваш инвестиционный счёт</div>
          <div className="bnum js-total">{display(portfolio?.total_value)}</div>
          {portfolio && portfolio.total_value == null && <ErrorNotice message="Часть котировок недоступна." />}
        </div>
        <div className="account-breakdown">
          <div className="account-allocation">
            <div className="allocation-labels">
              <div><span>Свободные средства</span><strong>{display(available)}</strong></div>
              <div><span>В инвестициях</span><strong>{display(invested)}</strong></div>
            </div>
            {cashPercent != null && <div className="allocation-meter" role="img" aria-label={`Структура счёта: свободные средства ${Math.round(cashPercent)}%, в инвестициях ${100 - Math.round(cashPercent)}%`}>
              <span style={{ width: `${cashPercent}%` }} />
            </div>}
          </div>
          <div className="account-footer"><span>{portfolio ? `Открытых позиций: ${portfolio.positions.length}` : 'Открытые позиции'}</span><button type="button" className="link" onClick={() => actions.nav('portfolio')}>Портфель <Icon name="arrR" /></button></div>
        </div>
      </section>
      <section className="home-course enter" style={{ '--d': '.08s' }}>
        <Trajectory />
        <div className="course-content">
          <p className="section-label">Обучение</p>
          <h2>{nextLesson ? nextLesson.t : 'Курс пройден'}</h2>
          <div className="course-progress">
            <div><span>Прогресс курса</span><strong>{done} / {lessons.length}</strong></div>
            <div className="lprog"><i style={{ width: `${done / lessons.length * 100}%` }} /></div>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => nextLesson ? actions.openLesson(nextLesson.id) : actions.nav('learn')}>
            {nextLesson ? 'Продолжить обучение' : 'К материалам курса'} <Icon name="arrR" />
          </button>
        </div>
      </section></div>
      <div className="sechead enter"><h2 id="favorites-heading">Избранные инструменты</h2>
        {favorites?.length > 0 && <div className="favorite-controls">
          <button type="button" className="icobtn" aria-label="Предыдущие избранные" disabled={favoriteCarousel.edges.start} onClick={() => favoriteCarousel.scroll(-1)}><Icon name="arrL" /></button>
          <button type="button" className="icobtn" aria-label="Следующие избранные" disabled={favoriteCarousel.edges.end} onClick={() => favoriteCarousel.scroll(1)}><Icon name="arrR" /></button>
        </div>}
      </div>
      {errors.home && <ErrorNotice message={`Не удалось обновить данные главной. ${errors.home}`} />}
      {errors.favorites && <ErrorNotice message={errors.favorites} />}
      <div ref={favoriteCarousel.ref} className="favorites-carousel" role="region" aria-labelledby="favorites-heading" tabIndex={0}>
        {favorites == null ? <p className="dim">{errors.home ? 'Избранное недоступно.' : 'Загружаем избранное…'}</p>
          : favorites.length ? cards(favorites)
          : <div className="favempty enter"><Icon name="star" /><b>Пока пусто</b><p>Откройте карточку акции и нажмите на звезду.</p><button className="btn btn-brand btn-sm" onClick={actions.openMarket}>Открыть рынок</button></div>}
      </div>
      <div className="sechead enter"><h2 id="market-heading">Инструменты MOEX</h2>
        <div className="favorite-controls">
          <button type="button" className="icobtn" aria-label="Предыдущие инструменты MOEX" disabled={marketCarousel.edges.start} onClick={() => marketCarousel.scroll(-1)}><Icon name="arrL" /></button>
          <button type="button" className="icobtn" aria-label="Следующие инструменты MOEX" disabled={marketCarousel.edges.end} onClick={() => marketCarousel.scroll(1)}><Icon name="arrR" /></button>
        </div><button className="link" onClick={actions.openMarket}>К каталогу <Icon name="arrR" /></button></div>
      {home?.unavailable.includes('catalog') && <ErrorNotice message="Каталог временно недоступен." />}
      {home?.unavailable.includes('quotes') && <ErrorNotice message="Котировки временно недоступны." />}
      <div ref={marketCarousel.ref} className="favorites-carousel" role="region" aria-labelledby="market-heading" tabIndex={0}>{cards((home?.instruments || []).map(item => item.ticker))}</div>
      <div className="sechead enter" style={{ '--d': '.14s' }}><h2>Новости рынка</h2><button className="link" onClick={() => actions.openNewsList()}>Все новости <Icon name="arrR" /></button></div>
      {news[0] && (
        <div className="newsrow enter" style={{ '--d': '.16s' }}>
          <article className="nfeature" role="button" tabIndex={0} onClick={() => actions.openNews(news[0].id)} onKeyDown={event => activateOnKey(event, () => actions.openNews(news[0].id))}>
            {news[0].image && <div className="nimg"><img className="news-image" src={news[0].image} alt="" loading="lazy" onError={event => { event.currentTarget.closest('.nimg')?.remove() }} /></div>}
            <div className="nbody">
              {news[0].cat && <span className="nchip2">{news[0].cat}</span>}
              <h3>{news[0].t}</h3>
              <div className="nmeta"><Icon name="clock" /><span>{news[0].m}</span></div>
            </div>
          </article>
          <div className="nside">
            {news.slice(1, 3).map(item => (
              <article key={item.id} className="nitem" role="button" tabIndex={0} onClick={() => actions.openNews(item.id)} onKeyDown={event => activateOnKey(event, () => actions.openNews(item.id))}>
                {item.image && <div className="nthumb"><img className="news-image" src={item.image} alt="" loading="lazy" onError={event => { event.currentTarget.closest('.nthumb')?.remove() }} /></div>}
                <div className="ntxt"><span className="nchip2">{item.cat}</span><h4>{item.t}</h4><div className="nmeta"><span>{item.m}</span></div></div>
              </article>
            ))}
          </div>
        </div>
      )}

    </div>
  )
}

export function Portfolio() {
  const { actions, student } = useStudio()
  const { portfolio, errors } = student
  const cash = portfolio ? portfolio.balance_minor / 100 : null
  const total = portfolio?.total_value
  const positions = portfolio?.positions || []
  const pl = portfolio && positions.every(position => position.profit_loss != null)
    ? positions.reduce((sum, position) => sum + Number(position.profit_loss), 0) : null
  return <>
    <div className="pagehead enter"><h1>Портфель</h1><div className="right">
      <button className="btn btn-ghost btn-sm" onClick={actions.tick}><Icon name="trend" /> Обновить данные</button>
      <button className="btn btn-brand btn-sm" onClick={actions.openMarket}>Открыть рынок <Icon name="arrR" /></button>
    </div><span className="sub">Позиции и оценка по котировкам MOEX</span></div>
    {errors.portfolio && <ErrorNotice message={`Не удалось обновить портфель. ${errors.portfolio}`} />}
    <div className="statgrid enter">
      <div className="stat"><div className="t">Стоимость счёта</div><b>{money(total)}</b></div>
      <div className="stat"><div className="t">Свободные средства</div><b>{money(cash)}</b></div>
      <div className="stat"><div className="t">В инвестициях</div><b>{money(total == null ? null : Number(total) - cash)}</b></div>
      <div className="stat"><div className="t">Нереализованный результат</div><b className={pl == null ? '' : pl >= 0 ? 'up' : 'down'}>{money(pl)}</b></div>
    </div>
    {portfolio && total == null && <ErrorNotice message="Часть котировок недоступна, поэтому итоговая оценка временно скрыта." />}
    {!portfolio && !errors.portfolio ? <p className="dim" role="status">Загружаем портфель…</p> : portfolio && (
      positions.length ? <div className="card tablecard enter"><div className="tscroll"><table>
        <thead><tr><th>Актив</th><th>Количество</th><th>Средняя цена</th><th>Текущая цена</th><th>Стоимость</th><th>Прибыль/убыток</th></tr></thead>
        <tbody>{positions.map(position => <tr key={position.isin}>
          <td>{position.ticker ? <button className="link" onClick={() => actions.openTicker(position.ticker, '', position.isin)}>{position.ticker}</button> : position.isin}</td>
          <td className="num">{position.quantity}</td><td className="num">{money(position.average_price)}</td>
          <td className="num">{money(position.current_price)}</td><td className="num">{money(position.value)}</td>
          <td className={`num ${position.profit_loss == null ? '' : Number(position.profit_loss) >= 0 ? 'up' : 'down'}`}>{money(position.profit_loss)}</td>
        </tr>)}</tbody>
      </table></div></div> : <div className="card emptybox"><Icon name="case" /><b>Позиций пока нет</b><p>Купите первый актив на рынке, чтобы увидеть его здесь.</p></div>
    )}
  </>
}

export function Rating() {
  const traders = [...TRADERS].sort((a, b) => b.ret - a.ret)
  return <>
    <div className="pagehead enter"><h1>Рейтинг трейдеров</h1><span className="sub">Демонстрационные данные</span></div>
    <div className="podium enter">{traders.slice(0, 3).map((trader, index) => <div key={trader.n} className={`pod ${index === 0 ? 'first' : ''}`}>
      <div className="medal">{['🥇', '🥈', '🥉'][index]}</div><div className="pav" style={{ background: trader.c }}>{trader.ini}</div>
      <b>{trader.n}</b><div className={`ret ${trader.ret >= 0 ? 'up' : 'down'}`}>{fmtPct(trader.ret)}</div>
    </div>)}</div>
    <div className="card tablecard enter"><div className="tscroll"><table><thead><tr><th>Место</th><th>Трейдер</th><th>Уровень</th><th>Доходность</th></tr></thead>
      <tbody>{traders.map((trader, index) => <tr key={trader.n}><td>{index + 1}</td><td>{trader.n}</td><td>{trader.lvl}</td><td>{fmtPct(trader.ret)}</td></tr>)}</tbody>
    </table></div></div>
  </>
}

export function Learn() {
  const { model, actions, lessons } = useStudio()
  const done = model.account.lessons.length
  const level = levelOf(model.account.xp)
  const next = lessons.find(lesson => !model.account.lessons.includes(lesson.id) && lessonAvailable(model.account.lessons, lesson.id))?.id || 1
  return (
    <>
      <div className="pagehead enter"><h1>Обучение</h1><span className="sub">Курс «Базовые методы инвестора» · 8 уроков · Проходите уроки по порядку и получайте XP</span></div>
      <div className="card coursehead enter" style={{ '--d': '.05s' }}>
        <Trajectory className="course-mark" />
        <div className="cp"><div className="t"><span>Прогресс курса</span><b>{done}/8 · {Math.round(done / 8 * 100)}%</b></div>
          <div className="lprog" style={{ height: 9 }}><i style={{ width: `${done / 8 * 100}%` }} /></div>
          <div className="t" style={{ marginTop: 10 }}><span>Ваш уровень: <b>{level}</b></span><span>{model.account.xp} XP всего</span></div></div>
        <button className="btn btn-brand" onClick={() => actions.openLesson(next)}><Icon name="book" /> Продолжить курс</button>
      </div>
      <div className="lessongrid enter" style={{ '--d': '.1s' }}>{lessons.map((lesson, i) => {
        const locked = !lessonAvailable(model.account.lessons, lesson.id)
        const passed = model.account.lessons.includes(lesson.id)
        return <div key={lesson.id} className={`lesson ${locked ? 'locked' : ''} ${passed ? 'done' : ''}`} style={{ '--d': `${i * .04}s` }} role="button" tabIndex={0} onClick={() => actions.openLesson(lesson.id)} onKeyDown={event => activateOnKey(event, () => actions.openLesson(lesson.id))}>
          <div className="ln">УРОК {lesson.id} {passed ? <span className="ok"><Icon name="check" /> пройден</span> : locked ? <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><Icon name="lock" /> после урока {lesson.id - 1}</span> : ''}</div>
          <h3>{lesson.t}</h3><p>{lesson.d}</p>
          <div className="lf"><Icon name="clock" style={tiny} /> {lesson.min} мин <span className="xp">+{lesson.xp} XP</span></div>
        </div>
      })}</div>
    </>
  )
}

export function Settings() {
  const { model, actions } = useStudio()
  const settings = model.account.settings
  const row = (icon, title, text, control) => <div className="setrow"><span className="si"><Icon name={icon} /></span><div className="st"><b>{title}</b><p>{text}</p></div><div className="sc">{control}</div></div>
  const sw = (key, on) => <button className="switch" role="switch" aria-checked={on} aria-label={key} onClick={() => actions.setting(key)} />
  return (
    <>
      <div className="pagehead enter"><h1>Настройки</h1><span className="sub">Все изменения применяются сразу и сохраняются в этом браузере</span></div>
      <div className="setgrid enter" style={{ '--d': '.06s' }}>
        <div className="card"><div className="sechead" style={{ marginBottom: 6 }}><h2 style={{ fontSize: 16 }}>Интерфейс</h2></div>
          {row('palette', 'Семантическая палитра', 'Классика: зелёный рост / красный спад. Дейтеран-режим: синий / оранжевый — различимо при дальтонизме.',
            <select className="sel" aria-label="Палитра" value={settings.palette} onChange={e => actions.palette(e.target.value)}><option value="classic">Классическая</option><option value="deutan">Синий / оранжевый</option></select>)}
          <div className="palpreview" style={{ margin: '-6px 0 10px 54px' }}><i style={{ background: 'var(--up)' }} /><i style={{ background: 'var(--down)' }} /><i style={{ background: '#4F8DF7' }} /><i style={{ background: '#F5A623' }} /><i style={{ background: '#EC4899' }} /><i style={{ background: '#2DD4BF' }} /></div>
          {row('coins', 'Компактные суммы', 'Показывать 128,4 тыс. ₽ вместо полных значений на карточках счёта.', sw('compact', settings.compact))}
          {row('eye', 'Анимации и фон', 'Живой фон, входные анимации, конфетти и плавные числа.', sw('motion', settings.motion === 'on'))}
        </div>
        <div className="card"><div className="sechead" style={{ marginBottom: 6 }}><h2 style={{ fontSize: 16 }}>Данные симулятора</h2></div>
          {row('trend', 'Автообновление котировок', 'Обновлять котировки и портфель каждые 45 секунд, пока вкладка активна.', sw('autoTick', settings.autoTick))}
          {row('download', 'Экспорт состояния', 'Снимок портфеля, избранное и прогресс обучения.', <button className="btn btn-ghost btn-sm" onClick={() => actions.exportJSON()}><Icon name="download" /> JSON</button>)}
        </div>
      </div>
    </>
  )
}

export function Drawers() {
  const { model, actions, lessons } = useStudio()
  const drawer = model.drawer
  if (!drawer) return null
  if (drawer.type === 'lesson') {
    const lesson = lessons.find(item => item.id === drawer.id)
    if (!lesson) return null
    const done = model.account.lessons.includes(lesson.id)
    const art = lesson.id <= 3 ? null : [['Скоро в курсе', `Этот урок откроется на уровне ${lesson.lvl}. Проходите доступные уроки и совершайте сделки, чтобы набрать XP.`]]
    const blocks = lesson.id === 1 || lesson.id === 2 || lesson.id === 3 ? requireArt(lesson.id) : art
    const chips = lesson.id === 1 ? ['P/E', 'маржинальность', 'тренд', 'объём', 'диверсификация', 'стоп-лосс'] : lesson.id === 2 ? ['P/E', 'прогнозный P/E', 'цикличность', 'рост прибыли'] : ['сектора', 'ребалансировка', 'лимит 45%', 'просадка']
    return <Shell title={`Обучение · урок ${lesson.id}`} sub={lesson.t}>
      <div className="lesson-art art-bull"><Bull /></div>
      <div className="lesson-body"><p className="mono" style={{ fontSize: 11.5, color: 'var(--dim)' }}>УРОК {lesson.id} · {lesson.min} МИН · +{lesson.xp} XP {done ? '· ПРОЙДЕН ✓' : ''}</p>
        <h3 style={{ fontSize: 19, marginBottom: 10 }}>{lesson.t}</h3>
        {blocks.map(([head, text]) => <div key={head}><h4>{head}</h4><p>{text}</p></div>)}
        <div className="term-chips">{chips.map(chip => <span key={chip}>{chip}</span>)}</div>
        <button className={`btn ${done ? 'btn-ghost' : 'btn-brand'}`} style={{ width: '100%' }} onClick={() => actions.finishLesson(lesson.id)}><Icon name="check" /> {done ? 'Урок пройден' : `Отметить пройденным · +${lesson.xp} XP`}</button>
      </div>
    </Shell>
  }
  if (drawer.type === 'news') {
    const item = model.account.news.find(row => row.id === drawer.id)
    if (!item) return null
    return <Shell title="Новости рынка" sub={`${item.cat} · ${item.m}`}>
      {item.image && <div className="lesson-art news-detail-image"><img className="news-image" src={item.image} alt="" onError={event => { event.currentTarget.closest('.news-detail-image')?.remove() }} /></div>}
      <div className="newsreader"><span className="nchip2">{item.cat}</span><h3 style={{ fontSize: 19, margin: '8px 0 4px' }}>{item.t}</h3>
        <div className="nmeta" style={{ marginBottom: 12 }}><Icon name="clock" /><span>{item.m}</span></div>
        {item.body.map(([head, text]) => <div key={head}><h4>{head}</h4><p>{text}</p></div>)}
        {item.link && <p><a href={item.link} target="_blank" rel="noreferrer">Источник</a></p>}
        <button className="btn btn-ghost" style={{ width: '100%', marginTop: 8 }} onClick={() => actions.openNewsList()}><Icon name="arrL" /> Ко всем новостям</button>
      </div>
    </Shell>
  }
  return <Shell title="Все новости" sub="лента · 22 ноября 2026">
    {model.account.news.map(item => <article key={item.id} className="nitem" style={{ marginBottom: 12 }} role="button" tabIndex={0} onClick={() => actions.openNews(item.id)} onKeyDown={event => activateOnKey(event, () => actions.openNews(item.id))}>
      {item.image && <div className="nthumb"><img className="news-image" src={item.image} alt="" loading="lazy" onError={event => { event.currentTarget.closest('.nthumb')?.remove() }} /></div>}
      <div className="ntxt"><span className="nchip2">{item.cat}</span><h4>{item.t}</h4><div className="nmeta"><span>{item.m}</span></div></div>
    </article>)}
  </Shell>
}

function requireArt(id) {
  const packs = {
    1: [['1. Фундаментальный анализ: что покупать', 'Смотрите на бизнес, а не на тикер. Выручка и её рост за 3–5 лет, маржинальность, долговая нагрузка. P/E сравнивайте внутри сектора.'], ['2. Технический анализ: когда смотреть', 'Тренд — ваш контекст: серия повышающихся максимумов и минимумов важнее любой свечи. Объём подтверждает движение.'], ['3. Риск-менеджмент: сколько держать', 'Одна идея — не больше 5–10% портфеля. Стоп-лосс — это план, а не паника.']],
    2: [['Что показывает P/E', 'Цена акции, делённая на прибыль на акцию. P/E 30 — грубо «окупаемость за 30 лет при текущей прибыли».'], ['Когда P/E врёт', 'Циклические компании на пике прибыли выглядят дешёвыми прямо перед спадом. Сравнивайте P/E внутри сектора.'], ['Практика в симуляторе', 'Откройте карточку NVDA и JPM: P/E 54 против 14. Рынок закладывает разный темп роста.']],
    3: [['Зачем сектора', 'Один сектор — один общий риск. Когда технологии падают на новостях о ставке, финансы могут расти.'], ['Сколько вешать в процентах', 'Ни один сектор не больше 45%, ни одна акция не больше 15%.'], ['Практика', 'Продайте часть крупнейшей позиции и купите актив из пустого сектора.']],
  }
  return packs[id]
}

function Shell({ title, sub, children }) {
  const { actions } = useStudio()
  return (
    <>
      <div className="scrim open" onClick={() => actions.closeDrawer()} />
      <aside className="drawer open" role="dialog" aria-modal="true" aria-label="Панель деталей">
        <div className="dr-head"><div><h3>{title}</h3><span className="dr-sub">{sub}</span></div>
          <button className="dr-close" aria-label="Закрыть панель" onClick={() => actions.closeDrawer()}><Icon name="x" /></button></div>
        <div className="dr-body">{children}</div>
      </aside>
    </>
  )
}
