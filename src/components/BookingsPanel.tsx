import { useState } from 'react'
import { addDays, dateRange, formatDay, hotelForNight, nights } from '../lib/dates'
import type { TripStore } from '../lib/store'
import type { Flight, Place, TripData } from '../lib/types'
import { AddPlaceBox, type Picked } from './AddPlaceBox'
import { syncFlightStop } from './actions'
import { flightLabel, LinkedCosts, PlaceName } from './ui'

interface Props {
  store: TripStore
  data: TripData
  onOpenPlace: (id: string) => void
  /** Makes the place (or finds it) and returns it. */
  makePlace: (p: Picked) => Promise<Place | undefined>
  bias?: google.maps.LatLngBoundsLiteral
}

/** Hotels and flights. */
export function BookingsPanel(props: Props) {
  return (
    <div className="panel-pad">
      <h2>Hotels</h2>
      <Hotels {...props} />
      <h2>Flights</h2>
      <Flights {...props} />
    </div>
  )
}

function Hotels({ store, data, onOpenPlace, makePlace, bias }: Props) {
  const { trip } = data
  const [draft, setDraft] = useState<{ place: Place; check_in: string; check_out: string; confirmation: string } | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const byId = new Map(data.places.map((p) => [p.id, p]))
  const hotels = [...data.hotels].sort((a, b) => a.check_in.localeCompare(b.check_in))
  const lastNight = addDays(trip.end_date, -1)
  const inFlight = (d: string) => data.flights.some((f) => f.dep_date <= d && d < f.arr_date)
  const gaps =
    trip.end_date > trip.start_date ? dateRange(trip.start_date, lastNight).filter((d) => !hotelForNight(data.hotels, d) && !inFlight(d)) : []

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
    <>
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
              <LinkedCosts costs={data.costs.filter((c) => c.hotel_id === h.id)} trip={trip} />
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
    </>
  )
}

type FlightDraft = Omit<Flight, 'id' | 'trip_id' | 'from_place_id' | 'to_place_id'> & { from?: Place; to?: Place }

function Flights({ store, data, onOpenPlace, makePlace, bias }: Props) {
  const { trip } = data
  const [draft, setDraft] = useState<FlightDraft | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const byId = new Map(data.places.map((p) => [p.id, p]))
  const flights = [...data.flights].sort((a, b) => (a.dep_date + (a.dep_time ?? '')).localeCompare(b.dep_date + (b.dep_time ?? '')))

  /** Saves a change and moves the day-plan row when the departure date changes. */
  const change = async (f: Flight, patch: Partial<Flight>) => {
    await store.update('flights', f.id, patch)
    if (patch.dep_date) await syncFlightStop(store, data, { ...f, ...patch })
  }

  const newDraft = (): FlightDraft => ({
    airline: '',
    number: '',
    dep_date: trip.start_date,
    dep_time: null,
    arr_date: trip.start_date,
    arr_time: null,
    confirmation: '',
    notes: '',
  })

  const save = async () => {
    if (!draft?.from || !draft.to) return setErr('Select both airports.')
    if (!draft.number.trim()) return setErr('Type the flight number.')
    if (draft.arr_date < draft.dep_date) return setErr('The arrival date cannot be before the departure date.')
    setErr(null)
    const { from, to, ...rest } = draft
    const saved = (await store.insert('flights', {
      ...rest,
      number: rest.number.trim().toUpperCase(),
      from_place_id: from.id,
      to_place_id: to.id,
    })) as unknown as Flight
    await syncFlightStop(store, data, saved)
    setDraft(null)
  }

  return (
    <>
      <ul className="hotels">
        {flights.map((f) => {
          const from = byId.get(f.from_place_id)
          const to = byId.get(f.to_place_id)
          return (
            <li key={f.id} className="card flight-card">
              <strong>✈ {flightLabel(f)}</strong>
              <div className="row wrap">
                {from && (
                  <button className="link-btn left" onClick={() => onOpenPlace(from.id)}>
                    <PlaceName place={from} compact />
                  </button>
                )}
                →
                {to && (
                  <button className="link-btn left" onClick={() => onOpenPlace(to.id)}>
                    <PlaceName place={to} compact />
                  </button>
                )}
              </div>
              <div className="grid3">
                <label>
                  Airline
                  <input defaultValue={f.airline} onBlur={(e) => e.target.value !== f.airline && change(f, { airline: e.target.value })} />
                </label>
                <label>
                  Flight number
                  <input
                    defaultValue={f.number}
                    onBlur={(e) => e.target.value.trim() && e.target.value !== f.number && change(f, { number: e.target.value.trim().toUpperCase() })}
                  />
                </label>
                <label>
                  Confirmation
                  <input defaultValue={f.confirmation} onBlur={(e) => e.target.value !== f.confirmation && change(f, { confirmation: e.target.value })} />
                </label>
                <label>
                  Departs
                  <input type="date" value={f.dep_date} onChange={(e) => e.target.value && change(f, { dep_date: e.target.value })} />
                </label>
                <label>
                  Time (local)
                  <input type="time" value={f.dep_time?.slice(0, 5) ?? ''} onChange={(e) => change(f, { dep_time: e.target.value || null })} />
                </label>
                <span />
                <label>
                  Arrives
                  <input type="date" value={f.arr_date} min={f.dep_date} onChange={(e) => e.target.value && change(f, { arr_date: e.target.value })} />
                </label>
                <label>
                  Time (local)
                  <input type="time" value={f.arr_time?.slice(0, 5) ?? ''} onChange={(e) => change(f, { arr_time: e.target.value || null })} />
                </label>
              </div>
              <label>
                Notes
                <textarea rows={2} defaultValue={f.notes} onBlur={(e) => e.target.value !== f.notes && change(f, { notes: e.target.value })} />
              </label>
              <LinkedCosts costs={data.costs.filter((c) => c.flight_id === f.id)} trip={trip} />
              <div className="row between">
                <span className="muted small">To change an airport, remove the flight and add it again.</span>
                <button className="link-btn small" onClick={() => window.confirm(`Remove flight ${f.number}?`) && store.remove('flights', f.id)}>
                  Remove flight
                </button>
              </div>
            </li>
          )
        })}
      </ul>

      <h3>Add a flight</h3>
      {!draft ? (
        <button onClick={() => setDraft(newDraft())}>Add a flight</button>
      ) : (
        <div className="card">
          <label>
            From airport
            {draft.from ? (
              <span className="row">
                <PlaceName place={draft.from} compact />
                <button className="link-btn small" onClick={() => setDraft({ ...draft, from: undefined })}>
                  Change
                </button>
              </span>
            ) : (
              <AddPlaceBox placeholder="Search the airport, for example Narita Terminal 2" bias={bias} onPicked={async (p) => {
                  const pl = await makePlace(p)
                  if (pl) setDraft((d) => d && { ...d, from: pl })
                }}
              />
            )}
          </label>
          <label>
            To airport
            {draft.to ? (
              <span className="row">
                <PlaceName place={draft.to} compact />
                <button className="link-btn small" onClick={() => setDraft({ ...draft, to: undefined })}>
                  Change
                </button>
              </span>
            ) : (
              <AddPlaceBox
                placeholder="Search the airport, for example Taoyuan Terminal 2"
                onPicked={async (p) => {
                  const pl = await makePlace(p)
                  if (pl) setDraft((d) => d && { ...d, to: pl })
                }}
              />
            )}
          </label>
          <div className="grid3">
            <label>
              Airline
              <input value={draft.airline} onChange={(e) => setDraft({ ...draft, airline: e.target.value })} />
            </label>
            <label>
              Flight number
              <input value={draft.number} onChange={(e) => setDraft({ ...draft, number: e.target.value })} placeholder="CI101" />
            </label>
            <label>
              Confirmation
              <input value={draft.confirmation} onChange={(e) => setDraft({ ...draft, confirmation: e.target.value })} />
            </label>
            <label>
              Departs
              <input
                type="date"
                value={draft.dep_date}
                onChange={(e) => setDraft({ ...draft, dep_date: e.target.value, arr_date: draft.arr_date < e.target.value ? e.target.value : draft.arr_date })}
              />
            </label>
            <label>
              Time (local)
              <input type="time" value={draft.dep_time ?? ''} onChange={(e) => setDraft({ ...draft, dep_time: e.target.value || null })} />
            </label>
            <span />
            <label>
              Arrives
              <input type="date" value={draft.arr_date} min={draft.dep_date} onChange={(e) => setDraft({ ...draft, arr_date: e.target.value })} />
            </label>
            <label>
              Time (local)
              <input type="time" value={draft.arr_time ?? ''} onChange={(e) => setDraft({ ...draft, arr_time: e.target.value || null })} />
            </label>
          </div>
          {err && <p className="err small">{err}</p>}
          <div className="row">
            <button className="primary" onClick={save}>
              Save flight
            </button>
            <button onClick={() => setDraft(null)}>Cancel</button>
          </div>
        </div>
      )}
    </>
  )
}
