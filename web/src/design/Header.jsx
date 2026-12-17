import { useEffect, useRef, useState } from 'react'
import { Icon } from '../icons'
import { initials } from '../format'
import { levelOf } from '../mock'
import { instruments } from '../api'
import { useStudio, lessonAvailable } from '../studio'
import { Brand, Emblem, Chevron } from './Symbols'
import { Dialog } from './UI'

const studentNav = [['home','Обзор','home'],['portfolio','Портфель','case'],['market','Рынок','trend'],['learn','Обучение','book'],['news','Новости','news'],['rating','Рейтинг','trophy']]
const schoolNav = [['students','Ученики','users'],['courses','Курсы','book'],['settings','Настройки','gear']]

function Commands({ pages, navigate, close, school }) {
  const { actions, lessons, model, student } = useStudio()
  const [text, setText] = useState('')
  const [index, highlight] = useState(0)
  const [search, setSearch] = useState(null)
  const list = useRef(null)
  const q = text.trim().toLowerCase()
  const match = s => s.toLowerCase().includes(q)
  const remote = !school && q && [...q].length <= 100
  useEffect(() => {
    if (!remote) return
    let active = true
    const id = setTimeout(() => {
      instruments({ q, limit: 8 }).then(data => {
        if (active) setSearch({ q, items: data?.items || [] })
      }).catch(() => { if (active) setSearch({ q, error: true }) })
    }, 250)
    return () => { active = false; clearTimeout(id) }
  }, [q, remote])
  const matches = remote && search?.q === q ? search : null
  const stocks = q ? matches?.items : student.favorites?.slice(0, 8).map(ticker =>
    student.home?.instruments?.find(i => i.ticker === ticker) || { ticker })
  const results = [
    ...pages.filter(([,label]) => match(label)).map(([id,label,icon]) => ({label,icon,run:() => navigate(id)})),
    ...(school ? [] : [
      ...(stocks || []).map(s => ({label:s.name || s.ticker, ticker:s.ticker, run:() => actions.openTicker(s.ticker,s.name,s.id)})),
      ...lessons.filter(l => q && lessonAvailable(model.account.lessons,l.id) && match(l.t)).map(l => ({label:l.t, icon:'book', run:() => actions.openLesson(l.id)})),
      ...model.news.filter(n => q && match(n.t)).map(n => ({label:n.t,icon:'news',run:() => actions.openNews(n.id)})),
    ]),
  ]
  const current = Math.min(index, results.length - 1)
  useEffect(() => {
    list.current.querySelector('[aria-selected=true]')?.scrollIntoView({ block:'nearest' })
  }, [current, results.length])
  function choose(i) {
    close()
    results[i].run()
  }
  function key(e) {
    if (!results.length || e.nativeEvent.isComposing) return
    if (e.key === 'Enter') { e.preventDefault(); choose(current) }
    if (['ArrowDown','ArrowUp'].includes(e.key)) {
      e.preventDefault()
      highlight((current + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length)
    }
  }
  return <Dialog title="Поиск по кабинету" close={close} className="commands">
    <div className="command-box"><Icon name="search"/>
      <input role="combobox" aria-controls="choices" aria-expanded="true" aria-autocomplete="list"
        aria-activedescendant={current >= 0 ? 'choice-' + current : undefined} aria-label="Поиск по кабинету"
        placeholder={school ? 'Найти раздел школы' : 'Найти акцию, урок, новость или раздел'} value={text} autoComplete="off"
        onChange={e => { setText(e.target.value); highlight(0) }} onKeyDown={key}/>
      <button onClick={close} aria-label="Закрыть поиск"><kbd>Esc</kbd></button>
    </div>
    <div className="options" ref={list} id="choices" role="listbox" aria-label="Результаты поиска">
      {results.map(({label,icon,ticker}, i) => <div key={i} id={'choice-' + i} role="option" aria-selected={current === i}
        onMouseMove={() => highlight(i)} onMouseDown={e => e.preventDefault()} onClick={() => choose(i)}>
        {ticker ? <Emblem ticker={ticker}/> : <Icon name={icon}/>}<span>{label}</span>{ticker && <small>{ticker}</small>}
        {current === i && <b aria-hidden="true">↵</b>}
      </div>)}
    </div>
    <div className="command-hint" role="status">{remote && !matches ? 'Ищем акции…' : matches?.error ? 'Каталог временно недоступен' :
      !results.length ? 'Ничего не найдено. Измените запрос.' : '↑ ↓ Выбрать　 ↵ Открыть'}</div>
  </Dialog>
}

export function Header({ session, navigate, active, onLeave, leaving }) {
  const { actions, model } = useStudio()
  const { account } = model
  const [panel, setPanel] = useState('')
  const header = useRef(null)
  const school = session.role === 'school'
  const pages = school ? schoolNav : studentNav
  const name = session.login || session.email.split('@')[0]
  const close = () => setPanel('')
  const toggle = id => setPanel(p => p === id ? '' : id)
  const go = id => { close(); navigate(id) }
  useEffect(() => {
    function keyboard(e) {
      if (e.defaultPrevented || document.querySelector('dialog[open]')) return
      if (e.key === 'Escape') close()
      if (((e.metaKey || e.ctrlKey) && e.code === 'KeyK') || (e.key === '/' && !e.target.closest('input,select,textarea'))) {
        e.preventDefault()
        setPanel('search')
      }
    }
    const outside = e => { if (!header.current.contains(e.target)) close() }
    document.addEventListener('keydown', keyboard)
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    return () => {
      document.removeEventListener('keydown', keyboard)
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
    }
  }, [])
  return <header className="mast" ref={header}>
    <div className="wrap mast-inner">
      <Brand onClick={() => go(pages[0][0])}/>
      <nav className={panel === 'nav' ? 'expanded' : ''} aria-label="Разделы кабинета">
        {pages.map(([id,label,icon]) => <button key={id} data-page={id}
          aria-current={(active === 'ticker' ? 'market' : active) === id ? 'page' : undefined}
          onClick={() => go(id)}><Icon name={icon}/>{label}</button>)}
      </nav>
      <div className="tools">
        <button className="search" aria-label="Поиск и команды" onClick={() => toggle('search')}>
          <Icon name="search"/><kbd>{/Mac/.test(navigator.platform) ? '⌘ K' : 'Ctrl K'}</kbd>
        </button>
        {!school && <>
          <button className="icobtn" aria-label="Обновить котировки" title="Обновить котировки" onClick={actions.tick}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="M20 6v5h-5M20 11a8 8 0 1 0-1 5"/></svg>
          </button>
          <button className="icobtn bell" aria-label="Уведомления" aria-expanded={panel==='bell'} onClick={() => toggle('bell')}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2v2M6 10a6 6 0 1 1 12 0c0 5 2 6 2 7H4c0-1 2-2 2-7M10 20q2 3 4 0"/></svg>
            {account.notif.some(n => !n.read) && <i/>}
          </button>
        </>}
        <button className="profile" aria-expanded={panel==='profile'} aria-label="Профиль" onClick={() => toggle('profile')}>
          <i className="avatar">{initials(name)}</i><span>{name}</span><Chevron direction="down"/>
        </button>
        <button className="icobtn menu" aria-label="Разделы" aria-expanded={panel==='nav'} onClick={() => toggle('nav')}><Icon name="menu"/></button>
      </div>
      {panel === 'profile' && <section className="popover appear">
        <strong>{school ? 'Кабинет школы' : 'Ученик'}</strong><p>{session.email}</p>
        {!school && <><p>Уровень {levelOf(account.xp)} · {account.xp} XP</p><progress max="100" value={account.xp%100}/>
          <button onClick={() => go('rating')}><Icon name="trophy"/>Рейтинг</button>
          <button onClick={actions.exportJSON}><Icon name="download"/>Экспорт данных</button></>}
        <button onClick={() => go('settings')}><Icon name="gear"/>Настройки</button>
        <button disabled={leaving} onClick={onLeave}><Icon name="arrL"/>{leaving ? 'Выходим…' : 'Выйти'}</button>
      </section>}
      {panel === 'bell' && <section className="popover appear">
        <strong>Уведомления</strong>
        {account.notif.length ? <><button onClick={actions.readAll}>Прочитать все</button>
          {account.notif.map(n => <button key={n.id} className={n.read ? 'dim' : ''} onClick={() => { close(); actions.openNotif(n.id) }}>{n.t}</button>)}
        </> : <p>Пока нет уведомлений</p>}
      </section>}
      {panel === 'search' && <Commands school={school} close={close} navigate={go}
        pages={school ? pages : [...pages,['settings','Настройки','gear']]}/>}
    </div>
  </header>
}
