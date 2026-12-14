import { findPlaceId, placeFromGoogle, type PlaceDraft } from './google'
import { parseMapsLink } from './mapsLink'

export function looksLikeLink(text: string): boolean {
  return /^https?:\/\//i.test(text.trim()) || !!parseMapsLink(text)
}

async function expand(url: string): Promise<string> {
  const res = await fetch(`/api/expand-link?url=${encodeURIComponent(url)}`)
  const body = (await res.json()) as { url?: string; error?: string }
  if (!res.ok || !body.url) throw new Error(body.error ?? 'Could not open the short link')
  return body.url
}

/**
 * Turns a pasted Google Maps link (or "lat, lng") into a place.
 * Returns a Google place when it can find one. Otherwise it returns a plain point.
 */
export async function placeFromLink(text: string): Promise<{ draft?: PlaceDraft; point?: { lat: number; lng: number; name?: string } }> {
  let parsed = parseMapsLink(text)
  if (parsed?.short) parsed = parseMapsLink(await expand(text.trim()))
  if (!parsed) throw new Error('This is not a Google Maps link')

  if (parsed.placeId) return { draft: await placeFromGoogle(parsed.placeId) }
  const near = parsed.lat !== undefined && parsed.lng !== undefined ? { lat: parsed.lat, lng: parsed.lng } : undefined
  if (parsed.name) {
    const id = await findPlaceId(parsed.name, near)
    if (id) return { draft: await placeFromGoogle(id) }
  }
  if (near) return { point: { ...near, name: parsed.name } }
  throw new Error('No place found for this link')
}
