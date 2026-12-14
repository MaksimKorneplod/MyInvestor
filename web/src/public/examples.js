// Isolated figures for the public walkthrough. No session, storage or API access.
import { valuation } from '../portfolio/model.js'

const end = Date.UTC(2026, 11, 14, 14, 20)
const day = 86400000
export const stock = {
  symbol:'SBER', name:'Сбербанк', quote:{ last:'307.40', changePercent:'1.59', quoteTime:new Date(end).toISOString() },
}
const prices = [292,294,292,290,295,297,296,297,299,301,298,299,296,297,298,300,301,299,300,303,305,304,302,300,301,302,303,302.6,305,303,304,306,302.59,307.4]
export const candles = prices.map((close,i) => {
  const open = prices[i-1] || 291
  return { open, close, high:Math.max(open,close)+.7, low:Math.min(open,close)-1.2, begin:new Date(end-(prices.length-1-i)*day).toISOString() }
})

const assets = [
  ['SBER','Сбербанк',1000,285,307.40],
  ['YDEX','Яндекс',80,4100,4260],
  ['LKOH','Лукойл',60,6000,6426],
]
export const portfolio = valuation({
  balance_minor:24587000, total_value:'1279630',
  positions:assets.map(([ticker,name,quantity,buy,price]) => ({
    ticker,quantity,value:quantity*price,profit_loss:(price-buy)*quantity,
  })),
}, assets.map(([ticker,name]) => ({ticker,name})))

const durations = { day:.33, week:7, month:30, halfYear:182, year:365, fiveYears:1826 }
export function exampleHistory(period) {
  const n = period === 'week' ? 28 : period === 'month' ? 30 : 64
  const days = durations[period]
  const scale = Math.pow(days/30,.42)*62000
  const wave = x => Math.sin(17*x)*.09 + Math.cos(35*x)*.068 + Math.sin(93*x)*.05 + Math.sin(146*x)*.04
  return Array.from({length:n+1},(_,i) => {
    const x = i/n
    return { time:end-days*day*(1-x), value:Math.round(portfolio.total+scale*(x-1+wave(x)-wave(1))) }
  })
}

export const pupils = ['Анна Волкова','Илья Миронов','Лиза Соколова','Иван Белов'].map((login, i) => ({
  studentId:i+1, login, email:'student'+(i+1)+'@example.org', suspended:i===2, expirationDate:'2027-05-31',
  balanceMinorUnits:i===0 ? 24587000 : 10000000, positionsCount:i===0 ? 3 : 0, tradesCount:i===0 ? 8 : 0,
  lastTradeAt:i===0 ? new Date(end).toISOString() : null,
}))
