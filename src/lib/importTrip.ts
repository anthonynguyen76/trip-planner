import { supabase } from './supabase'
import { findPlaceId, placeFromGoogle } from './google'
import type { CostType } from './types'

/** A place in an import file. `query` is what the app sends to Google search. */
export interface ImportPlace {
  query: string
  name?: string
  category?: string
  priority?: 'must' | 'optional'
  notes?: string
}

export interface ImportSpec {
  trip: { name: string; start_date: string; end_date: string; home_currency?: string }
  /** Replaces the starting categories when given. */
  categories?: { name: string; color: string }[]
  /** Google search is biased to this point (for example the city center). */
  near?: { lat: number; lng: number }
  hotels?: (ImportPlace & { check_in: string; check_out: string; confirmation?: string })[]
  days?: { date: string; title?: string; note?: string; stops?: (ImportPlace & { start_time?: string; duration_min?: number })[] }[]
  ideas?: ImportPlace[]
  /** Phase 2. Units of each currency for 1 unit of the home currency. */
  rates?: Record<string, number>
  flights?: ImportFlight[]
  costs?: ImportCost[]
  tasks?: ImportTask[]
}

/** What a cost or a task links to: a flight by number, a hotel by check-in date, or a place by name. */
export interface ImportLink {
  flight?: string
  hotel_check_in?: string
  place?: string
}

export interface ImportFlight {
  airline?: string
  number: string
  from: ImportPlace
  to: ImportPlace
  dep_date: string
  dep_time?: string
  arr_date: string
  arr_time?: string
  confirmation?: string
  notes?: string
}

export interface ImportCost {
  name: string
  type: CostType
  currency?: string
  est_low?: number
  est_high?: number
  actual?: number
  date?: string
  link?: ImportLink
  notes?: string
}

export interface ImportTask {
  text: string
  due_date?: string
  done?: boolean
  link?: ImportLink
  notes?: string
}

export interface BookingsReport {
  flights: number
  costs: number
  tasks: number
  /** Items that were in the trip already (same flight number and date, same cost name, same task text). */
  skipped: number
  notFound: string[]
}

export interface ImportReport {
  tripId: string
  places: number
  notFound: string[]
  bookings?: BookingsReport
}

/** Number of different places that an import looks up on Google. */
export function placeQueries(spec: Partial<ImportSpec>, withTrip: boolean): string[] {
  const refs: ImportPlace[] = [
    ...(withTrip ? [...(spec.hotels ?? []), ...(spec.days ?? []).flatMap((d) => d.stops ?? []), ...(spec.ideas ?? [])] : []),
    ...(spec.flights ?? []).flatMap((f) => [f.from, f.to]),
  ]
  return [...new Set(refs.map((r) => r.query))]
}

export function hasBookings(spec: Partial<ImportSpec>): boolean {
  return !!(spec.flights?.length || spec.costs?.length || spec.tasks?.length || (spec.rates && Object.keys(spec.rates).length))
}

type Progress = (done: number, total: number, label: string) => void

function check<T>(r: { data: T | null; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message)
  return r.data as T
}

export async function importTrip(spec: ImportSpec, onProgress: Progress): Promise<ImportReport> {
  const tripId = check(
    await supabase.rpc('create_trip', {
      p_name: spec.trip.name,
      p_start: spec.trip.start_date,
      p_end: spec.trip.end_date,
      p_home_currency: spec.trip.home_currency ?? 'USD',
    }),
  ) as string

  // Categories
  if (spec.categories?.length) {
    check(await supabase.from('categories').delete().eq('trip_id', tripId))
    check(
      await supabase
        .from('categories')
        .insert(spec.categories.map((c, i) => ({ trip_id: tripId, name: c.name, color: c.color, position: i + 1 }))),
    )
  }
  const cats = check(await supabase.from('categories').select('id,name').eq('trip_id', tripId)) as { id: string; name: string }[]
  const catId = (name?: string) => cats.find((c) => c.name.toLowerCase() === name?.toLowerCase())?.id ?? null

  // Places: one Google lookup for each different query.
  const refs: ImportPlace[] = [
    ...(spec.hotels ?? []),
    ...(spec.days ?? []).flatMap((d) => d.stops ?? []),
    ...(spec.ideas ?? []),
  ]
  const queries = [...new Set(refs.map((r) => r.query))]
  const placeOf = new Map<string, string>() // query -> place id
  const byGoogleId = new Map<string, string>() // google id -> place id
  const notFound: string[] = []
  let done = 0

  for (const query of queries) {
    onProgress(done, queries.length, query)
    const ref = refs.find((r) => r.query === query)!
    try {
      const gid = await findPlaceId(query, spec.near)
      if (!gid) throw new Error('not found')
      const existing = byGoogleId.get(gid)
      if (existing) {
        placeOf.set(query, existing)
      } else {
        const draft = await placeFromGoogle(gid)
        const row = check(
          await supabase
            .from('places')
            .insert({
              ...draft,
              trip_id: tripId,
              name: ref.name ?? draft.name,
              category_id: catId(ref.category),
              priority: ref.priority ?? 'optional',
              notes: ref.notes ?? '',
            })
            .select('id')
            .single(),
        ) as { id: string }
        placeOf.set(query, row.id)
        byGoogleId.set(gid, row.id)
      }
    } catch {
      notFound.push(ref.name ?? query)
    }
    done++
  }
  onProgress(done, queries.length, 'Hotels and days')

  // Hotels
  const hotelRows = (spec.hotels ?? [])
    .filter((h) => placeOf.has(h.query))
    .map((h) => ({ trip_id: tripId, place_id: placeOf.get(h.query), check_in: h.check_in, check_out: h.check_out, confirmation: h.confirmation ?? '', notes: h.notes ?? '' }))
  if (hotelRows.length) check(await supabase.from('hotels').insert(hotelRows))

  // Days and stops
  const days = check(await supabase.from('days').select('id,date').eq('trip_id', tripId)) as { id: string; date: string }[]
  for (const d of spec.days ?? []) {
    const day = days.find((x) => x.date === d.date)
    if (!day) continue
    const missing = (d.stops ?? []).filter((s) => !placeOf.has(s.query)).map((s) => s.name ?? s.query)
    const note = [d.note ?? '', missing.length ? `Not found on Google: ${missing.join(', ')}` : ''].filter(Boolean).join('\n')
    check(await supabase.from('days').update({ title: d.title ?? '', note }).eq('id', day.id))
    const stops = (d.stops ?? [])
      .filter((s) => placeOf.has(s.query))
      .map((s, i) => ({
        trip_id: tripId,
        day_id: day.id,
        place_id: placeOf.get(s.query),
        position: i + 1,
        start_time: s.start_time ?? null,
        duration_min: s.duration_min ?? null,
        notes: s.notes ?? '',
      }))
    if (stops.length) check(await supabase.from('stops').insert(stops))
  }

  const bookings = hasBookings(spec) ? await importBookings(tripId, spec, onProgress) : undefined
  return { tripId, places: byGoogleId.size, notFound: [...notFound, ...(bookings?.notFound ?? [])], bookings }
}

/**
 * Adds rates, flights, costs and tasks to a trip that exists. Days, hotels and ideas in the file are not used.
 * Items that are in the trip already are skipped, so a second run adds nothing twice.
 * A flight takes the place of the stops at its airports on its departure day.
 */
export async function importBookings(tripId: string, spec: Partial<ImportSpec>, onProgress: Progress): Promise<BookingsReport> {
  const report: BookingsReport = { flights: 0, costs: 0, tasks: 0, skipped: 0, notFound: [] }
  const trip = check(await supabase.from('trips').select('rates').eq('id', tripId).single()) as { rates: Record<string, number> | null }
  if (spec.rates && Object.keys(spec.rates).length) {
    check(await supabase.from('trips').update({ rates: { ...(trip.rates ?? {}), ...spec.rates } }).eq('id', tripId))
  }

  type PlaceRow = { id: string; name: string; google_place_id: string | null }
  const places = check(await supabase.from('places').select('id,name,google_place_id').eq('trip_id', tripId)) as PlaceRow[]
  const cats = check(await supabase.from('categories').select('id,name').eq('trip_id', tripId)) as { id: string; name: string }[]
  const catId = (name?: string) => cats.find((c) => c.name.toLowerCase() === name?.toLowerCase())?.id ?? null

  // Airports: one Google lookup for each different query. A place that is in the trip already is used again.
  const airportOf = new Map<string, string>()
  const queries = placeQueries({ flights: spec.flights }, false)
  let done = 0
  for (const query of queries) {
    onProgress(done, queries.length, query)
    const ref = (spec.flights ?? []).flatMap((f) => [f.from, f.to]).find((r) => r.query === query)!
    try {
      const gid = await findPlaceId(query, spec.near)
      if (!gid) throw new Error('not found')
      const same = places.find((p) => p.google_place_id === gid)
      if (same) {
        airportOf.set(query, same.id)
      } else {
        const draft = await placeFromGoogle(gid)
        const row = check(
          await supabase
            .from('places')
            .insert({ ...draft, trip_id: tripId, name: ref.name ?? draft.name, category_id: catId(ref.category), priority: 'optional', notes: ref.notes ?? '' })
            .select('id,name,google_place_id')
            .single(),
        ) as PlaceRow
        places.push(row)
        airportOf.set(query, row.id)
      }
    } catch {
      report.notFound.push(ref.name ?? query)
    }
    done++
  }
  onProgress(done, queries.length, 'Flights, costs and tasks')

  // Flights, and their rows in the day plan
  type FlightRow = { id: string; number: string; dep_date: string; from_place_id: string; to_place_id: string }
  const flights = check(await supabase.from('flights').select('id,number,dep_date,from_place_id,to_place_id').eq('trip_id', tripId)) as FlightRow[]
  const days = check(await supabase.from('days').select('id,date').eq('trip_id', tripId)) as { id: string; date: string }[]
  for (const f of spec.flights ?? []) {
    const number = f.number.trim().toUpperCase()
    if (flights.some((x) => x.number === number && x.dep_date === f.dep_date)) {
      report.skipped++
      continue
    }
    const from = airportOf.get(f.from.query)
    const to = airportOf.get(f.to.query)
    if (!from || !to) {
      report.notFound.push(`Flight ${number} (airport not found)`)
      continue
    }
    const row = check(
      await supabase
        .from('flights')
        .insert({
          trip_id: tripId,
          airline: f.airline ?? '',
          number,
          from_place_id: from,
          to_place_id: to,
          dep_date: f.dep_date,
          dep_time: f.dep_time ?? null,
          arr_date: f.arr_date,
          arr_time: f.arr_time ?? null,
          confirmation: f.confirmation ?? '',
          notes: f.notes ?? '',
        })
        .select('id,number,dep_date,from_place_id,to_place_id')
        .single(),
    ) as FlightRow
    flights.push(row)
    report.flights++

    const depDay = days.find((d) => d.date === f.dep_date)
    if (depDay) {
      const stops = check(
        await supabase.from('stops').select('id,place_id,position,mode,flight_id').eq('day_id', depDay.id).order('position'),
      ) as { id: string; place_id: string; position: number; mode: string; flight_id: string | null }[]
      const replaced = stops.filter((s) => !s.flight_id && (s.place_id === from || s.place_id === to))
      const position = replaced[0]?.position ?? (stops.length ? stops[stops.length - 1].position + 1 : 1)
      if (replaced.length) check(await supabase.from('stops').delete().in('id', replaced.map((s) => s.id)))
      check(
        await supabase
          .from('stops')
          .insert({ trip_id: tripId, day_id: depDay.id, place_id: from, flight_id: row.id, position, mode: replaced[0]?.mode ?? 'TRANSIT', notes: '' }),
      )
    }
    const arrDay = f.arr_date !== f.dep_date && days.find((d) => d.date === f.arr_date)
    if (arrDay) check(await supabase.from('stops').delete().eq('day_id', arrDay.id).eq('place_id', to).is('flight_id', null))
  }

  // Links of costs and tasks
  const hotels = check(await supabase.from('hotels').select('id,check_in').eq('trip_id', tripId)) as { id: string; check_in: string }[]
  const resolve = (l?: ImportLink) => {
    const out = { place_id: null as string | null, hotel_id: null as string | null, flight_id: null as string | null }
    if (!l) return out
    if (l.flight) out.flight_id = flights.find((x) => x.number === l.flight!.trim().toUpperCase())?.id ?? null
    else if (l.hotel_check_in) out.hotel_id = hotels.find((h) => h.check_in === l.hotel_check_in)?.id ?? null
    else if (l.place) {
      const want = l.place.toLowerCase()
      out.place_id = (places.find((p) => p.name.toLowerCase() === want) ?? places.find((p) => p.name.toLowerCase().includes(want)))?.id ?? null
    }
    return out
  }

  // Costs
  const haveCosts = new Set(((check(await supabase.from('costs').select('name').eq('trip_id', tripId)) as { name: string }[]) ?? []).map((c) => c.name.toLowerCase()))
  const costRows = (spec.costs ?? [])
    .filter((c) => {
      const dup = haveCosts.has(c.name.toLowerCase())
      if (dup) report.skipped++
      return !dup
    })
    .map((c) => ({
      trip_id: tripId,
      name: c.name,
      type: c.type,
      currency: c.currency ?? 'USD',
      est_low: c.est_low ?? null,
      est_high: c.est_high ?? null,
      actual: c.actual ?? null,
      date: c.date ?? null,
      notes: c.notes ?? '',
      ...resolve(c.link),
    }))
  if (costRows.length) check(await supabase.from('costs').insert(costRows))
  report.costs = costRows.length

  // Tasks
  const haveTasks = new Set(((check(await supabase.from('tasks').select('text').eq('trip_id', tripId)) as { text: string }[]) ?? []).map((t) => t.text.toLowerCase()))
  const taskRows = (spec.tasks ?? [])
    .filter((t) => {
      const dup = haveTasks.has(t.text.toLowerCase())
      if (dup) report.skipped++
      return !dup
    })
    .map((t) => ({ trip_id: tripId, text: t.text, due_date: t.due_date ?? null, done: !!t.done, notes: t.notes ?? '', ...resolve(t.link) }))
  if (taskRows.length) check(await supabase.from('tasks').insert(taskRows))
  report.tasks = taskRows.length

  return report
}
