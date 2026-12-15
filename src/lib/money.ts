import type { Cost, CostType, Trip, TripData } from './types'

/** A low–high range in the home currency. `missingRate` is true when a currency has no rate. */
export interface Range {
  low: number
  high: number
}

export interface Totals {
  /** Sum of the estimates (low and high). A cost with only one estimate counts it as both. */
  estimate: Range
  /** Sum of the actual amounts. */
  actual: number
  /** Expected total: the actual amount where known, the estimate where not. */
  expected: Range
  count: number
  /** Costs with an amount in a currency that has no rate. They are not in the sums. */
  noRate: number
}

/** Converts an amount to the home currency. Returns null when the currency has no rate. */
export function toHome(amount: number, currency: string, trip: Pick<Trip, 'home_currency' | 'rates'>): number | null {
  if (currency === trip.home_currency) return amount
  const rate = trip.rates?.[currency]
  return rate && rate > 0 ? amount / rate : null
}

/** The estimate of a cost as a range. Null when the cost has no estimate. */
export function estimateOf(c: Pick<Cost, 'est_low' | 'est_high'>): Range | null {
  const lo = c.est_low ?? c.est_high
  const hi = c.est_high ?? c.est_low
  return lo == null || hi == null ? null : { low: Math.min(lo, hi), high: Math.max(lo, hi) }
}

/**
 * The date that a cost counts on, for the day totals:
 * its own date, else the date of its flight, else the check-in date of its hotel,
 * else the date of its place when that place is on exactly one day. Otherwise null (trip total only).
 */
export function costDate(c: Cost, data: Pick<TripData, 'flights' | 'hotels' | 'stops' | 'days'>): string | null {
  if (c.date) return c.date
  if (c.flight_id) {
    const f = data.flights.find((x) => x.id === c.flight_id)
    if (f) return f.dep_date
  }
  if (c.hotel_id) {
    const h = data.hotels.find((x) => x.id === c.hotel_id)
    if (h) return h.check_in
  }
  if (c.place_id) {
    const dayIds = new Set(data.stops.filter((s) => s.place_id === c.place_id).map((s) => s.day_id))
    if (dayIds.size === 1) {
      const [only] = dayIds
      return data.days.find((d) => d.id === only)?.date ?? null
    }
  }
  return null
}

export function sumCosts(costs: Cost[], trip: Pick<Trip, 'home_currency' | 'rates'>): Totals {
  const t: Totals = { estimate: { low: 0, high: 0 }, actual: 0, expected: { low: 0, high: 0 }, count: costs.length, noRate: 0 }
  for (const c of costs) {
    const est = estimateOf(c)
    const conv = (n: number) => toHome(n, c.currency, trip)
    const estH = est ? { low: conv(est.low), high: conv(est.high) } : null
    const actH = c.actual != null ? conv(c.actual) : null
    if ((est && estH?.low == null) || (c.actual != null && actH == null)) {
      t.noRate++
      continue
    }
    if (estH && estH.low != null && estH.high != null) {
      t.estimate.low += estH.low
      t.estimate.high += estH.high
    }
    if (actH != null) {
      t.actual += actH
      t.expected.low += actH
      t.expected.high += actH
    } else if (estH && estH.low != null && estH.high != null) {
      t.expected.low += estH.low
      t.expected.high += estH.high
    }
  }
  return t
}

export function byType(costs: Cost[]): Map<CostType, Cost[]> {
  const m = new Map<CostType, Cost[]>()
  for (const c of costs) m.set(c.type, [...(m.get(c.type) ?? []), c])
  return m
}

/** Costs of each date, for the day totals. Costs with no date are not in the map. */
export function byDate(data: Pick<TripData, 'costs' | 'flights' | 'hotels' | 'stops' | 'days'>): Map<string, Cost[]> {
  const m = new Map<string, Cost[]>()
  for (const c of data.costs) {
    const d = costDate(c, data)
    if (d) m.set(d, [...(m.get(d) ?? []), c])
  }
  return m
}

const SYMBOL: Record<string, string> = { USD: '$', JPY: '¥', TWD: 'NT$', EUR: '€', GBP: '£', HKD: 'HK$', CAD: 'CA$', AUD: 'A$', KRW: '₩', CNY: 'CN¥' }
const NO_DECIMALS = new Set(['JPY', 'KRW', 'TWD'])

export function money(amount: number, currency: string): string {
  const digits = NO_DECIMALS.has(currency) ? 0 : 2
  const n = amount.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })
  const sym = SYMBOL[currency]
  return sym ? `${sym}${n}` : `${n} ${currency}`
}

/** Whole numbers for totals, for example "$6,640–10,310". */
export function moneyRange(r: Range, currency: string): string {
  const whole = (n: number) => Math.round(n).toLocaleString('en-US')
  const sym = SYMBOL[currency] ?? ''
  const tail = sym ? '' : ` ${currency}`
  return Math.round(r.low) === Math.round(r.high) ? `${sym}${whole(r.low)}${tail}` : `${sym}${whole(r.low)}–${whole(r.high)}${tail}`
}
