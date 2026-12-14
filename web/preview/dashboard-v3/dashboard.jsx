import { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Icon } from '../../src/icons'
import { LESSONS, TRADERS, levelOf } from '../../src/mock'
import { percent } from '../../src/format'
import { snapshot } from '../dashboard/fixtures'
import { Brand, Chevron, Emblem } from '../dashboard-v2/Symbols'
import { market } from '../dashboard-v2/demo'
import { Account } from './Account'
import { Commands } from './Commands'
import { Learning, Lesson, News, Reader, Syllabus, canRead } from './Journal'
import { Catalog, Market, Portfolio, Stock } from './Market'
import { demoPortfolio, scenarios } from './portfolio'
import '../dashboard-v2/dashboard.css'
import './signature.css'

const storageKey = state => state === 'new' ? 'myinvestor.preview.v3.new' : 'myinvestor.preview.v3'
const query = new URLSearchParams(location.search)
const initial = Object.hasOwn(scenarios, query.get('state')) ? query.get('state') : 'growth'

function preferences(state) {
  const defaults = {
    lessons: state === 'new' ? [] : [1, 2], favorites: state === 'new' ? [] : snapshot.favorites,
    motion: true, compact: false, updates: [], hidden: false,
  }
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(state)))
    if (!saved) return defaults
    return {
      ...defaults, ...saved,
      lessons: LESSONS.filter(l => saved.lessons.includes(l.id)).map(l => l.id),
      favorites: market.filter(a => saved.favorites.includes(a.ticker)).map(a => a.ticker),
      updates: saved.updates.filter(n => LESSONS.some(l => l.id === n.id)),
    }
  } catch {
    return defaults
  }
}

function Header({ open, unread }) {
  const [active, setActive] = useState(location.hash || '#overview')
  useEffect(() => {
    const sync = () => setActive(location.hash || '#overview')
    function shortcut(e) {
      const slash = e.key === '/' && !e.target.closest('input,textarea,select')
      if (!slash && !((e.metaKey || e.ctrlKey) && e.code === 'KeyK')) return
      e.preventDefault()
      open({ type: 'search' })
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
      <button className="search" aria-label="Поиск и команды" aria-haspopup="dialog" onClick={() => open({ type: 'search' })}>
        <Icon name="search"/><kbd>{navigator.platform.includes('Mac') ? '⌘' : 'Ctrl'} K</kbd>
      </button>
      <button className="bell" aria-label={'Уведомления, непрочитанных ' + unread} aria-haspopup="dialog" onClick={() => open({ type: 'notifications' })}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7">
          <path d="M6 10a6 6 0 0 1 12 0c0 4 2 6 2 7H4c0-1 2-3 2-7ZM10 20q2 3 4 0M12 4V2"/>
        </svg>
        {unread > 0 && <i/>}
      </button>
      <button className="profile" aria-label={'Профиль · ' + snapshot.student} aria-haspopup="dialog" onClick={() => open({ type: 'profile' })}>
        <span className="photo portrait"/><span>{snapshot.student}</span><Chevron direction="down"/>
      </button>
    </div>
  </div></header>
}

function Profile({ open, xp, lessons, reload }) {
  return <>
    <p>Уровень {levelOf(xp)} · {xp} баллов опыта</p>
    <div className="xp"><i style={{ width: xp % 100 + '%' }}/></div>
    <button className="row-action mobile-reload" onClick={reload}><Icon name="undo"/><span>Обновить демоснимок</span></button>
    {[
      ['case', 'Мой портфель', 'portfolio'], ['book', 'Мой курс · ' + lessons.length + ' из 8', 'course'],
      ['trophy', 'Рейтинг учеников', 'ranking'], ['gear', 'Настройки', 'settings'],
      ['layers', 'Демосценарии', 'scenarios'],
    ].map(([icon, text, type]) =>
      <button className="row-action" key={type} onClick={() => open({ type })}><Icon name={icon}/><span>{text}</span><Chevron/></button>
    )}
  </>
}

function Notifications({ updates, update, open }) {
  if (!updates.length) return <p>Здесь появятся результаты пройденных уроков.</p>
  function read(id) {
    update({ updates: updates.map(note => !id || note.id === id ? { ...note, read: true } : note) })
  }
  return <>
    {updates.some(n => !n.read) && <button className="read-all" onClick={() => read()}>Прочитать все</button>}
    {updates.map(note => {
      const lesson = LESSONS.find(l => l.id === note.id)
      return <button className="row-action" key={note.id}
        onClick={() => { read(note.id); open({ type: 'lesson', lesson }) }}>
        <Icon name={note.read ? 'check' : 'book'}/>
        <span>Урок {note.id} пройден · +{lesson.xp} опыта</span><Chevron/>
      </button>
    })}
  </>
}

function Settings({ prefs, update, account, open }) {
  function download() {
    const data = { demo: true, account: { cash: account.cash, holdings: account.holdings }, favorites: prefs.favorites, lessons: prefs.lessons }
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'myinvestor-demo.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return <>
    {[['compact', 'Компактные суммы'], ['hidden', 'Скрывать баланс'], ['motion', 'Анимации интерфейса']].map(([key, title]) =>
      <button className="row-action" role="switch" key={key} aria-checked={prefs[key]} onClick={() => update({ [key]: !prefs[key] })}>
        <span>{title}</span><i/>
      </button>)}
    <button className="row-action" onClick={() => open({ type: 'scenarios' })}><span>Демосценарии</span><Chevron/></button>
    <button className="row-action" onClick={download} disabled={account.total == null}><span>Скачать снимок счёта</span><Icon name="download"/></button>
  </>
}

function Overlay({ view, open, close, account, choose, prefs, update, toggle, next, complete, refresh }) {
  const ref = useRef(null)
  const { type, asset, lesson, article, from } = view
  const { hidden, lessons, favorites } = prefs
  const xp = LESSONS.reduce((sum, item) => lessons.includes(item.id) ? sum + item.xp : sum, 0)
  const titles = {
    portfolio: 'Состав портфеля', profile: snapshot.student, search: 'Поиск и команды', catalog: 'Акции MOEX',
    asset: asset?.name, lesson: lesson?.t, news: article?.title, course: 'Базовые методы инвестора',
    settings: 'Настройки', notifications: 'Уведомления', ranking: 'Рейтинг учеников', scenarios: 'Демосценарии',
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
    ref.current.scrollTop = 0
    const target = ref.current.querySelector('input') || ref.current.querySelector('h2')
    target?.focus({ preventScroll: true })
  }, [view])
  const menu = type === 'profile' || type === 'notifications'
  function dismiss() {
    if (type !== 'search' || !prefs.motion || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      close()
      return
    }
    const node = ref.current
    node.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(-5px)' }], 100).onfinish = () => {
      if (node.dataset.view === 'search') close()
    }
  }
  return <dialog ref={ref} data-view={type} aria-label={titles[type]} className={menu ? 'menu' : ''}
    onCancel={e => { e.preventDefault(); dismiss() }} onClick={e => { if (e.target === ref.current) dismiss() }}>
    {type === 'search' ? <Commands open={open} close={dismiss} next={next} lessons={lessons} favorites={favorites}/> :
      <div className="detail" key={type}>
        <button className="dismiss" aria-label="Закрыть" onClick={close}><Icon name="x"/></button>
        {type === 'profile' && <span className="photo portrait"/>}
        {asset && <Emblem ticker={asset.ticker}/>}
        {article && <p>Учебная лента · {article.category} · 14 декабря, {article.time}</p>}
        {lesson && <p>Урок {lesson.id} · {lesson.min} мин</p>}
        <h2 tabIndex="-1">{titles[type]}</h2>
        {type === 'profile' && <Profile open={open} xp={xp} lessons={lessons} reload={() => { close(); refresh() }}/>}
        {type === 'portfolio' && <Portfolio account={account} hidden={hidden} open={open}/>}
        {type === 'catalog' && <Catalog open={open} favorites={favorites} toggle={toggle}/>}
        {asset && <Stock account={account} asset={asset} hidden={hidden} favorites={favorites} toggle={toggle}/>}
        {article && <Reader article={article} open={open}/>}
        {lesson && <Lesson lesson={lesson} lessons={lessons} complete={complete} open={open}/>}
        {type === 'course' && <Syllabus lessons={lessons} xp={xp} open={open}/>}
        {type === 'settings' && <Settings account={account} prefs={prefs} open={open} update={update}/>}
        {type === 'notifications' && <Notifications updates={prefs.updates} update={update} open={open}/>}
        {type === 'ranking' && <>
          <p>Демонстрационные данные · доходность</p>
          {[...TRADERS].sort((a, b) => b.ret - a.ret).map((trader, i) =>
            <div className="row-action rank" key={trader.n}>
              <b>{i + 1}</b><span>{trader.n}</span><small>Ур. {trader.lvl}</small>
              <strong className={trader.ret >= 0 ? 'gain' : 'loss'}>{percent(trader.ret).text}</strong>
            </div>)}
        </>}
        {type === 'scenarios' && Object.entries(scenarios).map(([id, title]) =>
          <button key={id} className="row-action" aria-pressed={account.state === id} onClick={() => choose(id)}>
            <span>{title}</span>{account.state === id && <Icon name="check"/>}
          </button>)}
        {from && <button className="practice" onClick={() => open({ type: 'lesson', lesson: from })}><Chevron direction="left"/>К уроку</button>}
      </div>}
  </dialog>
}

function Dashboard() {
  const [view, open] = useState(null)
  const [state, setState] = useState(initial)
  const [prefs, setPrefs] = useState(() => preferences(initial))
  const [refreshing, setRefreshing] = useState(false)
  const [message, show] = useState('')
  const account = useMemo(() => demoPortfolio(state), [state])
  const { favorites, hidden, updates, lessons } = prefs
  const next = LESSONS.find(l => !lessons.includes(l.id) && canRead(lessons, l)) ?? LESSONS[0]
  useEffect(() => {
    try { localStorage.setItem(storageKey(state), JSON.stringify(prefs)) } catch { /* Optional local demo persistence. */ }
    document.documentElement.dataset.motion = prefs.motion ? 'on' : 'off'
  }, [prefs, state])
  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => show(''), 2600)
    return () => clearTimeout(timer)
  }, [message])
  useEffect(() => {
    if (!refreshing) return
    const timer = setTimeout(() => {
      if (state === 'loading' || state === 'error') choose('growth')
      setRefreshing(false)
      show('Демоснимок загружен · 14 декабря, 17:20 МСК')
    }, 550)
    return () => clearTimeout(timer)
  }, [refreshing, state])
  function choose(id) {
    const url = new URL(location.href)
    url.searchParams.set('state', id)
    url.hash = 'overview'
    history.replaceState(null, '', url)
    window.dispatchEvent(new Event('hashchange'))
    setRefreshing(false)
    if (storageKey(id) !== storageKey(state)) setPrefs(preferences(id))
    setState(id)
    open(null)
    window.scrollTo({ top: 0, behavior: 'instant' })
  }
  function update(patch) {
    setPrefs(previous => ({ ...previous, ...patch }))
  }
  function toggle(ticker) {
    update({ favorites: favorites.includes(ticker) ? favorites.filter(t => t !== ticker) : [...favorites, ticker] })
  }
  function complete(lesson) {
    if (lessons.includes(lesson.id) || !canRead(lessons, lesson)) return
    update({ lessons: [...lessons, lesson.id], updates: [{ id: lesson.id, read: false }, ...updates] })
    open(null)
    show('Урок пройден · +' + lesson.xp + ' баллов опыта')
  }
  const refresh = () => setRefreshing(true)
  return <div id="overview">
    <Header open={open} unread={updates.filter(item => !item.read).length}/>
    <main>
      <Account key={state} account={account} open={open} hidden={hidden} compact={prefs.compact}
        toggle={() => update({ hidden: !hidden })} refresh={refresh} refreshing={refreshing}/>
      <div className="wrap">
        <Market key={storageKey(state)} open={open} favorites={favorites} toggle={toggle} refresh={refresh} refreshing={refreshing}/>
        <div className="journal">
          <Learning lessons={lessons} next={next} open={open}/>
          <News open={open} refreshing={refreshing || state === 'loading'}/>
        </div>
        <footer><span>Учебный счёт · Демоданные на {snapshot.date} г.</span>
          <button onClick={() => open({ type: 'scenarios' })}>Демосценарии <Chevron/></button>
        </footer>
      </div>
    </main>
    {view && <Overlay view={view} open={open} close={() => open(null)} choose={choose} account={account}
      prefs={prefs} update={update} toggle={toggle} next={next} complete={complete} refresh={refresh}/>}
    {message && <div role="status" className="toast"><Icon name="check"/>{message}</div>}
  </div>
}

createRoot(document.getElementById('root')).render(<Dashboard/>)
