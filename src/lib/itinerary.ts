import { dayHotels, timeToMin, weekday } from './dates'
import { checkHours, type HoursCheck } from './hours'
import type { Day, Hotel, Leg, Mode, Place, Stop, TripData } from './types'

export interface DayNode {
  key: string
  kind: 'hotel' | 'stop'
  place: Place
  stop?: Stop
  hotel?: Hotel
  /** Number on the pin (stops only). */
  index?: number
  /** Leg that arrives at this node from the node before it. */
  legIn?: { mode: Mode; leg?: Leg; originId: string }
  /** Minutes after midnight. */
  arrive?: number
  start?: number
  end?: number
  late?: number
  hours?: HoursCheck
}

export function stopsOfDay(data: TripData, dayId: string): Stop[] {
  return data.stops.filter((s) => s.day_id === dayId).sort((a, b) => a.position - b.position)
}

export function findLeg(legs: Leg[], originId: string, destId: string, mode: Mode): Leg | undefined {
  return legs.find((l) => l.origin_place_id === originId && l.dest_place_id === destId && l.mode === mode)
}

/** Hotel at the start, the stops in order, hotel at the end, with legs and times. */
export function buildDay(data: TripData, day: Day): DayNode[] {
  const byId = new Map(data.places.map((p) => [p.id, p]))
  const { start, end } = dayHotels(data.hotels, day.date)
  const nodes: DayNode[] = []

  const startPlace = start && byId.get(start.place_id)
  if (start && startPlace) nodes.push({ key: 'start', kind: 'hotel', place: startPlace, hotel: start })

  stopsOfDay(data, day.id).forEach((s, i) => {
    const place = byId.get(s.place_id)
    if (place) nodes.push({ key: s.id, kind: 'stop', place, stop: s, index: i + 1 })
  })

  const endPlace = end && byId.get(end.place_id)
  if (end && endPlace) nodes.push({ key: 'end', kind: 'hotel', place: endPlace, hotel: end })

  const wd = weekday(day.date)
  let clock: number | undefined
  nodes.forEach((n, i) => {
    if (i > 0) {
      const prev = nodes[i - 1]
      const mode = n.kind === 'stop' ? n.stop!.mode : day.end_mode
      if (prev.place.id !== n.place.id) {
        n.legIn = { mode, leg: findLeg(data.legs, prev.place.id, n.place.id, mode), originId: prev.place.id }
      }
      const legMin = n.legIn?.leg?.duration_s != null ? n.legIn.leg.duration_s / 60 : n.legIn ? undefined : 0
      if (clock !== undefined && legMin !== undefined) n.arrive = clock + legMin
    }
    if (n.kind === 'stop') {
      const s = n.stop!
      const fixed = timeToMin(s.start_time)
      n.start = fixed ?? n.arrive
      if (fixed != null && n.arrive !== undefined && n.arrive > fixed + 1) n.late = Math.round(n.arrive - fixed)
      if (n.start !== undefined && s.duration_min != null) n.end = n.start + s.duration_min
      if (n.start !== undefined) n.hours = checkHours(n.place.hours, wd, n.start, n.end ?? n.start + 1)
      clock = n.end
    } else {
      clock = undefined
    }
  })
  return nodes
}

/** Legs of a day that are not in the cache yet. */
export function missingLegs(nodes: DayNode[], data: TripData): { origin: Place; dest: Place; mode: Mode; depart?: number }[] {
  const byId = new Map(data.places.map((p) => [p.id, p]))
  const out: { origin: Place; dest: Place; mode: Mode; depart?: number }[] = []
  nodes.forEach((n, i) => {
    if (!n.legIn || n.legIn.leg) return
    const origin = byId.get(n.legIn.originId)
    if (origin) out.push({ origin, dest: n.place, mode: n.legIn.mode, depart: nodes[i - 1]?.end })
  })
  return out
}

/** Place IDs that are on a day or are a hotel. Other places are ideas. */
export function scheduledPlaceIds(data: TripData): Set<string> {
  return new Set([...data.stops.map((s) => s.place_id), ...data.hotels.map((h) => h.place_id)])
}

/** Position between two neighbors, for drag and drop without a renumber. */
export function positionBetween(before?: number, after?: number): number {
  if (before === undefined && after === undefined) return 1
  if (before === undefined) return after! - 1
  if (after === undefined) return before + 1
  return (before + after) / 2
}
