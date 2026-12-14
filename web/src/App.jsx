import { lazy, Suspense, useCallback, useRef, useState } from 'react'
import { ErrorNotice, Notifications } from './notifications'
import { Loading } from './design/UI'
import { logout } from './api'
import { clearSession, loadSession, saveSession } from './session'
import AuthPage from './pages/AuthPage'

const Workspace = lazy(() => import('./Workspace'))

export default function App() {
  const [session, setSession] = useState(loadSession)
  const [leaving, setLeaving] = useState(false)
  const [sessionMessage, setSessionMessage] = useState('')
  const logoutLock = useRef(false)

  function enter(nextSession) {
    setSessionMessage('')
    saveSession(nextSession)
    if (location.hash) window.history.replaceState(null,'',location.pathname+location.search)
    window.scrollTo(0, 0)
    setSession(nextSession)
  }

  const exit = useCallback(() => {
    clearSession()
    window.scrollTo(0, 0)
    setSession(null)
  }, [])

  const expire = useCallback(() => {
    exit()
    setSessionMessage('Сессия завершилась. Войдите снова.')
  }, [exit])

  async function leave() {
    if (logoutLock.current || !session) return
    logoutLock.current = true
    setLeaving(true)
    setSessionMessage('')
    try {
      await logout(session.accessToken)
      exit()
    } catch (error) {
      if (error.status === 401) {
        exit()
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
      <Notifications />
      {!session
        ? <AuthPage onAuthenticated={enter} />
        : <Suspense fallback={<Loading/>}>
            <Workspace key={session.accessToken} session={session} onExpired={expire} onLeave={leave} leaving={leaving} />
          </Suspense>}
      {sessionMessage && <ErrorNotice message={sessionMessage} />}
    </>
  )
}
