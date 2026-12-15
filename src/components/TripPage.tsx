import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { formatDay, today } from '../lib/dates'
import { placeFromGoogle, type PlaceDraft } from '../lib/google'
import { buildDay, scheduledPlaceIds } from '../lib/itinerary'
import { useTripStore } from '../lib/store'
import type { Mode, Place, TripData } from '../lib/types'
import type { Picked } from './AddPlaceBox'
import { addStop, createPlace } from './actions'
import { DayPanel } from './DayPanel'
import { BookingsPanel } from './BookingsPanel'
import { ChecklistPanel } from './ChecklistPanel'
import { CostsPanel } from './CostsPanel'
import { IdeasPanel } from './IdeasPanel'
import { PlaceEditor } from './PlaceEditor'
import { TripMap, type MapClick, type MapMarker, type MapPath } from './TripMap'
import { TripSettings } from './TripSettings'
import { categoryOf, Modal, PlaceName } from './ui'

type Tab = 'day' | 'ideas' | 'bookings' | 'costs' | 'checklist' | 'settings'
const TABS: { id: Tab; label: string }[] = [
  { id: 'day', label: 'Days' },
  { id: 'ideas', label: 'Places' },
  { id: 'bookings', label: 'Bookings' },
  { id: 'costs', label: 'Costs' },
  { id: 'checklist', label: 'Checklist' },
  { id: 'settings', label: 'Trip' },
]
const MODE_COLOR: Record<Mode, string> = { TRANSIT: '#1d4ed8', WALKING: '#15803d', DRIVING: '#c2410c' }
const FLIGHT_COLOR = '#7c3aed'

/** Bounds of the trip's places, so that Google search prefers results near them. */
function tripBounds(data: TripData): google.maps.LatLngBoundsLiteral | undefined {
  if (!data.places.length) return undefined
  const lats = data.places.map((p) => p.lat)
  const lngs = data.places.map((p) => p.lng)
  return { south: Math.min(...lats) - 0.2, north: Math.max(...lats) + 0.2, west: Math.min(...lngs) - 0.2, east: Math.max(...lngs) + 0.2 }
}

export function TripPage({ myEmail }: { myEmail: string }) {
  const { id = '' } = useParams()
  const store = useTripStore(id)
  const { data, error, loading, setError } = store
  const [params, setParams] = useSearchParams()
  const asked = params.get('tab')
  // 'hotels' is the phase 1 name of the Bookings tab. Old links still work.
  const tab: Tab = asked === 'hotels' ? 'bookings' : TABS.some((t) => t.id === asked) ? (asked as Tab) : 'day'
  const [openPlace, setOpenPlace] = useState<string | null>(null)
  const [view, setView] = useState<'list' | 'map'>('list')
  const [showIdeas, setShowIdeas] = useState(false)
  const [mapAdd, setMapAdd] = useState<MapClick | null>(null)
  const [ideaFilter, setIdeaFilter] = useState<{ cat: string; show: 'ideas' | 'all' }>({ cat: '', show: 'ideas' })

  const setParam = (k: string, v: string) => {
    const next = new URLSearchParams(params)
    next.set(k, v)
    setParams(next, { replace: true })
  }

  const day = useMemo(() => {
    if (!data?.days.length) return undefined
    const want = params.get('day')
    return data.days.find((d) => d.id === want) ?? data.days.find((d) => d.date === today()) ?? data.days[0]
  }, [data, params])

  const nodes = useMemo(() => (data && day ? buildDay(data, day) : []), [data, day])
  const bias = useMemo(() => (data ? tripBounds(data) : undefined), [data])

  const makePlace = useCallback(
    async (p: Picked): Promise<Place | undefined> => {
      if (!data) return
      if (p.draft) return createPlace(store, data, { draft: p.draft })
      setMapAdd({ lat: p.point.lat, lng: p.point.lng })
      return undefined
    },
    [data, store],
  )

  const onPicked = useCallback(
    async (p: Picked, dayId?: string) => {
      if (!data) return
      if (p.point) {
        setMapAdd({ lat: p.point.lat, lng: p.point.lng })
        return
      }
      const place = await createPlace(store, data, { draft: p.draft })
      if (dayId) await addStop(store, data, dayId, place.id)
    },
    [data, store],
  )

  if (error && !data)
    return (
      <div className="center-page">
        <p className="err">{error}</p>
        <Link to="/">Back to trips</Link>
      </div>
    )
  if (loading && !data) return <div className="center-page muted">Loading the trip…</div>
  if (!data) return null

  // ------------------------------------------------ map content
  const markers: MapMarker[] = []
  const paths: MapPath[] = []
  const scheduled = scheduledPlaceIds(data)
  const colorOf = (p: Place) => categoryOf(data.categories, p)?.color ?? '#6b7280'
  const ideaMarkers = (dim: boolean) =>
    data.places
      .filter((p) => !scheduled.has(p.id))
      .forEach((p) => markers.push({ id: p.id, lat: p.lat, lng: p.lng, kind: 'idea', color: dim ? '#9ca3af' : colorOf(p), title: p.name }))
  const hotelMarkers = () =>
    data.hotels.forEach((h) => {
      const p = data.places.find((x) => x.id === h.place_id)
      if (p && !markers.some((m) => m.id === p.id)) markers.push({ id: p.id, lat: p.lat, lng: p.lng, kind: 'hotel', label: 'H', color: '#111827', title: p.name })
    })

  const placeOf = (id: string) => data.places.find((x) => x.id === id)
  const flightArc = (f: (typeof data.flights)[number]) => {
    const from = placeOf(f.from_place_id)
    const to = placeOf(f.to_place_id)
    if (from && to) paths.push({ id: `fl:${f.id}`, path: [from, to], color: FLIGHT_COLOR, flight: true })
  }
  const airportMarker = (p: Place) => {
    if (!markers.some((m) => m.id === p.id))
      markers.push({ id: p.id, lat: p.lat, lng: p.lng, kind: 'airport', label: '✈', color: FLIGHT_COLOR, title: p.name, selected: openPlace === p.id })
  }
  const allFlights = () =>
    data.flights.forEach((f) => {
      flightArc(f)
      ;[placeOf(f.from_place_id), placeOf(f.to_place_id)].forEach((p) => p && airportMarker(p))
    })

  if (tab === 'day' && day) {
    nodes.forEach((n, i) => {
      if (n.kind === 'flight' || n.kind === 'landing') {
        airportMarker(n.place)
        if (n.kind === 'flight') {
          flightArc(n.flight!)
          const to = placeOf(n.flight!.to_place_id)
          if (to) airportMarker(to)
        } else if (n.flight!.dep_date < day.date) flightArc(n.flight!)
      } else if (!markers.some((m) => m.id === n.place.id))
        markers.push({
          id: n.place.id,
          lat: n.place.lat,
          lng: n.place.lng,
          kind: n.kind,
          label: n.kind === 'hotel' ? 'H' : String(n.index),
          color: n.kind === 'hotel' ? '#111827' : colorOf(n.place),
          title: n.place.name,
          selected: openPlace === n.place.id,
        })
      if (n.legIn && i > 0) {
        const from = nodes[i - 1].place
        const leg = n.legIn.leg
        const color = MODE_COLOR[n.legIn.mode]
        if (leg?.path?.length) paths.push({ id: n.key, path: leg.path.map(([lat, lng]) => ({ lat, lng })), color })
        else paths.push({ id: n.key, path: [from, n.place], color, dashed: true })
      }
    })
    if (showIdeas) ideaMarkers(true)
  } else if (tab === 'ideas') {
    const all = ideaFilter.show === 'all'
    data.places
      .filter((p) => all || !scheduled.has(p.id))
      .filter((p) => !ideaFilter.cat || (ideaFilter.cat === 'none' ? !p.category_id : p.category_id === ideaFilter.cat))
      .forEach((p) => markers.push({ id: p.id, lat: p.lat, lng: p.lng, kind: 'place', color: colorOf(p), title: p.name, selected: openPlace === p.id }))
    hotelMarkers()
  } else if (tab === 'bookings') {
    hotelMarkers()
    allFlights()
  } else {
    hotelMarkers()
    if (tab === 'settings') ideaMarkers(false)
  }

  const fitKey = `${tab}|${day?.id ?? ''}|${tab === 'ideas' ? JSON.stringify(ideaFilter) : ''}|${markers.length > 0}`
  const place = openPlace ? data.places.find((p) => p.id === openPlace) : undefined

  return (
    <div className={`trip view-${view}`}>
      <header className="topbar">
        <Link to="/" className="back" aria-label="All trips">
          ‹ Trips
        </Link>
        <h1 title={data.trip.name}>{data.trip.name}</h1>
        <nav className="tabs" aria-label="Sections">
          {TABS.map((t) => (
            <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => setParam('tab', t.id)} aria-current={tab === t.id}>
              {t.label}
            </button>
          ))}
        </nav>
      </header>

      {error && (
        <div className="banner err" role="alert">
          {error}{' '}
          <button className="link-btn" onClick={() => setError(null)}>
            Close
          </button>
        </div>
      )}

      <main className="split">
        <section className="panel">
          {tab === 'day' && day && (
            <DayPanel
              store={store}
              data={data}
              day={day}
              nodes={nodes}
              onSelectDay={(d) => setParam('day', d)}
              onOpenPlace={setOpenPlace}
              onOpenBookings={() => setParam('tab', 'bookings')}
              onPicked={onPicked}
              bias={bias}
            />
          )}
          {tab === 'ideas' && (
            <IdeasPanel
              store={store}
              data={data}
              onOpenPlace={setOpenPlace}
              onPicked={(p) => onPicked(p)}
              bias={bias}
              filter={ideaFilter}
              setFilter={setIdeaFilter}
            />
          )}
          {tab === 'bookings' && <BookingsPanel store={store} data={data} onOpenPlace={setOpenPlace} makePlace={makePlace} bias={bias} />}
          {tab === 'costs' && <CostsPanel store={store} data={data} />}
          {tab === 'checklist' && <ChecklistPanel store={store} data={data} onOpenPlace={setOpenPlace} />}
          {tab === 'settings' && <TripSettings store={store} data={data} myEmail={myEmail} />}
        </section>

        <section className="mapwrap">
          <TripMap
            markers={markers}
            paths={paths}
            fitKey={fitKey}
            onMarkerClick={(pid) => setOpenPlace(pid)}
            onMapClick={(c) => {
              const known = c.placeId && data.places.find((p) => p.google_place_id === c.placeId)
              if (known) setOpenPlace(known.id)
              else setMapAdd(c)
            }}
          />
          {tab === 'day' && (
            <label className="map-toggle">
              <input type="checkbox" checked={showIdeas} onChange={(e) => setShowIdeas(e.target.checked)} /> Show ideas
            </label>
          )}
        </section>
      </main>

      <button className="view-switch primary" onClick={() => setView(view === 'list' ? 'map' : 'list')}>
        {view === 'list' ? 'Map' : 'List'}
      </button>

      {place && <PlaceEditor store={store} data={data} place={place} onClose={() => setOpenPlace(null)} />}
      {mapAdd && (
        <MapAddDialog
          click={mapAdd}
          dayLabel={tab === 'day' && day ? formatDay(day.date) : undefined}
          onClose={() => setMapAdd(null)}
          onAdd={async (input, toDay) => {
            const p = await createPlace(store, data, input)
            if (toDay && day) await addStop(store, data, day.id, p.id)
            setMapAdd(null)
            setOpenPlace(p.id)
          }}
        />
      )}
    </div>
  )
}

function MapAddDialog({
  click,
  dayLabel,
  onClose,
  onAdd,
}: {
  click: MapClick
  dayLabel?: string
  onClose: () => void
  onAdd: (input: { draft: PlaceDraft } | { point: { lat: number; lng: number }; name: string }, toDay: boolean) => Promise<void>
}) {
  const [draft, setDraft] = useState<PlaceDraft | null>(null)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(!!click.placeId)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    if (!click.placeId) return
    placeFromGoogle(click.placeId)
      .then(setDraft)
      .catch((e) => setErr((e as Error).message))
      .finally(() => setBusy(false))
  }, [click.placeId])

  const input = draft ? { draft } : { point: { lat: click.lat, lng: click.lng }, name: name.trim() }
  const ok = !!draft || name.trim().length > 0
  const add = async (toDay: boolean) => {
    setBusy(true)
    try {
      await onAdd(input, toDay)
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Modal title="Add this place?" onClose={onClose}>
      {busy && !draft && <p className="muted">Getting place details…</p>}
      {draft && (
        <p>
          <PlaceName place={{ ...draft, id: '', trip_id: '', category_id: null, priority: 'optional', notes: '', links: [] }} />
          <br />
          <span className="muted small">{draft.address}</span>
        </p>
      )}
      {!click.placeId && (
        <label>
          Name of this point
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="For example Meeting point" />
        </label>
      )}
      {err && <p className="err small">{err}</p>}
      <div className="row wrap">
        <button className="primary" disabled={!ok || busy} onClick={() => add(false)}>
          Add to ideas
        </button>
        {dayLabel && (
          <button className="primary" disabled={!ok || busy} onClick={() => add(true)}>
            Add to {dayLabel}
          </button>
        )}
        <button onClick={onClose}>Cancel</button>
      </div>
    </Modal>
  )
}
