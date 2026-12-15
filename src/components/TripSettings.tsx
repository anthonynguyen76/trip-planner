import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { hasBookings, importBookings, placeQueries, type BookingsReport, type ImportSpec } from '../lib/importTrip'
import type { TripStore } from '../lib/store'
import type { TripData } from '../lib/types'
import { Modal } from './ui'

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
  const [rateCode, setRateCode] = useState('')
  const [rateValue, setRateValue] = useState('')
  const [importing, setImporting] = useState(false)
  const rates = trip.rates ?? {}

  const setRate = (code: string, value: number | null) => {
    const next = { ...rates }
    if (value == null) delete next[code]
    else next[code] = value
    store.updateTrip({ rates: next })
  }
  const addRate = () => {
    const code = rateCode.trim().toUpperCase()
    const value = Number(rateValue)
    if (!/^[A-Z]{3}$/.test(code)) return setMsg('Type a 3-letter currency code, for example JPY.')
    if (!(value > 0)) return setMsg(`Type how many ${code} you get for 1 ${trip.home_currency}.`)
    setMsg(null)
    setRate(code, value)
    setRateCode('')
    setRateValue('')
  }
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
        <h3>Currencies</h3>
        <p className="muted small">
          Home currency: {trip.home_currency}. The costs use these fixed rates. Type how much of each currency you get for 1 {trip.home_currency}.
        </p>
        <ul className="cats">
          {Object.entries(rates).map(([code, value]) => (
            <li key={code} className="row">
              <span>1 {trip.home_currency} =</span>
              <input
                inputMode="decimal"
                defaultValue={value}
                aria-label={`${code} for 1 ${trip.home_currency}`}
                onBlur={(e) => Number(e.target.value) > 0 && Number(e.target.value) !== value && setRate(code, Number(e.target.value))}
              />
              <span>{code}</span>
              <button
                className="link-btn small"
                onClick={() => window.confirm(`Remove the rate for ${code}? Costs in ${code} then show "no rate".`) && setRate(code, null)}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
        <div className="row">
          <input placeholder="Code, for example JPY" value={rateCode} onChange={(e) => setRateCode(e.target.value)} maxLength={3} />
          <input placeholder={`for 1 ${trip.home_currency}`} inputMode="decimal" value={rateValue} onChange={(e) => setRateValue(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addRate()} />
          <button onClick={addRate}>Add rate</button>
        </div>
      </section>

      <section>
        <h3>Import bookings</h3>
        <p className="muted small">Add flights, costs, tasks and exchange rates from a trip file to this trip. Items that are in the trip already are skipped.</p>
        <button onClick={() => setImporting(true)}>Import bookings from a file</button>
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

      {importing && (
        <ImportBookingsDialog
          tripId={trip.id}
          onClose={() => setImporting(false)}
          onDone={() => {
            setImporting(false)
            store.reload()
          }}
        />
      )}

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

function ImportBookingsDialog({ tripId, onClose, onDone }: { tripId: string; onClose: () => void; onDone: () => void }) {
  const [spec, setSpec] = useState<Partial<ImportSpec> | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [progress, setProgress] = useState<{ done: number; total: number; label: string } | null>(null)
  const [report, setReport] = useState<BookingsReport | null>(null)

  const readFile = async (f: File | undefined) => {
    if (!f) return
    try {
      const s = JSON.parse(await f.text()) as Partial<ImportSpec>
      if (!hasBookings(s)) throw new Error('The file has no flights, costs, tasks or rates.')
      setSpec(s)
      setErr(null)
    } catch (e) {
      setErr((e as Error).message)
    }
  }

  const run = async () => {
    if (!spec) return
    setProgress({ done: 0, total: 1, label: 'Starting' })
    try {
      setReport(await importBookings(tripId, spec, (done, total, label) => setProgress({ done, total, label })))
    } catch (e) {
      setErr((e as Error).message)
    }
  }

  const airports = spec ? placeQueries(spec, false).length : 0
  return (
    <Modal title="Import bookings" onClose={progress && !report && !err ? () => {} : onClose}>
      {!progress && (
        <>
          <p>Select a trip file (.json). Only its flights, costs, tasks and rates go into this trip. Its days, hotels and ideas are not used.</p>
          <input type="file" accept=".json,application/json" onChange={(e) => readFile(e.target.files?.[0])} />
          {spec && (
            <p>
              {spec.flights?.length ?? 0} flights, {spec.costs?.length ?? 0} costs, {spec.tasks?.length ?? 0} tasks, {Object.keys(spec.rates ?? {}).length}{' '}
              rates. The app finds {airports} airport{airports === 1 ? '' : 's'} on Google.
            </p>
          )}
          <p className="muted small">On the day of each flight, the flight takes the place of the stops at its airports.</p>
          {err && <p className="err">{err}</p>}
          <div className="row">
            <button className="primary" disabled={!spec} onClick={run}>
              Import
            </button>
            <button onClick={onClose}>Cancel</button>
          </div>
        </>
      )}
      {progress && !report && (
        <>
          <p>
            Finding airports: {progress.done} of {progress.total}
          </p>
          <progress max={progress.total} value={progress.done} />
          <p className="muted small">{progress.label}</p>
          {err && (
            <>
              <p className="err">{err}</p>
              <button onClick={onDone}>Close</button>
            </>
          )}
        </>
      )}
      {report && (
        <>
          <p>
            Added {report.flights} flights, {report.costs} costs and {report.tasks} tasks.
            {report.skipped > 0 && ` Skipped ${report.skipped} items that were in the trip already.`}
          </p>
          {report.notFound.length > 0 && (
            <>
              <p className="warn">Not found:</p>
              <ul>
                {report.notFound.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            </>
          )}
          <button className="primary" onClick={onDone}>
            Done
          </button>
        </>
      )}
    </Modal>
  )
}
