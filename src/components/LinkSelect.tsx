import { linkOptions, linkValue, parseLink } from '../lib/links'
import type { LinkTarget, TripData } from '../lib/types'

/** Select for what a cost or a task links to: nothing, a hotel, a flight or a place. */
export function LinkSelect({ data, value, onChange }: { data: TripData; value: Partial<LinkTarget>; onChange: (t: LinkTarget) => void }) {
  const o = linkOptions(data)
  return (
    <select value={linkValue(value)} onChange={(e) => onChange(parseLink(e.target.value))} aria-label="Links to">
      <option value="">No link</option>
      {o.hotels.length > 0 && (
        <optgroup label="Hotels">
          {o.hotels.map((x) => (
            <option key={x.value} value={x.value}>
              {x.label}
            </option>
          ))}
        </optgroup>
      )}
      {o.flights.length > 0 && (
        <optgroup label="Flights">
          {o.flights.map((x) => (
            <option key={x.value} value={x.value}>
              {x.label}
            </option>
          ))}
        </optgroup>
      )}
      {o.places.length > 0 && (
        <optgroup label="Places">
          {o.places.map((x) => (
            <option key={x.value} value={x.value}>
              {x.label}
            </option>
          ))}
        </optgroup>
      )}
    </select>
  )
}
