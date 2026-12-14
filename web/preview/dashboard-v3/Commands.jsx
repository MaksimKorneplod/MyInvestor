import { useEffect, useRef, useState } from 'react'
import { Icon } from '../../src/icons'
import { LESSONS } from '../../src/mock'
import { money } from '../../src/format'
import { Emblem } from '../dashboard-v2/Symbols'
import { market } from '../dashboard-v2/demo'
import { lastPrice } from '../dashboard/fixtures'
import { articles, canRead } from './Journal'

const actions = [
  ['case', 'Открыть портфель', 'portfolio'],
  ['trend', 'Перейти на рынок', 'catalog'],
  ['book', 'Продолжить обучение', 'lesson'],
  ['news', 'Читать новости рынка', 'news'],
  ['trophy', 'Рейтинг учеников', 'ranking'],
  ['gear', 'Настройки', 'settings'],
]

export function Commands({ open, close, lessons, favorites, next }) {
  const [query, setQuery] = useState('')
  const [index, highlight] = useState(0)
  const list = useRef(null)
  const search = query.trim().toLocaleLowerCase('ru')
  const match = text => text.toLocaleLowerCase('ru').includes(search)
  const choices = actions.map(([icon, label, type]) => ({
    icon, label, view: { type, lesson: type === 'lesson' ? next : null, article: type === 'news' ? articles[0] : null },
  })).filter(item => match(item.label))
  const stocks = market
    .filter(asset => search ? match(asset.ticker + ' ' + asset.name) : favorites.includes(asset.ticker))
    .map(asset => ({
      label: asset.name, extra: asset.ticker, right: money(lastPrice(asset)), view: { type: 'asset', asset },
    }))
  const entries = [
    ['Команды', choices],
    [search ? 'Акции' : 'Избранное', stocks],
    ['Уроки', search ? LESSONS.filter(l => canRead(lessons, l) && match(l.t)).map(lesson => ({
      icon: 'book', label: lesson.t, right: lesson.min + ' мин', view: { type: 'lesson', lesson },
    })) : []],
    ['Новости', search ? articles.filter(a => match(a.title + ' ' + a.category)).map(article => ({
      icon: 'news', label: article.title, right: article.time, view: { type: 'news', article },
    })) : []],
  ].flatMap(([group, items]) => items.map((item, i) => ({ ...item, heading: i === 0 ? group : null })))

  useEffect(() => {
    list.current.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  }, [index, query])

  function navigate(e) {
    if (e.nativeEvent.isComposing || !entries.length) return
    if (e.key === 'Enter') {
      e.preventDefault()
      open(entries[index].view)
    }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      const delta = e.key === 'ArrowUp' ? -1 : 1
      highlight((index + delta + entries.length) % entries.length)
    }
  }

  return <div className="commands">
    <div className="command-box">
      <Icon name="search"/>
      <input role="combobox" aria-controls="choices" aria-expanded="true" aria-autocomplete="list"
        aria-activedescendant={entries.length ? 'choice-' + index : undefined}
        aria-label="Поиск по кабинету" placeholder="Найти акцию, урок или команду" value={query} autoComplete="off"
        onChange={event => { setQuery(event.target.value); highlight(0); list.current.scrollTop = 0 }}
        onKeyDown={navigate}/>
      <button onClick={close} aria-label="Закрыть поиск"><kbd>Esc</kbd></button>
    </div>
    <div className="options" ref={list} id="choices" role="listbox" aria-label="Результаты поиска">
      {entries.map(({ heading, icon, label, extra, right, view }, i) => <div key={view.type + label} role="presentation">
        {heading && <div className="group-label">{heading}</div>}
        <div id={'choice-' + i} role="option" aria-selected={index === i}
          onMouseMove={() => highlight(i)} onMouseDown={e => e.preventDefault()} onClick={() => open(view)}>
          {view.asset ? <Emblem ticker={view.asset.ticker}/> : <Icon name={icon}/>}
          <span>{label}{extra && <small>{extra}</small>}</span>
          {right && <b>{right}</b>}
          {index === i && <span className="enter-key" aria-hidden="true">↵</span>}
        </div>
      </div>)}
    </div>
    {!entries.length && <div className="empty-query" role="status">
      <Icon name="search"/><b>Ничего не найдено</b><span>Попробуйте тикер или название раздела.</span>
    </div>}
    <div className="command-help"><kbd>↑</kbd><kbd>↓</kbd> Выбрать <kbd>↵</kbd> Открыть</div>
  </div>
}
