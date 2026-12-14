export const env = {
  supabaseUrl: import.meta.env.VITE_SUPABASE_URL as string | undefined,
  supabaseKey: import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined,
  mapsKey: import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined,
  // A map ID is necessary for advanced markers. DEMO_MAP_ID works for tests.
  mapId: (import.meta.env.VITE_GOOGLE_MAP_ID as string | undefined) || 'DEMO_MAP_ID',
}

export function missingEnv(): string[] {
  const out: string[] = []
  if (!env.supabaseUrl) out.push('VITE_SUPABASE_URL')
  if (!env.supabaseKey) out.push('VITE_SUPABASE_ANON_KEY')
  if (!env.mapsKey) out.push('VITE_GOOGLE_MAPS_API_KEY')
  return out
}
