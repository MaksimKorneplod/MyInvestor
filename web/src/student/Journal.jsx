import { useEffect, useState } from 'react'
import { useStudio } from '../studio'
import { news } from '../api'
import { Icon } from '../icons'
import { when } from '../format'
import { ErrorNotice } from '../notifications'
import { Chevron } from '../design/Symbols'
import { Empty, Loading, Heading, Pager } from '../design/UI'

function photoTheme(category = '') {
  if (/бирж|рынок|рынки|котиров|акци|финанс|инвест/iu.test(category)) return 'markets'
  if (/экономик|центробанк|денежн|макро/iu.test(category)) return 'economy'
  if (/бизнес|компан|корпорац/iu.test(category)) return 'business'
  return 'neutral'
}

function Photo({ image, category }) {
  const theme = photoTheme(category)
  return <span className={'photo photo-' + theme} aria-hidden="true">
    {theme === 'neutral' && <Icon name="news"/>}
    {image && <img key={image} alt="" src={image} loading="lazy" referrerPolicy="no-referrer" onError={e => { e.currentTarget.hidden = true }}/>}
  </span>
}
const date = raw => when(raw) === '—' ? raw : when(raw)

export function Headlines() {
  const { model, actions } = useStudio()
  return <section>
    <div className="between journal-head"><h2>Новости рынка</h2>
      <button className="link" onClick={actions.openNewsList}>Все новости <Chevron/></button>
    </div>
    <div className="headlines">
      {model.newsLoading ? <Loading/> : model.news.length ? model.news.map(item =>
        <button key={item.id} onClick={() => actions.openNews(item.id)}>
          <Photo image={item.image} category={item.category}/><span><small>{date(item.m)} · {item.cat}</small><b>{item.t}</b></span><Chevron/>
        </button>) : <Empty icon="news" title={model.newsError ? 'Лента недоступна' : 'Новых публикаций нет'}/>}
    </div>
  </section>
}

export function Article({ item }) {
  return <>
    <Photo image={item.image} category={item.category}/>
    <div className="prose"><small>{date(item.m)} · {item.cat}</small><h2>{item.t}</h2>
      <p>{item.body[0][1]}</p>
      {item.link && <a className="btn btn-ghost" href={item.link} target="_blank" rel="noreferrer">Читать в источнике ↗</a>}
    </div>
  </>
}

export function NewsFeed() {
  const size = 50
  const [offset,setOffset] = useState(0)
  const [data,setData] = useState(null)
  const [error,setError] = useState(false)
  const [refresh,setRefresh] = useState(0)
  const reload = () => setRefresh(n => n+1)
  useEffect(() => {
    let active = true
    setData(null)
    setError(false)
    news(size,offset).then(payload => { if (active) setData(payload) }).catch(() => { if (active) setError(true) })
    return () => { active = false }
  }, [offset,refresh])
  return <>
    <Heading title="Новости рынка" sub="Экономика и бизнес · Интерфакс"><button className="btn btn-ghost" onClick={reload}>Обновить</button></Heading>
    {error ? <><ErrorNotice message="Не удалось загрузить ленту."/><Empty title="Нет данных" retry={reload}/></>
      : !data ? <Loading/> : !data.items?.length ? <Empty icon="news" title="Публикаций пока нет"/> :
      <><div className="journal-list">{data.items.map((item,i) => <article key={item.link || i}>
        <Photo category={item.category} image={item.image}/>
        <div><small>{date(item.pubDate)} {item.category && ' · ' + item.category}</small>
          <h2><a href={item.link} target="_blank" rel="noreferrer">{item.title}</a></h2>
          {item.description && <p>{item.description}</p>}
          <a className="link" href={item.link} target="_blank" rel="noreferrer">Интерфакс ↗</a>
        </div>
      </article>)}</div>
        <Pager offset={offset} size={size} total={data.total} onChange={n => { setOffset(n); window.scrollTo(0,0) }}/></>}
  </>
}
