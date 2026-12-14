import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { expandLink } from '../../api/expand-link'
import { dateRange } from './dates'
import type { ImportSpec } from './importTrip'

const spec = JSON.parse(readFileSync(new URL('../../data/taiwan-japan-2027.json', import.meta.url), 'utf8')) as ImportSpec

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
