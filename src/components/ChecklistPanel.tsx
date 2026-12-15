import { useState } from 'react'
import { formatDay, today } from '../lib/dates'
import { linkLabel } from '../lib/links'
import { groupTasks } from '../lib/tasks'
import type { TripStore } from '../lib/store'
import type { Task, TripData } from '../lib/types'
import { LinkSelect } from './LinkSelect'

interface Props {
  store: TripStore
  data: TripData
  onOpenPlace: (id: string) => void
}

function TaskItem({ t, data, store, late, onOpenPlace }: { t: Task; data: TripData; store: TripStore; late?: boolean; onOpenPlace: (id: string) => void }) {
  const upd = (patch: Partial<Task>) => store.update('tasks', t.id, patch)
  const link = linkLabel(t, data)
  return (
    <li className={`task${t.done ? ' done' : ''}`}>
      <input type="checkbox" checked={t.done} onChange={(e) => upd({ done: e.target.checked })} aria-label={`Done: ${t.text}`} />
      <div className="grow">
        <textarea
          className="task-text"
          rows={1}
          defaultValue={t.text}
          onBlur={(e) => e.target.value.trim() && e.target.value !== t.text && upd({ text: e.target.value.trim() })}
          aria-label="Task"
        />
        <div className="row wrap small">
          <span className={late ? 'err' : 'muted'}>{t.due_date ? `${late ? 'Late: ' : 'Due '}${formatDay(t.due_date)}` : 'No date'}</span>
          {link &&
            (t.place_id ? (
              <button className="link-btn small" onClick={() => onOpenPlace(t.place_id!)}>
                {link}
              </button>
            ) : (
              <span className="muted">{link}</span>
            ))}
        </div>
        <details>
          <summary className="small muted">Date, link, notes</summary>
          <div className="grid2">
            <label>
              Due date
              <input type="date" value={t.due_date ?? ''} onChange={(e) => upd({ due_date: e.target.value || null })} />
            </label>
            <label>
              Links to
              <LinkSelect data={data} value={t} onChange={(l) => upd(l)} />
            </label>
          </div>
          <label>
            Notes
            <textarea rows={2} defaultValue={t.notes} onBlur={(e) => e.target.value !== t.notes && upd({ notes: e.target.value })} />
          </label>
          <button className="link-btn small" onClick={() => window.confirm('Delete this task?') && store.remove('tasks', t.id)}>
            Delete task
          </button>
        </details>
      </div>
    </li>
  )
}

export function ChecklistPanel({ store, data, onOpenPlace }: Props) {
  const [text, setText] = useState('')
  const [due, setDue] = useState('')
  const [showDone, setShowDone] = useState(false)
  const g = groupTasks(data.tasks, today())

  const add = async () => {
    if (!text.trim()) return
    await store.insert('tasks', { text: text.trim(), due_date: due || null, done: false, notes: '' })
    setText('')
    setDue('')
  }

  const section = (title: string, tasks: Task[], late?: boolean) =>
    tasks.length > 0 && (
      <section>
        <h3 className={late ? 'err' : ''}>
          {title} <span className="muted small">({tasks.length})</span>
        </h3>
        <ul className="tasks">
          {tasks.map((t) => (
            <TaskItem key={t.id} t={t} data={data} store={store} late={late} onOpenPlace={onOpenPlace} />
          ))}
        </ul>
      </section>
    )

  return (
    <div className="panel-pad">
      <div className="row wrap">
        <input placeholder="New task, for example Book Disney tickets" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <input type="date" value={due} onChange={(e) => setDue(e.target.value)} aria-label="Due date of the new task" />
        <button className="primary" onClick={add}>
          Add
        </button>
      </div>

      {section('Late', g.late, true)}
      {section('No date', g.noDate)}
      {section('Coming up', g.upcoming)}
      {data.tasks.length === 0 && <p className="muted">No tasks yet. Add one above, or import your bookings in the Trip tab.</p>}

      {g.done.length > 0 && (
        <p>
          <button className="link-btn" onClick={() => setShowDone(!showDone)}>
            {showDone ? 'Hide done' : `Show done (${g.done.length})`}
          </button>
        </p>
      )}
      {showDone && section('Done', g.done)}
    </div>
  )
}
