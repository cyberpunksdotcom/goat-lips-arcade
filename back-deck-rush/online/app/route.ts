import { env } from 'cloudflare:workers'
import shell from '../game.html?raw'
import { options, sharedEntry } from '../server/house.mjs'
import rules from '../server/records.cjs'

export const dynamic = 'force-dynamic'

const escape = (text:string) => text.replaceAll('&','&amp;').replaceAll('<','&lt;')
  .replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')

export async function GET(request:Request) {
  const url = new URL(request.url)
  const origin = url.origin
  // Old owner-only scores never resolve as public links. A broken or retired
  // link still lands on the playable game, even if the board is unavailable.
  const entry = await sharedEntry(env,url.searchParams.get('score')).catch(() => null)
  const shift = entry ? rules.shifts[entry.level - 1] : ''
  const title = entry ? `${entry.name} earned ${rules.money(entry.tips)} on ${shift} at Goat Lips!` : 'Goat Lips • Back Deck Rush'
  const description = entry ? `${entry.served} guests served, ${entry.streak} in a row. Can you beat that score?`
    : 'You’ve got 45 seconds on the back deck at Goat Lips in Pensacola. Match orders, get the band playing and see how much you can earn in tips.'
  const canonical = origin + '/' + (entry ? '?score=' + encodeURIComponent(entry.id) : '')
  const image = origin + '/assets/back-deck-rush.png'
  const meta = [
    ['og:type','website'], ['og:site_name','Goat Lips Chew & Brewhouse'],
    ['og:url',canonical], ['og:title',title], ['og:description',description],
    ['og:image',image], ['og:image:type','image/png'], ['og:image:width','1200'], ['og:image:height','630'],
    ['og:image:alt','The Goat Lips goat serves a sandwich and a cold drink under the lights on the back deck.'],
    ['twitter:card','summary_large_image'], ['twitter:title',title], ['twitter:description',description], ['twitter:image',image],
  ].map(([key,value]) => `<meta ${key.startsWith('og:') ? 'property' : 'name'}="${key}" content="${escape(value)}">`).join('\n')
  const config = JSON.stringify({...options,origin}).replaceAll('<','\\u003c')
  let html = shell.replace(/<title>[^<]*<\/title>/, () => '<title>'+escape(title)+'</title>')
    .replace('</head>', () => meta+'\n<link rel="canonical" href="'+escape(canonical)+'">\n'+
      '<script type="application/json" id="house-settings">'+config+'</script></head>')
  if (entry) html = html.replace('Pensacola, Florida</div>', () =>
    'Beat '+escape(rules.money(entry.tips))+' · '+escape(shift)+'</div>')
  return new Response(html, { headers: {
    'Content-Type':'text/html; charset=utf-8',
    'Cache-Control':'private, no-store',
    'Referrer-Policy':'no-referrer',
    'X-Content-Type-Options':'nosniff',
    'Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; img-src 'self' data: blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'",
  } })
}
