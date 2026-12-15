import { useEffect, type ReactNode } from 'react'
import { moneyRange, sumCosts } from '../lib/money'
import type { Category, Cost, Flight, Place, Trip } from '../lib/types'

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={wide ? 'modal wide' : 'modal'} role="dialog" aria-modal="true" aria-label={title}>
        <header>
          <h2>{title}</h2>
          <button className="icon" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  )
}

export function PlaceName({ place, compact }: { place: Place; compact?: boolean }) {
  return (
    <span className="pname">
      <span className="en">{place.name}</span>
      {place.local_name && (
        <span className="local" lang={place.local_lang ?? undefined}>
          {compact ? ' · ' : ''}
          {place.local_name}
        </span>
      )}
    </span>
  )
}

export function Dot({ color }: { color: string }) {
  return <span className="dot" style={{ background: color }} aria-hidden="true" />
}

export function categoryOf(categories: Category[], place: Place): Category | undefined {
  return categories.find((c) => c.id === place.category_id)
}

export function googleMapsUrl(place: Place): string {
  const q = encodeURIComponent(place.name)
  return place.google_place_id
    ? `https://www.google.com/maps/search/?api=1&query=${q}&query_place_id=${place.google_place_id}`
    : `https://www.google.com/maps/search/?api=1&query=${place.lat},${place.lng}`
}

/** Opens the full day in Google Maps (directions with stops). */
export function dayDirectionsUrl(places: Place[], mode: string): string | undefined {
  if (places.length < 2) return undefined
  const pt = (p: Place) => `${p.lat},${p.lng}`
  const origin = pt(places[0])
  const destination = pt(places[places.length - 1])
  const waypoints = places.slice(1, -1).map(pt).join('|')
  const travelmode = mode === 'WALKING' ? 'walking' : mode === 'DRIVING' ? 'driving' : 'transit'
  return `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${destination}${waypoints ? `&waypoints=${encodeURIComponent(waypoints)}` : ''}&travelmode=${travelmode}`
}

export const flightLabel = (f: Flight) => [f.number, f.airline].filter(Boolean).join(' · ')

/** One line with the costs that link to a place, hotel or flight. */
export function LinkedCosts({ costs, trip }: { costs: Cost[]; trip: Trip }) {
  if (!costs.length) return null
  const t = sumCosts(costs, trip)
  const parts = [
    t.actual ? `paid ${moneyRange({ low: t.actual, high: t.actual }, trip.home_currency)}` : '',
    t.estimate.high ? `estimate ${moneyRange(t.estimate, trip.home_currency)}` : '',
  ].filter(Boolean)
  return (
    <p className="small muted">
      Costs ({costs.length}): {parts.join(' · ') || 'no amounts yet'}
    </p>
  )
}
