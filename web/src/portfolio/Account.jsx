import { useEffect, useMemo, useState } from 'react'
import { Icon } from '../icons'
import { Chevron } from '../design/Symbols'
import { Tabs, Empty, Loading } from '../design/UI'
import { history } from '../api'
import { PERIODS } from '../format'
import { fmtK } from '../mock'
import { useStudio } from '../studio'
import { ErrorNotice } from '../notifications'
import { Allocation, EmptyPortfolio } from './Allocation'
import { Performance } from './Performance'
import { amount, mask, rubles, seriesPeriod, valuation, candlesToSeries } from './model'
import './portfolio.css'

export function Summary({ data, compact, hidden, toggle, details, title = 'Учебный портфель' }) {
  const format = n => hidden ? mask : compact && n >= 100000 ? fmtK(n) : rubles(n)
  const { total, cash, invested, result } = data
  const label = format(total)
  const Breakdown = details ? 'button' : 'div'
  return <div className="summary">
    <h1>{title}{toggle && <button className={'eye icobtn' + (hidden ? ' concealed' : '')} onClick={toggle}
      aria-label={hidden ? 'Показать суммы' : 'Скрыть суммы'} aria-pressed={hidden}><Icon name="eye"/></button>}</h1>
    <div className={'balance' + (label.length > 12 ? ' long' : '')}>{label.replace(/ ₽$/, '')}{label.endsWith('₽') && <span>₽</span>}</div>
    <div className="change">{result ? <>
      <strong className={result.direction}>{amount(result,hidden)} {result.ratio && <span>{result.ratio}</span>}</strong>
      <small>по открытым позициям</small>
    </> : total == null ? 'Свободные средства учтены отдельно' : 'Виртуальные средства'}</div>
    <Breakdown onClick={details} className="breakdown">
      <span><small>В акциях</small><b>{format(invested)}</b></span>
      <span><small>Свободные средства</small><b>{format(cash)}</b></span>
      {details && <Chevron/>}
    </Breakdown>
  </div>
}

export function Panorama({ data, mode, setMode, hidden, source, sources, onSource, period, onPeriod, series, retry, error }) {
  const chart = useMemo(() => seriesPeriod(series || [], period), [series,period])
  return <div className="horizon">
    <div className="chart-tools">
      <Tabs label="Вид портфеля" options={[[0,'Динамика','trend'],[1,'Состав','layers']]} value={mode} onChange={setMode}/>
      {!mode && sources && <select aria-label="Что показывает график" value={source} onChange={e => onSource(e.target.value)}>
        {sources.map(([id,text]) => <option key={id} value={id}>{text}</option>)}
      </select>}
      {!mode && period !== 'session' && <Tabs className="periods" label="Период" value={period} options={PERIODS} onChange={onPeriod}/>}
    </div>
    {mode ? <Allocation account={data} hidden={hidden}/> : chart ? <Performance key={source+period} period={chart} hidden={hidden}/>
      : !series && !error ? <Loading/> : <Empty title={period === 'session' ? 'Пока одна оценка' : 'Нет данных за период'}
        retry={retry}>{period === 'session' ? 'График появится после следующего обновления портфеля.' : 'Попробуйте другой период.'}</Empty>}
  </div>
}

function AccountChart({ data, student, hidden, detailed, refreshVersion }) {
  const [mode, setMode] = useState(detailed ? 1 : 0)
  const [selected, setSelected] = useState('')
  const [period, setPeriod] = useState('month')
  const [response, setResponse] = useState(null)
  const [attempt, retry] = useState(0)
  const tickers = data.positions.map(p => p.ticker).filter(Boolean)
  const source = selected === 'session' || tickers.includes(selected) ? selected : tickers[0] || 'session'
  const session = source === 'session'
  const sources = [...tickers.map(t => [t,'Цена · ' + t]), ['session','Счёт за сеанс']]
  useEffect(() => {
    if (mode || session) return
    let active = true
    setResponse(null)
    history(source, period).then(payload => {
      if (active) setResponse({ source, period, series:candlesToSeries(payload?.candles) })
    }).catch(() => { if (active) setResponse({ source, period, error:true }) })
    return () => { active = false }
  }, [source,period,mode,session,attempt,refreshVersion])
  const loaded = response?.source === source && response.period === period
  return <Panorama {...{data,mode,setMode,hidden,source,sources}} onSource={setSelected}
    period={session ? 'session' : period} onPeriod={setPeriod} series={session ? student.observations : loaded ? response.series : null}
    error={!session && loaded && response.error} retry={session ? student.refresh : () => retry(n => n+1)}/>
}

export function Account({ detailed = false }) {
  const { student, actions, model } = useStudio()
  const [hidden, hide] = useState(false)
  const { portfolio, home, errors } = student
  const data = portfolio && valuation(portfolio,home?.instruments)
  return <section className="account">
    {errors.portfolio && portfolio && <div role="status" className="stale wrap">Последняя доступная оценка</div>}
    {errors.portfolio && <ErrorNotice message="Не удалось обновить портфель."/>}
    {portfolio && data.total == null && <ErrorNotice message="Часть котировок недоступна."/>}
    <div className="wrap panorama">
      {!data ? errors.portfolio ? <Empty title="Портфель не загрузился" retry={actions.tick}/> : <><Loading/><Loading/></> : <>
        <Summary data={data} compact={!detailed && model.account.settings.compact} hidden={hidden}
          toggle={!detailed ? () => hide(!hidden) : null} title={detailed ? 'Стоимость портфеля' : undefined}
          details={!detailed ? () => actions.nav('portfolio') : null}/>
        {data.positions.length && data.layers.length ?
          <AccountChart {...{data,student,hidden,detailed}} refreshVersion={model.refreshVersion}/> :
          <EmptyPortfolio state={data.positions.length ? 'missing' : 'new'} open={data.positions.length ? actions.tick : actions.openMarket}/>}
      </>}
    </div>
  </section>
}
