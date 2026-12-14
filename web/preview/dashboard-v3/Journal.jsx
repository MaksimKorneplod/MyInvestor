import { useState } from 'react'
import { Icon } from '../../src/icons'
import { LESSONS, LESSON_ART, levelOf } from '../../src/mock'
import { Chevron } from '../dashboard-v2/Symbols'
import editorial from '../dashboard-v2/assets/editorial.webp'

export const articles = [
  {
    category: 'Рынок', time: '17:40', photo: 'city',
    title: 'Как оценить вклад банков и технологий в индекс Мосбиржи',
    body: 'У компаний в индексе разные веса. Чтобы оценить вклад одной акции за день, умножьте её вес на начало дня на процент изменения цены. Сравните результаты для нескольких компаний из одного сектора.',
  },
  {
    category: 'Компании', time: '15:20', photo: 'quotes',
    title: 'Как сравнить динамику акций Яндекса и Сбера',
    body: 'В демоснимке Яндекс вырос с 4 158 до 4 260 ₽, а Сбербанк — с 302,60 до 307,40 ₽. Для сравнения разделите изменение цены каждой акции на её начальную стоимость. Чтобы оценить вклад в рублях, умножьте изменение цены на количество акций.',
  },
  {
    category: 'Экономика', time: '12:05', photo: 'bank',
    title: 'Что искать в отчётах компаний после изменения ставки ЦБ',
    body: 'Новые заимствования и кредиты с плавающей ставкой обычно реагируют на изменение ставки раньше, чем долг с фиксированной ставкой. Посмотрите, когда компании предстоит рефинансирование и какова доля кредитов с плавающей ставкой.',
  },
]
const topics = ['market', 'reports', 'diversification', 'reports', 'risk', 'dividends', 'market', 'risk']
const titles = [
  'Основы анализа рынка', 'Как читать P/E', 'Диверсификация портфеля', 'Отчётность компаний',
  'Управление риском', 'Дивиденды и доходность', 'Как устроено IPO', 'Дисциплина в торговле',
]
const exercises = [
  'Откройте котировки двух компаний. Сравните их цены на начало и конец сессии.',
  'Сравните две компании одного сектора. Какие данные о прибыли вам понадобятся для расчёта P/E?',
  'Откройте состав счёта. Какая позиция больше всего повлияет на портфель при падении цены на 10%?',
  'Найдите в отчёте компании выручку и прибыль. Сравните их темпы роста за год.',
  'Выберите акцию и рассчитайте, как падение цены на 5% повлияло бы на стоимость десяти бумаг.',
  'Рассчитайте дивидендную доходность при выплате 20 ₽ на акцию стоимостью 500 ₽.',
  'Представьте дробление акции в пропорции один к двум. Как меняются цена, количество акций и общая стоимость позиции?',
  'Запишите причину решения и условия, при которых вы готовы его пересмотреть.',
]
export const canRead = (lessons, lesson) => lesson.id <= 3 || lessons.includes(lesson.id - 1) || lessons.includes(lesson.id)

export function Learning({ lessons, next, open }) {
  const finished = lessons.length === LESSONS.length
  return <section id="learning" className="learning" aria-labelledby="learn-title">
    <div className="section-title">
      <h2 id="learn-title">Обучение</h2>
      <button className="progress" onClick={() => open({ type: 'course' })} title="Все уроки курса">
        <div aria-hidden="true">{LESSONS.map(l => <i className={lessons.includes(l.id) ? 'done' : ''} key={l.id}/>)}</div>
        <span>{lessons.length} из {LESSONS.length} уроков</span><Chevron/>
      </button>
    </div>
    <div className={'cover theme-' + topics[next.id - 1]} key={next.id}>
      <button className="cover-meta" onClick={() => open({ type: 'course' })}>
        <Icon name="book"/> Базовые методы инвестора <Chevron/>
      </button>
      <div>
        <h3>{titles[next.id - 1]}</h3>
        <div className="lesson-facts">
          {finished ? 'Курс пройден' : 'Урок ' + next.id} <i/> {next.min} мин
          {!finished && <> <i/> +{next.xp} опыта</>}
        </div>
      </div>
      <button className="continue" onClick={() => open(finished ? { type: 'course' } : { type: 'lesson', lesson: next })}>
        <svg width="13" height="14" viewBox="0 0 13 14" fill="currentColor" aria-hidden="true">
          <path d="M1 2.2Q1 .5 2.6 1.4l8.4 4.7q1.6.9 0 1.8l-8.4 4.7Q1 13.5 1 11.8Z"/>
        </svg>
        {finished ? 'Повторить материалы' : lessons.length ? 'Продолжить урок' : 'Начать курс'}
      </button>
    </div>
  </section>
}

export function Syllabus({ lessons, open, xp }) {
  return <>
    <p>Уровень {levelOf(xp)} · {xp} баллов опыта · Пройдено {lessons.length} из {LESSONS.length}</p>
    {LESSONS.map(lesson => <button key={lesson.id} className="row-action"
      disabled={!canRead(lessons, lesson)} onClick={() => open({ type: 'lesson', lesson })}>
      <span>{lesson.id}. {lesson.t}</span>
      {lessons.includes(lesson.id) ? <Icon name="check"/> : canRead(lessons, lesson) ? <Chevron/> : <Icon name="lock"/>}
    </button>)}
  </>
}

export function Lesson({ lesson, lessons, complete, open }) {
  const done = lessons.includes(lesson.id)
  const blocks = LESSON_ART[lesson.id]?.filter(([title]) => !title.startsWith('Практика'))
  return <>
    <p>{lesson.d}</p>
    {blocks?.map(([heading, body]) => <section key={heading}><h3>{heading}</h3><p>{body}</p></section>)}
    <h3>Практика</h3><p>{exercises[lesson.id - 1]}</p>
    <div className="lesson-actions">
      <button className="action" disabled={done} onClick={() => complete(lesson)}>
        {done ? 'Урок пройден' : 'Завершить · +' + lesson.xp + ' опыта'} <Icon name="check"/>
      </button>
      {lesson.id === 3 && <button className="practice" onClick={() => open({ type: 'portfolio', from: lesson })}>К портфелю <Chevron/></button>}
      {[1, 5].includes(lesson.id) && <button className="practice" onClick={() => open({ type: 'catalog', from: lesson })}>К акциям <Chevron/></button>}
    </div>
  </>
}

function Thumbnail({ photo }) {
  const [unavailable, setUnavailable] = useState(!photo)
  return <span className={'photo ' + photo}>
    {unavailable ? <Icon name="news"/> :
      <img src={editorial} alt="" onError={() => setUnavailable(true)}/>}
  </span>
}

export function News({ open, refreshing }) {
  return <section id="news" className="news" aria-labelledby="news-title" aria-busy={refreshing}>
    <div className="section-title">
      <h2 id="news-title">Новости рынка</h2><span className="demo-date">Учебная лента · 14 дек.</span>
    </div>
    <div className="feed">{refreshing ? <div className="skeleton"><i/><i/><i/></div>
      : articles.map(article => <button key={article.time} onClick={() => open({ type: 'news', article })}>
        <Thumbnail photo={article.photo}/>
        <span><small>{article.time} <i/> {article.category}</small><strong>{article.title}</strong></span>
        <Chevron/>
      </button>)}</div>
  </section>
}

export function Reader({ article, open }) {
  const i = articles.indexOf(article)
  return <>
    <p>{article.body}</p>
    <div className="reader-nav">
      <button disabled={!i} onClick={() => open({ type: 'news', article: articles[i-1] })}><Chevron direction="left"/>Предыдущая</button>
      <button disabled={i === articles.length - 1} onClick={() => open({ type: 'news', article: articles[i+1] })}>Следующая<Chevron/></button>
    </div>
  </>
}
