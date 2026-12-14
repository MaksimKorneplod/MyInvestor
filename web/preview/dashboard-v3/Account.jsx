import { useState } from 'react'
import { Icon } from '../../src/icons'
import { Chevron } from '../dashboard-v2/Symbols'
import { Performance } from './Performance'
import { Allocation, EmptyPortfolio } from './Allocation'
import { amount, compactValue, mask } from './portfolio'

export function Account({ account, open, hidden, toggle, compact, refresh, refreshing }) {
  const [mode, setMode] = useState('performance')
  const [key, setKey] = useState('1М')
  const period = account.periods.find(p => p.key === key) || account.periods[0]
  const failed = account.state === 'error'
  const pending = refreshing || account.state === 'loading'
  const composition = mode === 'allocation'
  const value = sum => hidden ? mask : compactValue(sum, compact)
  const result = period?.result
  return <section className={'account ' + (composition ? 'allocating' : '')} aria-labelledby="account-label">
    <div className="wrap panorama">
      <div className="summary">
        <h1 id="account-label">Учебный портфель
          <button onClick={toggle} className={'eye' + (hidden ? ' concealed' : '')}
            aria-label={hidden ? 'Показать суммы' : 'Скрыть суммы'} aria-pressed={hidden}><Icon name="eye"/></button>
        </h1>
        {pending ? <div role="status" aria-label="Загружаем портфель" className="skeleton"><i/><i/><i/></div>
          : failed ? <div className="balance">—</div>
          : <>
            <div className="balance">{value(account.total).slice(0, -2)}<span>₽</span></div>
            <div className="change" aria-live="polite">
              {result ? <>
                <strong className={result.direction}>{amount(result, hidden)} <span>{result.ratio}</span></strong>
                <span>{period.label}</span>
              </> : account.state === 'missing' ? 'Текущая стоимость' : 'Вся сумма доступна для покупки'}
            </div>
            <button className="breakdown" onClick={() => open({ type: 'portfolio' })} title="Посмотреть позиции">
              <span><small>В акциях</small><b>{value(account.invested)}</b></span>
              <span><small>Свободные средства</small><b>{value(account.cash)}</b></span>
              <Chevron/>
            </button>
          </>}
      </div>
      <div className="horizon">
        {failed && !pending ? <div className="unavailable" role="alert">
          <Icon name="alert"/><h2>Портфель не загрузился</h2>
          <button className="action" onClick={refresh}>Повторить <Icon name="undo"/></button>
        </div> : pending ? <div className="waiting">
          <div className="skeleton"><i/><i/><i/></div>
          {account.state === 'loading' && !refreshing && <button className="action" onClick={refresh}>Завершить загрузку</button>}
        </div> : <>
          <div className="chart-tools">
            <div className="modes" role="group" aria-label="Вид портфеля">
              <button onClick={() => setMode('performance')} aria-pressed={!composition}><Icon name="trend"/>Динамика</button>
              <button onClick={() => setMode('allocation')} aria-pressed={composition}><Icon name="layers"/>Состав</button>
            </div>
            {!composition && period && <div className="timeframes" role="group" aria-label="Период оценки портфеля">
              {account.periods.map(p => <button key={p.key} aria-pressed={p === period}
                onClick={() => setKey(p.key)}>{p.key}</button>)}
            </div>}
          </div>
          {composition ? <Allocation account={account} hidden={hidden}/>
            : period ? <Performance key={period.key} period={period} hidden={hidden}/>
              : <EmptyPortfolio open={open} state={account.state}/>}
        </>}
      </div>
    </div>
  </section>
}
