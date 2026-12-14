// Vercel function: GET /api/expand-link?url=https://maps.app.goo.gl/...
// Follows the redirects of a short Google Maps link and returns the full link.
// A browser cannot do this itself, because the redirect goes to another site.

const ALLOWED = /^(maps\.app\.goo\.gl|goo\.gl|g\.co|(www\.|maps\.)?google\.[a-z.]+)$/

export async function expandLink(input: string | null): Promise<{ status: number; body: { url?: string; error?: string } }> {
  if (!input) return { status: 400, body: { error: 'Missing url' } }
  let url: URL
  try {
    url = new URL(input)
  } catch {
    return { status: 400, body: { error: 'Not a link' } }
  }
  for (let i = 0; i < 6; i++) {
    if (url.protocol !== 'https:' || !ALLOWED.test(url.hostname)) {
      return { status: 400, body: { error: 'Only Google Maps links are allowed' } }
    }
    if (url.hostname.includes('google.') && url.pathname.startsWith('/maps')) return { status: 200, body: { url: url.toString() } }
    const res = await fetch(url, { redirect: 'manual', headers: { 'user-agent': 'Mozilla/5.0 (trip planner link expander)' } })
    const next = res.headers.get('location')
    if (!next) return { status: 200, body: { url: url.toString() } }
    url = new URL(next, url)
  }
  return { status: 400, body: { error: 'Too many redirects' } }
}

export async function GET(request: Request): Promise<Response> {
  const { status, body } = await expandLink(new URL(request.url).searchParams.get('url'))
  return Response.json(body, { status, headers: { 'cache-control': 'public, max-age=86400' } })
}
