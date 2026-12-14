import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { play } from '../arcade/home.mjs'
import { scores, service } from '../arcade/service.mjs'

const origin = 'https://arcade.goatlips.com'
const shell = await readFile(new URL('../index.html', import.meta.url), 'utf8')
const id = 'N3v3r-Send-Private-Data1'
const settings = html => JSON.parse(html.split('id="house-settings">')[1].split('</script>')[0])
const post = (path, data, headers = {}) => new Request(origin + path, {
  method:'POST', body: JSON.stringify(data),
  headers: { 'content-type':'application/json', origin, ...headers }
})

test('the arcade desk address redirects to the private service without proxying private data', async () => {
  const config=JSON.parse(await readFile(new URL('../vercel.json',import.meta.url),'utf8'))
  const desk=config.redirects.find(({source})=>source==='/desk')
  assert.equal(desk.destination,service+'/desk')
  assert.equal(desk.permanent,false)
  assert.equal((await scores(new Request(origin+'/desk'))).status,404)
})

test('Vercel serves a complete, shareable game without contacting the board on launch', async () => {
  let called = false
  for (const path of ['/', '/?score=bad', '/?utm_source=facebook']) {
    const response = await play(new Request(origin + path), shell, () => { called = true })
    const html = await response.text()
    assert.equal(settings(html).origin, origin)
    assert.equal(settings(html).quickStart, true)
    const {goal,level,discount,closesAt,prize}=settings(html).challenge
    assert.deepEqual([goal,level,discount,closesAt],[600,4,20,null])
    assert.match(prize,/free Goat Lips Arcade T-shirt/)
    assert.ok(html.includes('property="og:url" content="'+origin+'/"'))
    assert.ok(html.includes('property="og:image" content="'+origin+'/assets/back-deck-rush.png"'))
    assert.ok(html.includes('id="start"'))
    assert.doesNotMatch(html, /chatgpt\.site|GOAT_KEY/)
    assert.match(response.headers.get('content-security-policy'), /script-src 'self'/)
  }
  assert.equal(called, false)
})

test('only a verified public result changes the challenge and canonical address', async () => {
  const link = '/?score=' + id
  const send = async url => {
    assert.equal(url, service + link)
    return new Response(`<meta property="og:url" content="${url}">
      <meta property="og:title" content="Sam&#39;s Band earned $1,280 on Headliner at Goat Lips!">
      <meta property="og:description" content="52 guests served, 17 in a row. Can you beat that score?">
      <script>alert('unrelated')</script>`, {headers:{'content-type':'text/html; charset=utf-8'}})
  }
  const view = () => new Request(origin + link)
  const html = await (await play(view(), shell, send)).text()
  assert.ok(html.includes('<link rel="canonical" href="'+origin+link+'">'))
  assert.match(html, /Beat \$1,280 · Headliner/)
  assert.match(html, /Sam&#39;s Band earned/)
  assert.doesNotMatch(html, /unrelated|chatgpt\.site/)
  for (const missing of [async () => { throw Error() }, async () => new Response('Not available')]) {
    const normal = await (await play(view(), shell, missing)).text()
    assert.ok(normal.includes('id="start"'))
    assert.ok(!normal.includes(id))
  }
})

test('score routes never forward staff requests, off-site posts or excessive bodies', async () => {
  let called = false
  for (const [request, code] of [
    [new Request(origin+'/desk'),404],
    [new Request(origin+'/api/board/5'),404],
    [post('/api/board/1',{}),405],
    [new Request(origin+'/api/player'),405],
    [post('/api/run',{}, {origin:'https://elsewhere.example'}),403],
    [post('/api/score',{}, {'sec-fetch-site':'cross-site'}),403],
    [post('/api/player',{}, {'content-type':'text/plain'}),415],
    [post('/api/run',{padding:' '.repeat(257)}),413],
    [post('/api/score',{padding:' '.repeat(320001)}),413]
  ]) {
    assert.equal((await scores(request, async () => { called = true })).status, code)
  }
  assert.equal(called, false)
})

test('only the game fields flow back. Credentials, headers and query strings stay behind', async () => {
  const privateInfo = {email:'private@example.test', phone:'850 555 0123', visit:3, contact:'private', player:'private', shirtSize:'4XL', clubCode:'private'}
  const row = {id, level:1, name:'Opener', tips:520, ...privateInfo}
  const challenge = {id:'encore-600-v1',level:4,goal:600,prize:'T-shirt',winner:row,champion:row,...privateInfo}
  const cases = [
    [new Request(origin+'/api/board/1?email=private'),'/api/board/1',{rows:[row],challenge}],
    [post('/api/score',{name:'Opener'}),'/api/score',{entry:row,rows:[row],challenge}],
    [post('/api/player',privateInfo),'/api/player',{player:'accepted',...{contact:'private'}}],
    [post('/api/run',{level:1}),'/api/run',{seed:45,ticket:'valid',thankYou:true,extra:'private'}]
  ]
  for (const [request, path, reply] of cases) {
    request.headers.set('Cookie','session=private')
    request.headers.set('Authorization','Bearer private')
    const response = await scores(request, async (url, options) => {
      assert.equal(url, service+path)
      assert.equal(options.redirect, 'error')
      assert.doesNotMatch(JSON.stringify(options.headers), /private|cookie|authorization/i)
      if (request.method==='POST') assert.equal(options.headers.Origin, service)
      return Response.json(reply, {status:200, headers:{'set-cookie':'private'}})
    })
    assert.equal(response.status, 200)
    assert.match(response.headers.get('cache-control'), /no-store/)
    assert.equal(response.headers.get('set-cookie'), null)
    const data = await response.json()
    assert.doesNotMatch(JSON.stringify(data), /private|850 555|visit|4XL/)
    if (reply.rows) assert.equal(data.rows[0].tips, 520)
    if (reply.ticket) { assert.equal(data.ticket, 'valid'); assert.equal(data.thankYou,true) }
    if (reply.player) assert.equal(data.player, 'accepted')
  }
})

test('recoverable errors preserve the game message and unexpected service responses stay private', async () => {
  const run = () => post('/api/score',{})
  const expected = await scores(run(), async () => Response.json({error:'Try another name.'},{status:409}))
  assert.equal(expected.status,409)
  assert.deepEqual(await expected.json(), {error:'Try another name.'})
  for (const send of [async () => { throw Error('internal') }, async () => new Response('internal'),
    async () => Response.json({error:'internal'}, {status:500})]) {
    const broken = await scores(run(), send)
    assert.equal(broken.status,503)
    assert.doesNotMatch(await broken.text(),/internal/)
  }
})
