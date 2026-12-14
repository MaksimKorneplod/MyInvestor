import { useEffect, useRef, useState } from 'react'
import { Icon } from '../icons'
import { amount, mask, rubles, weight } from './model'

const rim = 'M20 88 Q18 93 29 97 L141 145 Q152 150 166 145 L361 83 Q371 80 371 74'
const face = rim + ' Q371 69 360 65 L250 18 Q238 13 225 17 L31 80 Q20 84 20 88Z'
const traces = Array.from({ length: 60 }, (_, i) => {
  const y = 55 + i * 1.7
  return 'M0 ' + y + ' C110 ' + (y + 6 - i) + ' 235 ' + (y - 158 + 2*i) + ' 420 ' + (y - 100)
})

function Plate({ item, depth, selected, lifted, choose }) {
  const id = item.ticker
  const thickness = item.portion * 84
  const base = 'M371 ' + (74 + thickness) + ' q0 6 -10 9 l-195 62 q-14 5 -25 0 L29 ' + (97 + thickness) + ' q-11 -4 -9 -9'
  return <g transform={'translate(0 ' + depth + ')'} style={{ color: item.color }}>
    <defs>
      <linearGradient id={'glass-' + id} x2=".28" y2="1">
        <stop stopColor="currentColor"/><stop offset=".45" stopColor="#140e22"/>
        <stop offset=".83" stopColor="currentColor"/><stop offset="1" stopColor="#171121"/>
      </linearGradient>
      <linearGradient id={'edge-' + id}>
        <stop stopColor="currentColor"/><stop offset=".045" stopColor="#fff" stopOpacity=".75"/>
        <stop offset=".08" stopColor="currentColor"/><stop offset=".32" stopColor="#100e1a"/>
        <stop offset=".38" stopColor="currentColor"/><stop offset=".39" stopColor="white"/>
        <stop offset=".415" stopColor="currentColor"/><stop offset=".8" stopColor="#120e18" stopOpacity=".45"/>
        <stop offset=".97" stopColor="currentColor"/><stop offset="1" stopColor="#fff" stopOpacity=".72"/>
      </linearGradient>
      <clipPath id={'clip-' + id}><path d={face}/></clipPath>
    </defs>
    <g className={'plate' + (selected ? ' chosen' : '') + (lifted ? ' lifted' : '')} onClick={choose}>
      <path d={rim + base.replace('M', 'L') + 'Z'} fill="currentColor" fillOpacity=".53"/>
      <path d={rim + base.replace('M', 'L') + 'Z'} fill={'url(#edge-' + id + ')'} stroke="currentColor" strokeWidth="1.25"/>
      <path d={face} fill={'url(#glass-' + id + ')'} stroke="currentColor" strokeWidth="1.7"/>
      <g clipPath={'url(#clip-' + id + ')'} fill="none" stroke="currentColor" strokeWidth=".8" opacity=".8">
        {traces.map(d => <path key={d} d={d}/>)}
        <path d="M37 110 329 16 374 38 86 136Z" fill="#fff" stroke="none" opacity=".13"/>
      </g>
      {[.19, .5, .82].map(offset => <path key={offset} d={rim} transform={'translate(0 ' + thickness*offset + ')'}
        fill="none" stroke="currentColor" opacity=".72" strokeWidth=".75"/>)}
      <path d={rim} stroke="#fff" strokeWidth="1.35" opacity=".87" fill="none"/>
      <path d={base} stroke="#fff" strokeWidth=".75" opacity=".6" fill="none"/>
    </g>
  </g>
}

export function Allocation({ account, hidden }) {
  const { layers } = account
  const [selected, select] = useState(null)
  const asset = layers.find(item => item.ticker === selected) || layers[0]
  const index = layers.indexOf(asset)
  const list = useRef(null)
  useEffect(() => {
    const node = list.current
    const button = node.children[index]
    const distance = button.getBoundingClientRect().top - node.getBoundingClientRect().top
    if (distance < 0) node.scrollTop += distance
    else if (distance + button.offsetHeight > node.clientHeight) node.scrollTop += distance + button.offsetHeight - node.clientHeight
  }, [index])
  // Keep the selected instrument visible and combine the remainder in a single layer.
  const visible = layers.length <= 6 ? layers : [...layers.slice(0, 4), layers[Math.max(index, 4)]]
  const others = layers.filter(item => !visible.includes(item))
  const platesData = others.length ? [...visible, {ticker:'other', color:'#81768f',
    portion:others.reduce((sum,item) => sum + item.portion, 0)}] : visible
  const offset = (4 - platesData.length) * 7
  let depth = offset
  const plates = platesData.map((item, index) => {
    const top = depth
    depth += item.portion * 84 + 13
    return <Plate key={item.ticker} item={item} depth={top} selected={item === asset}
      lifted={index < visible.indexOf(asset)} choose={() => select(item.ticker === 'other' ? others[0].ticker : item.ticker)}/>
  })
  return <div className="composition reveal">
    <svg className="plates" viewBox="0 -6 392 290" aria-hidden="true">
      {plates.reverse()}
    </svg>
    <div className="legend">
      <div className="weights" aria-hidden="true">
        {layers.map(item => <i key={item.ticker} style={{ flex: item.portion, background: item.color }}/>)}
      </div>
      <div ref={list} className="holdings">{layers.map(item => <button key={item.ticker} className="holding"
        aria-pressed={item === asset} onClick={() => select(item.ticker)}>
        <i style={{ backgroundColor: item.color }}/>
        <b>{item.ticker}</b><span>{weight(item.portion)}</span>
        <strong>{hidden ? mask : rubles(item.value)}</strong>
      </button>)}</div>
      <div className="position" aria-live="polite">
        <strong>{asset.name}</strong>
        {asset.quantity != null ? <>
          <span>{hidden ? '•••' : asset.quantity} шт.</span>
          {asset.result && <div className={asset.result.direction}>{amount(asset.result, hidden)} · {asset.result.ratio}
            <small> к цене покупки</small>
          </div>}
        </> : <div>Доступны для покупки акций</div>}
      </div>
      {others.length > 0 && <small>Серый слой объединяет остальные позиции</small>}
    </div>
  </div>
}

export function EmptyPortfolio({ state, open }) {
  const missing = state === 'missing'
  return <div className="new-portfolio reveal">
    <svg viewBox="0 0 310 200" fill="none" aria-hidden="true">
      <defs><linearGradient id="dawn" x2="1" y2=".6">
        <stop stopColor="#7846ff"/><stop offset=".38" stopColor="#ef1f6b"/>
        <stop offset=".69" stopColor="#ff422f"/><stop offset="1" stopColor="#ffb057"/>
      </linearGradient></defs>
      <g stroke="url(#dawn)">{Array.from({ length: 44 }, (_, i) =>
        <ellipse key={i} cx={155} cy={100} rx={54 + i*1.35} ry={23 + i*.79}
          transform={'rotate(' + (-54 + i*.87) + ' 155 100)'} opacity={.95 - i*.015}/>
      )}</g>
      <path d="M127 121 142 88l11 15 24-29h12l-37 47-8-12-6 12zM161 121l27-33-13 33z" fill="#fff"/>
    </svg>
    <div>
      <h2>{missing ? 'Оценка пока недоступна' : 'Первая инвестиция'}</h2>
      <p>{missing ? 'Для расчёта долей нужны котировки всех позиций.' : 'Сравните цены акций и выберите первую компанию для портфеля.'}</p>
      <button className="btn btn-brand" onClick={open}>
        {missing ? 'Обновить данные' : 'Выбрать акцию'} <Icon name="arrR"/>
      </button>
    </div>
  </div>
}
