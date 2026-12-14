import { supabase } from './supabase'
import { findPlaceId, placeFromGoogle } from './google'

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
}

export interface ImportReport {
  tripId: string
  places: number
  notFound: string[]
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

  return { tripId, places: byGoogleId.size, notFound }
}
