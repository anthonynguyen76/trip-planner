import type { Hotel } from './types'

/** Dates are plain 'YYYY-MM-DD' strings. All math is in UTC, so time zones do not move a date. */
function toUtc(date: string): number {
  const [y, m, d] = date.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}

function fromUtc(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10)
}

export function addDays(date: string, n: number): string {
  return fromUtc(toUtc(date) + n * 86_400_000)
}

/** 0 = Sunday, as in Google opening hours. */
export function weekday(date: string): number {
  return new Date(toUtc(date)).getUTCDay()
}

export function dateRange(start: string, end: string): string[] {
  const out: string[] = []
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d)
  return out
}

export function formatDay(date: string): string {
  return new Date(toUtc(date)).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })
}

/** Today in the viewer's local time zone, as 'YYYY-MM-DD'. */
export function today(): string {
  const n = new Date()
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`
}

/** The hotel where the group sleeps on the night that starts on `date`. */
export function hotelForNight(hotels: Hotel[], date: string): Hotel | undefined {
  return hotels.find((h) => h.check_in <= date && date < h.check_out)
}

/** A day starts at the hotel of the night before and ends at the hotel of that night. */
export function dayHotels(hotels: Hotel[], date: string): { start?: Hotel; end?: Hotel } {
  return { start: hotelForNight(hotels, addDays(date, -1)), end: hotelForNight(hotels, date) }
}

export function nights(h: Pick<Hotel, 'check_in' | 'check_out'>): number {
  return Math.round((toUtc(h.check_out) - toUtc(h.check_in)) / 86_400_000)
}

/** 'HH:MM' or 'HH:MM:SS' to minutes after midnight. */
export function timeToMin(t: string | null | undefined): number | null {
  if (!t) return null
  const m = /^(\d{1,2}):(\d{2})/.exec(t)
  if (!m) return null
  return Number(m[1]) * 60 + Number(m[2])
}

export function minToTime(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

export function formatDuration(seconds: number): string {
  const min = Math.max(1, Math.round(seconds / 60))
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  const r = min % 60
  return r ? `${h} h ${r} min` : `${h} h`
}
