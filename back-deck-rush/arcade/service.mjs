// Vercel hosts the game. Both public addresses use the same signed rounds
// and the same Top 10. Never relay cookies, auth headers or staff requests.
export const service = 'https://goat-lips-back-deck-rush.chivalrouspike.chatgpt.site'
const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }
const json = (body, status = 200) => Response.json(body, { status, headers })
const fail = (error, status) => json({ error }, status)
const unavailable = () => fail('The house board is offline. Please try again.', 503)
const select = (source, keys) => Object.fromEntries(keys.map(key => [key, source[key]]))

function entry(row) {
  return row && select(row, ['id','name','level','tips','served','streak','place','distinction','created'])
}

function clean(path, data) {
  if (path === '/api/run') return select(data, ['ticket','seed','thankYou'])
  if (path === '/api/player') return select(data, ['player'])
  const challenge = select(data.challenge, ['id','level','goal','prize','discount','closesAt','closed'])
  challenge.winner = entry(data.challenge.winner)
  challenge.champion = entry(data.challenge.champion)
  const results = { rows: data.rows.slice(0, 10).map(entry), challenge }
  if (path === '/api/score') {
    results.entry = entry(data.entry)
    if (/^GL600-[0-9A-F]{18}$/.test(data.clubCode)) results.clubCode = data.clubCode
  }
  return results
}

export async function scores(request, send = fetch) {
  const { pathname, origin } = new URL(request.url)
  const board = /^\/api\/board\/[1-4]$/.test(pathname)
  if (!board && !['/api/run','/api/score','/api/player'].includes(pathname)) return fail('Unknown request.', 404)
  if (request.method !== (board ? 'GET' : 'POST')) return fail('Unsupported request.', 405)
  const options = {
    method: request.method,
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(5200), redirect: 'error', cache: 'no-store'
  }
  if (!board) {
    const site = request.headers.get('sec-fetch-site')
    const source = request.headers.get('origin')
    if (site === 'cross-site' || (source && source !== origin)) return fail('Please submit from the game.', 403)
    if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json')
      return fail('Expected JSON.', 415)
    const max = pathname === '/api/run' ? 256 : 320000
    if (Number(request.headers.get('content-length')) > max) return fail('Entry too large.', 413)
    const body = await request.arrayBuffer()
    if (body.byteLength > max) return fail('Entry too large.', 413)
    options.body = body
    options.headers['Content-Type'] = 'application/json'
    options.headers.Origin = service
  }
  try {
    const response = await send(service + pathname, options)
    if (!response.headers.get('content-type')?.includes('application/json')) return unavailable()
    const result = await response.json()
    if (response.ok) return json(clean(pathname, result), response.status)
    if (response.status >= 400 && response.status < 500 && typeof result.error === 'string')
      return fail(result.error, response.status)
  } catch { /* A dropped request must not log a registration or a signed ticket. */ }
  return unavailable()
}

export default { fetch: request => scores(request) }
