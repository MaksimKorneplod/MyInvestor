// Fixed educational snapshot. All amounts are in rubles.
export const snapshot = {
  student: 'Анна Волкова',
  date: '14 декабря 2026',
  cash: 248650,
  favorites: ['SBER', 'YDEX', 'LKOH'],
}

export const securities = [
  { ticker: 'SBER', name: 'Сбербанк', industry: 'Финансы', ink: '#a5e0bb', mark: 'С', quantity: 1200, cost: 289.50, prices: [302.60, 303.50, 302.90, 303.95, 303.40, 305.40, 304.80, 305.60, 305.05, 306.60, 306.20, 307.40] },
  { ticker: 'YDEX', name: 'Яндекс', industry: 'Технологии', ink: '#ffc0b4', mark: 'Я', quantity: 80, cost: 3968, prices: [4158, 4176, 4164, 4208, 4196, 4225, 4218, 4244, 4231, 4252, 4241, 4260] },
  { ticker: 'LKOH', name: 'Лукойл', industry: 'Энергетика', ink: '#efacb4', mark: 'Л', quantity: 50, cost: 6234, prices: [6480, 6470, 6486, 6452, 6460, 6428, 6420, 6431, 6415, 6432, 6418, 6426] },
  { ticker: 'MOEX', name: 'Московская биржа', industry: 'Финансы', ink: '#e9c39a', mark: 'М', quantity: 0, prices: [217.30, 218.10, 217.45, 217.85, 218.38, 218.50, 218.30, 219.05, 218.74, 219.10, 219.02, 219.34] },
  { ticker: 'NVTK', name: 'НОВАТЭК', industry: 'Энергетика', ink: '#a2bee5', mark: 'Н', quantity: 0, prices: [1118, 1119, 1116, 1118, 1112, 1115, 1113, 1109, 1111, 1107, 1110, 1109] },
]

export const dispatches = [
  { time: '17:40', category: 'Рынок', title: 'Как вечерняя сессия меняет картину торгов', body: 'В этой учебной сводке сравниваем начало и конец дня. Когда в торгах участвует меньше покупателей и продавцов, одной крупной заявки бывает достаточно для заметного движения цены.' },
  { time: '15:20', category: 'Компании', title: 'Сезон отчётности: на какие цифры смотреть в первую очередь', body: 'Сравните выручку, операционную прибыль и свободный денежный поток за одинаковые периоды. Их динамика помогает понять, откуда у бизнеса берутся деньги и сколько остаётся после расходов.' },
  { time: '12:05', category: 'Экономика', title: 'Ключевая ставка и стоимость денег для бизнеса', body: 'При изменении ставки стоимость нового долга меняется быстрее, чем платежи по действующим кредитам с фиксированной ставкой. Поэтому компании одного сектора могут реагировать по-разному.' },
]

export const lastPrice = asset => asset.prices.at(-1)
export const positions = securities.filter(asset => asset.quantity > 0)
export const invested = positions.reduce((sum, asset) => sum + asset.quantity * lastPrice(asset), 0)
export const total = snapshot.cash + invested
export const profit = invested - positions.reduce((sum, asset) => sum + asset.quantity * asset.cost, 0)
export const layers = [
  ...positions.map(asset => ({ label: asset.name, symbol: asset.ticker, value: asset.quantity * lastPrice(asset) })),
  { label: 'Свободные средства', symbol: 'Рубли', value: snapshot.cash },
]
