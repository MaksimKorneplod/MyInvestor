import { money, percent } from '../format.js'

export const mask = '•••••• ₽'
export const rubles = value => money(value).replace(',00', '')
export const weight = portion => (portion * 100).toLocaleString('ru-RU', { maximumFractionDigits: 2 }) + '%'
export const amount = (change, hidden) => hidden ? mask : change.amount
const colors = ['#ff4c3b', '#fc387f', '#965df2', '#659dfd', '#30b9cc', '#ff9e44']
export function change(delta, base) {
  return {
    amount: (delta > 0 ? '+' : '') + money(delta).replace(/^-/, '−'),
    ratio: base > 0 ? percent(100 * delta / base)?.text : '',
    direction: delta > 0 ? 'gain' : delta < 0 ? 'loss' : 'flat',
  }
}

export function valuation(portfolio, instruments = []) {
  const { balance_minor, positions, total_value } = portfolio
  const total = total_value == null ? null : Number(total_value)
  const cash = balance_minor / 100
  const invested = total == null ? null : (Math.round(total * 100) - balance_minor) / 100
  const pl = positions.every(p => p.profit_loss != null)
    ? positions.reduce((sum,p) => sum + Math.round(Number(p.profit_loss) * 100), 0) / 100 : null
  const result = positions.length && pl != null && invested != null ? change(pl, invested - pl) : null
  const assets = total > 0 && positions.every(p => p.value != null) ? positions.map(p => ({
    ticker: p.ticker || p.isin, name: instruments.find(i => i.ticker === p.ticker)?.name || p.isin,
    value: Number(p.value), quantity:p.quantity, result:p.profit_loss == null ? null : change(Number(p.profit_loss), Number(p.value) - Number(p.profit_loss)),
  })).sort((a,b) => b.value - a.value) : []
  if (total > 0 && cash > 0 && (assets.length || !positions.length)) assets.push({ticker:'₽', name:'Свободные средства', value:cash})
  const layers = assets.map((item,i) => ({...item, portion:item.value/total, color:colors[i % colors.length]}))
  return { total, cash, invested, result, layers, positions }
}

export function candlesToSeries(candles) {
  const sorted = new Map()
  for (const { begin, close } of candles || []) {
    const time = Date.parse(begin)
    if (Number.isFinite(time) && close != null && String(close).trim() && Number.isFinite(Number(close))) sorted.set(time, Number(close))
  }
  return Array.from(sorted, ([time,value]) => ({time,value})).sort((a,b) => a.time - b.time)
}

export function seriesPeriod(series, key) {
  if (series.length < 2) return null
  const low = Math.min(...series.map(p => p.value))
  const high = Math.max(...series.map(p => p.value))
  const start = series[0].time
  const elapsed = series.at(-1).time - start
  if (elapsed <= 0) return null
  const format = new Intl.DateTimeFormat('ru-RU', { timeZone:'Europe/Moscow', ...(
    key === 'session' ? { hour:'2-digit', minute:'2-digit', second:'2-digit' } :
    key === 'day' ? { hour:'2-digit', minute:'2-digit' } :
    key === 'fiveYears' ? { month:'short', year:'2-digit' } : { day:'numeric', month:'short' }
  ) })
  const points = series.map(({time,value}) => ({
    value, time, label:format.format(time), x:(time-start)/elapsed, y:high === low ? .5 : (high-value)/(high-low),
  }))
  return { key, points, high, low }
}
