import { useEffect, useRef } from 'react'
import { Icon } from '../icons'
import { percent } from '../format'
import { Emblem } from './Symbols'

export function Dialog({ title, children, close, className = '' }) {
  const ref = useRef(null)
  useEffect(() => {
    const node = ref.current
    node.showModal()
    return () => node.close()
  }, [])
  return <dialog ref={ref} aria-label={title} className={className}
    onCancel={e => { e.preventDefault(); close() }}
    onClick={e => { if (e.target === ref.current) close() }}>
    <div className="dialog-body">{children}</div>
  </dialog>
}

export function Tabs({ label, options, value, onChange, className = '' }) {
  return <div className={'segments ' + className} role="group" aria-label={label}>
    {options.map(([id, text, icon]) => <button key={id} type="button" aria-pressed={id === value}
      onClick={() => onChange(id)}>{icon && <Icon name={icon}/>}{text}</button>)}
  </div>
}

export function Empty({ title, children, icon = 'layers', retry }) {
  return <div className="empty" role="status"><Icon name={icon}/><strong>{title}</strong>
    {children && <div>{children}</div>}{retry && <button className="btn btn-ghost" onClick={retry}>Повторить</button>}
  </div>
}

export function Loading({ label = 'Загружаем данные' }) {
  return <div role="status" aria-label={label} className="skeleton"><i/><i/><i/></div>
}

export function Heading({ title, sub, children }) {
  return <div className="pagehead">
    <div><h1>{title}</h1>{sub && <p className="sub">{sub}</p>}</div>
    {children && <div className="right">{children}</div>}
  </div>
}

export function Pager({ offset, size, total, onChange }) {
  if (total <= size) return null
  return <div className="pager">
    <span>{offset + 1}–{Math.min(total, offset + size)} из {total}</span>
    <button className="btn btn-ghost" disabled={!offset} onClick={() => onChange(Math.max(offset - size, 0))}>Назад</button>
    <button className="btn btn-ghost" disabled={offset + size >= total} onClick={() => onChange(offset + size)}>Дальше</button>
  </div>
}

export function tone(n) { return n > 0 ? 'gain' : n < 0 ? 'loss' : 'flat' }

export function Change({ value }) {
  const pct = percent(value)
  return <span className={tone(pct?.n)}>{pct?.text ?? '—'}</span>
}

export function Identity({ ticker, name }) {
  return <span className="identity"><Emblem ticker={ticker}/><span><b>{name || ticker}</b><small>{ticker} · MOEX</small></span></span>
}

export function Favorite({ ticker, student, full, disabled }) {
  const selected = student.favorites?.includes(ticker) || false
  return <button type="button" className={'star ' + (full ? 'btn btn-ghost' : 'icobtn')}
    aria-label={'Избранное ' + ticker} aria-pressed={selected}
    disabled={disabled || student.favorites == null || student.savingFavorite} onClick={() => student.toggleFavorite(ticker)}>
    <Icon name="star"/>{full && (selected ? 'В избранном' : 'В избранное')}
  </button>
}
