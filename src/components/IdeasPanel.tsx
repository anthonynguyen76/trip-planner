import { useState } from 'react'
import { formatDay } from '../lib/dates'
import { scheduledPlaceIds } from '../lib/itinerary'
import type { TripStore } from '../lib/store'
import type { TripData } from '../lib/types'
import { AddPlaceBox, type Picked } from './AddPlaceBox'
import { addStop } from './actions'
import { categoryOf, Dot, PlaceName } from './ui'

interface Props {
  store: TripStore
  data: TripData
  onOpenPlace: (id: string) => void
  onPicked: (p: Picked) => Promise<void>
  bias?: google.maps.LatLngBoundsLiteral
  filter: { cat: string; show: 'ideas' | 'all' }
  setFilter: (f: { cat: string; show: 'ideas' | 'all' }) => void
}

export function IdeasPanel({ store, data, onOpenPlace, onPicked, bias, filter, setFilter }: Props) {
  const [query, setQuery] = useState('')
  const scheduled = scheduledPlaceIds(data)
  const q = query.trim().toLowerCase()
  const list = data.places
    .filter((p) => filter.show === 'all' || !scheduled.has(p.id))
    .filter((p) => !filter.cat || (filter.cat === 'none' ? !p.category_id : p.category_id === filter.cat))
    .filter((p) => !q || p.name.toLowerCase().includes(q) || (p.local_name ?? '').includes(query.trim()) || p.notes.toLowerCase().includes(q))
    .sort((a, b) => (a.priority === b.priority ? a.name.localeCompare(b.name) : a.priority === 'must' ? -1 : 1))

  return (
    <div className="panel-pad">
      <AddPlaceBox placeholder="Add an idea: search or paste a Google Maps link" bias={bias} onPicked={onPicked} />
      <p className="muted small">You can also click a place on the map.</p>

      <div className="row wrap filters">
        <div className="seg" role="group" aria-label="Show">
          <button className={filter.show === 'ideas' ? 'on' : ''} onClick={() => setFilter({ ...filter, show: 'ideas' })}>
            Ideas
          </button>
          <button className={filter.show === 'all' ? 'on' : ''} onClick={() => setFilter({ ...filter, show: 'all' })}>
            All places
          </button>
        </div>
        <select value={filter.cat} onChange={(e) => setFilter({ ...filter, cat: e.target.value })} aria-label="Category">
          <option value="">All categories</option>
          {data.categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
          <option value="none">No category</option>
        </select>
        <input type="search" placeholder="Filter" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Filter by text" />
      </div>

      <ul className="plist">
        {list.map((p) => {
          const cat = categoryOf(data.categories, p)
          const days = data.stops.filter((s) => s.place_id === p.id).map((s) => data.days.find((d) => d.id === s.day_id)?.date)
          return (
            <li key={p.id}>
              <Dot color={cat?.color ?? '#9ca3af'} />
              <button className="link-btn grow left" onClick={() => onOpenPlace(p.id)}>
                <PlaceName place={p} />
                <span className="muted small">
                  {cat?.name ?? 'No category'}
                  {p.priority === 'must' ? ' · Must see' : ''}
                  {days.length ? ` · ${days.filter(Boolean).map((d) => formatDay(d!)).join(', ')}` : ''}
                  {data.hotels.some((h) => h.place_id === p.id) ? ' · Hotel' : ''}
                </span>
              </button>
              <select value="" onChange={(e) => e.target.value && addStop(store, data, e.target.value, p.id)} aria-label={`Add ${p.name} to a day`} className="small">
                <option value="">+ Day</option>
                {data.days.map((d) => (
                  <option key={d.id} value={d.id}>
                    {formatDay(d.date)}
                    {d.title ? ` · ${d.title}` : ''}
                  </option>
                ))}
              </select>
            </li>
          )
        })}
        {list.length === 0 && <li className="muted">No places here yet.</li>}
      </ul>
    </div>
  )
}
