import { useCallback, useEffect, useRef, useState } from 'react'
import { Logo, Icon } from './icons'
import { instruments, logout } from './api'
import { LESSONS, fmtMoney, levelOf } from './mock'
import { Drawers, Home, Learn, NewsFeed, Portfolio, Rating, Settings } from './screens'
import { MarketScreen, TickerPage } from './board'
import { StudioProvider, useStudio } from './studio'
import AuthPage from './pages/AuthPage'
import { clearSession, loadSession, saveSession } from './session'
import { initials } from './format'
import SchoolDashboard from './SchoolDashboard'
import SchoolSettings from './SchoolSettings'

const NAV = [['home', 'home', 'Главная'], ['portfolio', 'case', 'Портфель'], ['rating', 'trophy', 'Рейтинг'], ['news', 'news', 'Новости'], ['learn', 'book', 'Обучение'], ['settings', 'gear', 'Настройки']]

function Defs() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true"><defs>
      <linearGradient id="flameGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#FF7A5C" /><stop offset=".5" stopColor="#FF4D5E" /><stop offset="1" stopColor="#C40E2E" /></linearGradient>
      <linearGradient id="sparkUp" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2ECC71" stopOpacity=".36" /><stop offset="1" stopColor="#2ECC71" stopOpacity="0" /></linearGradient>
      <linearGradient id="sparkDown" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FF6B6B" stopOpacity=".32" /><stop offset="1" stopColor="#FF6B6B" stopOpacity="0" /></linearGradient>
      <linearGradient id="sparkUpD" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#3FA7FF" stopOpacity=".36" /><stop offset="1" stopColor="#3FA7FF" stopOpacity="0" /></linearGradient>
      <linearGradient id="sparkDownD" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FF9F1C" stopOpacity=".32" /><stop offset="1" stopColor="#FF9F1C" stopOpacity="0" /></linearGradient>
    </defs></svg>
  )
}

function Shell({ session, onLeave, leaving }) {
  const { model, actions, student } = useStudio()
  const account = model.account
  const searchRef = useRef(null)
  const bellRef = useRef(null)
  const avatarRef = useRef(null)
  const level = levelOf(account.xp)
  const unread = account.notif.filter(item => !item.read).length
  const value = student.portfolio?.total_value
  const total = value == null ? '—' : fmtMoney(Number(value), account.settings.compact)
  const q = model.query.trim()
  const [moexHits, setMoexHits] = useState([])
  const [searchState, setSearchState] = useState('ready')
  const lessons = q ? LESSONS.filter(lesson => lesson.t.toLowerCase().includes(q.toLowerCase())).slice(0, 3) : []
  const results = [
    ...moexHits.map(item => ({ kind: 'moex', item })),
    ...lessons.map(lesson => ({ kind: 'lesson', lesson })),
  ]

  useEffect(() => {
    if ([...q].length > 100 || !q) { setMoexHits([]); setSearchState('ready'); return undefined }
    let live = true
    setSearchState('loading')
    const id = setTimeout(() => {
      instruments({ q, limit: 8, offset: 0 })
        .then(data => { if (live) { setMoexHits(data?.items || []); setSearchState('ready') } })
        .catch(() => { if (live) { setMoexHits([]); setSearchState('error') } })
    }, 250)
    return () => { live = false; clearTimeout(id) }
  }, [q])

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') {
        if (model.drawer) actions.closeDrawer()
        else if (model.dd) actions.closeDD()
        else actions.closeSide()
        return
      }
      if (event.key === '/' && !event.target.closest('input,select,textarea')) {
        event.preventDefault()
        searchRef.current?.focus()
      }
      if (event.target === searchRef.current && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
        event.preventDefault()
        actions.moveSearch(event.key === 'ArrowDown' ? 1 : -1)
      }
      if (event.target === searchRef.current && event.key === 'Enter' && results.length) {
        const pick = results[Math.max(0, Math.min(results.length - 1, model.searchIdx))] || results[0]
        if (pick.kind === 'moex') actions.openTicker(pick.item.ticker, pick.item.name, pick.item.id)
        else actions.openLesson(pick.lesson.id)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [model.drawer, model.dd, model.searchIdx, model.query, actions, results])

  const place = (node) => {
    if (!node) return {}
    const rect = node.getBoundingClientRect()
    return { top: Math.min(rect.bottom + 10, window.innerHeight - 140), left: Math.max(10, rect.right - 340) }
  }

  return (
    <>
      <Defs />
      <div className="aurora" aria-hidden="true"><i className="a1" /><i className="a2" /><i className="a3" /></div>
      <div className={`side-scrim${model.sideOpen ? ' open' : ''}`} onClick={() => actions.closeSide()} />
      <aside className={`sidebar${model.sideOpen ? ' open' : ''}`}>
        <div className="logo"><Logo /><div><b>MyInvestor</b><small>УЧИСЬ · ТОРГУЙ · РАСТИ</small></div></div>
        <nav className="snav" aria-label="Основная навигация">
          {NAV.map(([page, icon, name]) => <button key={page} className={model.page === page || (page === 'portfolio' && model.page === 'ticker') ? 'on' : ''} onClick={() => actions.nav(page)}><Icon name={icon} /><span>{name}</span>{page === 'learn' ? <span className="nbadge">{account.lessons.length}/8</span> : null}</button>)}
        </nav>
        <div className="sxp"><div className="t"><span>Уровень <b>{level}</b></span><span>{account.xp % 100} / 100 XP</span></div><div className="xpbar"><i style={{ width: `${account.xp % 100}%` }} /></div></div>
        <div className="spromo">
          <svg width="120" height="40" viewBox="0 0 120 40">{[8, 14, 11, 20, 17, 26, 23, 32, 29, 38].map((h, i) => <rect key={h + i} x={i * 12} y={40 - h} width="7" height={h} rx="2" fill="#FF4D5E" opacity={.35 + i * .065} />)}</svg>
          <p>Учись. Инвестируй. Расти.</p>
          <button onClick={() => actions.nav('learn')}>К обучению <Icon name="arrR" /></button>
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <button className="burger" aria-label="Открыть меню" onClick={() => actions.toggleSide()}><Icon name="menu" /></button>
          <div className="gsearch"><div className="box">
            <Icon name="search" />
            <input ref={searchRef} value={model.query} placeholder="Поиск по всем акциям: SBER, Газпром…" autoComplete="off" aria-label="Глобальный поиск" onChange={e => actions.setQuery(e.target.value)} />
            <kbd>/</kbd>
          </div></div>
          <div className="totalchip" title="Стоимость счёта"><span>{total}</span></div>
          <button className="tbtn" aria-label="Обновить котировки" title="Обновить котировки" onClick={() => actions.tick()}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12a9 9 0 1 1-2.6-6.3" /><path d="M21 3v6h-6" /></svg></button>
          <button ref={bellRef} className="tbtn" aria-label="Уведомления" onClick={() => actions.toggleDD('notif')}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9a6 6 0 0 1 12 0c0 5 2 6 2 6H4s2-1 2-6" /><path d="M10 19a2 2 0 0 0 4 0" /></svg>{unread > 0 && <span className="badge">{unread}</span>}</button>
          <button ref={avatarRef} className="avatarbtn" aria-label="Профиль" onClick={() => actions.toggleDD('avatar')}><i>{initials(session.login || session.email)}</i><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9l6 6 6-6" /></svg></button>
        </header>
        <main className="page">
          {model.page === 'home' && <Home />}
          {model.page === 'market' && <MarketScreen />}
          {model.page === 'ticker' && <TickerPage key={model.ticker} />}
          {model.page === 'portfolio' && <Portfolio />}
          {model.page === 'rating' && <Rating />}
          {model.page === 'news' && <NewsFeed />}
          {model.page === 'learn' && <Learn />}
          {model.page === 'settings' && <Settings />}
        </main>
      </div>
      <Drawers />
      {model.dd === 'search' && (
        <div className="dd open" role="listbox" aria-label="Результаты поиска" style={{ top: (searchRef.current?.getBoundingClientRect().bottom || 70) + 10, left: searchRef.current?.getBoundingClientRect().left || 260, width: 340 }}>
          {results.length ? results.map((item, index) => item.kind === 'moex' ? (
            <div key={item.item.ticker} className={`sr-item${index === model.searchIdx ? ' hot' : ''}`} role="option" onClick={() => actions.openTicker(item.item.ticker, item.item.name, item.item.id)}><span className="flogo" style={{ background: '#3B2A36' }}>{item.item.ticker.slice(0, 1)}</span><div><div className="n">{item.item.name}</div><div className="t">{item.item.ticker} · MOEX</div></div></div>
          ) : (
            <div key={item.lesson.id} className={`sr-item${index === model.searchIdx ? ' hot' : ''}`} role="option" onClick={() => actions.openLesson(item.lesson.id)}><span className="flogo" style={{ background: 'rgba(232,17,45,.18)', color: 'var(--brand2)' }}><Icon name="book" style={{ width: 16, height: 16 }} /></span><div><div className="n">{item.lesson.t}</div><div className="t">Урок {item.lesson.id} · {item.lesson.min} мин</div></div></div>
          )) : <div className="sr-none">{searchState === 'error' ? 'Каталог недоступен. Попробуйте позже.' : searchState === 'loading' ? 'Ищем…' : `Ничего не найдено по «${model.query}».`}</div>}
        </div>
      )}
      {model.dd === 'notif' && (
        <div className="dd open" role="dialog" aria-label="Уведомления" style={place(bellRef.current)}>
          <div className="dd-head">Уведомления <button onClick={() => actions.readAll()}>Прочитать все</button></div>
          {account.notif.length ? account.notif.map(item => <div key={item.id} className={`notif-item${item.read ? ' read' : ''}`} onClick={() => actions.openNotif(item.id)}><span className="ni" style={{ background: item.c === 'up' ? 'rgba(46,204,113,.14)' : item.c === 'down' ? 'rgba(255,107,107,.12)' : item.c === 'warn' ? 'rgba(245,166,35,.14)' : 'rgba(79,141,247,.14)', color: item.c === 'up' ? 'var(--up)' : item.c === 'down' ? 'var(--down)' : item.c === 'warn' ? 'var(--warn)' : 'var(--info)' }}><Icon name={item.icon} /></span><div><b>{item.t}</b><span>{item.s}</span></div></div>) : <div className="sr-none">Уведомлений нет</div>}
        </div>
      )}
      {model.dd === 'avatar' && (
        <div className="dd open" role="dialog" aria-label="Профиль" style={place(avatarRef.current)}>
          <div className="avmenu"><div className="avt"><i>{initials(session.login || session.email)}</i><div><b>{session.role === 'school' ? 'Обучающая площадка' : 'Ученик'}</b><span>{session.email}</span></div></div>
            <div className="avt"><div><span>Уровень {level} · {account.xp} XP</span></div></div>
            <div className="xpbar"><i style={{ width: `${account.xp % 100}%` }} /></div>
            <button className="btn btn-ghost btn-sm" onClick={() => actions.nav('rating')}><Icon name="trophy" /> Рейтинг</button>
            <button className="btn btn-ghost btn-sm" onClick={() => actions.nav('settings')}><Icon name="gear" /> Настройки</button>
            <button className="btn btn-ghost btn-sm" onClick={() => actions.exportJSON()}><Icon name="download" /> Экспорт данных</button>
            <button className="btn btn-down btn-sm" onClick={onLeave} disabled={leaving}>{leaving ? 'Выходим…' : 'Выйти'}</button>
          </div>
        </div>
      )}
      <div className="toasts" aria-live="polite">{model.toasts.map(item => <div key={item.id} className={`toast ${item.kind}`}><Icon name={item.kind === 'error' ? 'alert' : item.kind === 'info' ? 'info' : 'check'} /><span>{item.text}</span></div>)}</div>
    </>
  )
}

function SchoolShell({ session, onLeave, leaving }) {
  const [active, setActive] = useState('students')
  const [menuOpen, setMenuOpen] = useState(false)
  const [preferences, setPreferences] = useState(() => loadSchoolPreferences(session.email))
  const [preferencesError, setPreferencesError] = useState('')

  useEffect(() => {
    document.body.dataset.palette = preferences.palette
    document.body.dataset.motion = preferences.motion ? 'on' : 'off'
    return () => {
      delete document.body.dataset.palette
      delete document.body.dataset.motion
    }
  }, [preferences.palette, preferences.motion])

  function navigate(page) {
    setActive(page)
    setMenuOpen(false)
  }

  function updatePreferences(update) {
    const next = { ...preferences, ...update }
    setPreferences(next)
    setPreferencesError('')
    try {
      localStorage.setItem(`myinvestor.school.preferences.${session.email}`, JSON.stringify(next))
    } catch {
      setPreferencesError('Не удалось сохранить настройки в этом браузере.')
    }
  }

  return (
    <>
      <Defs />
      <div className="aurora" aria-hidden="true"><i className="a1" /><i className="a2" /><i className="a3" /></div>
      <div className={`side-scrim${menuOpen ? ' open' : ''}`} onClick={() => setMenuOpen(false)} />
      <aside className={`sidebar${menuOpen ? ' open' : ''}`}>
        <div className="logo"><Logo /><div><b>MyInvestor</b><small>КАБИНЕТ ШКОЛЫ</small></div></div>
        <nav className="snav" aria-label="Навигация школы">
          <button className={active === 'students' ? 'on' : ''} onClick={() => navigate('students')}><Icon name="users" /><span>Ученики</span></button>
          <button className={active === 'rating' ? 'on' : ''} onClick={() => navigate('rating')}><Icon name="trophy" /><span>Рейтинг</span></button>
          <button className={active === 'settings' ? 'on' : ''} onClick={() => navigate('settings')}><Icon name="gear" /><span>Настройки</span></button>
        </nav>
        <div className="spromo">
          <p>Управляйте доступом и следите за прогрессом учеников.</p>
          <button onClick={() => navigate('students')}>К списку учеников <Icon name="arrR" /></button>
        </div>
      </aside>
      <div className="main">
        <header className="topbar school-topbar">
          <button className="burger" aria-label="Открыть меню" onClick={() => setMenuOpen(value => !value)}><Icon name="menu" /></button>
          <div className="school-topbar-title">{active === 'rating' ? 'Рейтинг' : active === 'settings' ? 'Настройки' : 'Кабинет школы'}</div>
          <span className="school-email">{session.login || session.email}</span>
          <button className="btn btn-ghost btn-sm" onClick={onLeave} disabled={leaving}>{leaving ? 'Выходим…' : 'Выйти'}</button>
        </header>
        <main className="page">
          {active === 'students'
            ? <SchoolDashboard token={session.accessToken} compactRows={preferences.compactRows} />
            : active === 'rating'
              ? <Rating />
              : <SchoolSettings preferences={preferences} onChange={updatePreferences} error={preferencesError} />}
        </main>
      </div>
    </>
  )
}

function loadSchoolPreferences(email) {
  const defaults = { palette: 'classic', motion: true, compactRows: false }
  try {
    const saved = JSON.parse(localStorage.getItem(`myinvestor.school.preferences.${email}`) || '{}')
    return {
      palette: saved.palette === 'deutan' ? 'deutan' : defaults.palette,
      motion: typeof saved.motion === 'boolean' ? saved.motion : defaults.motion,
      compactRows: typeof saved.compactRows === 'boolean' ? saved.compactRows : defaults.compactRows,
    }
  } catch {
    return defaults
  }
}

export default function App() {
  const [session, setSession] = useState(loadSession)
  const [transitioning, setTransitioning] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [sessionMessage, setSessionMessage] = useState('')
  const logoutLock = useRef(false)

  function enter(nextSession) {
    setSessionMessage('')
    saveSession(nextSession)
    setSession(nextSession)
    setTransitioning(true)
    window.setTimeout(() => setTransitioning(false), 1100)
  }

  const expire = useCallback(() => {
    clearSession()
    setSession(null)
    setSessionMessage('Сессия завершилась. Войдите снова.')
  }, [])

  async function leave() {
    if (logoutLock.current || !session) return
    logoutLock.current = true
    setLeaving(true)
    setSessionMessage('')
    try {
      await logout(session.accessToken)
      clearSession()
      setSession(null)
    } catch (error) {
      if (error.status === 401) {
        clearSession()
        setSession(null)
      } else {
        setSessionMessage('Сервер не подтвердил выход. Попробуйте ещё раз.')
      }
    } finally {
      logoutLock.current = false
      setLeaving(false)
    }
  }

  return (
    <>
      {!session
        ? <AuthPage onAuthenticated={enter} />
        : <StudioProvider key={session.accessToken} session={session} onExpired={expire}>{session.role === 'school' ? <SchoolShell session={session} onLeave={leave} leaving={leaving} /> : <Shell session={session} onLeave={leave} leaving={leaving} />}</StudioProvider>}
      {sessionMessage && <div className="toasts" role="status"><div className="toast info"><Icon name="info" />{sessionMessage}</div></div>}
      {transitioning && <div className="auth-transition" role="status" aria-label="Вход выполнен">
        <div className="auth-transition-content"><Logo /><span>Добро пожаловать</span><i /></div>
      </div>}
    </>
  )
}
