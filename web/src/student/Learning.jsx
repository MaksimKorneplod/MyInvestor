import { LESSONS, LESSON_ART, levelOf } from '../mock'
import { Icon } from '../icons'
import { Chevron } from '../design/Symbols'
import { lessonAvailable, useStudio } from '../studio'
import { Heading } from '../design/UI'
import './learning.css'

const topics = ['market','reports','diversification','reports','risk','dividends','market','risk']
const covers = ['Анализ рынка','Коэффициент P/E','Диверсификация портфеля','Отчётность компаний','Контроль риска','Дивиденды','IPO и сплиты','Психология трейдера']

export function Cover({ lesson, action, label, course = false }) {
  return <div className={'cover theme-' + topics[lesson.id-1]}>
    <span><Icon name="book"/>{course ? 'Курс для начинающих' : 'Базовые методы инвестора'}</span>
    <h3>{course ? 'Базовые методы инвестора' : covers[lesson.id-1]}</h3>
    <small>Урок {lesson.id}　·　{lesson.min} мин　·　+{lesson.xp} XP</small>
    {action && <button className="btn btn-brand" onClick={action}>{label} <Icon name="arrR"/></button>}
  </div>
}

export function Learning({ full = false }) {
  const { model, actions } = useStudio()
  const { lessons, xp } = model.account
  const next = LESSONS.find(l => !lessons.includes(l.id) && lessonAvailable(lessons,l.id))
  const lesson = next || LESSONS[0]
  const done = LESSONS.filter(l => lessons.includes(l.id)).length
  const label = !next ? 'Повторить курс' : done ? 'Продолжить' : 'Начать курс'
  const cover = <Cover {...{lesson,label}} course={full} action={() => actions.openLesson(lesson.id)}/>
  if (!full) return <section>
    <div className="between journal-head"><h2>Обучение</h2>
      <button className="link" onClick={() => actions.nav('learn')}>
        <span className="steps">{LESSONS.map(l => <i key={l.id} className={lessons.includes(l.id) ? 'done' : ''}/>)}</span>
        {done} из {LESSONS.length} уроков <Chevron/>
      </button>
    </div>{cover}
  </section>
  return <>
    <Heading title="Обучение" sub="От анализа компаний до управления портфелем"/>
    <section className="curriculum">
      <div>{cover}
        <div className="course-track"><div className="between"><b>Уровень {levelOf(xp)} · {xp} XP</b><span>{done} из {LESSONS.length} уроков</span></div>
          <progress aria-label="Прогресс курса" value={done} max={LESSONS.length}/>
          <small>Прогресс сохраняется в этом браузере</small>
        </div>
      </div>
      <div className="syllabus">{LESSONS.map(l => {
        const locked = !lessonAvailable(lessons,l.id)
        const passed = lessons.includes(l.id)
        return <button key={l.id} onClick={() => actions.openLesson(l.id)} disabled={locked}>
          <span className={'mini-cover theme-' + topics[l.id-1]}/>
          <span><small>Урок {l.id} · {l.min} мин · {passed ? 'Пройден' : locked ? 'После урока ' + (l.id-1) : '+' + l.xp + ' XP'}</small>
            <b>{l.t}</b><span>{l.d}</span></span>
          {passed || locked ? <Icon name={passed ? 'check' : 'lock'}/> : <Chevron/>}
        </button>
      })}</div>
    </section>
  </>
}

export function LessonText({ lesson }) {
  const blocks = LESSON_ART[lesson.id]
  return <div className="prose">
    <h2>{lesson.t}</h2>
    {blocks ? blocks.map(([title,text]) => <section key={title}><h3>{title}</h3><p>{text}</p></section>)
      : <><p>{lesson.d}</p><small>Полный текст этого урока ещё готовится.</small></>}
  </div>
}

export function Lesson({ lesson }) {
  const { actions, model } = useStudio()
  const done = model.account.lessons.includes(lesson.id)
  const next = LESSONS.find(l => l.id === lesson.id + 1)
  const words = { 1:['P/E','Маржинальность','Тренд','Объём','Диверсификация','Стоп-лосс'], 2:['P/E','Прогнозный P/E','Цикличность','Рост прибыли'], 3:['Сектора','Ребалансировка','Лимит 45%','Просадка'] }
  return <>
    <Cover lesson={lesson}/>
    <LessonText lesson={lesson}/>
    <div className="terms">{words[lesson.id]?.map(word => <span key={word}>{word}</span>)}</div>
    <div className="reader-actions">
      <button disabled={done} className="btn btn-brand" onClick={() => actions.finishLesson(lesson.id)}>
        <Icon name="check"/>{done ? 'Урок пройден' : 'Завершить · +' + lesson.xp + ' XP'}
      </button>
      {done && next ? <button className="link" onClick={() => actions.openLesson(next.id)}>Следующий урок <Chevron/></button> :
        <button className="link" onClick={() => actions.nav(lesson.id === 3 ? 'portfolio' : 'market')}>{lesson.id === 3 ? 'К портфелю' : 'К рынку'} <Chevron/></button>}
    </div>
  </>
}
