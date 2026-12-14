import { useEffect, useState } from 'react'
import { studentRating } from '../api'
import { money } from '../format'
import { ErrorNotice } from '../notifications'
import { Empty, Heading, Loading, Pager } from '../design/UI'

const PAGE_SIZE = 50

export default function Rating({ session, onExpired }) {
  const [offset, setOffset] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState(null)
  const reload = () => setAttempt(value => value + 1)

  useEffect(() => {
    let active = true
    studentRating({ limit: PAGE_SIZE, offset }, session.accessToken).then(page => {
      if (!active) return
      if (offset > 0 && offset >= page.total) {
        setOffset(Math.max(0, Math.ceil(page.total / PAGE_SIZE) - 1) * PAGE_SIZE)
        return
      }
      setResult({ offset, attempt, page })
    }).catch(error => {
      if (!active) return
      if (error.status === 401) {
        onExpired()
        return
      }
      const message = error.status === 503
        ? 'Для расчёта рейтинга сейчас не хватает рыночных котировок.'
        : 'Не удалось загрузить рейтинг школы.'
      setResult({ offset, attempt, message })
    })
    return () => { active = false }
  }, [session.accessToken, offset, attempt, onExpired])

  const current = result?.offset === offset && result.attempt === attempt ? result : null
  return <>
    <Heading title="Рейтинг школы" sub="По стоимости учебного портфеля с учётом свободных средств">
      <button className="btn btn-ghost" onClick={reload}>Обновить</button>
    </Heading>
    {!current ? <Loading label="Загружаем рейтинг"/> : current.message ? <>
      <ErrorNotice message={current.message}/>
      <Empty title="Рейтинг недоступен" icon="trophy" retry={reload}/>
    </> : !current.page.items.length ? <Empty title="В рейтинге пока нет участников" icon="trophy"/> : <>
      <div className="tscroll"><table className="ranking">
        <thead><tr><th>Место</th><th>Ученик</th><th>Стоимость портфеля</th></tr></thead>
        <tbody>{current.page.items.map(row => <tr key={row.place} className={row.current ? 'rating-current' : undefined}>
          <td>{row.place}</td>
          <td>{row.login} {row.current && <small className="rating-you">Вы</small>}</td>
          <td>{money(row.totalRubles)}</td>
        </tr>)}</tbody>
      </table></div>
      <Pager offset={offset} size={PAGE_SIZE} total={current.page.total} onChange={setOffset}/>
    </>}
  </>
}
