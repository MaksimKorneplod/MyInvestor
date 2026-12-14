import { ErrorNotice } from '../notifications'
import { useState } from 'react'
import { ApiError, loginSchool, loginStudent, registerSchool } from '../api'
import { sessionFromLogin } from '../session'
import { Icon, Logo } from '../icons'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function passwordBytes(value) {
  return new TextEncoder().encode(value).length
}

function authMessage(err, fallback) {
  if (!(err instanceof ApiError)) return fallback
  if (err.status === 0) return err.message
  if (err.status === 401) return 'Неверный email или пароль'
  if (err.status === 403) return 'Доступ ученика пока закрыт: проверьте его срок действия и статус в кабинете школы'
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
  const [showPassword, setShowPassword] = useState(false)
  const [schoolErr, setSchoolErr] = useState('')
  const [studentErr, setStudentErr] = useState('')
  const [school, setSchool] = useState({ login: '', email: '', password: '', confirmPassword: '' })
  const [student, setStudent] = useState({ email: '', password: '' })

  function open(session) {
    if (!session?.accessToken) throw new ApiError(500, 'Сервер не вернул сессию')
    onAuthenticated(session)
  }

  async function onSchool(e) {
    e.preventDefault()
    setSchoolErr('')
    const email = school.email.trim().toLowerCase()
    const login = school.login.trim()
    if (schoolMode === 'register') {
      if (!login || [...login].length > 50) { setSchoolErr('Логин обязателен, до 50 символов'); return }
      if (!EMAIL.test(email) || email.length > 254) { setSchoolErr('Проверьте email'); return }
      if (passwordBytes(school.password) < 8) { setSchoolErr('Пароль должен содержать не менее 8 символов'); return }
      if (passwordBytes(school.password) > 1024) { setSchoolErr('Пароль слишком длинный. Сократите его'); return }
      if (school.password !== school.confirmPassword) { setSchoolErr('Пароли не совпадают'); return }
      setPending('school')
      try {
        await registerSchool(login, email, school.password)
      } catch (err) {
        setSchoolErr(authMessage(err, 'Не удалось создать площадку'))
        setPending('')
        return
      }
      try {
        const payload = await loginSchool(email, school.password)
        open(sessionFromLogin('school', { email, login }, payload))
      } catch {
        setSchoolMode('login')
        setSchool(s => ({ ...s, password: '', confirmPassword: '' }))
        setSchoolErr('Площадка создана. Войдите с этим email')
      } finally { setPending('') }
      return
    }
    if (!EMAIL.test(email)) { setSchoolErr('Проверьте email'); return }
    if (!school.password) { setSchoolErr('Введите пароль'); return }
    setPending('school')
    try {
      const payload = await loginSchool(email, school.password)
      open(sessionFromLogin('school', { email }, payload))
    } catch (err) {
      setSchoolErr(authMessage(err, 'Не удалось войти'))
    } finally { setPending('') }
  }

  async function onStudent(e) {
    e.preventDefault()
    setStudentErr('')
    const email = student.email.trim().toLowerCase()
    if (!EMAIL.test(email) || !student.password) { setStudentErr('Неверный email или пароль'); return }
    setPending('student')
    try {
      const payload = await loginStudent(email, student.password)
      open(sessionFromLogin('student', { email }, payload))
    } catch (err) {
      setStudentErr(authMessage(err, 'Не удалось войти'))
    } finally { setPending('') }
  }

  const reg = schoolMode === 'register'
  const studentPending = pending === 'student'
  const schoolPending = pending === 'school'
  return (
    <div className="authwrap">
      <div className="auth-layout">
        <aside className="auth-intro enter" style={{ '--d': '0s' }}>
          <div className="brandline"><Logo /><b>MyInvestor</b></div>
          <div className="intro-copy">
            <span className="intro-eyebrow">Учебный симулятор инвестиций</span>
            <h1>Разберись в рынке<br />на практике</h1>
            <p>Изучай акции, следи за котировками и тренируйся принимать инвестиционные решения без риска для реальных денег.</p>
          </div>
          <div className="intro-chart enter" style={{ '--d': '.12s' }} aria-label="Демонстрационный график котировок">
            <div className="chart-caption"><span>Портфель</span><b>ДЕМО</b></div>
            <div className="chart-value">₽ 100 000 <span>учебный счёт</span></div>
            <svg viewBox="0 0 420 110" preserveAspectRatio="none" aria-hidden="true">
              <defs><linearGradient id="authChartFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#FF4D5E" stopOpacity=".25" /><stop offset="1" stopColor="#FF4D5E" stopOpacity="0" /></linearGradient></defs>
              <path d="M0 85 C30 77 35 90 62 70 S100 78 126 58 161 73 190 51 228 63 254 39 292 57 317 32 352 49 377 20 401 29 420 10 V110 H0Z" fill="url(#authChartFill)" />
              <path d="M0 85 C30 77 35 90 62 70 S100 78 126 58 161 73 190 51 228 63 254 39 292 57 317 32 352 49 377 20 401 29 420 10" fill="none" stroke="#FF6877" strokeWidth="3" vectorEffect="non-scaling-stroke" />
            </svg>
          </div>
          <div className="intro-points enter" style={{ '--d': '.2s' }}>
            <div><Icon name="trend" /><span><b>Следи за рынком</b><small>Котировки и новости в одном месте</small></span></div>
            <div><Icon name="target" /><span><b>Учись без риска</b><small>Все операции — только в симуляторе</small></span></div>
          </div>
        </aside>
        <section className="authcard gate enter" style={{ '--d': '.1s' }} aria-label="Вход в MyInvestor">
          <div className="auth-heading"><span>Добро пожаловать</span><p>Войди, чтобы продолжить обучение</p></div>
          <div className="role-switch" role="group" aria-label="Выберите тип аккаунта">
            <button type="button" className={role === 'student' ? 'on' : ''} aria-pressed={role === 'student'} onClick={() => { setRole('student'); setStudentErr('') }}>Я ученик</button>
            <button type="button" className={role === 'school' ? 'on' : ''} aria-pressed={role === 'school'} onClick={() => { setRole('school'); setSchoolErr('') }}>Я школа</button>
          </div>
          {role === 'school' ? (
            <form className="gatecol" onSubmit={onSchool}>
              <h2>{reg ? 'Создать площадку' : 'Вход для школы'}</h2>
              <p className="asub">{reg ? 'Зарегистрируйте площадку, чтобы управлять доступом учеников.' : 'Войдите в кабинет, чтобы управлять учениками.'}</p>
              <div className="gateswitch">
                <button type="button" className={reg ? '' : 'on'} onClick={() => { setSchoolMode('login'); setSchoolErr('') }}>Вход</button>
                <button type="button" className={reg ? 'on' : ''} onClick={() => { setSchoolMode('register'); setSchoolErr('') }}>Регистрация</button>
              </div>
              {reg && (
                <label className="afield">Логин
                  <input value={school.login} maxLength={50} autoComplete="nickname" placeholder="Например, школа № 12" onChange={e => setSchool({ ...school, login: e.target.value })} />
                </label>
              )}
              <label className="afield">Email
                <input type="email" value={school.email} autoComplete="username" placeholder="name@school.ru" onChange={e => setSchool({ ...school, email: e.target.value })} />
              </label>
              <label className="afield">Пароль
                <span className="password-wrap">
                  <input type={reg || !showPassword ? 'password' : 'text'} value={school.password} autoComplete={reg ? 'new-password' : 'current-password'} placeholder={reg ? 'Не менее 8 символов' : 'Введите пароль'} onChange={e => setSchool({ ...school, password: e.target.value })} />
                  {!reg && <button type="button" className="password-toggle" aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'} onClick={() => setShowPassword(value => !value)}><Icon name="eye" /></button>}
                </span>
              </label>
              {reg && (
                <label className="afield">Повторите пароль
                  <input type="password" value={school.confirmPassword} autoComplete="new-password" placeholder="Введите пароль ещё раз" onChange={e => setSchool({ ...school, confirmPassword: e.target.value })} />
                </label>
              )}
              {schoolErr && <ErrorNotice message={schoolErr} />}
              <button className="btn btn-brand" type="submit" disabled={schoolPending}>
                {schoolPending ? 'Подождите…' : reg ? <><Icon name="check" /> Создать площадку</> : <><Icon name="arrR" /> Войти в кабинет</>}
              </button>
            </form>
          ) : (
            <form className="gatecol" onSubmit={onStudent}>
              <h2>Вход для ученика</h2>
              <p className="asub">Используй данные, которые выдал преподаватель.</p>
              <label className="afield">Email
                <input type="email" value={student.email} autoComplete="username" onChange={e => setStudent({ ...student, email: e.target.value })} />
              </label>
              <label className="afield">Пароль
                <span className="password-wrap">
                  <input type={showPassword ? 'text' : 'password'} value={student.password} autoComplete="current-password" onChange={e => setStudent({ ...student, password: e.target.value })} />
                  <button type="button" className="password-toggle" aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'} onClick={() => setShowPassword(value => !value)}><Icon name="eye" /></button>
                </span>
              </label>
              {studentErr && <ErrorNotice message={studentErr} />}
              <button className="btn btn-brand" type="submit" disabled={studentPending}>{studentPending ? 'Входим…' : <><Icon name="arrR" /> Войти</>}</button>
            </form>
          )}
          <div className="auth-help">
            <Icon name="info" />
            <span>{role === 'student' ? <>Нет данных для входа? Попроси email и пароль у преподавателя.</> : reg ? 'После регистрации можно будет добавлять учеников и управлять их доступом.' : 'Учётные записи учеников создаются из кабинета школы.'}</span>
          </div>
        </section>
      </div>
    </div>
  )
}
