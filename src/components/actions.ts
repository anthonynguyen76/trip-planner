import type { PlaceDraft } from '../lib/google'
import { positionBetween, stopsOfDay } from '../lib/itinerary'
import type { TripStore } from '../lib/store'
import type { Place, TripData } from '../lib/types'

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
