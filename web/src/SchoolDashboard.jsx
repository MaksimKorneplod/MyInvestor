import { useEffect, useRef, useState } from 'react'
import { ApiError, createSchoolStudent, schoolStudent, schoolStudentReport, schoolStudents, updateSchoolStudentAccess } from './api'
import { Icon } from './icons'

const PAGE_SIZE = 25
const currency = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 2 })
const dateTime = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' })
const date = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeZone: 'UTC' })

function formatCurrency(minorUnits) {
  return currency.format((Number(minorUnits) || 0) / 100)
}

function formatDate(value) {
  if (!value) return '—'
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? value : date.format(parsed)
}

function formatDateTime(value) {
  if (!value) return 'Нет сделок'
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? value : dateTime.format(parsed)
}

function errorText(error) {
  if (error instanceof ApiError && error.status === 401) return 'Сессия школы завершилась. Войдите снова.'
  if (error instanceof ApiError && error.status === 403) return 'У этой школы нет доступа к данным ученика.'
  return error?.message || 'Не удалось выполнить запрос'
}

function Status({ suspended, expirationDate }) {
  const expired = expirationDate && new Date(`${expirationDate}T23:59:59Z`) < new Date()
  const text = suspended ? 'Приостановлен' : expired ? 'Срок истёк' : 'Активен'
  const style = suspended || expired ? 'school-status off' : 'school-status on'
  return <span className={style}>{text}</span>
}

export default function SchoolDashboard({ token, compactRows = false }) {
  const [items, setItems] = useState([])
  const [total, setTotal] = useState(0)
  const [offset, setOffset] = useState(0)
  const [listVersion, setListVersion] = useState(0)
  const [showRegistration, setShowRegistration] = useState(false)
  const [queryInput, setQueryInput] = useState('')
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState('')
  const [detail, setDetail] = useState(null)
  const [loadingList, setLoadingList] = useState(true)
  const [loadingDetail, setLoadingDetail] = useState(false)
  const [listError, setListError] = useState('')
  const [detailError, setDetailError] = useState('')
  const [accessDate, setAccessDate] = useState('')
  const [savingAccess, setSavingAccess] = useState(false)
  const [accessMessage, setAccessMessage] = useState('')
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState('')

  useEffect(() => {
    let active = true
    setLoadingList(true)
    setListError('')
    schoolStudents({ q: query, limit: PAGE_SIZE, offset }, token)
      .then(page => {
        if (!active) return
        setItems(page.items || [])
        setTotal(page.total || 0)
        if (selectedId && !(page.items || []).some(item => item.studentId === selectedId)) {
          setSelectedId('')
          setDetail(null)
        }
      })
      .catch(error => { if (active) setListError(errorText(error)) })
      .finally(() => { if (active) setLoadingList(false) })
    return () => { active = false }
  }, [token, query, offset, listVersion])

  useEffect(() => {
    if (!selectedId) {
      setDetail(null)
      setDetailError('')
      return undefined
    }
    let active = true
    setLoadingDetail(true)
    setDetailError('')
    schoolStudent(selectedId, token)
      .then(student => {
        if (!active) return
        setDetail(student)
        setAccessDate(student.expirationDate || '')
      })
      .catch(error => { if (active) setDetailError(errorText(error)) })
      .finally(() => { if (active) setLoadingDetail(false) })
    return () => { active = false }
  }, [selectedId, token])

  function search(event) {
    event.preventDefault()
    setOffset(0)
    setQuery(queryInput.trim())
  }

  async function saveExpirationDate(event) {
    event.preventDefault()
    if (!detail || !accessDate) return
    setSavingAccess(true)
    setAccessMessage('')
    try {
      const updated = await updateSchoolStudentAccess(detail.studentId, { expirationDate: accessDate }, token)
      setDetail(updated)
      setAccessDate(updated.expirationDate || accessDate)
      setAccessMessage('Дата окончания доступа сохранена.')
      try {
        const page = await schoolStudents({ q: query, limit: PAGE_SIZE, offset }, token)
        setItems(page.items || [])
      } catch (error) {
        setListError(errorText(error))
      }
    } catch (error) {
      setAccessMessage(errorText(error))
    } finally {
      setSavingAccess(false)
    }
  }

  async function toggleSuspension() {
    if (!detail) return
    setSavingAccess(true)
    setAccessMessage('')
    try {
      const updated = await updateSchoolStudentAccess(detail.studentId, { suspended: !detail.suspended }, token)
      setDetail(updated)
      setAccessDate(updated.expirationDate || '')
      setItems(current => current.map(item => item.studentId === updated.studentId ? { ...item, ...updated } : item))
      setAccessMessage(updated.suspended ? 'Доступ ученика приостановлен.' : 'Доступ ученика восстановлен.')
    } catch (error) {
      setAccessMessage(errorText(error))
    } finally {
      setSavingAccess(false)
    }
  }

  async function exportReport() {
    setExporting(true)
    setExportError('')
    try {
      const report = await schoolStudentReport({ q: query }, token)
      if (report.nextOffset !== null) {
        setExportError('В отчёте больше 5 000 учеников. Уточните поиск и попробуйте снова.')
        return
      }
      const url = URL.createObjectURL(report.blob)
      const link = document.createElement('a')
      link.href = url
      link.download = 'students-report.csv'
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (error) {
      setExportError(errorText(error))
    } finally {
      setExporting(false)
    }
  }

  const pageNumber = Math.floor(offset / PAGE_SIZE) + 1
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <>
      <div className="pagehead enter">
        <h1>Ученики</h1>
        <div className="right">
          <button type="button" className="btn btn-brand btn-sm" aria-expanded={showRegistration} onClick={() => setShowRegistration(true)}>
            <Icon name="plus" /> Добавить ученика
          </button>
          <button className="btn btn-ghost btn-sm" onClick={exportReport} disabled={exporting}>
            <Icon name="download" /> {exporting ? 'Готовим отчёт…' : 'Экспорт CSV'}
          </button>
        </div>
        <span className="sub">Список учеников, портфели и управление сроком доступа</span>
      </div>
      {showRegistration && <StudentRegistration token={token} onClose={() => setShowRegistration(false)} onCreated={student => {
        setQueryInput(student.login)
        setQuery(student.login)
        setOffset(0)
        setSelectedId(student.studentId)
        setListVersion(value => value + 1)
      }} />}
      {exportError && <div className="school-alert" role="alert">{exportError}</div>}
      <section className="school-layout">
        <div className={`card school-roster enter${compactRows ? ' compact-rows' : ''}`}>
          <form className="school-search" onSubmit={search}>
            <Icon name="search" />
            <input value={queryInput} onChange={event => setQueryInput(event.target.value)} placeholder="Имя или email ученика" aria-label="Поиск учеников" />
            <button type="submit" className="btn btn-brand btn-sm">Найти</button>
          </form>
          {listError && <div className="school-alert" role="alert">{listError}</div>}
          {loadingList ? <div className="school-empty">Загружаем список…</div> : items.length ? (
            <>
              <div className="tscroll">
                <table className="school-table">
                  <thead><tr><th>Ученик</th><th>Доступ до</th><th>Статус</th></tr></thead>
                  <tbody>
                    {items.map(student => (
                      <tr
                        key={student.studentId}
                        className={student.studentId === selectedId ? 'selected' : ''}
                        tabIndex={0}
                        aria-label={`Открыть профиль ученика ${student.login || student.email}`}
                        onClick={() => setSelectedId(student.studentId)}
                        onKeyDown={event => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault()
                            setSelectedId(student.studentId)
                          }
                        }}
                      >
                        <td><div className="school-student-link"><b>{student.login || student.email}</b><small>{student.email}</small></div></td>
                        <td>{formatDate(student.expirationDate)}</td>
                        <td><Status suspended={student.suspended} expirationDate={student.expirationDate} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="school-pagination">
                <span>{total} учеников · страница {pageNumber} из {pageCount}</span>
                <div>
                  <button className="btn btn-ghost btn-sm" disabled={offset === 0 || loadingList} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>Назад</button>
                  <button className="btn btn-ghost btn-sm" disabled={offset + PAGE_SIZE >= total || loadingList} onClick={() => setOffset(offset + PAGE_SIZE)}>Далее</button>
                </div>
              </div>
            </>
          ) : <div className="school-empty">{query ? 'По запросу ничего не найдено.' : 'Пока нет учеников.'}</div>}
        </div>

        <section className="school-detail">
          {!selectedId ? <div className="card school-empty enter"><Icon name="users" /><b>Выберите ученика</b><span>Здесь появятся данные портфеля, сделки и настройки доступа.</span></div>
            : loadingDetail ? <div className="card school-empty">Загружаем профиль ученика…</div>
              : detailError ? <div className="card school-alert" role="alert">{detailError}</div>
                : detail && <>
                  <div className="card enter">
                    <div className="school-profile-head">
                      <div><h2>{detail.login || detail.email}</h2><p>{detail.email}</p></div>
                      <Status suspended={detail.suspended} expirationDate={detail.expirationDate} />
                    </div>
                    <div className="school-stats">
                      <div><small>Баланс счёта</small><b>{formatCurrency(detail.balanceMinorUnits)}</b></div>
                      <div><small>Позиций</small><b>{detail.positionsCount}</b></div>
                      <div><small>Сделок</small><b>{detail.tradesCount}</b></div>
                      <div><small>Последняя сделка</small><b>{formatDateTime(detail.lastTradeAt)}</b></div>
                    </div>
                    <div className="school-access">
                      <h3>Доступ</h3>
                      <p>Период обучения: {formatDate(detail.entryDate)} — {formatDate(detail.expirationDate)}</p>
                      <form onSubmit={saveExpirationDate}>
                        <label htmlFor="school-expiration-date">Дата окончания доступа</label>
                        <div className="school-access-controls">
                          <input id="school-expiration-date" type="date" min={detail.entryDate} value={accessDate} onChange={event => setAccessDate(event.target.value)} required />
                          <button className="btn btn-brand btn-sm" disabled={savingAccess || accessDate === detail.expirationDate}>Сохранить</button>
                          <button type="button" className="btn btn-ghost btn-sm" disabled={savingAccess} onClick={toggleSuspension}>{detail.suspended ? 'Возобновить доступ' : 'Приостановить доступ'}</button>
                        </div>
                      </form>
                      {accessMessage && <p className="school-feedback" role="status">{accessMessage}</p>}
                    </div>
                  </div>
                  <div className="card school-data-card">
                    <h3>Портфель</h3>
                    {detail.positions?.length ? <div className="tscroll"><table className="school-table"><thead><tr><th>Инструмент</th><th>Количество</th><th>Средняя цена</th></tr></thead><tbody>
                      {detail.positions.map(position => <tr key={position.isin}><td>{position.isin}</td><td>{position.quantity}</td><td>{position.averagePrice} ₽</td></tr>)}
                    </tbody></table></div> : <p className="school-empty compact">Нет открытых позиций</p>}
                  </div>
                  <div className="card school-data-card">
                    <h3>Последние сделки</h3>
                    {detail.recentTrades?.length ? <div className="tscroll"><table className="school-table"><thead><tr><th>Инструмент</th><th>Операция</th><th>Количество</th><th>Цена</th><th>Дата</th></tr></thead><tbody>
                      {detail.recentTrades.map(trade => <tr key={trade.tradeId}><td>{trade.isin}</td><td>{trade.side === 'buy' ? 'Покупка' : 'Продажа'}</td><td>{trade.quantity}</td><td>{trade.price} ₽</td><td>{formatDateTime(trade.executedAt)}</td></tr>)}
                    </tbody></table></div> : <p className="school-empty compact">Сделок пока нет</p>}
                  </div>
                </>}
        </section>
      </section>
    </>
  )
}

function StudentRegistration({ token, onClose, onCreated }) {
  const minimumDate = new Date().toISOString().slice(0, 10)
  const [details, setDetails] = useState({ login: '', email: '', expirationDate: '' })
  const [created, setCreated] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [copyMessage, setCopyMessage] = useState('')
  const lock = useRef(false)
  const update = (key, value) => setDetails(current => ({ ...current, [key]: value }))

  async function submit(event) {
    event.preventDefault()
    if (lock.current) return
    const login = details.login.trim()
    const email = details.email.trim()
    if (!login || !email || !details.expirationDate) {
      setError('Заполните логин, почту и срок доступа.')
      return
    }
    lock.current = true
    setSaving(true)
    setError('')
    try {
      const result = await createSchoolStudent({ ...details, login, email }, token)
      setCreated(result)
      onCreated(result)
    } catch (err) {
      setError(err.status === 409
        ? 'Этот логин или email уже используется.'
        : !err.status || err.status >= 500
          ? 'Сервер не подтвердил создание. Проверьте список учеников перед повтором.'
          : errorText(err))
    } finally {
      lock.current = false
      setSaving(false)
    }
  }

  async function copyPassword() {
    try {
      await navigator.clipboard.writeText(created.initialPassword)
      setCopyMessage('Пароль скопирован.')
    } catch {
      setCopyMessage('Не удалось скопировать автоматически. Выделите пароль вручную.')
    }
  }

  return <section className="card enter school-registration" aria-labelledby="student-registration-title">
    <div className="sechead"><h2 id="student-registration-title">{created ? 'Ученик добавлен' : 'Новый ученик'}</h2></div>
    {created ? <>
      <p>Передайте ученику почту и начальный пароль через приватный канал. После закрытия пароль больше не отображается.</p>
      <p>Почта для входа: <b>{created.email}</b></p>
      <label htmlFor="studentInitialPassword">Начальный пароль</label>
      <div className="minput"><input id="studentInitialPassword" readOnly autoComplete="off" spellCheck={false} value={created.initialPassword} onFocus={event => event.currentTarget.select()} /></div>
      <div className="mactions"><button className="btn btn-ghost" type="button" onClick={copyPassword}>Скопировать пароль</button>
        <button className="btn btn-brand" type="button" onClick={onClose}>Готово</button></div>
      {copyMessage && <p role="status">{copyMessage}</p>}
    </> : <form onSubmit={submit}>
      <div className="school-registration-fields">
        <label>Логин<span className="minput"><input required maxLength={50} autoComplete="off" value={details.login} onChange={event => update('login', event.target.value)} /></span></label>
        <label>Почта<span className="minput"><input required type="email" maxLength={254} autoComplete="off" value={details.email} onChange={event => update('email', event.target.value)} /></span></label>
        <label>Доступ до включительно<span className="minput"><input required type="date" min={minimumDate} value={details.expirationDate} onChange={event => update('expirationDate', event.target.value)} /></span></label>
      </div>
      {error && <p className="school-alert" role="alert">{error}</p>}
      <div className="mactions"><button className="btn btn-ghost" type="button" disabled={saving} onClick={onClose}>Закрыть</button>
        <button className="btn btn-brand" type="submit" disabled={saving}>{saving ? 'Создаём…' : 'Создать ученика'}</button></div>
    </form>}
  </section>
}
