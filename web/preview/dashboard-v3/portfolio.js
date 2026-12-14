import { lastPrice, positions, snapshot } from '../dashboard/fixtures'
import { periods, performance } from '../dashboard-v2/demo'
import { money } from '../../src/format'
import { fmtK } from '../../src/mock'

export const scenarios = {
  growth: 'Рост · три акции',
  loss: 'Снижение',
  flat: 'Без изменений',
  new: 'Новый счёт · 1 000 ₽',
  cash: 'Только рубли',
  single: 'Одна акция',
  missing: 'Нет истории',
  loading: 'Загрузка',
  error: 'Ошибка загрузки',
}

export const mask = '•••••• ₽'
export const rubles = value => money(value).replace(',00', '')
export const compactValue = (value, compact) => compact && value >= 100000 ? fmtK(value) : rubles(value)
export const weight = portion => (portion * 100).toLocaleString('ru-RU', { maximumFractionDigits: 2 }) + '%'
export const amount = (change, hidden) => hidden ? mask : change.amount.replace(/^-/, '−')

const colors = ['#ff4c3b', '#fc387f', '#965df2', '#659dfd']
const monthNames = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек']
const day = 86400000
const asOf = Date.UTC(2026, 11, 14)

// The V2 snapshot ends on 14 December. Use elapsed calendar time to place
// non-uniform observations. In the annual series both endpoints are in December.
function timestamp(label, index, key) {
  if (key === '1Д') {
    const [hour, minute] = label.split(':').map(Number)
    return asOf + (hour * 60 + minute) * 60000
  }
  const [date, month] = label.split(' ')
  const monthIndex = monthNames.findIndex(name => month.startsWith(name.slice(0, 3)))
  const previous = key === '1Г' && (index === 0 || (monthIndex === 11 && Number(date) > 14))
  return Date.UTC(previous ? 2025 : 2026, monthIndex, Number(date))
}

function history(period, state, account) {
  // These scenarios have no deposits or withdrawals within a displayed interval.
  const values = period.points.map(({ value, label }, i) => {
    const time = timestamp(label, i, period.key)
    if (state === 'flat') value = account.total
    if (state === 'single') value = account.holdings[0].prices[i] * account.holdings[0].quantity
    if (state === 'loss' && period.key !== '1Д') {
      // Preserve the actual last session and its opening value in all periods.
      const distance = Math.max(0, (asOf - time) / day - 1)
      value += Math.round(155000 * (1 - Math.exp(-distance / 24)))
    }
    return { value, time, label }
  })
  const low = Math.min(...values.map(p => p.value))
  const high = Math.max(...values.map(p => p.value))
  const first = values[0]
  const end = values.at(-1)
  const points = values.map(p => ({
    ...p,
    x: (p.time - first.time) / (end.time - first.time),
    y: high === low ? .5 : (high - p.value) / (high - low),
  }))
  return { key: period.key, label: period.label, points, high, low, result: performance(end.value, first.value) }
}

export function demoPortfolio(state) {
  if (state === 'loading' || state === 'error') return { state, periods: [], holdings: [], layers: [] }
  let cash = snapshot.cash
  let holdings = positions
  if (['cash', 'new', 'flat'].includes(state)) {
    holdings = []
    if (state === 'new') cash = 1000
  }
  if (state === 'single') {
    cash = 0
    holdings = [positions[0]]
  }
  if (state === 'loss') holdings = positions.map(asset => ({ ...asset, cost: asset.cost * 1.14 }))
  const stocks = holdings.map((asset, index) => {
    const value = Math.round(lastPrice(asset) * asset.quantity * 100) / 100
    const basis = Math.round(asset.cost * asset.quantity * 100) / 100
    return { ...asset, value, basis, color: colors[index], result: performance(value, basis) }
  })
  const invested = stocks.reduce((sum, asset) => sum + asset.value, 0)
  const balance = invested + cash
  const layers = [...stocks]
  if (cash > 0) layers.push({ name: 'Свободные средства', ticker: 'RUB', value: cash, color: colors[3] })
  const account = {
    state, holdings, invested, cash, total: balance,
    layers: layers.map(item => ({ ...item, portion: item.value / balance })),
    result: invested ? performance(invested, stocks.reduce((sum, asset) => sum + asset.basis, 0)) : null,
  }
  let available = periods
  if (state === 'single') available = periods.slice(0, 1)
  if (['missing', 'new', 'cash'].includes(state)) available = []
  account.periods = available.map(period => history(period, state, account))
  return account
}
