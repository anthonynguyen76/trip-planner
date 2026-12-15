import { useState } from 'react'
import { formatDay } from '../lib/dates'
import { placeFromGoogle } from '../lib/google'
import type { TripStore } from '../lib/store'
import type { Link, Place, TripData } from '../lib/types'
import { googleMapsUrl, LinkedCosts, Modal } from './ui'
import { addStop } from './actions'

interface Props {
  store: TripStore
  data: TripData
  place: Place
  onClose: () => void
}

export function PlaceEditor({ store, data, place, onClose }: Props) {
  const [photo, setPhoto] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [linkLabel, setLinkLabel] = useState('')
  const [linkUrl, setLinkUrl] = useState('')
  const save = (patch: Partial<Place>) => store.update('places', place.id, patch as Record<string, unknown>)

  const onDays = data.stops
    .filter((s) => s.place_id === place.id && !s.flight_id)
    .map((s) => data.days.find((d) => d.id === s.day_id))
    .filter((d) => !!d)
    .sort((a, b) => a.date.localeCompare(b.date))
  const isHotel = data.hotels.some((h) => h.place_id === place.id)
  const flights = data.flights.filter((f) => f.from_place_id === place.id || f.to_place_id === place.id)
  const openTasks = data.tasks.filter((t) => t.place_id === place.id && !t.done)

  const showPhoto = async () => {
    if (!place.google_place_id) return
    setBusy(true)
    try {
      const { Place: GPlace } = (await google.maps.importLibrary('places')) as google.maps.PlacesLibrary
      const p = new GPlace({ id: place.google_place_id })
      await p.fetchFields({ fields: ['photos'] })
      setPhoto(p.photos?.[0]?.getURI({ maxWidth: 800 }) ?? '')
    } finally {
      setBusy(false)
    }
  }

  const refresh = async () => {
    if (!place.google_place_id) return
    setBusy(true)
    try {
      const d = await placeFromGoogle(place.google_place_id)
      // Keep the name that the group chose.
      const { name: _name, ...rest } = d
      void _name
      await save(rest)
    } finally {
      setBusy(false)
    }
  }

  const addLink = () => {
    if (!linkUrl.trim()) return
    const url = /^https?:\/\//.test(linkUrl.trim()) ? linkUrl.trim() : `https://${linkUrl.trim()}`
    const links: Link[] = [...place.links, { label: linkLabel.trim() || url.replace(/^https?:\/\//, '').slice(0, 40), url }]
    save({ links })
    setLinkLabel('')
    setLinkUrl('')
  }

  const del = async () => {
    const where = onDays.length ? ` It is on ${onDays.length} day(s); those stops go too.` : ''
    if (!window.confirm(`Remove "${place.name}" from the trip?${where}`)) return
    await store.remove('places', place.id)
    onClose()
  }

  return (
    <Modal title={place.name} onClose={onClose} wide>
      <div className="editor">
        <div className="grid2">
          <label>
            Name
            <input defaultValue={place.name} onBlur={(e) => e.target.value.trim() && e.target.value !== place.name && save({ name: e.target.value.trim() })} />
          </label>
          <label>
            Local name
            <input
              lang={place.local_lang ?? undefined}
              defaultValue={place.local_name ?? ''}
              onBlur={(e) => e.target.value !== (place.local_name ?? '') && save({ local_name: e.target.value.trim() || null })}
            />
          </label>
          <label>
            Category
            <select value={place.category_id ?? ''} onChange={(e) => save({ category_id: e.target.value || null })}>
              <option value="">None</option>
              {data.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Priority
            <select value={place.priority} onChange={(e) => save({ priority: e.target.value as Place['priority'] })}>
              <option value="must">Must see</option>
              <option value="optional">Optional</option>
            </select>
          </label>
        </div>

        <label>
          Notes
          <textarea rows={3} defaultValue={place.notes} onBlur={(e) => e.target.value !== place.notes && save({ notes: e.target.value })} />
        </label>

        <section>
          <h3>Links</h3>
          <ul className="links">
            {place.links.map((l, i) => (
              <li key={i}>
                <a href={l.url} target="_blank" rel="noreferrer">
                  {l.label}
                </a>
                <button className="link-btn" onClick={() => save({ links: place.links.filter((_, j) => j !== i) })}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
          <div className="row wrap">
            <input placeholder="Label (for example Tickets)" value={linkLabel} onChange={(e) => setLinkLabel(e.target.value)} />
            <input placeholder="https://…" value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addLink()} />
            <button onClick={addLink}>Add link</button>
          </div>
        </section>

        <section>
          <h3>Itinerary</h3>
          {isHotel && <p>This place is a hotel of the trip.</p>}
          {flights.length > 0 && <p>Airport of flight {flights.map((f) => f.number).join(', ')}.</p>}
          {onDays.length > 0 ? (
            <p>On: {onDays.map((d) => formatDay(d.date)).join(', ')}</p>
          ) : (
            !isHotel && !flights.length && <p className="muted">In the ideas list.</p>
          )}
          <LinkedCosts costs={data.costs.filter((c) => c.place_id === place.id)} trip={data.trip} />
          {openTasks.length > 0 && (
            <ul className="small">
              {openTasks.map((t) => (
                <li key={t.id}>
                  To do: {t.text}
                  {t.due_date ? ` (due ${formatDay(t.due_date)})` : ''}
                </li>
              ))}
            </ul>
          )}
          <label className="inline">
            Add to day{' '}
            <select value="" onChange={(e) => e.target.value && addStop(store, data, e.target.value, place.id)}>
              <option value="">Select a day…</option>
              {data.days.map((d) => (
                <option key={d.id} value={d.id}>
                  {formatDay(d.date)}
                  {d.title ? ` · ${d.title}` : ''}
                </option>
              ))}
            </select>
          </label>
        </section>

        <section className="google">
          <h3>From Google</h3>
          {place.address && <p>{place.address}</p>}
          <p className="row wrap">
            {place.rating != null && <span>Rating {place.rating.toFixed(1)}</span>}
            {place.phone && <span>{place.phone}</span>}
            {place.website && (
              <a href={place.website} target="_blank" rel="noreferrer">
                Website
              </a>
            )}
            <a href={googleMapsUrl(place)} target="_blank" rel="noreferrer">
              Open in Google Maps
            </a>
          </p>
          {place.hours_text ? (
            <ul className="hours">
              {place.hours_text.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          ) : (
            <p className="muted">No opening hours.</p>
          )}
          {photo && <img className="photo" src={photo} alt={place.name} />}
          {place.google_place_id && (
            <p className="row wrap">
              {photo === null && (
                <button onClick={showPhoto} disabled={busy}>
                  Show photo
                </button>
              )}
              <button onClick={refresh} disabled={busy}>
                Update from Google
              </button>
            </p>
          )}
        </section>

        <footer className="row between">
          <button className="danger" onClick={del}>
            Remove from trip
          </button>
          <button className="primary" onClick={onClose}>
            Done
          </button>
        </footer>
      </div>
    </Modal>
  )
}
