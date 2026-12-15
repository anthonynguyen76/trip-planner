import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { expandLink } from '../../api/expand-link'
import { dateRange } from './dates'
import type { ImportSpec } from './importTrip'

const spec = JSON.parse(readFileSync(new URL('../../data/taiwan-japan-2027.json', import.meta.url), 'utf8')) as ImportSpec

describe('Taiwan + Japan bookings', () => {
  const dates = new Set(dateRange(spec.trip.start_date, spec.trip.end_date))
  const hotelDates = new Set(spec.hotels!.map((h) => h.check_in))
  const numbers = new Set(spec.flights!.map((f) => f.number))
  const types = new Set(['flights', 'lodging', 'food', 'transport', 'activities', 'shopping', 'extras'])
  const placeNames = [...spec.hotels!, ...spec.days!.flatMap((d) => d.stops ?? []), ...spec.ideas!].map((p) => (p.name ?? p.query).toLowerCase())
  const links = [...spec.costs!, ...spec.tasks!].map((x) => x.link).filter((l) => !!l)

  it('has 4 flights inside the trip dates, each landing on or after its departure date', () => {
    expect(spec.flights!.map((f) => f.number)).toEqual(['DL275', 'CI101', 'CI108', 'DL274'])
    spec.flights!.forEach((f) => {
      expect(dates.has(f.dep_date) && dates.has(f.arr_date), f.number).toBe(true)
      expect(f.arr_date >= f.dep_date).toBe(true)
    })
  })
  it('matches the totals in the doc', () => {
    const sum = (k: 'actual' | 'est_low' | 'est_high') => Math.round(spec.costs!.reduce((a, c) => a + (c[k] ?? 0), 0) * 100) / 100
    expect(sum('actual')).toBe(6463.67)
    expect(sum('est_low')).toBe(6640)
    expect(sum('est_high')).toBe(10310)
  })
  it('uses only known cost types', () => spec.costs!.forEach((c) => expect(types.has(c.type), c.name).toBe(true)))
  it('links only to flights, hotels and places in the file', () => {
    links.forEach((l) => {
      if (l.flight) expect(numbers.has(l.flight), l.flight).toBe(true)
      if (l.hotel_check_in) expect(hotelDates.has(l.hotel_check_in), l.hotel_check_in).toBe(true)
      if (l.place) expect(placeNames.some((n) => n.includes(l.place!.toLowerCase())), l.place).toBe(true)
    })
  })
  it('has the 5 booked items as done tasks', () => {
    expect(spec.tasks!.filter((t) => t.done).length).toBe(5)
  })
  it('has rates for yen and Taiwan dollars', () => expect(spec.rates).toEqual({ JPY: 158, TWD: 32 }))
})

describe('Taiwan + Japan import file', () => {
  const dates = new Set(dateRange(spec.trip.start_date, spec.trip.end_date))
  const cats = new Set(spec.categories!.map((c) => c.name))
  const all = [...spec.hotels!, ...spec.days!.flatMap((d) => d.stops ?? []), ...spec.ideas!]

  it('has one entry for each day of the trip', () => {
    expect(spec.days!.map((d) => d.date)).toEqual([...dates])
  })
  it('has valid hotel dates that do not overlap', () => {
    const hs = [...spec.hotels!].sort((a, b) => a.check_in.localeCompare(b.check_in))
    hs.forEach((h, i) => {
      expect(h.check_out > h.check_in).toBe(true)
      expect(dates.has(h.check_in) && dates.has(h.check_out)).toBe(true)
      if (i > 0) expect(h.check_in >= hs[i - 1].check_out).toBe(true)
    })
  })
  it('uses only known categories', () => {
    all.forEach((p) => expect(cats.has(p.category!), p.query).toBe(true))
  })
  it('has no times on stops', () => {
    spec.days!.flatMap((d) => d.stops ?? []).forEach((s) => expect(s.start_time).toBeUndefined())
  })
  it('has no Hong Kong places', () => {
    expect(JSON.stringify(spec)).not.toMatch(/hong kong|kowloon|lantau|macau/i)
  })
})

describe('expand-link function', () => {
  it('refuses other sites', async () => {
    expect((await expandLink('https://example.com/x')).status).toBe(400)
  })
  it('refuses a missing link', async () => {
    expect((await expandLink(null)).status).toBe(400)
  })
  it('returns a full Google Maps link as it is', async () => {
    const r = await expandLink('https://www.google.com/maps/place/Tokyo')
    expect(r.body.url).toBe('https://www.google.com/maps/place/Tokyo')
  })
})
