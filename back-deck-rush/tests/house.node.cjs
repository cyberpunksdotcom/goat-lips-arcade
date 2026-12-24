const { test } = require('node:test')
const assert = require('node:assert/strict')
const { mkdtempSync, readdirSync, readFileSync, rmSync } = require('node:fs')
const { join } = require('node:path')
const { tmpdir } = require('node:os')
const { DatabaseSync } = require('node:sqlite')
const GoatShift = require('../src/shift.js')
const { RecordedShift: Round, visits, registration, rank, fps, houseNames, checkAlias } = require('../src/records.js')
const { openHouse } = require('../server/house.mjs')
const { announcement, deliverOne } = require('../server/facebook.mjs')
const { gameServer } = require('../server/http.mjs')
const { screenName, scoreNickname } = require('../server/rules.mjs')

const contact = { name:'Test Player', phone:'850-555-0123', email:'goat.qa@example.test', visit:1, agree:true }
const challenge = { id:'test', level:1, goal:7, prize:'a test prize' }
const fb = { enabled:true, token:'never-send', page:'00000', version:'v27.0' }
const origin = 'https://example.test'

function files(t) {
  const folder = mkdtempSync(join(tmpdir(),'goat-lips-'))
  t.after(() => rmSync(folder, { recursive:true, force:true }))
  return folder
}
function example(t, contest = challenge) {
  const directory = files(t)
  let now = 1700000000000
  const config = { directory, challenge:contest, now:() => now }
  const house = openHouse(config)
  const { player } = house.register(contact)
  const go = ms => { now += ms }
  return { house, player, directory, config, go, play(level=1, count=1, name='Blue') {
    const input = simulate(house.start(level), player, level, count, name)
    go(Math.ceil(input.ticks * 1000 / fps))
    return input
  } }
}
function simulate({ seed, ticket }, player, level=1, count=1, name='Blue') {
  const shift = new GoatShift(level, seed)
  const run = new Round(shift)
  let i = 0
  while (!shift.done && i++ < 5000) {
    const next = shift.slots.find(Boolean)
    if (next && shift.served < count) run.pick(next.items[0])
    run.advance(.283)
  }
  assert.equal(shift.done,true)
  return { player, ticket, name, moves:run.moves, ticks:run.ticks, tips:shift.tips }
}

test('all five familiarity choices, private registration validation and nickname moderation', () => {
  assert.equal(visits.length,5)
  assert.equal(registration(contact).contact.shirtSize,'')
  assert.equal(registration({...contact,shirtSize:'2XL'}).contact.shirtSize,'2XL')
  const updated={...contact,agree:undefined,notice:'score-entry-v2'}
  for(const emailUpdates of [true,false]) {
    assert.equal(registration({...updated,emailUpdates}).contact.emailUpdates,emailUpdates)
  }
  for(const emailUpdates of ['yes','false',null,1,undefined])assert.ok(registration({...updated,emailUpdates}).error)
  assert.equal(registration({...contact,thankYou:true}).contact.emailUpdates,undefined)
  for (const shirtSize of ['=INVALID', 'XXL', ['L'], 1]) assert.ok(registration({...contact,shirtSize}).error)
  for (let visit = 0; visit < 5; visit++) assert.equal(registration({ ...contact,visit }).contact.visit, visit)
  for (const extra of [{ visit:-1 },{ visit:5 },{ visit:'2' },{ email:'hi' },{ name:'' },{ phone:'1234' },{ agree:false }])
    assert.ok(registration({ ...contact, ...extra }).error)
  for (const name of ['Gulf Blues', "O’Malley", 'Fox 82', 'Jazz Bass', 'Stéphane', 'Pirate Booty', 'Burger Eater'])
    assert.equal(screenName(name),name)
  for (const name of [null, '', '    ', '<b>Pat</b>', 'MyNicknameIsFarTooLong', 'Z8505550134', 'pat@demo.com', 'Pat.'])
    assert.throws(() => screenName(name))
  for (const name of ['F u C k', 'sh1t', 'BAD-ASS', 'BootyEater', 'Booty Eater 5000',
    'B00ty-E4t3r', 'BOOTIE_EATER', 'Bôoty Eáter', 'BooootyEEaTer', 'Booty5000Eater',
    'B00ty E4ter 5000', 'Booty.Eater5000', 'Booty Eata5000', 'a$$hole', 'sh!t'])
    assert.equal(screenName(name),null,name)
  assert.throws(() => announcement({entry:{name:'sh1t'}},origin), /Review/)
  assert.equal(rank([], 0),0)
  assert.equal(rank(Array(10).fill({tips:5}), 5),0)
})

test('all 100 house nicknames fit, pass both filters and rotate before repeating', t => {
  assert.equal(houseNames.length,100)
  assert.equal(new Set(houseNames.map(name=>name.toLowerCase())).size,100)
  for (const name of houseNames) {
    assert.ok(name.length <= 16)
    assert.equal(checkAlias(name).name,name)
    assert.equal(screenName(name),name)
  }
  const db = new DatabaseSync(':memory:')
  t.after(()=>db.close())
  db.exec('CREATE TABLE scores(seq INTEGER PRIMARY KEY, nickname TEXT NOT NULL, season TEXT)')
  const insert = (name,season) => {
    const pick = scoreNickname({name},season)
    return db.prepare(`INSERT INTO scores(nickname,season) VALUES (${pick.sql},?) RETURNING nickname`)
      .get(...pick.values,season).nickname
  }
  const first = houseNames[0].toLowerCase()
  assert.equal(insert(first,'game'),first)
  const draws = Array.from({length:99},()=>insert('sh1t','game'))
  assert.deepEqual(new Set(draws),new Set(houseNames.slice(1)))
  insert(draws[0],'different season')
  assert.equal(insert('sh1t','game'),houseNames[0])
  assert.equal(insert('sh1t','game'),draws[0])
})

test('the local house saves nicknames per score and uses them in prize announcements', t => {
  const { house, play } = example(t)
  try {
    const run = play(1,3,'Booty Eater')
    const {entry} = house.submit(run)
    assert.ok(houseNames.includes(entry.name))
    assert.equal(entry.tips,run.tips)
    assert.deepEqual(house.submit(run).entry,entry)
    const next = house.submit({...play(2,3),name:null,housePick:true}).entry
    assert.ok(houseNames.includes(next.name))
    assert.notEqual(next.name,entry.name)
    assert.equal(house.board(1).rows[0].name,entry.name)
    const post = announcement(house.takePost(),origin)
    assert.ok(post.message.includes(entry.name))
    assert.ok(!post.message.includes(run.name))
  } finally { house.close() }
})

test('score comes from the seed and inputs for all four shifts, never a client total', t => {
  const { house, play } = example(t)
  try {
    for (let level=1; level<=4; level++) {
      const data = play(level, 11)
      const saved = house.submit({ ...data, tips:9000000, place:1 })
      assert.equal(saved.entry.tips,data.tips)
      assert.equal(saved.entry.level,level)
      assert.equal(saved.entry.served,11)
      assert.equal(saved.rows.length,1)
    }
  } finally { house.close() }
})

test('only ten entries, ordered ties, later high scores displace the last spot', t => {
  const { house, play } = example(t)
  try {
    const first = play()
    const leader = house.submit(first)
    assert.equal(leader.entry.place,1)
    assert.equal(leader.entry.distinction,'prize')
    assert.equal(house.submit(first).entry.id, leader.entry.id, 'network retry is idempotent')
    for (let i=2; i<=10; i++) {
      const saved = house.submit(play(1,1,'Guest ' + i))
      assert.equal(saved.entry.place,i)
      assert.equal(saved.entry.distinction,'')
    }
    const late = play()
    assert.equal(house.submit(late).entry,null)
    const better = house.submit(play(1,3,'Star'))
    assert.equal(better.rows.length,10)
    assert.equal(better.entry.place,1)
    assert.equal(better.entry.distinction,'record')
    assert.equal(better.rows[1].id,leader.entry.id)
    assert.equal(better.challenge.winner.id,leader.entry.id)
    assert.deepEqual(house.pending().map(row=>row.kind),['prize','record'])
    assert.equal(house.board(2).rows.length,0)
    assert.equal([...house.contacts({winner:true})].length,1)
  } finally { house.close() }
})

test('a practice target never creates a prize or Facebook post', t => {
  const { house, play } = example(t, { ...challenge, prize:'' })
  try {
    house.submit(play())
    house.submit(play(1,2))
    assert.equal(house.board(1).challenge.winner,null)
    assert.deepEqual(house.pending(),[])
  } finally { house.close() }
})

test('no announcement until threshold, then one prize and only strict new records', t => {
  const { house, play } = example(t, { ...challenge, goal:30 })
  try {
    house.submit(play(1,1))
    house.submit(play(1,2))
    house.submit(play(2,8))
    assert.deepEqual(house.pending(),[])
    const winning = house.submit(play(1,8))
    assert.equal(winning.entry.distinction,'prize')
    house.submit(play(1,4))
    house.submit(play(2,14))
    assert.deepEqual(house.pending().map(x=>x.kind),['prize','record'])
  } finally { house.close() }
})

test('invalid player, incomplete, expired, sped-up or altered rounds never get posted', t => {
  const { house, play, go, player } = example(t)
  try {
    const tooFast = simulate(house.start(1), player)
    assert.throws(() => house.submit(tooFast),/verified/)
    const data = play(1,5)
    for (const patch of [{player:''}, {ticket:'x'+data.ticket}, {ticks:1}, {ticks:3000}, {moves:[[1,0]]},
      {moves:[[0,6]]}, {moves:[]}, {name:'<tag>'}, {name:null}]) {
      assert.throws(() => house.submit({ ...data,...patch }))
    }
    go(86400001)
    assert.throws(() => house.submit(data),/expired/)
    assert.equal(house.board(1).rows.length,0)
  } finally { house.close() }
})

test('restart retains standings and encrypted private fields, removal preserves aliases', t => {
  const { house, config, directory, play } = example(t)
  const result = house.submit(play())
  house.close()
  for (const path of readdirSync(directory)) {
    const bytes = readFileSync(join(directory,path))
    for (const field of [contact.name,contact.email,contact.phone]) assert.equal(bytes.includes(field),false)
  }
  const reopened = openHouse(config)
  try {
    assert.equal(reopened.board(1).rows[0].id,result.entry.id)
    const [person] = reopened.contacts()
    assert.equal(person.email,contact.email)
    assert.equal(person.name,contact.name)
    assert.equal(person.phone,contact.phone)
    assert.equal(person.visit,visits[1])
    assert.equal(reopened.forgetBefore(Date.now()),1)
    assert.equal([...reopened.contacts()].length,0)
    assert.equal(reopened.board(1).rows[0].name,'Blue')
  } finally { reopened.close() }
})

test('Page publisher never sends contacts and deduplicates a win, a retry and a later record', async t => {
  const { house, play, go } = example(t)
  const messages = []
  const conf = { facebook:fb, origin }
  const mock = async (url, opts) => {
    assert.equal(url,'https://graph.facebook.com/v27.0/00000/feed')
    assert.ok(opts.headers.Authorization.endsWith('never-send'))
    messages.push(Object.fromEntries(opts.body))
    return Response.json({id:'test-'+messages.length})
  }
  try {
    const win = house.submit(play()).entry
    assert.equal(await deliverOne(house, { facebook:{ enabled:false } }, mock),false)
    assert.equal(messages.length,0)
    const limit = () => Response.json({error:{code:4}},{status:429})
    assert.equal(await deliverOne(house,conf,limit),false)
    assert.equal(await deliverOne(house,conf,mock),false)
    go(301000)
    assert.equal(await deliverOne(house,conf,mock),true)
    assert.equal(await deliverOne(house,conf,mock),false)
    assert.match(messages[0].message,/first to hit \$7/)
    assert.equal(messages[0].link,origin+'/s/'+win.id)
    house.submit(play(1,4))
    assert.equal(await deliverOne(house,conf,mock),true)
    assert.match(messages[1].message,/new Open Mic record/)
    assert.doesNotMatch(messages[1].message,/prize/)
    assert.equal(messages.length,2)
    assert.doesNotMatch(JSON.stringify(messages),/Test Player|example\.test.*@|goat\.qa|555-0123|never-send|Heard of you/)
    house.submit(play(1,12))
    await deliverOne(house,conf,async () => { throw Error('connection lost') })
    assert.equal(house.pending()[2].state,'review')
    assert.equal(await deliverOne(house,conf,mock),false)
  } finally { house.close() }
})


test('HTTP separates private data, public scores and share metadata, including concurrent finishes', async t => {
  const directory = files(t)
  let now = 1700000000000
  const app = gameServer({ directory, challenge, origin, facebook:{enabled:false}, now:() => now })
  const { port } = await app.listen(0,'127.0.0.1')
  const url = 'http://127.0.0.1:' + port
  const get = path => fetch(url + path)
  const post = (path,data,extra={}) => fetch(url + '/api/' + path, {
    method:'POST',headers:{'Content-Type':'application/json',...extra},body:JSON.stringify(data),
  })
  try {
    for (const path of ['/.env','/.data/house.sqlite','/server/house.mjs','/private.key','/api/players','/api/board/5','/tools/bundle.mjs'])
      assert.equal((await get(path)).status,404)
    assert.equal((await post('player',contact,{origin:'https://unrelated.invalid'})).status,403)
    assert.equal((await post('player',{ ...contact, visit:-1 })).status,400)
    const clients = await Promise.all(['Pat','Jo'].map(async (name,i) => {
      const { player } = await (await post('player',{...contact,visit:i})).json()
      const auth = await (await post('run',{level:1})).json()
      return simulate(auth,player,1,1,name)
    }))
    now += 45000
    const results = await Promise.all(clients.map(async row => (await post('score',row)).json()))
    const wins = results.filter(data => data.entry.distinction === 'prize')
    assert.equal(wins.length,1)
    assert.equal(app.house.pending().length,1)
    const board = await (await get('/api/board/1')).json()
    assert.equal(board.rows.length,2)
    const path = '/s/' + wins[0].entry.id
    const page = await (await get(path)).text()
    assert.ok(page.includes('content="' + origin + path + '.png"'))
    assert.match(page,/property="og:title"/)
    assert.match(page,/Open Mic/)
    const picture = await get(path+'.png')
    assert.equal(picture.headers.get('Content-Type'),'image/png')
    const png = Buffer.from(await picture.arrayBuffer())
    assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[1200,630])
    const publicInfo = JSON.stringify({ results, board, page, home:await (await get('/')).text() })
    for (const value of [contact.email, contact.phone, contact.name, visits[1], ...clients.flatMap(c => [c.ticket,c.player])])
      assert.equal(publicInfo.includes(value),false)
  } finally { await app.close() }
})


test('practice tickets, registrations and visit counts stay out of a fresh promotion', t => {
  const { house, config, play } = example(t, { ...challenge, id:'rehearsal', prize:'' })
  const practice = play(1,14)
  house.close()
  const live = openHouse({ ...config, challenge })
  try {
    assert.throws(() => live.submit(practice),/ticket/)
    assert.deepEqual([...live.contacts()], [])
    const current = live.start(1)
    assert.throws(() => live.submit({ ...practice, ticket:current.ticket }), /player details/)
    live.register({ ...contact, visit:4 })
    assert.deepEqual([...live.contacts()].map(p => p.visit), [visits[4]])
    assert.equal(live.forgetBefore(Date.now()),1)
    assert.equal(live.board(1).rows.length,0)
    assert.equal(live.board(1).challenge.winner,null)
  } finally { live.close() }
  const rehearsal = openHouse(config)
  try { assert.deepEqual([...rehearsal.contacts()].map(p => p.visit), [visits[1]]) }
  finally { rehearsal.close() }
})

test('the server verifies pre-update penalties only for signed unexpired legacy rounds', () => {
  const { tickets, verifyRun } = require('../server/rules.mjs')
  const { createHmac } = require('node:crypto')
  const key = 'fixture-secret', season = 'demo', time=1700000000000
  let now = time
  const house = tickets(key, season, () => now)
  const current = house.start(1)
  const raw = [1, current.seed, time, 'old-player-run'].join('.')
  const oldTicket = raw + '.' + createHmac('sha256',key).update('goat-run-v1:demo:'+raw).digest('base64url')
  const shift = new GoatShift(1,current.seed)
  const round = new Round(shift)
  round.pick(shift.slots.find(Boolean).items[0])
  round.advance(1.3)
  round.pick((shift.slots.find(Boolean).items[0]+1)%3)
  round.advance(45)
  now += 46000
  assert.equal(verifyRun(house.read(oldTicket),round).tips,5)
  assert.equal(verifyRun(house.read(current.ticket),{...round,version:1}).tips,4)
  assert.throws(()=>house.read(current.ticket.replace('.v2.', '.')),/expired/)
  now += 86400000
  assert.throws(()=>house.read(oldTicket),/expired/)
})
