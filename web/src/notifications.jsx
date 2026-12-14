import { useEffect, useState } from 'react'
import { Icon } from './icons'

const eventName = 'myinvestor-notification'

export function notify(message, kind = 'error') {
  if (message) window.dispatchEvent(new CustomEvent(eventName, { detail: { message, kind } }))
}

export function ErrorNotice({ message }) {
  useEffect(() => { notify(message) }, [message])
  return null
}

export function Notifications() {
  const [items, setItems] = useState([])
  useEffect(() => {
    const timers = new Set()
    function receive(event) {
      const { message, kind } = event.detail
      const id = crypto.randomUUID()
      setItems(current => current.some(item => item.message === message) ? current : [...current.slice(-3), { id, message, kind }])
      const timer = setTimeout(() => {
        setItems(current => current.filter(item => item.id !== id))
        timers.delete(timer)
      }, 6500)
      timers.add(timer)
    }
    window.addEventListener(eventName, receive)
    return () => {
      window.removeEventListener(eventName, receive)
      timers.forEach(clearTimeout)
    }
  }, [])
  return <div className="toasts" aria-live="polite">{items.map(item => <div key={item.id} className={`toast ${item.kind}`} role={item.kind === 'error' ? 'alert' : 'status'}>
    <Icon name={item.kind === 'error' ? 'alert' : 'info'} /><span>{item.message}</span>
    <button className="icobtn" aria-label="Закрыть уведомление" onClick={() => setItems(current => current.filter(row => row.id !== item.id))}>×</button>
  </div>)}</div>
}
