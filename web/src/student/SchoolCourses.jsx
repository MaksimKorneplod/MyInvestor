import { useEffect, useState } from 'react'
import { api } from '../api'
import { Empty, Heading, Loading } from '../design/UI'
import { notify } from '../notifications'
import './school-courses.css'

function CourseImage({ url, token, alt = '' }) {
  const [src, setSrc] = useState('')
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    let objectURL
    fetch(url, { signal: controller.signal, headers: { Authorization: 'Bearer ' + token } })
      .then(response => {
        if (!response.ok) throw new Error('Image unavailable')
        return response.blob()
      })
      .then(blob => {
        if (controller.signal.aborted) return
        objectURL = URL.createObjectURL(blob)
        setSrc(objectURL)
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => {
      controller.abort()
      if (objectURL) URL.revokeObjectURL(objectURL)
    }
  }, [url, token])
  if (failed) return <small>Фото недоступно</small>
  return src ? <img className="course-photo" src={src} alt={alt}/> : <small>Загружаем фото…</small>
}

function Upload({ label, enabled, onFile }) {
  return <label>{label}
    <input type="file" accept="image/png,image/jpeg" disabled={!enabled}
      onChange={event => {
        const file = event.target.files[0]
        event.target.value = ''
        if (file) onFile(file)
      }}/>
  </label>
}

function Editor({ course, change, save, upload, busy, enabled, image }) {
  function changeLesson(index, patch) {
    change({ lessons: course.lessons.map((lesson, i) => i === index ? { ...lesson, ...patch } : lesson) })
  }
  function changeBlock(index, lesson, blockIndex, patch) {
    changeLesson(index, { blocks: lesson.blocks.map((block, i) => i === blockIndex ? { ...block, ...patch } : block) })
  }
  return <form onSubmit={event => { event.preventDefault(); save(event.nativeEvent.submitter?.value === 'toggle' ? !course.published : course.published) }}>
    <fieldset className="course-editor" disabled={busy}>
      <label>Название курса<input required maxLength={160} value={course.title} onChange={event => change({ title: event.target.value })}/></label>
      <label>Описание<textarea maxLength={2000} value={course.description} onChange={event => change({ description: event.target.value })}/></label>
      {image(course.cover, course.title)}
      <div className="course-cover-actions">
        <Upload label="Обложка курса" enabled={enabled} onFile={file => upload(file, id => change({ cover: id }))}/>
        {course.cover && <button className="btn btn-ghost" type="button" onClick={() => change({ cover: '' })}>Убрать обложку</button>}
      </div>
      {!enabled && <small>Хранилище фотографий не настроено.</small>}
      {course.lessons.map((lesson, index) => <section className="card course-editor" key={index}>
        <label>Название урока<input required maxLength={160} value={lesson.title} onChange={event => changeLesson(index, { title: event.target.value })}/></label>
        {lesson.blocks.map((block, blockIndex) => <div className="course-editor" key={blockIndex}>
          {block.image ? <>
            {image(block.image, block.alt)}
            <label>Описание фотографии для чтения с экрана<input maxLength={300} value={block.alt}
              onChange={event => changeBlock(index, lesson, blockIndex, { alt: event.target.value })}/></label>
          </> : <label>Текст урока<textarea rows={5} maxLength={20000} value={block.text}
            onChange={event => changeBlock(index, lesson, blockIndex, { text: event.target.value })}/></label>}
          <button type="button" className="link" onClick={() => changeLesson(index, { blocks: lesson.blocks.filter((_, i) => i !== blockIndex) })}>Удалить блок</button>
        </div>)}
        <div className="lesson-controls">
          <div className="lesson-content-actions">
            <button type="button" className="btn btn-ghost" onClick={() => changeLesson(index, { blocks: [...lesson.blocks, { text: '', image: '', alt: '' }] })}>Добавить текст</button>
            <Upload label="Добавить фото в урок" enabled={enabled}
              onFile={file => upload(file, id => changeLesson(index, { blocks: [...lesson.blocks, { text: '', image: id, alt: '' }] }))}/>
          </div>
          <button type="button" className="link" onClick={() => change({ lessons: course.lessons.filter((_, i) => i !== index) })}>Удалить урок</button>
        </div>
      </section>)}
      <div className="right">
        <button type="button" className="btn btn-ghost" onClick={() => change({ lessons: [...course.lessons, { title: '', blocks: [] }] })}>Добавить урок</button>
        <button className="btn btn-brand" type="submit">{course.published ? 'Сохранить изменения' : 'Сохранить черновик'}</button>
        <button type="submit" value="toggle" className="btn btn-ghost">{course.published ? 'Снять с публикации' : 'Опубликовать для школы'}</button>
      </div>
    </fieldset>
  </form>
}

export default function SchoolCourses({ session, onExpired }) {
  const school = session.role === 'school'
  const token = session.accessToken
  const root = school ? '/api/v1/schools/courses' : '/api/v1/student/courses'
  const [list, setList] = useState(null)
  const [offset, setOffset] = useState(0)
  const [course, setCourse] = useState(null)
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [error, setError] = useState('')
  const [revision, refresh] = useState(0)
  useEffect(() => {
    let active = true
    api(root + '?offset=' + offset, { token }).then(result => {
      if (active) { setList(result); setError('') }
    }).catch(err => {
      if (!active) return
      if (err.status === 401) onExpired()
      else setError(err.status
        ? `Не удалось загрузить курсы (HTTP ${err.status}): ${err.message}`
        : `${err.message}. Проверьте, что API запущен и доступен.`)
    })
    return () => { active = false }
  }, [root, token, offset, revision, onExpired])

  async function run(action) {
    setBusy(true)
    try { await action() }
    catch (err) {
      if (err.status === 401) onExpired()
      else notify(err.message || 'Не удалось выполнить действие.')
    }
    finally { setBusy(false) }
  }
  const coursePath = root + '/' + course?.id
  const change = patch => {
    setDirty(true)
    setCourse(current => ({ ...current, ...patch }))
  }
  const save = published => run(async () => {
    const saved = await api(coursePath, { token, method: 'PUT', body: { ...course, published } })
    setCourse(saved)
    setDirty(false)
    refresh(value => value + 1)
    notify(published ? 'Курс опубликован.' : 'Черновик сохранён.', 'info')
  })
  const upload = (file, onStored) => run(async () => {
    if (file.size > 5 * 1024 * 1024) throw new Error('Фото должно весить до 5 МБ.')
    const response = await fetch(coursePath + '/images', { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: file })
    const payload = await response.json()
    if (!response.ok) throw Object.assign(new Error(payload.error?.message || 'Не удалось загрузить фото.'), { status: response.status })
    onStored(payload.id)
  })
  const image = (id, alt, path = coursePath) => id ? <CourseImage key={path + id} url={path + '/images/' + id} token={token} alt={alt}/> : null

  if (course) return <section className="school-courses">
    <Heading title={course.title} sub={school ? (course.published ? 'Опубликован' : 'Черновик') : undefined}>
      <button className="btn btn-ghost" disabled={busy} onClick={() => {
        if (!school || !dirty || window.confirm('Вернуться к списку без сохранения изменений?')) {
          setDirty(false)
          setCourse(null)
        }
      }}>К списку курсов</button>
    </Heading>
    {school ? <Editor {...{ course, save, upload, busy, image }} change={change} enabled={list?.imageUploads}/> : <>
      {image(course.cover, course.title)}
      {course.description && <p>{course.description}</p>}
      {course.lessons.map((lesson, index) => <details className="card" key={index} open={index === 0}>
        <summary>{lesson.title}</summary>
        {lesson.blocks.map((block, i) => <div key={i}>{block.image ? image(block.image, block.alt) : <p className="course-text">{block.text}</p>}</div>)}
      </details>)}
    </>}
  </section>

  return <section className="school-courses">
    <Heading title={school ? 'Курсы' : 'Курсы школы'}/>
    {school && <form className="course-create" onSubmit={event => {
      event.preventDefault()
      run(async () => {
        setCourse(await api(root, { method: 'POST', token, body: { title } }))
        setTitle('')
        refresh(value => value + 1)
      })
    }}>
      <label>Название нового курса<input value={title} required maxLength={160} onChange={event => setTitle(event.target.value)}/></label>
      <button type="submit" className="btn btn-brand" disabled={busy}>Создать черновик</button>
    </form>}
    {error ? <Empty title={error} retry={() => refresh(value => value + 1)}/> : !list ? <Loading/> : <>
      {!list.items.length && <Empty title="Курсов пока нет" icon="book"/>}
      <div className="course-grid">{list.items.map(item => <article className="card course-editor" key={item.id}>
        {image(item.cover, item.title, root + '/' + item.id)}
        <h2>{item.title}</h2>
        {item.description && <p>{item.description}</p>}
        {school && <small>{item.published ? 'Опубликован' : 'Черновик'}</small>}
        <button className="btn btn-ghost" disabled={busy} onClick={() => run(async () => setCourse(await api(root + '/' + item.id, { token })))}>{school ? 'Редактировать' : 'Открыть курс'}</button>
      </article>)}</div>
      <div className="right">
        {offset > 0 && <button className="btn btn-ghost" onClick={() => { setList(null); setOffset(offset - 20) }}>Назад</button>}
        {list.more && <button className="btn btn-ghost" onClick={() => { setList(null); setOffset(offset + 20) }}>Дальше</button>}
      </div>
    </>}
  </section>
}
