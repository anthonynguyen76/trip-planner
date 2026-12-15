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
  /** Units of each currency for 1 unit of the home currency. Example: { JPY: 158 }. */
  rates: Record<string, number>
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
  /** Set when this stop is a flight. Then place_id is the departure airport. */
  flight_id: string | null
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

export interface Flight {
  id: string
  trip_id: string
  airline: string
  number: string
  from_place_id: string
  to_place_id: string
  dep_date: string
  dep_time: string | null // local time at the departure airport
  arr_date: string
  arr_time: string | null // local time at the arrival airport
  confirmation: string
  notes: string
}

export type CostType = 'flights' | 'lodging' | 'food' | 'transport' | 'activities' | 'shopping' | 'extras'
export const COST_TYPES: { value: CostType; label: string }[] = [
  { value: 'flights', label: 'Flights' },
  { value: 'lodging', label: 'Lodging' },
  { value: 'food', label: 'Food' },
  { value: 'transport', label: 'Transport' },
  { value: 'activities', label: 'Activities' },
  { value: 'shopping', label: 'Shopping' },
  { value: 'extras', label: 'Extras' },
]

export interface Cost {
  id: string
  trip_id: string
  name: string
  type: CostType
  currency: string
  est_low: number | null
  est_high: number | null
  actual: number | null
  date: string | null
  place_id: string | null
  hotel_id: string | null
  flight_id: string | null
  notes: string
  created_at?: string
}

export interface Task {
  id: string
  trip_id: string
  text: string
  due_date: string | null
  done: boolean
  place_id: string | null
  hotel_id: string | null
  flight_id: string | null
  notes: string
  created_at?: string
}

/** What a cost or a task can link to. */
export type LinkTarget = { place_id: string | null; hotel_id: string | null; flight_id: string | null }

export interface TripData {
  trip: Trip
  members: Member[]
  categories: Category[]
  places: Place[]
  hotels: Hotel[]
  days: Day[]
  stops: Stop[]
  legs: Leg[]
  flights: Flight[]
  costs: Cost[]
  tasks: Task[]
}

export type TableName =
  | 'trips'
  | 'trip_members'
  | 'categories'
  | 'places'
  | 'hotels'
  | 'days'
  | 'stops'
  | 'legs'
  | 'flights'
  | 'costs'
  | 'tasks'
