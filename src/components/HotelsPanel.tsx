import { useState } from 'react'
import { addDays, dateRange, formatDay, hotelForNight, nights } from '../lib/dates'
import type { TripStore } from '../lib/store'
import type { Place, TripData } from '../lib/types'
import { AddPlaceBox, type Picked } from './AddPlaceBox'
import { PlaceName } from './ui'

interface Props {
  store: TripStore
  data: TripData
  onOpenPlace: (id: string) => void
  /** Makes the place (or finds it) and returns it. */
  makePlace: (p: Picked) => Promise<Place | undefined>
  bias?: google.maps.LatLngBoundsLiteral
}

export function HotelsPanel({ store, data, onOpenPlace, makePlace, bias }: Props) {
  const { trip } = data
  const [draft, setDraft] = useState<{ place: Place; check_in: string; check_out: string; confirmation: string } | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const byId = new Map(data.places.map((p) => [p.id, p]))
  const hotels = [...data.hotels].sort((a, b) => a.check_in.localeCompare(b.check_in))
  const lastNight = addDays(trip.end_date, -1)
  const gaps = trip.end_date > trip.start_date ? dateRange(trip.start_date, lastNight).filter((d) => !hotelForNight(data.hotels, d)) : []

  const start = async (p: Picked) => {
    const place = await makePlace(p)
    if (!place) return
    const firstGap = gaps[0] ?? trip.start_date
    setDraft({ place, check_in: firstGap, check_out: addDays(firstGap, 1), confirmation: '' })
  }

  const save = async () => {
    if (!draft) return
    if (draft.check_out <= draft.check_in) return setErr('Check-out must be after check-in.')
    const clash = data.hotels.find((h) => h.check_in < draft.check_out && draft.check_in < h.check_out)
    if (clash) return setErr(`These dates overlap ${byId.get(clash.place_id)?.name ?? 'another hotel'}.`)
    setErr(null)
    await store.insert('hotels', { place_id: draft.place.id, check_in: draft.check_in, check_out: draft.check_out, confirmation: draft.confirmation, notes: '' })
    setDraft(null)
  }

  return (
    <div className="panel-pad">
      {gaps.length > 0 && (
        <p className="warn">
          No hotel for {gaps.length} night{gaps.length > 1 ? 's' : ''}: {gaps.map(formatDay).join(', ')}.
        </p>
      )}

      <ul className="hotels">
        {hotels.map((h) => {
          const place = byId.get(h.place_id)
          if (!place) return null
          return (
            <li key={h.id} className="card">
              <button className="link-btn left" onClick={() => onOpenPlace(place.id)}>
                <PlaceName place={place} />
              </button>
              <div className="grid3">
                <label>
                  Check-in
                  <input type="date" value={h.check_in} onChange={(e) => e.target.value && store.update('hotels', h.id, { check_in: e.target.value })} />
                </label>
                <label>
                  Check-out
                  <input type="date" value={h.check_out} onChange={(e) => e.target.value && store.update('hotels', h.id, { check_out: e.target.value })} />
                </label>
                <label>
                  Confirmation
                  <input
                    defaultValue={h.confirmation}
                    onBlur={(e) => e.target.value !== h.confirmation && store.update('hotels', h.id, { confirmation: e.target.value })}
                  />
                </label>
              </div>
              <label>
                Notes
                <textarea rows={2} defaultValue={h.notes} onBlur={(e) => e.target.value !== h.notes && store.update('hotels', h.id, { notes: e.target.value })} />
              </label>
              <div className="row between">
                <span className="muted small">
                  {nights(h)} night{nights(h) > 1 ? 's' : ''}
                  {place.address ? ` · ${place.address}` : ''}
                </span>
                <button className="link-btn small" onClick={() => window.confirm(`Remove the stay at ${place.name}?`) && store.remove('hotels', h.id)}>
                  Remove stay
                </button>
              </div>
            </li>
          )
        })}
      </ul>

      <h3>Add a hotel</h3>
      {!draft ? (
        <AddPlaceBox placeholder="Search the hotel or paste a Google Maps link" bias={bias} onPicked={start} />
      ) : (
        <div className="card">
          <PlaceName place={draft.place} />
          <div className="grid3">
            <label>
              Check-in
              <input type="date" value={draft.check_in} min={trip.start_date} max={trip.end_date} onChange={(e) => setDraft({ ...draft, check_in: e.target.value })} />
            </label>
            <label>
              Check-out
              <input type="date" value={draft.check_out} min={trip.start_date} max={trip.end_date} onChange={(e) => setDraft({ ...draft, check_out: e.target.value })} />
            </label>
            <label>
              Confirmation
              <input value={draft.confirmation} onChange={(e) => setDraft({ ...draft, confirmation: e.target.value })} />
            </label>
          </div>
          {err && <p className="err small">{err}</p>}
          <div className="row">
            <button className="primary" onClick={save}>
              Save stay
            </button>
            <button onClick={() => setDraft(null)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  )
}
