export type Mode = 'TRANSIT' | 'WALKING' | 'DRIVING'
export const MODES: { value: Mode; label: string }[] = [
  { value: 'TRANSIT', label: 'Transit' },
  { value: 'WALKING', label: 'Walk' },
  { value: 'DRIVING', label: 'Car / taxi' },
]

export interface Trip {
  id: string
  name: string
  start_date: string // YYYY-MM-DD
  end_date: string
  home_currency: string
}

export interface Member {
  trip_id: string
  email: string
  role: 'owner' | 'editor'
}

export interface Category {
  id: string
  trip_id: string
  name: string
  color: string
  position: number
}

export interface Link {
  label: string
  url: string
}

/** One Google opening-hours period. day: 0 = Sunday. */
export interface HoursPeriod {
  open: { day: number; hour: number; minute: number }
  close: { day: number; hour: number; minute: number } | null
}

export interface Place {
  id: string
  trip_id: string
  google_place_id: string | null
  name: string
  local_name: string | null
  local_lang: string | null
  country_code: string | null
  lat: number
  lng: number
  address: string | null
  category_id: string | null
  priority: 'must' | 'optional'
  notes: string
  links: Link[]
  website: string | null
  phone: string | null
  rating: number | null
  hours: HoursPeriod[] | null
  hours_text: string[] | null
  utc_offset_min: number | null
}

export interface Hotel {
  id: string
  trip_id: string
  place_id: string
  check_in: string
  check_out: string
  confirmation: string
  notes: string
}

export interface Day {
  id: string
  trip_id: string
  date: string
  title: string
  note: string
  end_mode: Mode
}

export interface Stop {
  id: string
  trip_id: string
  day_id: string
  place_id: string
  position: number
  start_time: string | null // HH:MM or HH:MM:SS
  duration_min: number | null
  mode: Mode
  notes: string
}

export interface Leg {
  id: string
  trip_id: string
  origin_place_id: string
  dest_place_id: string
  mode: Mode
  duration_s: number | null
  distance_m: number | null
  path: [number, number][] | null
  status: 'ok' | 'no_route'
}

export interface TripData {
  trip: Trip
  members: Member[]
  categories: Category[]
  places: Place[]
  hotels: Hotel[]
  days: Day[]
  stops: Stop[]
  legs: Leg[]
}

export type TableName = 'trips' | 'trip_members' | 'categories' | 'places' | 'hotels' | 'days' | 'stops' | 'legs'
