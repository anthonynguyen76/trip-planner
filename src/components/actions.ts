import type { PlaceDraft } from '../lib/google'
import { positionBetween, stopsOfDay } from '../lib/itinerary'
import type { TripStore } from '../lib/store'
import type { Flight, Place, TripData } from '../lib/types'

/** Adds a place to the trip. If the same Google place is already in the trip, it returns that place. */
export async function createPlace(
  store: TripStore,
  data: TripData,
  input: { draft: PlaceDraft } | { point: { lat: number; lng: number }; name: string },
): Promise<Place> {
  if ('draft' in input) {
    const same = data.places.find((p) => p.google_place_id && p.google_place_id === input.draft.google_place_id)
    if (same) return same
    return (await store.insert('places', { ...input.draft, priority: 'optional', notes: '', links: [] })) as unknown as Place
  }
  return (await store.insert('places', {
    name: input.name,
    lat: input.point.lat,
    lng: input.point.lng,
    priority: 'optional',
    notes: '',
    links: [],
  })) as unknown as Place
}

/** Adds a place to the end of a day, or before a stop. */
export async function addStop(store: TripStore, data: TripData, dayId: string, placeId: string, beforeStopId?: string) {
  const stops = stopsOfDay(data, dayId)
  const i = beforeStopId ? stops.findIndex((s) => s.id === beforeStopId) : -1
  const position = i >= 0 ? positionBetween(stops[i - 1]?.position, stops[i].position) : positionBetween(stops[stops.length - 1]?.position, undefined)
  await store.insert('stops', { day_id: dayId, place_id: placeId, position, mode: 'TRANSIT', notes: '' })
}

/**
 * Keeps the day-plan row of a flight in step with the flight:
 * on the day of the departure date, at the departure airport.
 * A new row goes in place of stops at either airport on that day, or at the end of the day.
 * On the arrival day of an overnight flight, a stop at the arrival airport is removed (the landing shows there).
 */
export async function syncFlightStop(store: TripStore, data: TripData, flight: Flight) {
  const day = data.days.find((d) => d.date === flight.dep_date)
  const row = data.stops.find((s) => s.flight_id === flight.id)
  if (!day) {
    if (row) await store.remove('stops', row.id)
    return
  }
  if (row) {
    const patch: Record<string, unknown> = {}
    if (row.place_id !== flight.from_place_id) patch.place_id = flight.from_place_id
    if (row.day_id !== day.id) {
      const others = stopsOfDay(data, day.id)
      patch.day_id = day.id
      patch.position = positionBetween(others[others.length - 1]?.position, undefined)
    }
    if (Object.keys(patch).length) await store.update('stops', row.id, patch)
    return
  }
  const airports = new Set([flight.from_place_id, flight.to_place_id])
  const dayStops = stopsOfDay(data, day.id)
  const replaced = dayStops.filter((s) => !s.flight_id && airports.has(s.place_id))
  const position = replaced.length ? replaced[0].position : positionBetween(dayStops[dayStops.length - 1]?.position, undefined)
  for (const s of replaced) await store.remove('stops', s.id)
  await store.insert('stops', { day_id: day.id, place_id: flight.from_place_id, flight_id: flight.id, position, mode: replaced[0]?.mode ?? 'TRANSIT', notes: '' })

  if (flight.arr_date !== flight.dep_date) {
    const arrDay = data.days.find((d) => d.date === flight.arr_date)
    const dup = arrDay && data.stops.filter((s) => s.day_id === arrDay.id && !s.flight_id && s.place_id === flight.to_place_id)
    for (const s of dup ?? []) await store.remove('stops', s.id)
  }
}
