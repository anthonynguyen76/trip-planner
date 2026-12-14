export interface ParsedLink {
  name?: string
  lat?: number
  lng?: number
  placeId?: string
  /** A short link (maps.app.goo.gl). The app must expand it first. */
  short?: boolean
}

const SHORT_HOSTS = ['maps.app.goo.gl', 'goo.gl', 'g.co']

function num(s: string | undefined): number | undefined {
  if (s === undefined) return undefined
  const n = Number(s)
  return Number.isFinite(n) ? n : undefined
}

function coordsFrom(text: string): { lat: number; lng: number } | undefined {
  const m = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(text)
  if (!m) return undefined
  const lat = num(m[1])
  const lng = num(m[2])
  if (lat === undefined || lng === undefined || Math.abs(lat) > 90 || Math.abs(lng) > 180) return undefined
  return { lat, lng }
}

function decode(s: string): string {
  try {
    return decodeURIComponent(s.replace(/\+/g, ' ')).trim()
  } catch {
    return s.replace(/\+/g, ' ').trim()
  }
}

/** Reads a name, coordinates or a place ID from a Google Maps link. Returns undefined if it is not a Google Maps link. */
export function parseMapsLink(input: string): ParsedLink | undefined {
  const text = input.trim()
  // Plain "lat, lng" text.
  const plain = coordsFrom(text)
  if (plain) return plain

  let url: URL
  try {
    url = new URL(text)
  } catch {
    return undefined
  }
  const host = url.hostname.replace(/^www\./, '')
  if (SHORT_HOSTS.includes(host)) return { short: true }
  if (!/(^|\.)google\.[a-z.]+$/.test(host) || !(url.pathname.startsWith('/maps') || host.startsWith('maps.'))) return undefined

  const out: ParsedLink = {}
  const path = decodeURIComponent(url.pathname)

  // /maps/place/<name>/...
  const place = /\/place\/([^/]+)/.exec(url.pathname)
  if (place) {
    const name = decode(place[1])
    const c = coordsFrom(name)
    if (c) Object.assign(out, c)
    else out.name = name
  }

  // Exact place coordinates: !3d<lat>!4d<lng>
  const exact = /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/.exec(path)
  // Map center: @<lat>,<lng>,<zoom>
  const center = /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/.exec(path)
  if (exact) {
    out.lat = num(exact[1])
    out.lng = num(exact[2])
  } else if (center && out.lat === undefined) {
    out.lat = num(center[1])
    out.lng = num(center[2])
  }

  // Search links: ?api=1&query=...&query_place_id=..., ?q=..., ?destination=...
  const p = url.searchParams
  const pid = p.get('query_place_id') ?? p.get('destination_place_id') ?? p.get('place_id')
  if (pid) out.placeId = pid
  const q = p.get('query') ?? p.get('q') ?? p.get('destination')
  if (q) {
    const c = coordsFrom(q)
    if (c && out.lat === undefined) Object.assign(out, c)
    else if (!c && !out.name) out.name = q.trim()
  }

  return out.name || out.placeId || out.lat !== undefined ? out : undefined
}
