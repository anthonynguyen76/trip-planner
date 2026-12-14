import type { HoursPeriod, Mode, Place } from './types'

/** Fields of a place that come from Google (the rest belongs to the trip). */
export type PlaceDraft = Pick<
  Place,
  'google_place_id' | 'name' | 'local_name' | 'local_lang' | 'country_code' | 'lat' | 'lng' | 'address' | 'website' | 'phone' | 'rating' | 'hours' | 'hours_text' | 'utc_offset_min'
>

/** Local language for a country. English-speaking countries return undefined. */
const LOCAL_LANG: Record<string, string> = {
  JP: 'ja', TW: 'zh-TW', CN: 'zh-CN', HK: 'zh-HK', MO: 'zh-HK', KR: 'ko', TH: 'th', VN: 'vi', ID: 'id', MY: 'ms',
  FR: 'fr', BE: 'fr', DE: 'de', AT: 'de', CH: 'de', IT: 'it', ES: 'es', MX: 'es', AR: 'es', CL: 'es', PE: 'es', CO: 'es',
  PT: 'pt', BR: 'pt-BR', NL: 'nl', GR: 'el', TR: 'tr', RU: 'ru', PL: 'pl', CZ: 'cs', HU: 'hu', SE: 'sv', NO: 'no',
  DK: 'da', FI: 'fi', IS: 'is', HR: 'hr', IL: 'he', AE: 'ar', EG: 'ar', MA: 'ar', JO: 'ar',
}

export function localLang(countryCode: string | null | undefined): string | undefined {
  return countryCode ? LOCAL_LANG[countryCode.toUpperCase()] : undefined
}

async function placesLib() {
  return (await google.maps.importLibrary('places')) as google.maps.PlacesLibrary
}

const DETAIL_FIELDS = [
  'id', 'displayName', 'formattedAddress', 'location', 'addressComponents', 'regularOpeningHours',
  'rating', 'websiteURI', 'nationalPhoneNumber', 'utcOffsetMinutes',
]

/** Gets a place from Google: English details, then the name in the local language. */
export async function placeFromGoogle(placeId: string): Promise<PlaceDraft> {
  const { Place } = await placesLib()
  const p = new Place({ id: placeId, requestedLanguage: 'en' })
  await p.fetchFields({ fields: DETAIL_FIELDS })

  const country = p.addressComponents?.find((c) => c.types.includes('country'))?.shortText ?? null
  const lang = localLang(country)
  let localName: string | null = null
  if (lang) {
    try {
      const lp = new Place({ id: placeId, requestedLanguage: lang })
      await lp.fetchFields({ fields: ['displayName'] })
      if (lp.displayName && lp.displayName !== p.displayName) localName = lp.displayName
    } catch {
      // The local name is optional.
    }
  }

  const hours: HoursPeriod[] | null = p.regularOpeningHours
    ? p.regularOpeningHours.periods.map((x) => ({
        open: { day: x.open.day, hour: x.open.hour, minute: x.open.minute },
        close: x.close ? { day: x.close.day, hour: x.close.hour, minute: x.close.minute } : null,
      }))
    : null

  return {
    google_place_id: placeId,
    name: p.displayName ?? 'Unnamed place',
    local_name: localName,
    local_lang: lang ?? null,
    country_code: country,
    lat: p.location?.lat() ?? 0,
    lng: p.location?.lng() ?? 0,
    address: p.formattedAddress ?? null,
    website: p.websiteURI ?? null,
    phone: p.nationalPhoneNumber ?? null,
    rating: p.rating ?? null,
    hours,
    hours_text: p.regularOpeningHours?.weekdayDescriptions ?? null,
    utc_offset_min: p.utcOffsetMinutes ?? null,
  }
}

export interface Suggestion {
  placeId: string
  main: string
  secondary: string
}

export function newSessionToken(): google.maps.places.AutocompleteSessionToken | undefined {
  try {
    return new google.maps.places.AutocompleteSessionToken()
  } catch {
    return undefined
  }
}

/** Name suggestions while the user types. */
export async function autocomplete(
  input: string,
  bias: google.maps.LatLngBoundsLiteral | undefined,
  sessionToken: google.maps.places.AutocompleteSessionToken | undefined,
): Promise<Suggestion[]> {
  const { AutocompleteSuggestion } = await placesLib()
  const { suggestions } = await AutocompleteSuggestion.fetchAutocompleteSuggestions({
    input,
    language: 'en',
    locationBias: bias,
    sessionToken,
  })
  return suggestions
    .map((s) => s.placePrediction)
    .filter((p): p is google.maps.places.PlacePrediction => !!p)
    .map((p) => ({ placeId: p.placeId, main: p.mainText?.text ?? p.text.text, secondary: p.secondaryText?.text ?? '' }))
}

/** Best Google match for a free-text query, for example "Ueno Zoo, Tokyo". */
export async function findPlaceId(query: string, near?: { lat: number; lng: number }): Promise<string | undefined> {
  const { Place } = await placesLib()
  const { places } = await Place.searchByText({
    textQuery: query,
    fields: ['id'],
    language: 'en',
    maxResultCount: 1,
    locationBias: near ? { center: near, radius: 20_000 } : undefined,
  })
  return places[0]?.id
}

export interface RouteResult {
  duration_s: number | null
  distance_m: number | null
  path: [number, number][] | null
  status: 'ok' | 'no_route'
}

function simplify(path: [number, number][], max = 400): [number, number][] {
  if (path.length <= max) return path
  const step = path.length / max
  const out: [number, number][] = []
  for (let i = 0; i < max; i++) out.push(path[Math.floor(i * step)])
  out.push(path[path.length - 1])
  return out
}

/** One leg from Google Routes. */
export async function computeRoute(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number },
  mode: Mode,
  departure?: Date,
): Promise<RouteResult> {
  const { Route } = (await google.maps.importLibrary('routes')) as google.maps.RoutesLibrary
  const useTime = departure && departure.getTime() > Date.now() + 60_000 ? departure : undefined
  try {
    const { routes } = await Route.computeRoutes({
      origin: from,
      destination: to,
      travelMode: mode,
      departureTime: mode === 'TRANSIT' ? useTime : undefined,
      fields: ['durationMillis', 'distanceMeters', 'path'],
    })
    const r = routes?.[0]
    if (!r) return { duration_s: null, distance_m: null, path: null, status: 'no_route' }
    const path = (r.path ?? []).map((p) => [Math.round(p.lat * 1e5) / 1e5, Math.round(p.lng * 1e5) / 1e5] as [number, number])
    return {
      duration_s: r.durationMillis != null ? Math.round(r.durationMillis / 1000) : null,
      distance_m: r.distanceMeters ?? null,
      path: simplify(path),
      status: 'ok',
    }
  } catch (e) {
    console.warn('Route failed', e)
    return { duration_s: null, distance_m: null, path: null, status: 'no_route' }
  }
}
