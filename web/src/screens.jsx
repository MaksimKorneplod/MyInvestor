import TradeHistory from './student/TradeHistory'
import { Icon } from './icons'
import { levelOf } from './mock'
import { money } from './format'
import { lessonAvailable, useStudio } from './studio'
import { Account } from './portfolio/Account'
import { MarketStrip } from './student/Market'
import { Article, Headlines } from './student/Journal'
import SchoolCourses from './student/SchoolCourses'
import { Learning, Lesson } from './student/Learning'
import { Dialog, Empty, Heading, Identity, tone } from './design/UI'

export { NewsFeed } from './student/Journal'

export function Home() {
  return <>
    <Account/>
    <div className="wrap">
      <MarketStrip/>
      <div className="journal"><Learning/><Headlines/></div>
    </div>
  </>
}

export function Portfolio({ session, onExpired }) {
  const { actions, student } = useStudio()
  const { portfolio, home } = student
  const positions = portfolio?.positions || []
  return <>
    <Account detailed/>
    <section className="wrap">
      <div className="between journal-head">
        <h2>Открытые позиции · {positions.length}</h2>
        <button className="btn btn-ghost" onClick={actions.openMarket}>К рынку <Icon name="arrR"/></button>
      </div>
      {portfolio && (positions.length ? <>
        <div className="tscroll"><table className="numeric">
          <thead><tr><th>Актив</th><th>Количество</th><th>Средняя цена</th><th>Текущая цена</th><th>Стоимость</th><th>Прибыль / убыток</th></tr></thead>
          <tbody>{positions.map(p => <tr key={p.isin}>
            <td>{p.ticker ? <button onClick={() => actions.openTicker(p.ticker,'',p.isin)}>
              <Identity ticker={p.ticker} name={home?.instruments?.find(i => i.ticker === p.ticker)?.name}/>
            </button> : p.isin}</td>
            <td>{p.quantity}</td><td>{money(p.average_price)}</td><td>{money(p.current_price)}</td><td>{money(p.value)}</td>
            <td className={tone(p.profit_loss)}>{p.profit_loss > 0 && '+'}{money(p.profit_loss)}</td>
          </tr>)}</tbody>
        </table></div>
        <p className="table-note">Результат по открытым позициям рассчитан относительно цены покупки. График показывает общую стоимость портфеля, включая свободные средства, за выбранный период.</p>
      </> : <Empty icon="case" title="Открытых позиций пока нет">Здесь появятся купленные акции.</Empty>)}
    </section>
    <TradeHistory token={session.accessToken} onExpired={onExpired}/>
  </>
}

export function Learn(props) {
  return <><SchoolCourses {...props}/><Learning full/></>
}

export function Settings({ session }) {
  const { model, actions } = useStudio()
  const settings = model.account.settings
  const row = (icon, title, text, control) => <div className="setrow"><span className="si"><Icon name={icon} /></span><div className="st"><b>{title}</b><p>{text}</p></div><div className="sc">{control}</div></div>
  const sw = (key, on) => <button className="switch" role="switch" aria-checked={on} aria-label={{motion:'Анимации',compact:'Компактные суммы',autoTick:'Автообновление котировок'}[key]} onClick={() => actions.setting(key)} />
  return (
    <>
      <Heading title="Настройки" sub={session.email + ' · Уровень ' + levelOf(model.account.xp) + ' · ' + model.account.xp + ' XP'}/>
      <p className="dim">Изменения применяются сразу и сохраняются в этом браузере.</p>
      <div className="setgrid enter" style={{ '--d': '.06s' }}>
        <div className="card"><div className="sechead" style={{ marginBottom: 6 }}><h2 style={{ fontSize: 16 }}>Интерфейс</h2></div>
          {row('palette', 'Цвета котировок', 'Зелёный и красный или контрастная пара синего и оранжевого.',
            <select className="sel" aria-label="Палитра" value={settings.palette} onChange={e => actions.palette(e.target.value)}><option value="classic">Классическая</option><option value="deutan">Синий / оранжевый</option></select>)}
          {row('coins', 'Компактные суммы', 'Показывать 128,4 тыс. ₽ вместо полных значений на карточках счёта.', sw('compact', settings.compact))}
          {row('eye', 'Анимации и фон', 'Плавные переходы между экранами и анимация графиков.', sw('motion', settings.motion === 'on'))}
        </div>
        <div className="card"><div className="sechead" style={{ marginBottom: 6 }}><h2 style={{ fontSize: 16 }}>Данные симулятора</h2></div>
          {row('trend', 'Автообновление котировок', 'Обновлять котировки и портфель каждые 45 секунд, пока вкладка активна.', sw('autoTick', settings.autoTick))}
          {row('download', 'Экспорт состояния', 'Снимок портфеля, избранное и прогресс обучения.', <button className="btn btn-ghost btn-sm" onClick={() => actions.exportJSON()}><Icon name="download" /> JSON</button>)}
        </div>
      </div>
    </>
  )
}

export function Drawers() {
  const { model, actions, lessons } = useStudio()
  const { drawer, account } = model
  if (!drawer) return null
  const lesson = drawer.type === 'lesson' && lessons.find(l => l.id === drawer.id && lessonAvailable(account.lessons,l.id))
  const article = drawer.type === 'news' && account.news.find(n => n.id === drawer.id)
  if (!lesson && !article) return null
  return <Dialog key={drawer.type+drawer.id} title={lesson ? lesson.t : article.t} close={actions.closeDrawer} className="reader">
    <button className="icobtn dismiss" aria-label="Закрыть" onClick={actions.closeDrawer}><Icon name="x"/></button>
    {lesson ? <Lesson lesson={lesson}/> : <>
      <Article item={article}/>
      <button className="reader-actions link" onClick={actions.openNewsList}><Icon name="arrL"/> Все новости</button>
    </>}
  </Dialog>
}
