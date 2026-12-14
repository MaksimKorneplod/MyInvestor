import { Component, lazy, Suspense, useEffect, useRef, useState } from 'react'
import { notify } from '../notifications'
import { Brand } from '../design/Symbols'
import { Tabs } from '../design/UI'
import Landscape from '../public/Landscape'
import '../public/entry.css'
import { ApiError, loginSchool, loginStudent, registerSchool } from '../api'
import { sessionFromLogin } from '../session'
import { Icon } from '../icons'

const Story = lazy(() => import('../public/Story'))

// A failed presentation chunk must leave sign-in usable.
class PresentationBoundary extends Component {
  state = { unavailable:false }
  static getDerivedStateFromError() { return { unavailable:true } }
  render() {
    return this.state.unavailable
      ? <p role="status" className="wrap story-error">Не удалось загрузить презентацию. Вход в кабинет доступен.</p>
      : this.props.children
  }
}

function Password({ id = 'password', value, onChange, create, label = 'Пароль' }) {
  const [shown, show] = useState(false)
  return <div className="afield">
    <label htmlFor={id}>{label}</label>
    <div className="password-wrap">
      <input id={id} type={shown ? 'text' : 'password'}
        value={value} onChange={e => onChange(e.target.value)} autoComplete={create ? 'new-password' : 'current-password'}
        placeholder={create ? 'Не менее 8 символов' : 'Введите пароль'}/>
      <button type="button" className={'icobtn eye' + (shown ? ' concealed' : '')} aria-pressed={shown}
        aria-label={shown ? 'Скрыть пароль' : 'Показать пароль'} onClick={() => show(!shown)}><Icon name="eye"/></button>
    </div>
  </div>
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function passwordBytes(value) {
  return new TextEncoder().encode(value).length
}

function authMessage(err, fallback) {
  if (!(err instanceof ApiError)) return fallback
  if (err.status === 0) return err.message
  if (err.status === 401) return 'Неверный email или пароль'
  if (err.status === 403) return 'Доступ закрыт. Обратитесь в свою школу.'
  if (err.status === 409) return 'Такой email или логин уже зарегистрирован'
  if (err.status === 503) return 'Слишком много попыток. Попробуйте чуть позже'
  if (err.status === 404) return 'Этот вход на сервере ещё не включён'
  if (err.status === 400) return 'Проверьте поля и попробуйте ещё раз'
  return fallback
}

export default function AuthPage({ onAuthenticated }) {
  const [role, setRole] = useState('student')
  const [schoolMode, setSchoolMode] = useState('login')
  const [pending, setPending] = useState('')
  const [school, setSchool] = useState({ login: '', email: '', password: '', confirmPassword: '' })
  const [student, setStudent] = useState({ email: '', password: '' })

  function open(session) {
    if (!session?.accessToken) throw new ApiError(500, 'Сервер не вернул сессию')
    onAuthenticated(session)
  }

  async function onSchool(e) {
    e.preventDefault()
    const email = school.email.trim().toLowerCase()
    const login = school.login.trim()
    if (schoolMode === 'register') {
      if (!login || [...login].length > 50) { notify('Логин обязателен, до 50 символов'); return }
      if (!EMAIL.test(email) || email.length > 254) { notify('Проверьте email'); return }
      if (passwordBytes(school.password) < 8) { notify('Пароль должен содержать не менее 8 символов'); return }
      if (passwordBytes(school.password) > 1024) { notify('Пароль слишком длинный. Сократите его'); return }
      if (school.password !== school.confirmPassword) { notify('Пароли не совпадают'); return }
      setPending('school')
      try {
        await registerSchool(login, email, school.password)
      } catch (err) {
        notify(authMessage(err, 'Не удалось создать площадку'))
        setPending('')
        return
      }
      try {
        const payload = await loginSchool(email, school.password)
        open(sessionFromLogin('school', { email, login }, payload))
      } catch {
        setSchoolMode('login')
        setSchool(s => ({ ...s, password: '', confirmPassword: '' }))
        notify('Площадка создана. Войдите с этим email', 'info')
      } finally { setPending('') }
      return
    }
    if (!EMAIL.test(email)) { notify('Проверьте email'); return }
    if (!school.password) { notify('Введите пароль'); return }
    setPending('school')
    try {
      const payload = await loginSchool(email, school.password)
      open(sessionFromLogin('school', { email }, payload))
    } catch (err) {
      notify(authMessage(err, 'Не удалось войти'))
    } finally { setPending('') }
  }

  async function onStudent(e) {
    e.preventDefault()
    const email = student.email.trim().toLowerCase()
    if (!EMAIL.test(email) || !student.password) { notify('Неверный email или пароль'); return }
    setPending('student')
    try {
      const payload = await loginStudent(email, student.password)
      open(sessionFromLogin('student', { email }, payload))
    } catch (err) {
      notify(authMessage(err, 'Не удалось войти'))
    } finally { setPending('') }
  }

  const reg = role === 'school' && schoolMode === 'register'
  const isSchool = role === 'school'
  const user = isSchool ? school : student
  const set = isSchool ? setSchool : setStudent
  const gate = useRef(null)
  const boundary = useRef(null)
  const menu = useRef(null)
  const [expanded, setExpanded] = useState(false)
  useEffect(() => {
    if (!expanded) return
    const hide = e => { if (!menu.current?.contains(e.target)) setExpanded(false) }
    const escape = e => {
      if (e.key !== 'Escape') return
      setExpanded(false)
      menu.current?.querySelector('.public-menu')?.focus()
    }
    document.addEventListener('keydown',escape)
    document.addEventListener('pointerdown',hide)
    document.addEventListener('focusin',hide)
    return () => {
      document.removeEventListener('keydown',escape)
      document.removeEventListener('pointerdown',hide)
      document.removeEventListener('focusin',hide)
    }
  },[expanded])
  const [loadStory, setLoadStory] = useState(false)
  const [destination, setDestination] = useState('')
  useEffect(() => {
    const target = location.hash.slice(1)
    if (['about','trading','capital','education','students','schools','connections','start'].includes(target)) setDestination(target)
    if (target || !window.IntersectionObserver) { setLoadStory(true); return }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { setLoadStory(true); observer.disconnect() }
    })
    observer.observe(boundary.current)
    return () => observer.disconnect()
  }, [])
  function enter(register = false) {
    setExpanded(false)
    setDestination('')
    if (register && !pending) { setRole('school'); setSchoolMode('register') }
    if (!register) setSchoolMode('login')
    window.history.replaceState(null,'',location.pathname + location.search)
    window.scrollTo({ top:0, behavior:'instant' })
    requestAnimationFrame(() => gate.current?.querySelector('input')?.focus({preventScroll:true}))
  }
  function jump(e, section) {
    e.preventDefault()
    setExpanded(false)
    window.history.replaceState(null,'','#' + section)
    setLoadStory(true)
    setDestination(section)
  }
  const link = (id,label) => <a href={'#'+id} onClick={e => jump(e,id)}>{label}</a>
  return <div className="public">
    <header className="public-head">
      <div ref={menu} className="wrap between">
        <Brand onClick={() => enter()}/>
        <button className="public-menu icobtn" aria-expanded={expanded} aria-controls="sections"
          aria-label="Открыть разделы" onClick={() => setExpanded(!expanded)}><Icon name={expanded ? 'x' : 'menu'}/></button>
        <nav className={expanded ? 'expanded' : ''} id="sections">{link('about','О платформе')}{link('students','Ученикам')}{link('schools','Школам')}</nav>
        <button className="btn btn-ghost btn-sm" onClick={() => enter()}>Войти <Icon name="arrR"/></button>
      </div>
    </header>
    <main>
      <section className="hero">
        <div className="wrap hero-grid">
          <div className="hero-copy">
            <Landscape/>
            <h1>Рынок — реальный.<br/><em>Опыт — твой.</em></h1>
            <p>Изучайте рынок и проверяйте свои идеи на акциях Московской биржи. В симуляторе вы рискуете только виртуальными рублями.</p>
          </div>
          <section className="gate" ref={gate} aria-label="Вход в MyInvestor">
            <h2>{reg ? 'Подключить школу' : 'Вход в MyInvestor'}</h2>
            <Tabs label="Тип аккаунта" options={[[ 'student','Ученик','book'],['school','Школа','users']]} value={role}
              onChange={v => { if (!pending) { setRole(v); setSchoolMode('login') } }}/>
            <form key={role + schoolMode} onSubmit={isSchool ? onSchool : onStudent} noValidate aria-busy={!!pending}>
              {reg && <label className="afield">Логин школы
                <input value={school.login} maxLength={50} autoComplete="nickname" placeholder="Например, школа № 12" onChange={e => setSchool({ ...school, login:e.target.value })}/>
              </label>}
              <label className="afield">Электронная почта
                <input type="email" autoComplete="username" placeholder={isSchool ? 'school@example.ru' : 'name@example.ru'}
                  value={user.email} onChange={e => set({ ...user, email:e.target.value })}/>
              </label>
              <Password create={reg} value={user.password} onChange={password => set({ ...user,password })}/>
              {reg && <Password id="confirm" create label="Повторите пароль" value={school.confirmPassword} onChange={confirmPassword => setSchool({ ...school,confirmPassword })}/>}
              <button className="btn submit" type="submit" disabled={!!pending}>
                {pending ? 'Подождите…' : reg ? 'Создать аккаунт школы' : 'Войти'} <Icon name="arrR"/>
              </button>
            </form>
            {!isSchool && <p>Почту и пароль для входа выдаёт школа.</p>}
            <button type="button" className="gate-change" disabled={!!pending} onClick={() => {
              setRole('school')
              setSchoolMode(reg ? 'login' : 'register')
            }}>{reg ? 'Уже есть аккаунт? Войти' : 'Зарегистрировать школу'} <Icon name="arrR"/></button>
          </section>
        </div>
        <a className="discover" href="#about" onClick={e => jump(e,'about')}><Icon name="down"/> О платформе</a>
      </section>
      <div ref={boundary} style={{height:2}}/>
      {loadStory && <PresentationBoundary><Suspense fallback={<div className="wrap story-error" role="status">Загружаем презентацию…</div>}><Story enter={enter} destination={destination} arrived={() => setDestination('')}/></Suspense></PresentationBoundary>}
    </main>
  </div>
}
