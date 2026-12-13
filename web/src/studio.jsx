import { createContext, useContext, useEffect, useState } from 'react'
import { loadNews } from './live'
import { LESSONS, MOCK_NEWS, uid } from './mock'
import { useStudentAccount } from './studentAccount'

const StudioContext = createContext(null)
export function useStudio() { return useContext(StudioContext) }

export function lessonAvailable(completed, id) {
  return id <= 3 || completed.includes(id) || completed.includes(id - 1)
}

const defaults = { palette: 'classic', compact: false, autoTick: true, motion: 'on' }

function loadPreferences(email) {
  const key = `myinvestor.student.preferences.${email}`
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '{}')
    return { settings: { ...defaults, ...saved.settings }, lessons: Array.isArray(saved.lessons) ? saved.lessons : [] }
  } catch {
    return { settings: defaults, lessons: [] }
  }
}

export function StudioProvider({ session, onExpired, children }) {
  const [prefs, setPrefs] = useState(() => loadPreferences(session.email))
  const [model, setModel] = useState({
    page: 'home', drawer: null, dd: null, sideOpen: false, query: '', searchIdx: -1,
    ticker: '', tickerName: '', isin: '', refreshVersion: 0, news: MOCK_NEWS, notif: [], toasts: [],
  })
  const student = useStudentAccount(session.role === 'student' ? session.accessToken : null, onExpired, prefs.settings.autoTick)
  const xp = LESSONS.filter(lesson => prefs.lessons.includes(lesson.id)).reduce((sum, lesson) => sum + lesson.xp, 0)
  const update = patch => setModel(current => ({ ...current, ...patch }))

  useEffect(() => {
    if (session.role !== 'student') return
    try {
      localStorage.setItem(`myinvestor.student.preferences.${session.email}`, JSON.stringify(prefs))
    } catch { /* Continue without browser storage. */ }
  }, [session.email, session.role, prefs])

  useEffect(() => {
    if (session.role !== 'student') return
    document.body.dataset.page = model.page
    document.body.dataset.palette = prefs.settings.palette
    document.body.dataset.motion = prefs.settings.motion
    return () => {
      delete document.body.dataset.page
      delete document.body.dataset.palette
      delete document.body.dataset.motion
    }
  }, [session.role, model.page, prefs.settings])

  useEffect(() => {
    if (session.role !== 'student') return
    let active = true
    loadNews().then(news => { if (active) update({ news }) })
    return () => { active = false }
  }, [session.role])

  function navigate(page) {
    update({ page, drawer: null, dd: null, sideOpen: false })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function toast(text, kind = 'info') {
    const id = uid()
    setModel(m => ({ ...m, toasts: [...m.toasts, { id, text, kind }] }))
    setTimeout(() => setModel(m => ({ ...m, toasts: m.toasts.filter(item => item.id !== id) })), 4200)
  }

  const actions = {
    nav: navigate,
    openMarket() { navigate('market') },
    closeTicker() { navigate('market') },
    openTicker(ticker, tickerName = '', isin = '') {
      update({ page: 'ticker', ticker, tickerName, isin, drawer: null, dd: null, query: '', sideOpen: false })
      window.scrollTo({ top: 0, behavior: 'smooth' })
    },
    openNews(id) { update({ drawer: { type: 'news', id: Number(id) } }) },
    openNewsList() { navigate('news') },
    closeDrawer() { update({ drawer: null }) },
    toggleSide() { setModel(m => ({ ...m, sideOpen: !m.sideOpen })) },
    closeSide() { update({ sideOpen: false }) },
    setQuery(query) { update({ query, searchIdx: -1, dd: query.trim() ? 'search' : null }) },
    moveSearch(dir) { setModel(m => ({ ...m, searchIdx: m.searchIdx + dir })) },
    toggleDD(name) { setModel(m => ({ ...m, dd: m.dd === name ? null : name })) },
    closeDD() { update({ dd: null }) },
    readAll() { setModel(m => ({ ...m, notif: m.notif.map(note => ({ ...note, read: true })) })) },
    openNotif(id) {
      setModel(m => {
        const note = m.notif.find(item => item.id === id)
        return { ...m, dd: null, drawer: note ? { type: 'lesson', id: note.lesson } : m.drawer,
          notif: m.notif.map(item => item.id === id ? { ...item, read: true } : item) }
      })
    },
    openLesson(id) {
      const lesson = LESSONS.find(item => item.id === id)
      if (lesson && !lessonAvailable(prefs.lessons, id)) {
        toast('Сначала пройдите предыдущий урок.', 'warn')
        return
      }
      update({ drawer: { type: 'lesson', id }, dd: null, query: '' })
    },
    finishLesson(id) {
      const lesson = LESSONS.find(item => item.id === id)
      if (!lesson || prefs.lessons.includes(id)) return
      setPrefs(current => ({ ...current, lessons: [...new Set([...current.lessons, id])] }))
      setModel(m => ({ ...m, notif: [{ id: uid(), icon: 'book', c: 'info', t: `Урок ${id} пройден · +${lesson.xp} XP`, s: 'Прогресс курса', read: false, lesson: id }, ...m.notif] }))
    },
    setting(key) {
      setPrefs(p => ({ ...p, settings: { ...p.settings, [key]: key === 'motion' ? (p.settings.motion === 'on' ? 'off' : 'on') : !p.settings[key] } }))
    },
    palette(palette) { setPrefs(p => ({ ...p, settings: { ...p.settings, palette } })) },
    tick() {
      setModel(m => ({ ...m, refreshVersion: m.refreshVersion + 1 }))
      return student.refresh()
    },
    exportJSON() {
      const data = { portfolio: student.portfolio, favorites: student.favorites, lessons: prefs.lessons }
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
      const link = document.createElement('a')
      link.href = url
      link.download = 'myinvestor.json'
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    },
  }
  return <StudioContext.Provider value={{ model: { ...model, account: { ...prefs, xp, news: model.news, notif: model.notif } }, actions, student, lessons: LESSONS }}>{children}</StudioContext.Provider>
}
