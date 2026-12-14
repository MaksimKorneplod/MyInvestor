import { positions, securities, snapshot, total, lastPrice } from '../dashboard/fixtures'
import { money, percent } from '../../src/format'

export const market = [
  ...securities.slice(0, 3),
  { ticker: 'GAZP', name: 'Газпром', industry: 'Энергетика', quantity: 0,
    prices: [134.78, 134.21, 134.58, 133.74, 133.96, 133.2, 133.04, 133.65, 133.58, 133.89, 133.18, 132.94] },
  { ticker: 'T', name: 'Т-Технологии', industry: 'Финансы', quantity: 0,
    prices: [3012, 3009, 3028, 3031, 3024, 3036, 3044, 3031, 3037, 3035, 3054, 3060] },
  ...securities.slice(3),
]

export function performance(value, start) {
  const change = value - start
  return {
    amount: (change > 0 ? '+' : '') + money(change).replace(',00', ''),
    ratio: percent(change / start * 100).text,
    direction: change === 0 ? '' : change > 0 ? 'gain' : 'loss',
  }
}

export const priceMove = asset => performance(lastPrice(asset), asset.prices[0])

// Sample account history for the prototype only. The last session uses the
// same positions, prices and cash as the snapshot in the first version.
const session = positions[0].prices.map((_, i) =>
  positions.reduce((sum, asset) => sum + asset.quantity * asset.prices[i], snapshot.cash)
)
const asOf = Date.UTC(2026, 11, 14)
const day = 86400000
const calendar = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', day: 'numeric', month: 'short' })
const intraday = session.map((value, i) => ({
  value,
  label: new Date(asOf + (10 * 60 + i * 40) * 60000).toISOString().slice(11, 16),
}))

// Closing values, in thousands of rubles. Older intervals are sampled more sparsely.
const month = [
  1218.15, 1223, 1221, 1226, 1237, 1234, 1238.5, 1233.2, 1224.8, 1227.4,
  1231, 1228.4, 1239.5, 1242, 1240.8, 1249.5, 1253, 1249, 1244.5, 1246.1,
  1241, 1238, 1240.6, 1251, 1257.2, 1254, 1266.4, 1270.3, 1263, session[0] / 1000,
]
const quarter = [
  1167, 1172, 1189, 1187, 1178, 1196, 1201, 1207, 1181, 1187,
  1190, 1181, 1199, 1205, 1209, 1218, 1209, 1194, 1190, 1212,
]
const year = [
  1000, 1031, 1040, 991, 1018, 1034, 1050, 1065, 1096, 1099, 1079, 1060,
  1089, 1104, 1128, 1146, 1100, 1090, 1114, 1130, 1116, 1120, 1144, 1156,
]

function samples(values, from, until) {
  return values.map((value, i) => {
    const daysAgo = Math.round(from - (from - until) * i / values.length)
    return { value: Math.round(value * 1000), label: calendar.format(asOf - daysAgo * day).replace('.', '') }
  })
}
const lastMonth = [...samples(month, 30, 0), { value: total, label: '14 дек' }]
const lastQuarter = [...samples(quarter, 91, 30), ...lastMonth.filter((_, i) => i % 3 === 0)]

export const periods = [
  { key: '1Д', label: 'за день', points: intraday },
  { key: '1Н', label: 'за неделю', points: lastMonth.slice(-8) },
  { key: '1М', label: 'за месяц', points: lastMonth },
  { key: '3М', label: 'за три месяца', points: lastQuarter },
  { key: '1Г', label: 'за год', points: [...samples(year, 365, 91), ...lastQuarter.filter((_, i) => i % 3 === 0)] },
].map(period => {
  const values = period.points.map(point => point.value)
  const high = Math.max(...values)
  const span = high - Math.min(...values)
  return { ...period, levels: values.map(value => span ? (high - value) / span : .5) }
})

export const news = [
  {
    category: 'Рынок', time: '17:40', photo: 'city',
    title: 'Индекс Мосбиржи вырос к закрытию основной сессии',
    body: 'В учебном примере основной вклад в рост внесли банки и технологические компании. Сбербанк завершил день в плюсе, а акции нефтегазового сектора торговались разнонаправленно.',
  },
  {
    category: 'Компании', time: '15:20', photo: 'quotes',
    title: 'Яндекс и Сбер вошли в число лидеров роста',
    body: 'Цена акций Яндекса к концу торгов достигла 4 260 ₽, а Сбербанка — 307,40 ₽. Посмотрите, какая из этих позиций сильнее повлияла на ваш портфель с учётом количества акций.',
  },
  {
    category: 'Экономика', time: '12:05', photo: 'bank',
    title: 'Как решение ЦБ по ставке может повлиять на акции',
    body: 'Стоимость новых кредитов обычно меняется быстрее, чем платежи по действующим займам с фиксированной ставкой. При сравнении компаний одного сектора стоит учитывать и сроки погашения долга.',
  },
]

