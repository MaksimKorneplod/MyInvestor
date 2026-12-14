import test from 'node:test'
import assert from 'node:assert/strict'
import { candlesToSeries, seriesPeriod, valuation } from './model.js'
import { PERIODS } from '../format.js'
import { candles, exampleHistory, portfolio, stock } from '../public/examples.js'

function account(profit, extra = {}) {
  const position = { ticker:'SBER', quantity:1, value:'150.25', profit_loss:profit }
  return valuation({ balance_minor:499, positions:[position], total_value:'155.24', ...extra })
}

test('cash uses minor units, market values use rubles and returns exclude cash', () => {
  const data = account('50.25')
  assert.equal(data.cash, 4.99)
  assert.equal(data.invested, 150.25)
  assert.equal(data.result.direction, 'gain')
  assert.equal(data.result.ratio, '+50,25%')
  assert.equal(data.layers[0].portion, 150.25 / 155.24)
  assert.equal(data.layers[1].value, 4.99)
  assert.equal(data.layers[0].result.ratio, data.result.ratio)
})

test('loss and unchanged values have distinct semantics', () => {
  assert.equal(account('-2.50').result.direction, 'loss')
  assert.equal(account('0.00').result.direction, 'flat')
  assert.equal(account('0.00').result.ratio, '0,00%')
})

test('missing quotes keep cash visible without inventing allocation or performance', () => {
  const data = account(null, {total_value:null})
  assert.equal(data.total, null)
  assert.equal(data.invested, null)
  assert.equal(data.result, null)
  assert.deepEqual(data.layers, [])
  assert.equal(data.cash, 4.99)
})

test('empty, cash-only and single-asset portfolios', () => {
  const empty = valuation({positions:[], balance_minor:0, total_value:'0.00'})
  assert.equal(empty.total, 0)
  assert.equal(empty.result, null)
  assert.deepEqual(empty.layers, [])
  const cash = valuation({positions:[], balance_minor:500, total_value:'5.00'})
  assert.equal(cash.layers[0].portion, 1)
  assert.equal(cash.invested, 0)
  assert.equal(cash.result, null)
  const single = account('0', {balance_minor:0, total_value:'150.25'})
  assert.equal(single.layers.length, 1)
  assert.equal(single.layers[0].portion, 1)
})

test('chart preserves observed times, ignores missing prices and collapses duplicates', () => {
  const points = candlesToSeries([
    {begin:'2026-01-03',close:'102'}, {begin:'2026-01-01',close:'100'}, {begin:'2026-01-01',close:'101'},
    {begin:'2026-01-02',close:null}, {begin:'2026-01-02',close:''}, {begin:'invalid',close:1},
    {begin:'2026-01-09',close:'99'},
  ])
  const period = seriesPeriod(points,'month')
  assert.deepEqual(period.points.map(p => p.x),[0,.25,1])
  assert.deepEqual(period.points.map(p => p.value),[101,102,99])
  assert.equal(period.high,102)
  assert.equal(period.low,99)
})

test('insufficient history stays empty, a real flat series stays level', () => {
  const point = {time:1000,value:100}
  assert.equal(seriesPeriod([point],'session'),null)
  assert.equal(seriesPeriod([point,point],'session'),null)
  const flat = seriesPeriod([point,{...point,time:3000}],'session')
  assert.deepEqual(flat.points.map(p => p.y),[.5,.5])
})

test('all public examples reconcile with their closing valuation', () => {
  const invested = portfolio.positions.reduce((sum,p) => sum + p.value,0)
  assert.equal(invested + portfolio.cash, portfolio.total)
  for (const [period] of PERIODS) {
    const data = seriesPeriod(exampleHistory(period),period)
    assert.equal(data.points.at(-1).value,portfolio.total)
    assert.equal(data.points.at(-1).x,1)
  }
})

test('example quote, daily change and last two closes agree', () => {
  const close = candles.at(-1).close
  assert.equal(Number(stock.quote.last),close)
  assert.equal(stock.quote.changePercent,((close / candles.at(-2).close - 1)*100).toFixed(2))
})
