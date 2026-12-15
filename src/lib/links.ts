import { formatDay } from './dates'
import type { LinkTarget, TripData } from './types'

/** Encodes a link as one select value: 'h:<id>', 'f:<id>', 'p:<id>' or ''. */
export function linkValue(t: Partial<LinkTarget>): string {
  if (t.hotel_id) return `h:${t.hotel_id}`
  if (t.flight_id) return `f:${t.flight_id}`
  if (t.place_id) return `p:${t.place_id}`
  return ''
}

export function parseLink(v: string): LinkTarget {
  const [k, id] = v.split(':')
  return { hotel_id: k === 'h' ? id : null, flight_id: k === 'f' ? id : null, place_id: k === 'p' ? id : null }
}

export interface LinkOption {
  value: string
  label: string
}

export function linkOptions(data: TripData): { hotels: LinkOption[]; flights: LinkOption[]; places: LinkOption[] } {
  const name = (id: string) => data.places.find((p) => p.id === id)?.name ?? '?'
  return {
    hotels: [...data.hotels]
      .sort((a, b) => a.check_in.localeCompare(b.check_in))
      .map((h) => ({ value: `h:${h.id}`, label: `${name(h.place_id)} (${formatDay(h.check_in)})` })),
    flights: [...data.flights]
      .sort((a, b) => a.dep_date.localeCompare(b.dep_date))
      .map((f) => ({ value: `f:${f.id}`, label: `${f.number} ${name(f.from_place_id)} → ${name(f.to_place_id)} (${formatDay(f.dep_date)})` })),
    places: [...data.places].sort((a, b) => a.name.localeCompare(b.name)).map((p) => ({ value: `p:${p.id}`, label: p.name })),
  }
}

/** Short text for a link, for example "Flight CI101". Empty when there is no link. */
export function linkLabel(t: Partial<LinkTarget>, data: TripData): string {
  const name = (id: string) => data.places.find((p) => p.id === id)?.name ?? '?'
  if (t.hotel_id) {
    const h = data.hotels.find((x) => x.id === t.hotel_id)
    return h ? name(h.place_id) : ''
  }
  if (t.flight_id) {
    const f = data.flights.find((x) => x.id === t.flight_id)
    return f ? `Flight ${f.number}` : ''
  }
  if (t.place_id) return name(t.place_id)
  return ''
}
