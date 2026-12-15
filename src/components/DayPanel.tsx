import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Fragment, useEffect, useRef } from 'react'
import { formatDay, formatDuration, minToTime } from '../lib/dates'
import { computeRoute } from '../lib/google'
import { AIRPORT_BUFFER_MIN, groundSegments, missingLegs, positionBetween, scheduledPlaceIds, stopsOfDay, type DayNode } from '../lib/itinerary'
import { byDate, moneyRange, sumCosts } from '../lib/money'
import type { TripStore } from '../lib/store'
import { MODES, type Day, type Mode, type Place, type TripData } from '../lib/types'
import { AddPlaceBox, type Picked } from './AddPlaceBox'
import { addStop } from './actions'
import { categoryOf, dayDirectionsUrl, Dot, flightLabel, PlaceName } from './ui'

const DURATIONS = [15, 30, 45, 60, 90, 120, 150, 180, 240, 300, 360, 480, 600]
const durLabel = (m: number) => (m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60}` : `${m / 60} h`)

interface Props {
  store: TripStore
  data: TripData
  day: Day
  nodes: DayNode[]
  onSelectDay: (id: string) => void
  onOpenPlace: (id: string) => void
  onOpenBookings: () => void
  onPicked: (p: Picked, dayId?: string) => Promise<void>
  bias?: google.maps.LatLngBoundsLiteral
}

/** Computes the routes that this day needs and keeps them in the database. */
function useLegFiller(store: TripStore, data: TripData, day: Day, nodes: DayNode[]) {
  const asked = useRef(new Set<string>())
  useEffect(() => {
    const todo = missingLegs(nodes, data).filter((l) => !asked.current.has(`${l.origin.id}|${l.dest.id}|${l.mode}`))
    if (!todo.length) return
    let stop = false
    ;(async () => {
      for (const l of todo) {
        if (stop) return
        const key = `${l.origin.id}|${l.dest.id}|${l.mode}`
        asked.current.add(key)
        const [y, m, d] = day.date.split('-').map(Number)
        const offset = l.origin.utc_offset_min ?? 0
        const depart = new Date(Date.UTC(y, m - 1, d) + ((l.depart ?? 600) - offset) * 60_000)
        const r = await computeRoute(l.origin, l.dest, l.mode, depart)
        await store.saveLeg({ origin_place_id: l.origin.id, dest_place_id: l.dest.id, mode: l.mode, ...r })
      }
    })()
    return () => {
      stop = true
    }
  }, [nodes, data, day.date, store])
}

function LegRow({ node, onMode }: { node: DayNode; onMode: (m: Mode) => void }) {
  if (!node.legIn) return null
  const { leg, mode } = node.legIn
  return (
    <li className="leg">
      <select value={mode} onChange={(e) => onMode(e.target.value as Mode)} aria-label="Travel mode">
        {MODES.map((m) => (
          <option key={m.value} value={m.value}>
            {m.label}
          </option>
        ))}
      </select>
      <span className="muted small">
        {!leg
          ? 'Getting route…'
          : leg.status === 'no_route'
            ? 'No route found. Try a different mode.'
            : `${formatDuration(leg.duration_s ?? 0)} · ${((leg.distance_m ?? 0) / 1000).toFixed(1)} km`}
      </span>
    </li>
  )
}

function HotelRow({ node, label }: { node: DayNode; label: string }) {
  return (
    <li className="node hotel-node">
      <span className="badge hotel">H</span>
      <div className="grow">
        <span className="muted small">{label}</span>
        <PlaceName place={node.place} compact />
      </div>
    </li>
  )
}

function FlightRow({ node, data, onEdit }: { node: DayNode; data: TripData; onEdit: () => void }) {
  const s = node.stop!
  const f = node.flight!
  const to = data.places.find((p) => p.id === f.to_place_id)
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: s.id })
  const style = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1 }
  return (
    <li ref={setNodeRef} style={style} className="node flight-node">
      <button className="handle" {...attributes} {...listeners} aria-label={`Drag flight ${f.number}`}>
        ⋮⋮
      </button>
      <span className="badge flight" aria-hidden="true">
        ✈
      </span>
      <div className="grow">
        <strong>{flightLabel(f)}</strong>
        <div>
          <PlaceName place={node.place} compact /> → {to ? <PlaceName place={to} compact /> : '?'}
        </div>
        <div className="row wrap small">
          <span>Departs {f.dep_time ? f.dep_time.slice(0, 5) : '(no time)'}</span>
          {node.arrive !== undefined && <span className="muted">at the airport about {minToTime(node.arrive)}</span>}
          {f.arr_date !== f.dep_date && <span className="muted">lands {formatDay(f.arr_date)}</span>}
        </div>
        {node.tight !== undefined && (
          <span className="warn small">
            Only {node.tight} min at the airport before departure. Plan {AIRPORT_BUFFER_MIN / 60} h or more.
          </span>
        )}
      </div>
      <div className="stop-actions">
        <button className="link-btn small" onClick={onEdit}>
          Edit flight
        </button>
      </div>
    </li>
  )
}

function LandingRow({ node, day }: { node: DayNode; day: Day }) {
  const f = node.flight!
  return (
    <li className="node landing-node">
      <span className="badge flight" aria-hidden="true">
        ✈
      </span>
      <div className="grow">
        <span className="muted small">
          {f.number} lands{f.dep_date !== day.date ? ` (left ${formatDay(f.dep_date)})` : ''} at {f.arr_time ? f.arr_time.slice(0, 5) : '(no time)'}, local time
        </span>
        <PlaceName place={node.place} compact />
      </div>
    </li>
  )
}

function StopRow({ node, data, store, onOpen }: { node: DayNode; data: TripData; store: TripStore; onOpen: () => void }) {
  const s = node.stop!
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: s.id })
  const cat = categoryOf(data.categories, node.place)
  const style = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1 }
  const upd = (patch: Record<string, unknown>) => store.update('stops', s.id, patch)

  const moveTo = (dayId: string) => {
    const others = stopsOfDay(data, dayId)
    upd({ day_id: dayId, position: positionBetween(others[others.length - 1]?.position, undefined) })
  }

  return (
    <li ref={setNodeRef} style={style} className="node stop-node">
      <button className="handle" {...attributes} {...listeners} aria-label={`Drag ${node.place.name}`}>
        ⋮⋮
      </button>
      <span className="badge" style={{ background: cat?.color ?? 'var(--accent)' }}>
        {node.index}
      </span>
      <div className="grow">
        <button className="link-btn pbtn" onClick={onOpen}>
          <PlaceName place={node.place} />
        </button>
        <div className="row wrap times">
          <label className="inline small">
            Start
            <input
              type="time"
              value={s.start_time?.slice(0, 5) ?? ''}
              onChange={(e) => upd({ start_time: e.target.value || null })}
            />
          </label>
          {!s.start_time && node.start !== undefined && <span className="muted small">about {minToTime(node.start)}</span>}
          <label className="inline small">
            Stay
            <select value={s.duration_min ?? ''} onChange={(e) => upd({ duration_min: e.target.value ? Number(e.target.value) : null })}>
              <option value="">–</option>
              {DURATIONS.map((m) => (
                <option key={m} value={m}>
                  {durLabel(m)}
                </option>
              ))}
            </select>
          </label>
          {node.end !== undefined && <span className="muted small">to {minToTime(node.end)}</span>}
        </div>
        <div className="row wrap">
          {node.late && <span className="warn small">Arrives {node.late} min after the start time</span>}
          {node.hours === 'closed' && <span className="warn small">Closed at this time</span>}
          {node.place.priority === 'must' && <span className="tag small">Must see</span>}
        </div>
      </div>
      <div className="stop-actions">
        <select value="" onChange={(e) => e.target.value && moveTo(e.target.value)} aria-label="Move to another day" className="small">
          <option value="">Move…</option>
          {data.days
            .filter((d) => d.id !== s.day_id)
            .map((d) => (
              <option key={d.id} value={d.id}>
                {formatDay(d.date)}
              </option>
            ))}
        </select>
        <button className="link-btn small" onClick={() => store.remove('stops', s.id)}>
          Remove
        </button>
      </div>
    </li>
  )
}

function IdeaChip({ place, color, onAdd, onOpen }: { place: Place; color: string; onAdd: () => void; onOpen: () => void }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: `idea:${place.id}` })
  const style = { transform: CSS.Translate.toString(transform), opacity: isDragging ? 0.6 : 1, zIndex: isDragging ? 10 : undefined }
  return (
    <li ref={setNodeRef} style={style} className="idea-chip">
      <button className="handle" {...attributes} {...listeners} aria-label={`Drag ${place.name} into the day`}>
        ⋮⋮
      </button>
      <Dot color={color} />
      <button className="link-btn grow left" onClick={onOpen}>
        <PlaceName place={place} compact />
      </button>
      <button className="small" onClick={onAdd} aria-label={`Add ${place.name} to this day`}>
        + Add
      </button>
    </li>
  )
}

function EndDrop() {
  const { setNodeRef, isOver } = useDroppable({ id: 'end' })
  return (
    <li ref={setNodeRef} className={isOver ? 'drop over' : 'drop'}>
      Drop here to add at the end
    </li>
  )
}

export function DayPanel({ store, data, day, nodes, onSelectDay, onOpenPlace, onOpenBookings, onPicked, bias }: Props) {
  useLegFiller(store, data, day, nodes)
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const stops = stopsOfDay(data, day.id)
  const scheduled = scheduledPlaceIds(data)
  const ideas = data.places
    .filter((p) => !scheduled.has(p.id))
    .sort((a, b) => (a.priority === b.priority ? a.name.localeCompare(b.name) : a.priority === 'must' ? -1 : 1))

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over) return
    const aid = String(active.id)
    const oid = String(over.id)
    if (aid.startsWith('idea:')) {
      addStop(store, data, day.id, aid.slice(5), oid === 'end' ? undefined : oid)
      return
    }
    if (aid === oid) return
    const from = stops.findIndex((s) => s.id === aid)
    const to = oid === 'end' ? stops.length - 1 : stops.findIndex((s) => s.id === oid)
    if (from < 0 || to < 0) return
    const order = arrayMove(stops, from, to)
    store.update('stops', aid, { position: positionBetween(order[to - 1]?.position, order[to + 1]?.position) })
  }

  const setMode = (node: DayNode, mode: Mode) =>
    node.stop ? store.update('stops', node.stop.id, { mode }) : store.update('days', day.id, { end_mode: mode })

  const segments = groundSegments(nodes)
  const dirUrls = segments.map((seg) => dayDirectionsUrl(seg, stops[0]?.mode ?? 'TRANSIT')).filter(Boolean) as string[]
  const idx = data.days.findIndex((d) => d.id === day.id)
  const flightDates = new Set(data.flights.flatMap((f) => [f.dep_date, f.arr_date]))
  const dayCosts = byDate(data).get(day.date) ?? []
  const dayTotal = sumCosts(dayCosts, data.trip)

  return (
    <div className="daypanel">
      <nav className="daystrip" aria-label="Days">
        {data.days.map((d) => {
          const n = data.stops.filter((s) => s.day_id === d.id).length
          return (
            <button key={d.id} className={d.id === day.id ? 'daychip on' : 'daychip'} onClick={() => onSelectDay(d.id)} aria-current={d.id === day.id}>
              <strong>
                {formatDay(d.date)}
                {flightDates.has(d.date) ? ' ✈' : ''}
              </strong>
              <span className="small">{d.title || (n ? `${n} stops` : 'Free')}</span>
            </button>
          )
        })}
      </nav>

      <div className="dayhead">
        <div className="row between">
          <button className="icon" disabled={idx <= 0} onClick={() => onSelectDay(data.days[idx - 1].id)} aria-label="Day before">
            ‹
          </button>
          <h2>{formatDay(day.date)}</h2>
          <button className="icon" disabled={idx >= data.days.length - 1} onClick={() => onSelectDay(data.days[idx + 1].id)} aria-label="Next day">
            ›
          </button>
        </div>
        <input
          key={`t${day.id}`}
          className="title-input"
          placeholder="Title, for example Ueno and Ikebukuro"
          defaultValue={day.title}
          onBlur={(e) => e.target.value !== day.title && store.update('days', day.id, { title: e.target.value })}
        />
        <textarea
          key={`n${day.id}`}
          rows={2}
          placeholder="Day note"
          defaultValue={day.note}
          onBlur={(e) => e.target.value !== day.note && store.update('days', day.id, { note: e.target.value })}
        />
        {dayCosts.length > 0 && (
          <p className="muted small">
            Costs on this day: {dayCosts.length} item{dayCosts.length > 1 ? 's' : ''}, expected {moneyRange(dayTotal.expected, data.trip.home_currency)}
            {dayTotal.noRate ? ` (${dayTotal.noRate} without an exchange rate)` : ''}
          </p>
        )}
      </div>

      <AddPlaceBox placeholder="Add a stop: search or paste a Google Maps link" bias={bias} onPicked={(p) => onPicked(p, day.id)} />

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={stops.map((s) => s.id)} strategy={verticalListSortingStrategy}>
          <ol className="nodes">
            {nodes.map((n) => (
              <Fragment key={n.key}>
                <LegRow node={n} onMode={(m) => setMode(n, m)} />
                {n.kind === 'hotel' ? (
                  <HotelRow node={n} label={n.key === 'start' ? 'Start' : 'End'} />
                ) : n.kind === 'flight' ? (
                  <FlightRow node={n} data={data} onEdit={onOpenBookings} />
                ) : n.kind === 'landing' ? (
                  <LandingRow node={n} day={day} />
                ) : (
                  <StopRow node={n} data={data} store={store} onOpen={() => onOpenPlace(n.place.id)} />
                )}
              </Fragment>
            ))}
            {!nodes.some((n) => n.key === 'end') && !nodes.some((n) => n.kind === 'flight' && n.flight!.arr_date > day.date) && day.date < data.trip.end_date && (
              <li className="muted small node">No hotel for this night.</li>
            )}
            <EndDrop />
          </ol>
        </SortableContext>

        {dirUrls.length > 0 && (
          <p className="row wrap">
            {dirUrls.map((u, i) => (
              <a key={u} href={u} target="_blank" rel="noreferrer">
                {dirUrls.length === 1 ? 'Open this day in Google Maps' : i === 0 ? 'Google Maps: before the flight' : 'Google Maps: after the landing'}
              </a>
            ))}
          </p>
        )}

        <section className="tray">
          <h3>
            Ideas <span className="muted small">({ideas.length}) drag into the day, or press Add</span>
          </h3>
          <ul>
            {ideas.map((p) => (
              <IdeaChip
                key={p.id}
                place={p}
                color={categoryOf(data.categories, p)?.color ?? '#9ca3af'}
                onAdd={() => addStop(store, data, day.id, p.id)}
                onOpen={() => onOpenPlace(p.id)}
              />
            ))}
          </ul>
        </section>
      </DndContext>
    </div>
  )
}
