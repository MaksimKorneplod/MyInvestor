import { useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from '../icons'
import { Brand } from '../design/Symbols'
import { Tabs } from '../design/UI'
import { Roster, StudentOverview } from '../design/SchoolOverview'
import { LESSONS } from '../mock'
import { Cover, LessonText } from '../student/Learning'
import { InstrumentIdentity, CandleBoard, TradeEstimate } from '../board'
import { Summary, Panorama } from '../portfolio/Account'
import { candles, exampleHistory, portfolio, pupils, stock } from './examples'
import './story.css'

// Scroll progress drives CSS transforms. React only updates at a chapter boundary.
function useScene(steps = 1) {
  const ref = useRef(null)
  const [stage, setStage] = useState(0)
  useEffect(() => {
    const node = ref.current
    const media = matchMedia('(prefers-reduced-motion: reduce), (max-width: 960px), (max-height: 700px)')
    let frame, last = -1
    function paint() {
      frame = null
      const {top,height} = node.getBoundingClientRect()
      const progress = media.matches ? 1 : Math.min(1,Math.max(0,
        steps > 1 ? -top / Math.max(1,height-innerHeight) : (innerHeight-top)/(height*.65+innerHeight*.45)))
      node.style.setProperty('--p',progress)
      const next = media.matches ? 0 : Math.min(steps-1,Math.floor(progress*steps))
      if (next !== last) { last = next; setStage(next) }
    }
    function queue() { if (!frame) frame = requestAnimationFrame(paint) }
    function detach() {
      window.removeEventListener('scroll',queue)
      window.removeEventListener('resize',queue)
      cancelAnimationFrame(frame)
      frame = null
    }
    if (!window.IntersectionObserver) { node.style.setProperty('--p',1); return }
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) { detach(); return }
      window.addEventListener('scroll',queue,{passive:true})
      window.addEventListener('resize',queue)
      queue()
    }, { rootMargin:'200px' })
    observer.observe(node)
    return () => { observer.disconnect(); detach() }
  },[steps])
  return [ref,stage,setStage]
}

function Philosophy() {
  const [ref] = useScene()
  return <section id="about" tabIndex={-1} ref={ref} className="philosophy wrap">
    <h2>Инвестиции нельзя освоить только в теории.<br/><em>Нужна практика.</em></h2>
    <p>Разберите идею на уроке, проверьте её на виртуальном счёте и посмотрите, как изменился портфель.</p>
  </section>
}

const tradeSteps = [
  ['Выберите акцию','Изучите цену, свечи и изменение за день. Котировки MOEX могут приходить с задержкой.'],
  ['Проверьте сумму','В этом примере покупаем десять акций на виртуальные рубли. В симуляторе цена определяется в момент сделки.'],
  ['Посмотрите результат','Свободных средств стало меньше на 3 074 ₽. Вместо них в портфеле появились десять акций Сбера.'],
]
function Trading() {
  const [ref,step,select] = useScene(3)
  return <section id="trading" className="sequence" ref={ref}>
    <div className="pin trade-story wrap">
      <div>
        <small>01　/　Симулятор</small><h2>Реальный рынок.<br/><em>Виртуальный капитал.</em></h2>
        <div className="chapters">{tradeSteps.map(([title,text],i) =>
          <button key={title} aria-pressed={i===step} onClick={() => select(i)}>
            <b>{title}</b>{i===step && <span>{text}</span>}
          </button>)}</div>
      </div>
      <figure className="demo-terminal" data-step={step}>
        <figcaption>Пример сделки · демонстрационные данные</figcaption>
        <InstrumentIdentity {...stock}/>
        {step === 0 ? <CandleBoard candles={candles} period="month" chartType="candles"/> :
          <div className="demo-order appear">
            <h3>{step===1 ? 'Покупка · 10 шт.' : 'Куплено 10 акций'}</h3>
            <TradeEstimate cash={step===1 ? 100000 : 96926} held={step===1 ? 0 : 10} estimated={3074}/>
            {step===2 && <div className="result-bar"><i/></div>}
          </div>}
        <button className="btn btn-brand" onClick={() => select((step+1)%3)}>
          {['Пример покупки','Показать результат','Вернуться к графику'][step]} <Icon name="arrR"/>
        </button>
      </figure>
    </div>
  </section>
}

function Capital() {
  const [ref,step,setStep] = useScene(3)
  const [period,onPeriod] = useState('month')
  const series = useMemo(() => exampleHistory(period),[period])
  return <section className="sequence capital-story" id="capital" ref={ref}>
    <div className="pin">
      <div className="wrap">
        <small>02　/　Портфель</small>
        <h2>Каждое решение <em>имеет вес.</em></h2>
        <p>Сравните стоимость счёта в разные дни. Откройте состав и выберите слой, чтобы увидеть долю компании.</p>
      </div>
      <figure className="account">
        <div className="panorama wrap">
          <Summary data={portfolio}/>
          <Panorama data={portfolio} mode={Number(step===2)} setMode={id => setStep(id ? 2 : 1)}
            source="example" period={period} onPeriod={onPeriod} series={series}/>
        </div>
        <figcaption>Пример портфеля · история и суммы смоделированы</figcaption>
      </figure>
    </div>
  </section>
}

function Education() {
  const [ref] = useScene()
  const [id,select] = useState(3)
  const lesson = LESSONS[id-1]
  return <section className="education-story wrap" id="education" ref={ref}>
    <div className="narration">
      <small>03　/　Обучение</small><h2>Знания, которые <em>работают.</em></h2>
      <p>Начните с анализа компаний. Разберитесь, почему акции одного сектора могут двигаться вместе. Затем проверьте распределение активов в своём портфеле.</p>
      <Tabs options={[[1,'Рынок'],[2,'P/E'],[3,'Диверсификация']]} value={id} onChange={select} label="Примеры уроков"/>
    </div>
    <div className="book-stack">
      <div aria-hidden="true"><Cover lesson={LESSONS[id%3]}/></div>
      <article key={id} className="appear"><Cover lesson={lesson}/><LessonText lesson={lesson}/></article>
    </div>
  </section>
}

function Students() {
  const [ref] = useScene()
  return <section className="student-story wrap" ref={ref} tabIndex={-1} id="students">
    <div><small>04　/　Ученикам</small><h2>От первого урока<br/>до <em>своей стратегии.</em></h2></div>
    <ol>{[
      ['book','Учитесь в своём темпе','Проходите уроки и отслеживайте прогресс курса.'],
      ['news','Собирайте информацию','Читайте новости Интерфакса и сохраняйте интересные акции в избранное.'],
      ['trend','Проверяйте идеи','Покупайте и продавайте акции на виртуальном счёте. Сравнивайте цену входа с текущей котировкой.'],
    ].map(([icon,title,text]) => <li key={title}><Icon name={icon}/><div><h3>{title}</h3><p>{text}</p></div></li>)}</ol>
  </section>
}

function Schools({ enter }) {
  const [ref] = useScene()
  const [selected,select] = useState(1)
  return <section className="school-story" tabIndex={-1} ref={ref} id="schools">
    <div className="wrap">
      <small>05　/　Школам</small><h2>Вы обучаете.<br/><em>Мы даём среду для практики.</em></h2>
      <p>Создавайте аккаунты учеников, задавайте сроки доступа и выгружайте отчёты в CSV. На занятии откройте профиль ученика и разберите его позиции и последние сделки.</p>
      <button className="btn btn-brand" onClick={() => enter(true)}>Подключить школу <Icon name="arrR"/></button>
      <figure>
        <figcaption>Демонстрационный кабинет · выберите ученика</figcaption>
        <div className="school-demo">
          <div className="tscroll"><Roster items={pupils} selectedId={selected} setSelectedId={select}/></div>
          <div className="card appear" key={selected}><StudentOverview detail={pupils[selected-1]}/></div>
        </div>
      </figure>
    </div>
  </section>
}

function Connections() {
  const [ref] = useScene()
  return <section className="connections wrap" ref={ref} id="connections">
    <h2>Одна платформа.<br/><em>Две стороны практики.</em></h2>
    <div className="network">
      <svg viewBox="0 0 1000 300" preserveAspectRatio="none" fill="none" aria-hidden="true">
        <defs><linearGradient id="links"><stop stopColor="#8652ff"/><stop offset=".5" stopColor="#ff2e67"/><stop offset="1" stopColor="#ff8a40"/></linearGradient></defs>
        <g stroke="url(#links)">{Array.from({length:34},(_,i) =>
          <path key={i} pathLength="1" d={`M0 150 C200 ${-100+i*9},285 ${410-i*13},500 150 S760 ${40+i*11},1000 150`}/>)}</g>
      </svg>
      <div><Icon name="users"/><h3>Школа</h3><p>Выдаёт доступ</p></div>
      <div><Icon name="book"/><h3>Ученик</h3><p>Применяет знания</p></div>
      <div><Icon name="case"/><h3>Портфель</h3><p>Основа для разбора</p></div>
    </div>
    <p>Ученик видит свой счёт. Школа может обсудить с ним каждую из последних сделок на примере его портфеля.</p>
  </section>
}

function Start({ enter }) {
  return <>
    <section className="start wrap" tabIndex={-1} id="start">
      <h2>От подключения школы<br/>до первого урока.</h2>
      <ol>{[
        ['Регистрация школы','Укажите логин школы, почту и пароль.'],
        ['Доступ для ученика','Добавьте ученика, выберите срок обучения и передайте данные для входа лично.'],
        ['Начало практики','Ученик входит с выданной почтой и паролем, открывает курс и изучает акции.'],
      ].map(([title,text],i) => <li key={title}><span>0{i+1}</span><h3>{title}</h3><p>{text}</p></li>)}</ol>
    </section>
    <section className="closing">
      <svg viewBox="0 0 1440 600" preserveAspectRatio="none" fill="none" aria-hidden="true">
        {Array.from({length:84},(_,i) => <path key={i} stroke="url(#links)" opacity={1-i*.011}
          d={`M-20 ${40+i*6} C300 ${680-i*7},440 ${460+i*2},720 ${530+i*.7} S1190 ${460-i*4},1460 ${30+i*6}`}/>)}
      </svg>
      <h2>Знания в действии.<br/><em>Капитал в движении.</em></h2>
      <div className="right"><button className="btn btn-brand" onClick={() => enter(true)}>Подключить школу</button>
        <button className="btn btn-ghost" onClick={() => enter()}>Войти в MyInvestor <Icon name="arrR"/></button></div>
    </section>
    <footer className="wrap between"><Brand onClick={() => enter()}/><small>Учебный симулятор · Все сделки совершаются с виртуальными средствами</small></footer>
  </>
}

export default function Story({ enter, destination, arrived }) {
  useEffect(() => {
    if (!destination) return
    const node = document.getElementById(destination)
    node?.focus({preventScroll:true})
    node?.scrollIntoView({block:'start'})
    arrived()
  },[destination,arrived])
  return <div className="story">
    <Philosophy/><Trading/><Capital/><Education/><Students/><Schools enter={enter}/><Connections/><Start enter={enter}/>
  </div>
}
