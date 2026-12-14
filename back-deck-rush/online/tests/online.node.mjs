import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { randomBytes } from 'node:crypto'
import { board, start, register, submit, privateExport, sharedEntry } from '../server/house.mjs'
import Shift from '../server/shift.cjs'
import rules from '../server/records.cjs'

// Exercise the exact D1 statements and bindings in a disposable SQLite database.
function practice(t) {
  const data = new DatabaseSync(':memory:')
  const path = new URL('../drizzle/',import.meta.url)
  for(const name of readdirSync(path).filter(x=>x.endsWith('.sql')).sort())
    data.exec(readFileSync(new URL(name,path),'utf8'))
  t.after(()=>data.close())
  const DB = {
    prepare(sql) {
      const stmt=data.prepare(sql)
      return {bind(...args) { return { run:()=>stmt.run(...args),all:()=>({results:stmt.all(...args)}),first:()=>stmt.get(...args)??null } }}
    },
    batch(stmts) {
      data.exec('BEGIN')
      try { const result = stmts.map(s=>s.all()); data.exec('COMMIT'); return result }
      catch(err) { data.exec('ROLLBACK'); throw err }
    }
  }
  const env={DB,GOAT_KEY:randomBytes(32).toString('base64')}
  let stamp=Date.now()
  t.mock.method(Date,'now',()=>stamp)
  function run(player,level=1,limit=1) {
    const {seed,ticket} = start(env,level)
    const shift = new Shift(level,seed), round = new rules.RecordedShift(shift)
    for(let i=0;!shift.done&&i<5000;i++) {
      const order=shift.slots.find(Boolean)
      if(order && shift.served<limit) round.pick(order.items[0])
      round.advance(.33)
    }
    stamp+=Math.ceil(round.ticks*1000/60)
    assert.equal(shift.done,true)
    return {ticket,player,moves:round.moves,ticks:round.ticks,name:'Music Fan',tips:123456}
  }
  return {data,env,run}
}
const info={name:'QA Test',phone:'850 555 0138',email:'qa@example.test',visit:4,agree:true}

test('a retry, tied tenth place and four separate boards use only verified totals',async t=>{
  const {data,env,run}=practice(t)
  const {player}=await register(env,{...info,...run()})
  const first=run(player)
  const [a,b]=await Promise.all([submit(env,first),submit(env,first)])
  assert.equal(a.entry.id,b.entry.id)
  assert.equal(a.entry.tips,7)
  for(let i=2;i<=10;i++)assert.equal((await submit(env,run(player))).entry.place,i)
  assert.equal((await submit(env,run(player))).entry,null)
  const top=await submit(env,run(player,1,8))
  assert.equal(top.entry.place,1)
  assert.equal(top.entry.distinction,'record')
  assert.equal(top.rows.length,10)
  assert.equal(top.rows[1].id,a.entry.id)
  for(const level of [2,3,4])assert.equal((await submit(env,run(player,level,9))).entry.level,level)
  assert.equal(data.prepare('SELECT COUNT(*) as n FROM awards').get().n,0)
  assert.equal(data.prepare('SELECT COUNT(*) as n FROM announcements').get().n,0)
})
test('registration needs permission, remains encrypted and is absent from scores',async t=>{
  const {data,env,run}=practice(t)
  await assert.rejects(register(env,{...info,agree:false}))
  await assert.rejects(register(env,info))
  const completed={...info,...run()}
  const {player}=await register(env,completed)
  assert.equal((await register(env,completed)).player,player)
  assert.equal(data.prepare('SELECT COUNT(*) as n FROM players').get().n,1)
  const round=run(player)
  await assert.rejects(submit(env,{...round,name:'sh1t'}))
  await assert.rejects(submit(env,{...round,ticket:'abc'}))
  await assert.rejects(submit(env,{...round,player:'fake'}))
  await assert.rejects(submit(env,{...round,ticks:20}))
  assert.equal((await board(env,1)).rows.length,0)
  const result=await submit(env,round)
  const stored=data.prepare('SELECT contact FROM players').get().contact
  const visible=JSON.stringify(result)
  for(const field of [info.name,info.email,info.phone,rules.visits[4],player,round.ticket]) {
    assert.equal(visible.includes(field),false)
    assert.equal(stored.includes(field),false)
  }
  const csv=await privateExport(env)
  assert.ok(csv.includes(info.email) && csv.includes(rules.visits[4]))
  await assert.rejects(privateExport({...env,GOAT_KEY:randomBytes(32).toString('base64')}))
})

test('shared links can only open public entries and never carry registration data',async t=>{
  const {data,env,run}=practice(t)
  const {player}=await register(env,{...info,...run()})
  const {entry}=await submit(env,run(player))
  const card=await sharedEntry(env,entry.id)
  assert.equal(card.name,entry.name)
  assert.equal(card.player,undefined)
  assert.equal(card.contact,undefined)
  data.prepare("UPDATE scores SET season='practice'").run()
  assert.equal(await sharedEntry(env,entry.id),null)
  assert.deepEqual((await board(env,1)).rows,[])
})
