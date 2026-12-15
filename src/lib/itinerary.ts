import { dayHotels, timeToMin, weekday } from './dates'
import { checkHours, type HoursCheck } from './hours'
import type { Day, Flight, Hotel, Leg, Mode, Place, Stop, TripData } from './types'

/** The day plan warns when the group reaches the airport less than this many minutes before departure. */
export const AIRPORT_BUFFER_MIN = 120

export interface DayNode {
  key: string
  /** 'flight' is at the departure airport. 'landing' is at the arrival airport. */
  kind: 'hotel' | 'stop' | 'flight' | 'landing'
  place: Place
  stop?: Stop
  hotel?: Hotel
  flight?: Flight
  /** Number on the pin (stops only). */
  index?: number
  /** Leg that arrives at this node from the node before it. */
  legIn?: { mode: Mode; leg?: Leg; originId: string }
  /** Minutes after midnight. */
  arrive?: number
  start?: number
  end?: number
  late?: number
  /** Flights only: minutes between arrival at the airport and departure, when less than AIRPORT_BUFFER_MIN. */
  tight?: number
  hours?: HoursCheck
}

export function stopsOfDay(data: TripData, dayId: string): Stop[] {
  return data.stops.filter((s) => s.day_id === dayId).sort((a, b) => a.position - b.position)
}

export function findLeg(legs: Leg[], originId: string, destId: string, mode: Mode): Leg | undefined {
  return legs.find((l) => l.origin_place_id === originId && l.dest_place_id === destId && l.mode === mode)
}

/**
 * Hotel at the start, the stops in order, hotel at the end, with legs and times.
 * A flight is a stop at the departure airport. When it lands on the same date, a landing node follows,
 * and the clock continues from the landing time. A flight that left on an earlier date and lands
 * on this date starts the day at the arrival airport, in place of the start hotel.
 */
export function buildDay(data: TripData, day: Day): DayNode[] {
  const byId = new Map(data.places.map((p) => [p.id, p]))
  const flightById = new Map(data.flights.map((f) => [f.id, f]))
  const { start, end } = dayHotels(data.hotels, day.date)
  const nodes: DayNode[] = []

  const overnight = data.flights.filter((f) => f.arr_date === day.date && f.dep_date < day.date)
  if (overnight.length) {
    overnight.forEach((f) => {
      const to = byId.get(f.to_place_id)
      if (to) nodes.push({ key: `land:${f.id}`, kind: 'landing', place: to, flight: f })
    })
  } else {
    const startPlace = start && byId.get(start.place_id)
    if (start && startPlace) nodes.push({ key: 'start', kind: 'hotel', place: startPlace, hotel: start })
  }

  let index = 0
  stopsOfDay(data, day.id).forEach((s) => {
    const place = byId.get(s.place_id)
    if (!place) return
    const f = s.flight_id ? flightById.get(s.flight_id) : undefined
    if (f) {
      nodes.push({ key: s.id, kind: 'flight', place, stop: s, flight: f })
      const to = byId.get(f.to_place_id)
      if (f.arr_date === day.date && to) nodes.push({ key: `land:${f.id}`, kind: 'landing', place: to, flight: f })
    } else {
      nodes.push({ key: s.id, kind: 'stop', place, stop: s, index: ++index })
    }
  })

  const endPlace = end && byId.get(end.place_id)
  if (end && endPlace) nodes.push({ key: 'end', kind: 'hotel', place: endPlace, hotel: end })

  const wd = weekday(day.date)
  let clock: number | undefined
  nodes.forEach((n, i) => {
    const prev = nodes[i - 1]
    // No ground leg into a landing (the flight is the leg), and none after a flight that lands on a later date.
    if (prev && n.kind !== 'landing' && prev.kind !== 'flight') {
      const mode = n.stop ? n.stop.mode : day.end_mode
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
    } else if (n.kind === 'flight') {
      const dep = timeToMin(n.flight!.dep_time)
      n.start = dep ?? undefined
      n.end = n.start
      if (dep != null && n.arrive !== undefined && dep - n.arrive < AIRPORT_BUFFER_MIN) n.tight = Math.max(0, Math.round(dep - n.arrive))
      clock = undefined
    } else if (n.kind === 'landing') {
      const arr = timeToMin(n.flight!.arr_time)
      n.arrive = arr ?? undefined
      n.start = n.arrive
      n.end = n.arrive
      clock = n.end
    } else {
      clock = undefined
    }
  })
  return nodes
}

/** The places of a day, cut at each flight, for "Open in Google Maps" links. */
export function groundSegments(nodes: DayNode[]): Place[][] {
  const segs: Place[][] = [[]]
  nodes.forEach((n) => {
    if (n.kind === 'landing') segs.push([n.place])
    else segs[segs.length - 1].push(n.place)
  })
  return segs.filter((s) => s.length >= 2)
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

/** Place IDs that are on a day, a hotel or an airport of a flight. Other places are ideas. */
export function scheduledPlaceIds(data: TripData): Set<string> {
  return new Set([
    ...data.stops.map((s) => s.place_id),
    ...data.hotels.map((h) => h.place_id),
    ...data.flights.flatMap((f) => [f.from_place_id, f.to_place_id]),
  ])
}

/** Position between two neighbors, for drag and drop without a renumber. */
export function positionBetween(before?: number, after?: number): number {
  if (before === undefined && after === undefined) return 1
  if (before === undefined) return after! - 1
  if (after === undefined) return before + 1
  return (before + after) / 2
}
