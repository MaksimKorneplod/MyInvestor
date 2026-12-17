import { useEffect, useState } from 'react'
import { StudioProvider, useStudio } from './studio'
import { Header } from './design/Header'
import { Home, Portfolio, Learn, Settings, NewsFeed, Drawers } from './screens'
import { MarketScreen, TickerPage } from './board'
import SchoolDashboard from './SchoolDashboard'
import SchoolCourses from './student/SchoolCourses'
import Rating from './student/Rating'
import SchoolSettings from './SchoolSettings'
import './design/workspace.css'

const studentPages = { home: Home, portfolio: Portfolio, market: MarketScreen, ticker: TickerPage, rating: Rating, learn: Learn, settings: Settings, news: NewsFeed }

function Student(props) {
  const { model, actions } = useStudio()
  const Page = studentPages[model.page]
  return <>
    <Header {...props} active={model.page} navigate={actions.nav}/>
    <main key={model.page + model.ticker} className={'page appear' + (['home','portfolio'].includes(model.page) ? '' : ' wrap')}>
      <Page session={props.session} onExpired={props.onExpired}/>
    </main>
    <Drawers/>
  </>
}

function School({ session, ...props }) {
  const [active, setActive] = useState('students')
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
    window.scrollTo(0, 0)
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

  return <>
    <Header {...props} session={session} active={active} navigate={navigate}/>
    <main key={active} className="page wrap school appear">
      {active === 'students' ? <SchoolDashboard token={session.accessToken} compactRows={preferences.compactRows}/>
        : active === 'courses' ? <SchoolCourses session={session} onExpired={props.onExpired}/>
        : <SchoolSettings preferences={preferences} onChange={updatePreferences} error={preferencesError}/>}
    </main>
  </>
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

export default function Workspace(props) {
  return <StudioProvider session={props.session} onExpired={props.onExpired}>
    {props.session.role === 'school' ? <School {...props}/> : <Student {...props}/>}
  </StudioProvider>
}
