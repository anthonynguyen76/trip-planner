import { describe, expect, it } from 'vitest'
import { addDays, dateRange, dayHotels, formatDuration, nights, timeToMin, weekday } from './dates'
import { checkHours } from './hours'
import { parseMapsLink } from './mapsLink'
import { buildDay, positionBetween } from './itinerary'
import type { Hotel, HoursPeriod, Place, TripData } from './types'

describe('dates', () => {
  it('adds days across months', () => {
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01')
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28')
  })
  it('gives the weekday (0 = Sunday)', () => {
    expect(weekday('2027-02-14')).toBe(0)
    expect(weekday('2027-02-13')).toBe(6)
  })
  it('lists a date range', () => {
    expect(dateRange('2027-02-09', '2027-02-11')).toEqual(['2027-02-09', '2027-02-10', '2027-02-11'])
  })
  it('reads times and durations', () => {
    expect(timeToMin('09:30:00')).toBe(570)
    expect(timeToMin(null)).toBeNull()
    expect(formatDuration(65 * 60)).toBe('1 h 5 min')
  })
  const h = (id: string, check_in: string, check_out: string): Hotel => ({ id, trip_id: 't', place_id: id, check_in, check_out, confirmation: '', notes: '' })
  const hotels = [h('ueno', '2027-02-10', '2027-02-15'), h('sheraton', '2027-02-15', '2027-02-19')]
  it('starts a move day at the old hotel and ends it at the new hotel', () => {
    const d = dayHotels(hotels, '2027-02-15')
    expect(d.start?.id).toBe('ueno')
    expect(d.end?.id).toBe('sheraton')
    expect(nights(hotels[0])).toBe(5)
  })
  it('has no start hotel on the arrival day', () => {
    const d = dayHotels(hotels, '2027-02-10')
    expect(d.start).toBeUndefined()
    expect(d.end?.id).toBe('ueno')
  })
})

describe('opening hours', () => {
  // Open 9:30-16:00, closed Monday (like Heiwa no Mori Park).
  const days = [0, 2, 3, 4, 5, 6]
  const periods: HoursPeriod[] = days.map((d) => ({ open: { day: d, hour: 9, minute: 30 }, close: { day: d, hour: 16, minute: 0 } }))
  it('is open inside the hours', () => expect(checkHours(periods, 4, 600, 720)).toBe('open'))
  it('is closed on Monday', () => expect(checkHours(periods, 1, 600, 720)).toBe('closed'))
  it('is closed when the visit runs past closing time', () => expect(checkHours(periods, 4, 900, 1000)).toBe('closed'))
  it('is unknown with no data', () => expect(checkHours(null, 4, 600, 700)).toBe('unknown'))
  it('handles a period past midnight', () => {
    const night: HoursPeriod[] = [{ open: { day: 6, hour: 18, minute: 0 }, close: { day: 0, hour: 2, minute: 0 } }]
    expect(checkHours(night, 6, 1320, 1500)).toBe('open')
    expect(checkHours(night, 0, 30, 60)).toBe('open')
  })
  it('handles open 24 hours', () => expect(checkHours([{ open: { day: 0, hour: 0, minute: 0 }, close: null }], 3, 0, 100)).toBe('open'))
})

describe('Google Maps links', () => {
  it('reads a place link', () => {
    const r = parseMapsLink('https://www.google.com/maps/place/Ueno+Zoo/@35.7163,139.7714,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d35.716357!4d139.771393')
    expect(r?.name).toBe('Ueno Zoo')
    expect(r?.lat).toBeCloseTo(35.716357)
    expect(r?.lng).toBeCloseTo(139.771393)
  })
  it('reads a search link with a place ID', () => {
    const r = parseMapsLink('https://www.google.com/maps/search/?api=1&query=Senso-ji&query_place_id=ChIJ8T1GpMGOGGARDYGSgpooDWw')
    expect(r?.placeId).toBe('ChIJ8T1GpMGOGGARDYGSgpooDWw')
    expect(r?.name).toBe('Senso-ji')
  })
  it('reads coordinates in q', () => {
    expect(parseMapsLink('https://maps.google.com/?q=35.6586,139.7454')).toEqual({ lat: 35.6586, lng: 139.7454 })
  })
  it('reads plain coordinates', () => expect(parseMapsLink('25.0330, 121.5654')).toEqual({ lat: 25.033, lng: 121.5654 }))
  it('marks short links', () => expect(parseMapsLink('https://maps.app.goo.gl/AbC123')).toEqual({ short: true }))
  it('refuses other links', () => expect(parseMapsLink('https://example.com/maps/place/x')).toBeUndefined())
})

describe('day plan', () => {
  const place = (id: string): Place => ({
    id, trip_id: 't', google_place_id: null, name: id, local_name: null, local_lang: null, country_code: 'JP', lat: 35, lng: 139,
    address: null, category_id: null, priority: 'optional', notes: '', links: [], website: null, phone: null, rating: null,
    hours: null, hours_text: null, utc_offset_min: 540,
  })
  const data: TripData = {
    trip: { id: 't', name: 'x', start_date: '2027-02-12', end_date: '2027-02-14', home_currency: 'USD', rates: {} },
    members: [], categories: [],
    places: [place('hotel'), place('a'), place('b')],
    hotels: [{ id: 'h', trip_id: 't', place_id: 'hotel', check_in: '2027-02-10', check_out: '2027-02-15', confirmation: '', notes: '' }],
    days: [{ id: 'd', trip_id: 't', date: '2027-02-13', title: '', note: '', end_mode: 'TRANSIT' }],
    stops: [
      { id: 's2', trip_id: 't', day_id: 'd', place_id: 'b', position: 2, start_time: '11:00', duration_min: 60, mode: 'WALKING', notes: '', flight_id: null },
      { id: 's1', trip_id: 't', day_id: 'd', place_id: 'a', position: 1, start_time: '09:00', duration_min: 90, mode: 'TRANSIT', notes: '', flight_id: null },
    ],
    legs: [
      { id: 'l1', trip_id: 't', origin_place_id: 'a', dest_place_id: 'b', mode: 'WALKING', duration_s: 45 * 60, distance_m: 3000, path: null, status: 'ok' },
    ],
    flights: [],
    costs: [],
    tasks: [],
  }
  it('orders hotel, stops, hotel and finds late arrivals', () => {
    const nodes = buildDay(data, data.days[0])
    expect(nodes.map((n) => n.key)).toEqual(['start', 's1', 's2', 'end'])
    expect(nodes[1].index).toBe(1)
    expect(nodes[1].legIn?.leg).toBeUndefined() // hotel -> a not computed yet
    expect(nodes[2].arrive).toBe(9 * 60 + 90 + 45) // 11:15
    expect(nodes[2].late).toBe(15)
  })
  it('puts a position between neighbors', () => {
    expect(positionBetween(1, 2)).toBe(1.5)
    expect(positionBetween(undefined, 1)).toBe(0)
    expect(positionBetween(3, undefined)).toBe(4)
  })
})
