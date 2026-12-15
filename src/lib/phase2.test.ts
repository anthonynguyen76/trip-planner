import { describe, expect, it } from 'vitest'
import { buildDay, groundSegments, scheduledPlaceIds } from './itinerary'
import { costDate, estimateOf, moneyRange, sumCosts, toHome } from './money'
import { groupTasks } from './tasks'
import type { Cost, Flight, Hotel, Leg, Place, Stop, Task, TripData } from './types'

const place = (id: string): Place => ({
  id, trip_id: 't', google_place_id: null, name: id, local_name: null, local_lang: null, country_code: 'JP', lat: 35, lng: 139,
  address: null, category_id: null, priority: 'optional', notes: '', links: [], website: null, phone: null, rating: null,
  hours: null, hours_text: null, utc_offset_min: 540,
})
const stop = (id: string, day: string, placeId: string, position: number, extra: Partial<Stop> = {}): Stop => ({
  id, trip_id: 't', day_id: day, place_id: placeId, position, start_time: null, duration_min: null, mode: 'TRANSIT', notes: '', flight_id: null, ...extra,
})
const hotel = (id: string, placeId: string, check_in: string, check_out: string): Hotel => ({ id, trip_id: 't', place_id: placeId, check_in, check_out, confirmation: '', notes: '' })
const flight = (id: string, from: string, to: string, dep: string, depTime: string, arr: string, arrTime: string): Flight => ({
  id, trip_id: 't', airline: '', number: id.toUpperCase(), from_place_id: from, to_place_id: to, dep_date: dep, dep_time: depTime, arr_date: arr, arr_time: arrTime, confirmation: '', notes: '',
})
const leg = (o: string, d: string, min: number): Leg => ({ id: `${o}-${d}`, trip_id: 't', origin_place_id: o, dest_place_id: d, mode: 'TRANSIT', duration_s: min * 60, distance_m: 1000, path: null, status: 'ok' })
const cost = (extra: Partial<Cost>): Cost => ({
  id: Math.random().toString(), trip_id: 't', name: 'c', type: 'extras', currency: 'USD', est_low: null, est_high: null, actual: null, date: null,
  place_id: null, hotel_id: null, flight_id: null, notes: '', ...extra,
})

function trip(): TripData {
  return {
    trip: { id: 't', name: 'x', start_date: '2027-02-09', end_date: '2027-02-23', home_currency: 'USD', rates: { JPY: 158, TWD: 32 } },
    members: [], categories: [],
    places: ['sheraton', 'taipeiHotel', 'nrt', 'tpe', 'dtw', 'hnd', 'dinner', 'monday'].map(place),
    hotels: [hotel('hm', 'monday', '2027-02-10', '2027-02-15'), hotel('hs', 'sheraton', '2027-02-15', '2027-02-19'), hotel('ht', 'taipeiHotel', '2027-02-19', '2027-02-22')],
    days: [
      { id: 'd9', trip_id: 't', date: '2027-02-09', title: '', note: '', end_mode: 'TRANSIT' },
      { id: 'd10', trip_id: 't', date: '2027-02-10', title: '', note: '', end_mode: 'TRANSIT' },
      { id: 'd19', trip_id: 't', date: '2027-02-19', title: '', note: '', end_mode: 'TRANSIT' },
    ],
    stops: [
      stop('f9', 'd9', 'dtw', 1, { flight_id: 'dl275' }),
      stop('f19', 'd19', 'nrt', 1, { flight_id: 'ci101' }),
      stop('dinner', 'd19', 'dinner', 2, { duration_min: 60 }),
    ],
    legs: [leg('sheraton', 'nrt', 80), leg('tpe', 'dinner', 45), leg('dinner', 'taipeiHotel', 15), leg('hnd', 'monday', 60)],
    flights: [flight('ci101', 'nrt', 'tpe', '2027-02-19', '14:30', '2027-02-19', '17:30'), flight('dl275', 'dtw', 'hnd', '2027-02-09', '14:10', '2027-02-10', '17:45')],
    costs: [],
    tasks: [],
  }
}

describe('flights in the day plan', () => {
  it('puts the flight and the landing between the hotels, and the clock continues from the landing', () => {
    const d = trip()
    d.stops[0] = { ...d.stops[0] }
    const nodes = buildDay(d, d.days[2])
    expect(nodes.map((n) => `${n.kind}:${n.place.id}`)).toEqual([
      'hotel:sheraton',
      'flight:nrt',
      'landing:tpe',
      'stop:dinner',
      'hotel:taipeiHotel',
    ])
    expect(nodes[1].legIn?.leg?.duration_s).toBe(80 * 60) // ground leg to the departure airport
    expect(nodes[2].legIn).toBeUndefined() // the flight is the leg
    expect(nodes[2].start).toBe(17 * 60 + 30)
    expect(nodes[3].legIn?.originId).toBe('tpe') // the next leg starts at the arrival airport
    expect(nodes[3].arrive).toBe(17 * 60 + 30 + 45)
    expect(nodes[3].index).toBe(1) // flights do not take a stop number
    expect(nodes[4].arrive).toBe(17 * 60 + 30 + 45 + 60 + 15)
  })

  it('warns when the group reaches the airport late', () => {
    const d = trip()
    d.stops.push(stop('early', 'd19', 'dinner', 0.5, { start_time: '12:00', duration_min: 30 }))
    d.legs.push(leg('dinner', 'nrt', 60))
    const f = buildDay(d, d.days[2]).find((n) => n.kind === 'flight')!
    expect(f.arrive).toBe(13 * 60 + 30)
    expect(f.tight).toBe(60)
  })

  it('ends the departure day of an overnight flight at the airport, and starts the next day at the arrival airport', () => {
    const d = trip()
    const day9 = buildDay(d, d.days[0])
    expect(day9.map((n) => n.kind)).toEqual(['flight'])
    const day10 = buildDay(d, d.days[1])
    expect(day10.map((n) => `${n.kind}:${n.place.id}`)).toEqual(['landing:hnd', 'hotel:monday'])
    expect(day10[1].arrive).toBe(17 * 60 + 45 + 60)
  })

  it('cuts the Google Maps links at the flight', () => {
    const d = trip()
    const segs = groundSegments(buildDay(d, d.days[2]))
    expect(segs.map((s) => s.map((p) => p.id))).toEqual([
      ['sheraton', 'nrt'],
      ['tpe', 'dinner', 'taipeiHotel'],
    ])
  })

  it('does not put airports of flights in the ideas list', () => {
    const s = scheduledPlaceIds(trip())
    expect(s.has('tpe') && s.has('hnd')).toBe(true)
  })
})

describe('costs', () => {
  const t = trip().trip
  it('converts to the home currency with the fixed rate', () => {
    expect(toHome(15800, 'JPY', t)).toBe(100)
    expect(toHome(50, 'USD', t)).toBe(50)
    expect(toHome(10, 'EUR', t)).toBeNull()
  })
  it('reads a single estimate as a range', () => {
    expect(estimateOf({ est_low: 100, est_high: null })).toEqual({ low: 100, high: 100 })
    expect(estimateOf({ est_low: null, est_high: null })).toBeNull()
  })
  it('sums like the doc: actual where known, estimate where not', () => {
    const costs = [
      cost({ actual: 6463.67 }),
      cost({ est_low: 1900, est_high: 3000 }),
      cost({ est_low: 300, est_high: 500, actual: 450 }),
      cost({ currency: 'JPY', est_low: 15800, est_high: 31600 }),
      cost({ currency: 'EUR', actual: 10 }),
    ]
    const s = sumCosts(costs, t)
    expect(s.actual).toBeCloseTo(6913.67)
    expect(s.expected.low).toBeCloseTo(6463.67 + 1900 + 450 + 100)
    expect(s.expected.high).toBeCloseTo(6463.67 + 3000 + 450 + 200)
    expect(s.estimate).toEqual({ low: 1900 + 300 + 100, high: 3000 + 500 + 200 })
    expect(s.noRate).toBe(1)
  })
  it('finds the date of a cost: own date, flight, hotel check-in, place on one day', () => {
    const d = trip()
    expect(costDate(cost({ date: '2027-02-01', flight_id: 'ci101' }), d)).toBe('2027-02-01')
    expect(costDate(cost({ flight_id: 'ci101' }), d)).toBe('2027-02-19')
    expect(costDate(cost({ hotel_id: 'hs' }), d)).toBe('2027-02-15')
    expect(costDate(cost({ place_id: 'dinner' }), d)).toBe('2027-02-19')
    expect(costDate(cost({ place_id: 'sheraton' }), d)).toBeNull()
    expect(costDate(cost({}), d)).toBeNull()
  })
  it('writes ranges in whole units', () => {
    expect(moneyRange({ low: 13103.67, high: 16773.67 }, 'USD')).toBe('$13,104–16,774')
    expect(moneyRange({ low: 5, high: 5 }, 'USD')).toBe('$5')
  })
})

describe('checklist', () => {
  const task = (id: string, due: string | null, done = false): Task => ({
    id, trip_id: 't', text: id, due_date: due, done, place_id: null, hotel_id: null, flight_id: null, notes: '', created_at: id,
  })
  it('groups late, no date, coming up and done', () => {
    const g = groupTasks([task('b', '2027-01-12'), task('a', '2026-11-30'), task('c', null), task('d', '2026-12-15'), task('e', '2026-01-01', true)], '2026-12-14')
    expect(g.late.map((t) => t.id)).toEqual(['a'])
    expect(g.noDate.map((t) => t.id)).toEqual(['c'])
    expect(g.upcoming.map((t) => t.id)).toEqual(['d', 'b'])
    expect(g.done.map((t) => t.id)).toEqual(['e'])
  })
})
