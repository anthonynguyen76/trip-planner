import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import { dateRange } from './dates'
import type { Leg, TableName, TripData } from './types'

type Row = { id?: string } & Record<string, unknown>
type ListKey = Exclude<keyof TripData, 'trip'>

const LIST_OF: Partial<Record<TableName, ListKey>> = {
  categories: 'categories',
  places: 'places',
  hotels: 'hotels',
  days: 'days',
  stops: 'stops',
  legs: 'legs',
  flights: 'flights',
  costs: 'costs',
  tasks: 'tasks',
}

const NEEDS_0002 =
  'The database needs the phase 2 update. In Supabase, open the SQL Editor and run supabase/migrations/0002_bookings.sql one time.'

export async function loadTrip(tripId: string): Promise<TripData> {
  const one = <T,>(p: PromiseLike<{ data: T | null; error: { message: string } | null }>) =>
    Promise.resolve(p).then(({ data, error }) => {
      if (error && /flights|costs|tasks|rates|flight_id/.test(error.message)) throw new Error(NEEDS_0002)
      if (error) throw new Error(error.message)
      return data as T
    })
  const by = (t: TableName) => supabase.from(t).select('*').eq('trip_id', tripId)
  const [trip, members, categories, places, hotels, days, stops, legs, flights, costs, tasks] = await Promise.all([
    one(supabase.from('trips').select('*').eq('id', tripId).single()),
    one(by('trip_members')),
    one(by('categories').order('position')),
    one(by('places').order('created_at')),
    one(by('hotels').order('check_in')),
    one(by('days').order('date')),
    one(by('stops').order('position')),
    one(by('legs')),
    one(by('flights').order('dep_date').order('dep_time')),
    one(by('costs').order('created_at')),
    one(by('tasks').order('created_at')),
  ])
  const data = { trip, members, categories, places, hotels, days, stops, legs, flights, costs, tasks } as unknown as TripData
  if (!data.trip.rates) throw new Error(NEEDS_0002)

  // Add a day for each date of the trip that has none (for example after a date change).
  const have = new Set(data.days.map((d) => d.date))
  const missing = dateRange(data.trip.start_date, data.trip.end_date).filter((d) => !have.has(d))
  if (missing.length) {
    const { data: added, error } = await supabase
      .from('days')
      .insert(missing.map((date) => ({ trip_id: tripId, date })))
      .select('*')
    if (!error && added) data.days = [...data.days, ...added].sort((a, b) => a.date.localeCompare(b.date))
  }
  return data
}

/** Does in memory what the database does on a delete (on delete cascade / set null). */
function cascade(d: TripData, table: TableName, id: string): TripData {
  const unlink = <T extends { place_id: string | null; hotel_id: string | null; flight_id: string | null }>(r: T): T => {
    const col = table === 'places' ? 'place_id' : table === 'hotels' ? 'hotel_id' : table === 'flights' ? 'flight_id' : null
    return col && r[col] === id ? { ...r, [col]: null } : r
  }
  let next = d
  if (table === 'places') {
    const goneFlights = new Set(d.flights.filter((f) => f.from_place_id === id || f.to_place_id === id).map((f) => f.id))
    const goneHotels = new Set(d.hotels.filter((h) => h.place_id === id).map((h) => h.id))
    next = {
      ...next,
      stops: next.stops.filter((s) => s.place_id !== id && !(s.flight_id && goneFlights.has(s.flight_id))),
      hotels: next.hotels.filter((h) => h.place_id !== id),
      legs: next.legs.filter((l) => l.origin_place_id !== id && l.dest_place_id !== id),
      flights: next.flights.filter((f) => !goneFlights.has(f.id)),
    }
    const clear = <T extends { hotel_id: string | null; flight_id: string | null }>(r: T): T => ({
      ...r,
      hotel_id: r.hotel_id && goneHotels.has(r.hotel_id) ? null : r.hotel_id,
      flight_id: r.flight_id && goneFlights.has(r.flight_id) ? null : r.flight_id,
    })
    next = { ...next, costs: next.costs.map(clear), tasks: next.tasks.map(clear) }
  }
  if (table === 'flights') next = { ...next, stops: next.stops.filter((s) => s.flight_id !== id) }
  if (table === 'days') next = { ...next, stops: next.stops.filter((s) => s.day_id !== id) }
  if (table === 'places' || table === 'hotels' || table === 'flights') next = { ...next, costs: next.costs.map(unlink), tasks: next.tasks.map(unlink) }
  return next
}

export interface TripStore {
  data: TripData | null
  error: string | null
  loading: boolean
  reload: () => Promise<void>
  insert: <T extends Row>(table: TableName, row: T) => Promise<T & { id: string }>
  update: (table: TableName, id: string, patch: Row) => Promise<void>
  remove: (table: TableName, id: string) => Promise<void>
  updateTrip: (patch: Row) => Promise<void>
  saveLeg: (leg: Omit<Leg, 'id' | 'trip_id'>) => Promise<void>
  setError: (e: string | null) => void
}

/**
 * Holds one trip in memory. Each change goes to the local copy at once and then to Supabase.
 * If Supabase refuses a change, the store loads the trip again.
 */
export function useTripStore(tripId: string): TripStore {
  const [data, setData] = useState<TripData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const live = useRef(true)

  const reload = useCallback(async () => {
    setLoading(true)
    try {
      const d = await loadTrip(tripId)
      if (live.current) setData(d)
    } catch (e) {
      if (live.current) setError((e as Error).message)
    } finally {
      if (live.current) setLoading(false)
    }
  }, [tripId])

  useEffect(() => {
    live.current = true
    reload()
    return () => {
      live.current = false
    }
  }, [reload])

  const fail = useCallback(
    async (msg: string) => {
      setError(msg)
      await reload()
    },
    [reload],
  )

  const insert = useCallback(
    async <T extends Row>(table: TableName, row: T) => {
      const full = { id: crypto.randomUUID(), trip_id: tripId, ...row }
      const key = LIST_OF[table]
      if (key) setData((d) => (d ? { ...d, [key]: [...(d[key] as unknown[]), full] } : d))
      const { data: saved, error } = await supabase.from(table).insert(full).select('*').single()
      if (error) {
        await fail(error.message)
        throw new Error(error.message)
      }
      if (key) setData((d) => (d ? { ...d, [key]: (d[key] as unknown as Row[]).map((r) => (r.id === full.id ? saved : r)) } : d))
      return saved as T & { id: string }
    },
    [tripId, fail],
  )

  const update = useCallback(
    async (table: TableName, id: string, patch: Row) => {
      const key = LIST_OF[table]
      if (key) setData((d) => (d ? { ...d, [key]: (d[key] as unknown as Row[]).map((r) => (r.id === id ? { ...r, ...patch } : r)) } : d))
      const { error } = await supabase.from(table).update(patch).eq('id', id)
      if (error) await fail(error.message)
    },
    [fail],
  )

  const remove = useCallback(
    async (table: TableName, id: string) => {
      const key = LIST_OF[table]
      if (key)
        setData((d) => {
          if (!d) return d
          const next = { ...d, [key]: (d[key] as unknown as Row[]).filter((r) => r.id !== id) }
          return cascade(next, table, id)
        })
      const { error } = await supabase.from(table).delete().eq('id', id)
      if (error) await fail(error.message)
    },
    [fail],
  )

  const updateTrip = useCallback(
    async (patch: Row) => {
      setData((d) => (d ? { ...d, trip: { ...d.trip, ...patch } } : d))
      const { error } = await supabase.from('trips').update(patch).eq('id', tripId)
      if (error) await fail(error.message)
      else if ('start_date' in patch || 'end_date' in patch) await reload()
    },
    [tripId, fail, reload],
  )

  /** Saves a computed route. Two members can compute the same leg, so this is an upsert. */
  const saveLeg = useCallback(
    async (leg: Omit<Leg, 'id' | 'trip_id'>) => {
      const { data: saved, error } = await supabase
        .from('legs')
        .upsert({ trip_id: tripId, ...leg }, { onConflict: 'origin_place_id,dest_place_id,mode' })
        .select('*')
        .single()
      if (error || !saved) return
      setData((d) => {
        if (!d) return d
        const rest = d.legs.filter(
          (l) => !(l.origin_place_id === leg.origin_place_id && l.dest_place_id === leg.dest_place_id && l.mode === leg.mode),
        )
        return { ...d, legs: [...rest, saved as Leg] }
      })
    },
    [tripId],
  )

  return { data, error, loading, reload, insert, update, remove, updateTrip, saveLeg, setError }
}
