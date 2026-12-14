import { initials } from '../format'
import './school.css'

const currency = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 2 })
const dateTime = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' })
const date = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeZone: 'UTC' })

function formatCurrency(minorUnits) {
  return currency.format((Number(minorUnits) || 0) / 100)
}

export function formatDate(value) {
  if (!value) return '—'
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? value : date.format(parsed)
}

export function formatDateTime(value) {
  if (!value) return 'Нет сделок'
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? value : dateTime.format(parsed)
}

function Status({ suspended, expirationDate }) {
  const expired = expirationDate && new Date(`${expirationDate}T23:59:59Z`) < new Date()
  const text = suspended ? 'Приостановлен' : expired ? 'Срок истёк' : 'Активен'
  const style = suspended || expired ? 'school-status off' : 'school-status on'
  return <span className={style}>{text}</span>
}

export function StudentOverview({ detail }) {
  return <>
    <div className="school-profile-head">
      <i className="avatar">{initials(detail.login || detail.email)}</i>
      <div><h2>{detail.login || detail.email}</h2><p>{detail.email}</p></div>
      <Status suspended={detail.suspended} expirationDate={detail.expirationDate} />
    </div>
    <div className="school-stats">
      <div><small>Баланс счёта</small><b>{formatCurrency(detail.balanceMinorUnits)}</b></div>
      <div><small>Позиций</small><b>{detail.positionsCount}</b></div>
      <div><small>Сделок</small><b>{detail.tradesCount}</b></div>
      <div><small>Последняя сделка</small><b>{formatDateTime(detail.lastTradeAt)}</b></div>
    </div>
  </>
}

export function Roster({ items, selectedId, setSelectedId }) {
  return (
  <table className="school-table" aria-label="Ученики">
    <thead><tr><th>Ученик</th><th>Доступ до</th><th>Статус</th></tr></thead>
    <tbody>
      {items.map(student => (
        <tr
          key={student.studentId}
          className={student.studentId === selectedId ? 'selected' : ''}
          tabIndex={setSelectedId ? 0 : undefined}
          aria-selected={student.studentId === selectedId}
          aria-label={`Открыть профиль ученика ${student.login || student.email}`}
          onClick={() => setSelectedId?.(student.studentId)}
          onKeyDown={event => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              setSelectedId?.(student.studentId)
            }
          }}
        >
          <td><div className="roster-name"><i className="avatar">{initials(student.login || student.email)}</i><div className="school-student-link"><b>{student.login || student.email}</b><small>{student.email}</small></div></div></td>
          <td>{formatDate(student.expirationDate)}</td>
          <td><Status suspended={student.suspended} expirationDate={student.expirationDate} /></td>
        </tr>
      ))}
    </tbody>
  </table>
  )
}
