import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import type { TripStore } from '../lib/store'
import type { TripData } from '../lib/types'

interface Props {
  store: TripStore
  data: TripData
  myEmail: string
}

export function TripSettings({ store, data, myEmail }: Props) {
  const { trip } = data
  const nav = useNavigate()
  const [email, setEmail] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const [catName, setCatName] = useState('')
  const [catColor, setCatColor] = useState('#2563eb')
  const iAmOwner = data.members.some((m) => m.email.toLowerCase() === myEmail.toLowerCase() && m.role === 'owner')

  const invite = async () => {
    const e = email.trim().toLowerCase()
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return setMsg('Type a valid email address.')
    const { error } = await supabase.from('trip_members').insert({ trip_id: trip.id, email: e, role: 'editor' })
    if (error) return setMsg(error.message)
    setEmail('')
    setMsg(`${e} can now open this trip. Send them the link of this page. They sign in with that Google account.`)
    store.reload()
  }

  const removeMember = async (e: string) => {
    if (!window.confirm(`Remove ${e} from this trip?`)) return
    const { error } = await supabase.from('trip_members').delete().eq('trip_id', trip.id).eq('email', e)
    if (error) setMsg(error.message)
    store.reload()
  }

  const addCategory = async () => {
    if (!catName.trim()) return
    await store.insert('categories', { name: catName.trim(), color: catColor, position: data.categories.length + 1 })
    setCatName('')
  }

  const deleteTrip = async () => {
    if (!window.confirm(`Delete the trip "${trip.name}" and all its places and days? You cannot undo this.`)) return
    const { error } = await supabase.from('trips').delete().eq('id', trip.id)
    if (error) return setMsg(error.message)
    nav('/')
  }

  return (
    <div className="panel-pad settings">
      <section>
        <h3>Trip</h3>
        <label>
          Name
          <input defaultValue={trip.name} onBlur={(e) => e.target.value.trim() && e.target.value !== trip.name && store.updateTrip({ name: e.target.value.trim() })} />
        </label>
        <div className="grid2">
          <label>
            First day
            <input type="date" value={trip.start_date} max={trip.end_date} onChange={(e) => e.target.value && store.updateTrip({ start_date: e.target.value })} />
          </label>
          <label>
            Last day
            <input type="date" value={trip.end_date} min={trip.start_date} onChange={(e) => e.target.value && store.updateTrip({ end_date: e.target.value })} />
          </label>
        </div>
        <p className="muted small">The app adds days for new dates. Days outside the dates stay until you delete them below.</p>
        <ExtraDays store={store} data={data} />
      </section>

      <section>
        <h3>Members</h3>
        <ul className="members">
          {data.members.map((m) => (
            <li key={m.email} className="row between">
              <span>
                {m.email} <span className="muted small">{m.role === 'owner' ? 'Owner' : 'Editor'}</span>
              </span>
              {iAmOwner && m.role !== 'owner' && (
                <button className="link-btn small" onClick={() => removeMember(m.email)}>
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
        {iAmOwner ? (
          <div className="row wrap">
            <input type="email" placeholder="Google account email" value={email} onChange={(e) => setEmail(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && invite()} />
            <button className="primary" onClick={invite}>
              Invite
            </button>
          </div>
        ) : (
          <p className="muted small">Only the owner can invite members.</p>
        )}
        {msg && <p className="small">{msg}</p>}
      </section>

      <section>
        <h3>Categories</h3>
        <ul className="cats">
          {data.categories.map((c) => (
            <li key={c.id} className="row">
              <input type="color" value={c.color} onChange={(e) => store.update('categories', c.id, { color: e.target.value })} aria-label={`Color of ${c.name}`} />
              <input defaultValue={c.name} onBlur={(e) => e.target.value.trim() && e.target.value !== c.name && store.update('categories', c.id, { name: e.target.value.trim() })} />
              <span className="muted small">{data.places.filter((p) => p.category_id === c.id).length} places</span>
              <button className="link-btn small" onClick={() => window.confirm(`Delete the category ${c.name}? Its places keep no category.`) && store.remove('categories', c.id)}>
                Delete
              </button>
            </li>
          ))}
        </ul>
        <div className="row">
          <input type="color" value={catColor} onChange={(e) => setCatColor(e.target.value)} aria-label="New category color" />
          <input placeholder="New category" value={catName} onChange={(e) => setCatName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addCategory()} />
          <button onClick={addCategory}>Add</button>
        </div>
      </section>

      {iAmOwner && (
        <section>
          <h3>Delete trip</h3>
          <button className="danger" onClick={deleteTrip}>
            Delete this trip
          </button>
        </section>
      )}
    </div>
  )
}

function ExtraDays({ store, data }: { store: TripStore; data: TripData }) {
  const extra = data.days.filter((d) => d.date < data.trip.start_date || d.date > data.trip.end_date)
  if (!extra.length) return null
  return (
    <p className="warn small">
      {extra.length} day(s) fall outside the trip dates.{' '}
      <button
        className="link-btn"
        onClick={() => window.confirm('Delete these days and their stops?') && extra.forEach((d) => store.remove('days', d.id))}
      >
        Delete them
      </button>
    </p>
  )
}
