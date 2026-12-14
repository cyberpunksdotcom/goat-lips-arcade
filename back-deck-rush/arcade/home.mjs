import { service } from './service.mjs'
import rules from '../src/records.js'

const settings = {
  challenge: rules.club,
  shirtOffer:true, quickStart:true, clientCards:true, deviceScores:true,
  verifiedJoin:true, shareQuery:true, shareGame:true
}
const safe = text => text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  .replaceAll('"','&quot;').replaceAll("'",'&#39;')
const contentPolicy = "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; " +
  "img-src 'self' data: blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'"

// Read only the public preview for a verified link. Never embed remote HTML.
// A removed score or an unavailable board should still open the game.
async function sharedScore(id, send) {
  if (!id || !/^[\w-]{24}$/.test(id)) return null
  const link = service + '/?score=' + id
  const response = await send(link, { signal:AbortSignal.timeout(2400), redirect:'error' })
  if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) return null
  const page = await response.text()
  if (!page.includes(`<meta property="og:url" content="${link}">`)) return null
  const title = page.match(/<meta property="og:title" content="([^"<>]{1,180})">/)?.[1]
  const description = page.match(/<meta property="og:description" content="([^"<>]{1,260})">/)?.[1]
  const challenge = title?.match(/ earned (\$[0-9,]+) on (Open Mic|Pub Jam|Headliner|Encore) at Goat Lips!$/)
  if (!challenge || !description) return null
  return { id, title: title.replaceAll('&#39;',"'").replaceAll('&amp;','&'), description,
    prompt: 'Beat '+challenge[1]+' · '+challenge[2] }
}

export async function play(request, shell, send = fetch) {
  if (!['GET','HEAD'].includes(request.method)) return new Response(null, { status:405 })
  const url = new URL(request.url)
  const origin = url.origin
  const entry = await sharedScore(url.searchParams.get('score'), send).catch(() => null)
  const title = entry?.title || 'Goat Lips • Back Deck Rush'
  const description = entry?.description ||
    'You’ve got 45 seconds on the back deck at Goat Lips in Pensacola. Match orders, get the band playing and see how much you can earn in tips.'
  const canonical = origin + '/' + (entry ? '?score=' + entry.id : '')
  const image = origin + '/assets/back-deck-rush.png'
  const meta = {
    'og:type':'website', 'og:site_name':'Goat Lips Chew & Brewhouse',
    'og:url':canonical, 'og:title':title, 'og:description':description,
    'og:image':image, 'og:image:type':'image/png', 'og:image:width':'1200', 'og:image:height':'630',
    'og:image:alt':'The Goat Lips goat serves a sandwich and a cold drink under the lights on the back deck.',
    'twitter:card':'summary_large_image', 'twitter:title':title,
    'twitter:description':description, 'twitter:image':image
  }
  const tags = Object.entries(meta).map(([key, value]) =>
    `<meta ${key.startsWith('og:') ? 'property' : 'name'}="${key}" content="${safe(value)}">`).join('\n')
  const config = JSON.stringify({ ...settings, origin }).replaceAll('<','\\u003c')
  const head = tags + '\n<link rel="canonical" href="'+safe(canonical)+'">\n' +
    '<script type="application/json" id="house-settings">'+config+'</script>'
  let html = shell.replace(/<title>[^<]*<\/title>/, () => '<title>'+safe(title)+'</title>')
    .replace('</head>', () => head+'\n</head>')
  if (entry) html = html.replace('Pensacola, Florida', () => safe(entry.prompt))
  return new Response(request.method === 'HEAD' ? null : html, {
    headers: {
      'Content-Type':'text/html; charset=utf-8', 'Content-Security-Policy':contentPolicy,
      'Cache-Control':'private, no-store', 'Referrer-Policy':'no-referrer',
      'X-Content-Type-Options':'nosniff'
    }
  })
}
