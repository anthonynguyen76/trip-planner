import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { addDays, formatDay, today } from '../lib/dates'
import { importTrip, placeQueries, type ImportReport, type ImportSpec } from '../lib/importTrip'
import { signOut, supabase } from '../lib/supabase'
import type { Trip } from '../lib/types'
import { Modal } from './ui'

export function TripList({ myEmail }: { myEmail: string }) {
  const nav = useNavigate()
  const [trips, setTrips] = useState<Trip[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [importing, setImporting] = useState(false)
  const [form, setForm] = useState({ name: '', start: addDays(today(), 30), end: addDays(today(), 37) })

  useEffect(() => {
    supabase
      .from('trips')
      .select('*')
      .order('start_date', { ascending: false })
      .then(({ data, error }) => {
        if (error) setErr(error.message)
        else setTrips(data as Trip[])
      })
  }, [])

  const create = async () => {
    if (!form.name.trim()) return setErr('Give the trip a name.')
    if (form.end < form.start) return setErr('The last day must be on or after the first day.')
    const { data, error } = await supabase.rpc('create_trip', { p_name: form.name.trim(), p_start: form.start, p_end: form.end, p_home_currency: 'USD' })
    if (error) return setErr(error.message)
    nav(`/trip/${data}`)
  }

  const now = today()
  return (
    <div className="home">
      <header className="home-top">
        <h1>Trips</h1>
        <span className="muted small">{myEmail}</span>
        <button className="link-btn" onClick={signOut}>
          Sign out
        </button>
      </header>

      {err && <p className="err">{err}</p>}

      <div className="row wrap">
        <button className="primary" onClick={() => setCreating(true)}>
          New trip
        </button>
        <button onClick={() => setImporting(true)}>Import a trip file</button>
      </div>

      {trips === null ? (
        <p className="muted">Loading…</p>
      ) : trips.length === 0 ? (
        <p className="muted">No trips yet. Make a new trip, or import a trip file.</p>
      ) : (
        <ul className="triplist">
          {trips.map((t) => (
            <li key={t.id}>
              <Link to={`/trip/${t.id}`} className={t.end_date < now ? 'trip-card past' : 'trip-card'}>
                <strong>{t.name}</strong>
                <span>
                  {formatDay(t.start_date)} – {formatDay(t.end_date)}, {t.start_date.slice(0, 4)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {creating && (
        <Modal title="New trip" onClose={() => setCreating(false)}>
          <label>
            Name
            <input autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="For example Italy, summer 2028" />
          </label>
          <div className="grid2">
            <label>
              First day
              <input type="date" value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} />
            </label>
            <label>
              Last day
              <input type="date" value={form.end} min={form.start} onChange={(e) => setForm({ ...form, end: e.target.value })} />
            </label>
          </div>
          <div className="row">
            <button className="primary" onClick={create}>
              Make trip
            </button>
            <button onClick={() => setCreating(false)}>Cancel</button>
          </div>
        </Modal>
      )}

      {importing && <ImportDialog onClose={() => setImporting(false)} onDone={(id) => nav(`/trip/${id}`)} />}
    </div>
  )
}

function ImportDialog({ onClose, onDone }: { onClose: () => void; onDone: (tripId: string) => void }) {
  const [spec, setSpec] = useState<ImportSpec | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [progress, setProgress] = useState<{ done: number; total: number; label: string } | null>(null)
  const [report, setReport] = useState<ImportReport | null>(null)

  const readFile = async (f: File | undefined) => {
    if (!f) return
    try {
      const s = JSON.parse(await f.text()) as ImportSpec
      if (!s.trip?.name || !s.trip.start_date || !s.trip.end_date) throw new Error('The file has no trip name or dates.')
      setSpec(s)
      setErr(null)
    } catch (e) {
      setErr((e as Error).message)
    }
  }

  const count = spec ? placeQueries(spec, true).length : 0

  const run = async () => {
    if (!spec) return
    try {
      setReport(await importTrip(spec, (done, total, label) => setProgress({ done, total, label })))
    } catch (e) {
      setErr((e as Error).message)
    }
  }

  return (
    <Modal title="Import a trip file" onClose={progress && !report ? () => {} : onClose}>
      {!progress && (
        <>
          <p>Select a trip file (.json). The app makes a new trip and finds each place on Google.</p>
          <input type="file" accept=".json,application/json" onChange={(e) => readFile(e.target.files?.[0])} />
          {spec && (
            <p>
              <strong>{spec.trip.name}</strong>: {formatDay(spec.trip.start_date)} – {formatDay(spec.trip.end_date)}, {spec.hotels?.length ?? 0} hotels,{' '}
              {spec.days?.length ?? 0} days, {spec.flights?.length ?? 0} flights, {spec.costs?.length ?? 0} costs, {spec.tasks?.length ?? 0} tasks, {count}{' '}
              different places. This uses about {count * 3} Google Places requests.
            </p>
          )}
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
            Finding places: {progress.done} of {progress.total}
          </p>
          <progress max={progress.total} value={progress.done} />
          <p className="muted small">{progress.label}</p>
          {err && <p className="err">{err}</p>}
        </>
      )}
      {report && (
        <>
          <p>Import complete: {report.places} places.</p>
          {report.notFound.length > 0 && (
            <>
              <p className="warn">Google did not find these. Add them by hand:</p>
              <ul>
                {report.notFound.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            </>
          )}
          <button className="primary" onClick={() => onDone(report.tripId)}>
            Open the trip
          </button>
        </>
      )}
    </Modal>
  )
}
