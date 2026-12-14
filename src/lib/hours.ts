import type { HoursPeriod } from './types'

const WEEK = 7 * 1440

export type HoursCheck = 'open' | 'closed' | 'unknown'

/**
 * Is the place open for the full visit?
 * weekday: 0 = Sunday. startMin and endMin are minutes after midnight on that day (endMin can pass 1440).
 */
export function checkHours(periods: HoursPeriod[] | null | undefined, weekday: number, startMin: number, endMin: number): HoursCheck {
  if (!periods) return 'unknown'
  if (periods.length === 0) return 'closed'
  // Google marks "open 24 hours" as one period with no close.
  if (periods.some((p) => !p.close)) return 'open'

  const start = weekday * 1440 + startMin
  const end = weekday * 1440 + Math.max(endMin, startMin)
  for (const p of periods) {
    const o = p.open.day * 1440 + p.open.hour * 60 + p.open.minute
    let c = p.close!.day * 1440 + p.close!.hour * 60 + p.close!.minute
    if (c <= o) c += WEEK
    // Try the period in this week, the week before and the week after.
    for (const shift of [-WEEK, 0, WEEK]) {
      if (start >= o + shift && end <= c + shift) return 'open'
    }
  }
  return 'closed'
}
