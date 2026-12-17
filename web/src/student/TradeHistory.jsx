import { useEffect, useState } from 'react'
import { api } from '../api'
import { money } from '../format'
import { Empty, Loading } from '../design/UI'
import { useStudio } from '../studio'

export default function TradeHistory({ token, onExpired }) {
  const { model } = useStudio()
  const [offset, setOffset] = useState(0)
  const [attempt, retry] = useState(0)
  const [page, setPage] = useState(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    let active = true
    setPage(null)
    setError(false)
    api(`/api/v1/student/trades?limit=20&offset=${offset}`, { token }).then(result => {
      if (active) setPage(result)
    }).catch(err => {
      if (!active) return
      if (err.status === 401) onExpired()
      else setError(true)
    })
    return () => { active = false }
  }, [token, offset, attempt, model.refreshVersion, onExpired])
  return <section className="wrap" style={{ marginBlock: 32 }}>
    <h2>История сделок</h2>
    {error ? <Empty title="Не удалось загрузить историю" retry={() => retry(n => n + 1)}/>
      : !page ? <Loading/> : <>
        {!page.items.length ? <Empty title="Сделок на этой странице нет"/> : <div className="tscroll"><table>
          <thead><tr><th>Дата</th><th>Инструмент</th><th>Операция</th><th>Количество</th><th>Цена за акцию</th></tr></thead>
          <tbody>{page.items.map(trade => <tr key={trade.tradeId}>
            <td>{new Date(trade.executedAt).toLocaleString('ru-RU')}</td>
            <td>{trade.isin}</td><td>{trade.side === 'buy' ? 'Покупка' : trade.side === 'sell' ? 'Продажа' : trade.side}</td>
            <td>{trade.quantity}</td><td>{money(trade.price)}</td>
          </tr>)}</tbody>
        </table></div>}
        <div className="pager">
          <button className="btn btn-ghost" disabled={!offset} onClick={() => setOffset(n => Math.max(0, n - 20))}>Назад</button>
          <button className="btn btn-ghost" disabled={!page.hasMore} onClick={() => setOffset(n => n + 20)}>Далее</button>
        </div>
      </>}
  </section>
}
