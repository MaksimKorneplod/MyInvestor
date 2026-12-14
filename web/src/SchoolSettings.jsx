import { ErrorNotice } from './notifications'
import { Icon } from './icons'

function SettingRow({ icon, title, description, control }) {
  return (
    <div className="setrow">
      <span className="si"><Icon name={icon} /></span>
      <div className="st"><b>{title}</b><p>{description}</p></div>
      <div className="sc">{control}</div>
    </div>
  )
}

export default function SchoolSettings({ preferences, onChange, error }) {
  return (
    <>
      <div className="pagehead enter">
        <h1>Настройки</h1>
        <span className="sub">Настройки отображения сохраняются в этом браузере для аккаунта школы</span>
      </div>
      {error && <ErrorNotice message={error} />}
      <div className="school-settings-grid enter">
        <section className="card">
          <div className="sechead" style={{ marginBottom: 6 }}><h2 style={{ fontSize: 16 }}>Отображение</h2></div>
          <SettingRow
            icon="palette"
            title="Цветовая палитра"
            description="Изменить цвета положительных и отрицательных значений для лучшей различимости."
            control={
              <select
                className="sel"
                aria-label="Цветовая палитра"
                value={preferences.palette}
                onChange={event => onChange({ palette: event.target.value })}
              >
                <option value="classic">Классическая</option>
                <option value="deutan">Синий / оранжевый</option>
              </select>
            }
          />
          <div className="palpreview school-palette-preview" aria-hidden="true">
            <i style={{ background: 'var(--up)' }} />
            <i style={{ background: 'var(--down)' }} />
          </div>
          <SettingRow
            icon="eye"
            title="Анимации интерфейса"
            description="Включить плавные переходы и анимированный фон."
            control={
              <button
                className="switch"
                type="button"
                role="switch"
                aria-checked={preferences.motion}
                aria-label="Анимации интерфейса"
                onClick={() => onChange({ motion: !preferences.motion })}
              />
            }
          />
          <SettingRow
            icon="grip"
            title="Компактные таблицы"
            description="Уменьшить высоту строк в списке учеников."
            control={
              <button
                className="switch"
                type="button"
                role="switch"
                aria-checked={preferences.compactRows}
                aria-label="Компактные таблицы"
                onClick={() => onChange({ compactRows: !preferences.compactRows })}
              />
            }
          />
          <SettingRow
            icon="info"
            title="Язык интерфейса"
            description="Сейчас доступен только русский язык."
            control={<span className="school-language">Русский</span>}
          />
        </section>
      </div>
    </>
  )
}
