import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { randomBytes } from 'node:crypto'
import { board, start, register, submit, privateExport, registrationPage, sharedEntry, thankPlayer,
  clubDiscount, setClosing, localClosing, challenge, notifySignup, orderHandoff } from '../server/house.mjs'
import { thankYouMessage } from '../server/thanks.mjs'
import { registrationCards } from '../server/desk.mjs'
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
  function run(player,level=1,limit=1,requireSingle=false) {
    let seed,ticket
    do { ({seed,ticket} = start(env,level)) }
    while (requireSingle && new Shift(level,seed).slots.find(Boolean).items.length!==1)
    const shift = new Shift(level,seed), round = new rules.RecordedShift(shift)
    for(let i=0;!shift.done&&i<5000;i++) {
      const order=shift.slots.find(Boolean)
      if(order && (limit==='first-star' ? !shift.stars : shift.served<limit)) round.pick(order.items[0])
      round.advance(.33)
    }
    stamp+=Math.ceil(round.ticks*1000/60)
    assert.equal(shift.done,true)
    return {ticket,player,moves:round.moves,ticks:round.ticks,name:'Music Fan',tips:123456}
  }
  return {data,env,run,advance:milliseconds=>{stamp+=milliseconds}}
}
const info={name:'QA Test',phone:'850 555 0138',email:'qa@example.test',visit:4,agree:true}

test('the owner desk groups aliases by registration, including entries with no score',async t=>{
  const {env,run}=practice(t)
  const {player}=await register(env,{...info,...run(),shirtSize:'XL'})
  await submit(env,{...run(player),name:'First Player'})
  await submit(env,{...run(player,2,3),name:'Next Song'})
  await register(env,{...info,...run(),name:'Pat & Sam',email:'pat@example.test',notice:rules.registrationNotice,emailUpdates:false})
  const page=await registrationPage(env)
  assert.equal(page.more,false)
  assert.equal(page.registrations.length,2)
  const [latest,earliest]=page.registrations
  assert.equal(latest.updates,'No')
  assert.equal(latest.scores.length,0)
  assert.equal(earliest.updates,'Not asked')
  assert.equal(earliest.visit,rules.visits[4])
  assert.equal(earliest.shirtSize,'XL')
  assert.equal(earliest.email,info.email)
  assert.deepEqual(earliest.scores.map(s=>[s.alias,s.shift]),[['First Player','Open Mic'],['Next Song','Pub Jam']])
  const html=registrationCards(page)
  assert.match(html,/Pat &amp; Sam/)
  assert.match(html,/Registered without a saved score/)
  assert.match(html,/<summary>Contact details/)
  assert.doesNotMatch(html,/GL600-|<script|player=|score-entry-v2/)
  assert.doesNotMatch(registrationCards({...page,registrations:[{...latest,name:'<img src=x>',email:'<b>unsafe'}]}),/<img|<b>unsafe/)
  assert.equal((await registrationPage(env,'practice')).registrations.length,0)
  for(let i=0;i<24;i++)await register(env,{...info,...run(),name:'New Guest '+i})
  const first=await registrationPage(env,undefined,NaN)
  assert.equal(first.registrations.length,25)
  assert.equal(first.page,1)
  assert.equal(first.more,true)
  assert.match(registrationCards(first),/Older entries/)
  const second=await registrationPage(env,undefined,2)
  assert.equal(second.more,false)
  assert.deepEqual(second.registrations,[earliest])
  assert.match(registrationCards(second),/Newer entries/)
})

test('private occasional email preferences are separate from score receipts and registration alerts',async t=>{
  const {env,data,run}=practice(t)
  env.RESEND_API_KEY='test-only'
  env.GOAT_ALERT_EMAIL='office@example.test'
  const calls=[]
  const send=async (_url,options)=>{
    calls.push(JSON.parse(options.body))
    return Response.json({id:'sent'})
  }
  for(const [i,choice] of [true,false].entries()){
    const email='guest'+i+'@example.test'
    const played=run()
    const form={...info,agree:undefined,...played,email,notice:rules.registrationNotice,scoreEmailShown:true,emailUpdates:choice}
    const {player}=await register(env,form)
    assert.equal((await register(env,{...form,emailUpdates:!choice})).player,player)
    await notifySignup(env,player,{send})
    const result=await submit(env,{...played,player})
    await thankPlayer(env,result.entry.id,{send})
    assert.equal(calls.at(-1).to[0],email)
    assert.match(calls.at(-1).text,/one-time email confirms your first saved score/)
    assert.doesNotMatch(JSON.stringify([result,await board(env,1),...calls]),/emailUpdates|Occasional emails|score-entry-v2/)
  }
  const justUpdates={...info,agree:undefined,notice:rules.registrationNotice,emailUpdates:true,email:'updates@example.test'}
  const {player}=await register(env,{...justUpdates,...run(),scoreEmailShown:false,thankYou:true})
  await thankPlayer(env,(await submit(env,run(player))).entry.id,{send})
  await register(env,{...info,...run(),thankYou:true})
  assert.equal(calls.length,4)
  assert.equal(calls.filter(mail=>mail.to[0]===env.GOAT_ALERT_EMAIL).length,2)
  assert.equal(data.prepare('SELECT COUNT(*) AS n FROM thank_yous').get().n,2)
  const entries=(await privateExport(env)).trimEnd().split('\r\n')
  assert.match(entries[0],/"Occasional emails"$/)
  assert.match(entries[1],/"guest0@example.test".*"Yes"$/)
  assert.match(entries[2],/"guest1@example.test".*"No"$/)
  assert.match(entries[3],/"updates@example.test".*"Yes"$/)
  assert.match(entries[4],/"Not asked"$/)
  assert.doesNotMatch(JSON.stringify(data.prepare('SELECT contact FROM players').all()),/emailUpdates|guest0@example.test/)
})

test('one private staff notification per new registration, separate from player email',async t=>{
  const {env,run,data}=practice(t)
  env.RESEND_API_KEY='test-only'
  env.GOAT_ALERT_EMAIL='office@example.test'
  const deliveries=[]
  const send=async (_url,options)=>{
    deliveries.push(JSON.parse(options.body))
    return Response.json({id:'ok'})
  }
  const entry={...info,shirtSize:'3XL',...run(),thankYou:false}
  const {player}=await register(env,entry)
  await Promise.all([notifySignup(env,player,{send}),notifySignup(env,(await register(env,entry)).player,{send})])
  assert.equal(deliveries.length,1)
  assert.deepEqual(deliveries[0].to,[env.GOAT_ALERT_EMAIL])
  assert.ok(deliveries[0].html.includes('/desk'))
  for(const privateText of [info.email,info.phone,info.name,player,entry.ticket,'3XL',rules.visits[4]])
    assert.equal(JSON.stringify(deliveries[0]).includes(privateText),false)
  assert.equal(data.prepare('SELECT state FROM signup_alerts').get().state,'accepted')
  assert.equal(data.prepare('SELECT count(*) AS n FROM thank_yous').get().n,0)
  const legacy=await register(env,{...info,...run()})
  data.prepare("UPDATE players SET notice='public-game-contact-v1'").run()
  assert.equal(await notifySignup(env,legacy.player,{send}),undefined)
  assert.equal(deliveries.length,1)
})

test('only the separate shop can claim a paid order, and retries never create a second claim',async t=>{
  const {env}=practice(t)
  env.GOAT_SHOP_KEY=randomBytes(36).toString('base64url')
  const auth='Bearer '+env.GOAT_SHOP_KEY
  const reference='GL-'+randomBytes(16).toString('hex')
  const invoke=(action,token=auth)=>orderHandoff(env,token,{reference,action})
  await assert.rejects(invoke('claim','Bearer '+'x'.repeat(48)),/Unavailable/)
  const attempts=await Promise.all([invoke('claim'),invoke('claim'),invoke('claim')])
  assert.equal(attempts.filter(a=>a.state==='claimed').length,1)
  assert.equal((await invoke('review')).state,'review')
  assert.equal((await invoke('claim')).state,'review')
  assert.equal((await invoke('queued')).state,'queued')
  assert.equal((await invoke('review')).state,'queued')
  assert.equal((await invoke('claim')).state,'queued')
})

test('only Encore earns the first free shirt and each $600 member gets a private email-bound code',async t=>{
  const {data,env,run}=practice(t)
  const {player}=await register(env,{...info,...run(),shirtSize:'3XL'})
  const earlier=await submit(env,run(player,3,90))
  assert.ok(earlier.entry.tips>=600)
  assert.equal(earlier.clubCode,null)
  assert.equal(earlier.challenge.winner,null)
  const miss=await submit(env,run(player,4,4))
  assert.equal(miss.clubCode,null)
  const first=run(player,4,55)
  const [one,two,retry]=await Promise.all([submit(env,first),submit(env,run(player,4,70)),submit(env,first)])
  assert.equal(one.entry.distinction,'prize')
  assert.ok(one.entry.tips>=600)
  assert.equal(one.challenge.winner.id,one.entry.id)
  assert.equal(two.challenge.winner.id,one.entry.id)
  assert.notEqual(two.entry.distinction,'prize')
  assert.equal(one.clubCode,retry.clubCode)
  assert.notEqual(one.clubCode,two.clubCode)
  assert.equal(data.prepare('SELECT COUNT(*) AS n FROM awards').get().n,1)
  assert.equal(data.prepare("SELECT COUNT(*) AS n FROM announcements WHERE kind='prize'").get().n,1)
  const code=one.clubCode
  assert.match(code,/^GL600-[A-F0-9]{18}$/)
  assert.equal(await clubDiscount(env,{code:code.toLowerCase(),email:' QA@example.TEST '}),20)
  assert.equal(await clubDiscount(env,{code,email:'somebody@example.test'}),0)
  assert.equal(await clubDiscount(env,{code:one.entry.id,email:info.email}),0)
  const publicInfo=JSON.stringify([one.entry,one.rows,one.challenge,await sharedEntry(env,one.entry.id),await board(env,4)])
  assert.doesNotMatch(publicInfo,/club_code|clubCode|GL600-|3XL|shirtSize|qa@example.test/)
  const csv=await privateExport(env)
  assert.match(csv,/"3XL","Music Fan","\d+","Yes","20%","GL600-[0-9A-F]{18}",""/)
  const receipt=thankYouMessage(info.email,{...one.entry,clubCode:code})
  for (const part of [receipt.text,receipt.html]) {
    assert.ok(part.includes(code))
    assert.match(part,/20% off/)
    assert.match(part,/free Goat Lips Arcade T-shirt/)
    assert.doesNotMatch(part,/3XL|Music Fan/)
  }
})

test('eligible Encore players outside the ten still register, get a discount and keep their real rank',async t=>{
  const {env,run}=practice(t)
  const {player}=await register(env,{...info,...run()})
  for(let n=0;n<12;n++) await submit(env,run(player,4,110))
  const attempt=run(null,4,55)
  const other=await register(env,{...info,...attempt,shirtSize:'XL'})
  const saved=await submit(env,{...attempt,player:other.player})
  assert.equal(saved.entry.place,13)
  assert.equal(saved.rows.length,10)
  assert.ok(saved.rows.every(r=>r.tips>saved.entry.tips))
  assert.ok(saved.clubCode)
  await assert.rejects(register(env,{...info,...run(null,4,2)}),/last spot/)
})

test('open-ended until set by staff, frozen Encore high score after closing, earlier ties win',async t=>{
  const {env,run,advance}=practice(t)
  const {player}=await register(env,{...info,...run()})
  const first=await submit(env,run(player,4,1,true))
  const tied=await submit(env,run(player,4,1,true))
  assert.equal(first.entry.tips,tied.entry.tips)
  assert.equal(tied.challenge.closesAt,null)
  assert.equal(tied.challenge.champion,null)
  const at=localClosing(Date.now()+3600000)
  await setClosing(env,at)
  assert.equal(localClosing((await board(env,4)).challenge.closesAt),at)
  await setClosing(env,'')
  assert.equal((await board(env,1)).challenge.closesAt,null)
  await setClosing(env,at)
  advance(3700000)
  const after=await submit(env,run(player,4,65))
  assert.ok(after.entry.tips>=challenge.goal)
  assert.equal(after.clubCode,null)
  assert.equal(after.challenge.winner,null)
  assert.equal(after.challenge.closed,true)
  assert.equal(after.challenge.champion.id,first.entry.id)
  await assert.rejects(setClosing(env,''),/already closed/)
  const csv=await privateExport(env)
  assert.ok(csv.includes('"7","","","","Yes"'))
})

test('staff dates are Pensacola wall time, with explicit handling of missing and repeated times',async t=>{
  const {env}=practice(t)
  await assert.rejects(setClosing(env,'2020-08-20T10:00'))
  await assert.rejects(setClosing(env,'2030-03-10T02:30'))
  await assert.rejects(setClosing(env,'2030-11-03T01:30'))
  for (const [date,utc] of [['2030-07-04T12:00','2030-07-04T17:00Z'],['2030-12-10T12:00','2030-12-10T18:00Z']]) {
    await setClosing(env,date)
    assert.equal((await board(env,4)).challenge.closesAt,Date.parse(utc))
  }
})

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
test('house picks follow the score across retries, boards, share links and the desk',async t=>{
  const {data,env,run}=practice(t)
  const {player}=await register(env,{...info,...run(),name:info.name})
  const names=[]
  for (const [index,fields] of [{name:'BootyEater'}, {name:'Booty Eater 5000'},
    {name:'BAD-ASS'}, {name:null,housePick:true}].entries()) {
    const round={...run(player,index+1,3),...fields}
    const [saved,retry]=await Promise.all([submit(env,round),submit(env,round)])
    const {entry}=saved
    assert.deepEqual(retry.entry,entry)
    assert.ok(rules.houseNames.includes(entry.name))
    assert.ok(!names.includes(entry.name))
    names.push(entry.name)
    assert.equal((await board(env,index+1)).rows[0].name,entry.name)
    assert.equal((await sharedEntry(env,entry.id)).name,entry.name)
    assert.equal((await submit(env,{...round,name:'Second Try'})).entry.name,entry.name)
  }
  const clean=await submit(env,{...run(player),name:'Gulf Blues',housePick:true})
  assert.equal(clean.entry.name,'Gulf Blues')
  const [contact]=(await registrationPage(env)).registrations
  assert.equal(contact.name,info.name)
  assert.equal(contact.email,info.email)
  assert.deepEqual(contact.scores.map(s=>s.alias),[...names,'Gulf Blues'])
  assert.deepEqual(data.prepare('SELECT nickname FROM scores ORDER BY seq').all().map(r=>r.nickname),[...names,'Gulf Blues'])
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
  await assert.rejects(submit(env,{...round,name:'<tag>'}))
  await assert.rejects(submit(env,{...round,name:null}))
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

test('earlier forms still require their original receipt choice and a saved score, without backfill', async t => {
  const { data, env, run } = practice(t)
  const calls = []
  const transport = async (...args) => { calls.push(args); return Response.json({id:'test'}) }
  assert.equal(start(env,1).thankYou,false)
  const old = await register(env,{...info,...run(),thankYou:true})
  const {entry} = await submit(env,run(old.player))
  env.RESEND_API_KEY = 'test-fixture'
  assert.equal(start(env,1).thankYou,true)
  await thankPlayer(env,entry.id,{send:transport})
  for (const value of [false, 'on', 1, undefined]) {
    const { player } = await register(env,{...info,...run(),thankYou:value})
    const result = await submit(env,run(player))
    await thankPlayer(env,result.entry.id,{send:transport})
  }
  await register(env,{...info,...run(),thankYou:true})
  await thankPlayer(env,'unverified',{send:transport})
  assert.equal(calls.length,0)
  assert.equal(data.prepare('SELECT COUNT(*) as n FROM thank_yous').get().n,0)
})

test('one opted-in thank-you per address, even after races, retries, returning players and multiple signups', async t => {
  const { data, env, run } = practice(t)
  env.RESEND_API_KEY='test-key'
  const calls=[]
  const transport=async (url,options)=>{
    assert.equal(url,'https://api.resend.com/emails')
    assert.equal(options.headers.Authorization,'Bearer test-key')
    assert.equal(options.redirect,'manual')
    calls.push({key:options.headers['Idempotency-Key'],data:JSON.parse(options.body)})
    if(calls.length===1)throw Error('Lost connection')
    return Response.json({id:'mock-id'})
  }
  const { player }=await register(env,{...info,...run(),thankYou:true})
  const first=run(player)
  const { entry }=await submit(env,first)
  const image=readFileSync(new URL('../server/back-deck.jpg',import.meta.url),'base64')
  const receipt=id=>thankPlayer(env,id,{banner:'data:image/jpeg;base64,'+image,send:transport,wait:async()=>{}})
  await Promise.all([receipt(entry.id),receipt(entry.id)])
  await receipt((await submit(env,first)).entry.id)
  await receipt((await submit(env,run(player,2,3))).entry.id)
  const other=await register(env,{...info,...run(),email:info.email.toUpperCase(),thankYou:true})
  await receipt((await submit(env,run(other.player))).entry.id)
  assert.equal(calls.length,2, 'only the failed provider request should be retried')
  assert.deepEqual(calls[0],calls[1])
  assert.equal(calls[0].key,'goat-thanks/'+entry.id)
  const mail = calls[0].data
  assert.equal(mail.from,'Goat Lips Arcade <thanks@mail.goatlips.com>')
  assert.deepEqual(mail.to,[info.email])
  assert.match(mail.subject,/Thanks for playing/)
  assert.equal(mail.attachments[0].content,image)
  assert.ok(mail.html.includes('cid:'+mail.attachments[0].content_id))
  assert.match(mail.html,/Best streak/)
  for(const content of [mail.text,mail.html]){
    assert.ok(content.includes('Open Mic') && content.includes('$7') && content.includes('#1'))
    assert.ok(content.includes('https://arcade.goatlips.com/?score='+entry.id))
    for(const field of [info.name,info.email,info.phone,entry.name,player,first.ticket,rules.visits[4]]) assert.equal(content.includes(field),false)
  }
  const rows=data.prepare('SELECT * FROM thank_yous').all()
  assert.equal(rows.length,1)
  assert.equal(rows[0].state,'accepted')
  assert.ok(!JSON.stringify(rows).includes(info.email))
  assert.ok(!JSON.stringify(await board(env,1)).includes(rows[0].recipient))
})

test('a provider error is private and does not invalidate, duplicate or delay a saved score', async t=>{
  const { data, env, run }=practice(t)
  env.RESEND_API_KEY='test-key'
  const {player}=await register(env,{...info,...run(),thankYou:true})
  const post=run(player), saved=await submit(env,post)
  let tries=0
  const fail=async()=>{tries++;return Response.json({error:info.email},{status:403})}
  assert.equal(await thankPlayer(env,saved.entry.id,{send:fail}),'failed')
  await thankPlayer(env,saved.entry.id,{send:fail})
  assert.equal(tries,1)
  assert.equal((await submit(env,post)).entry.id,saved.entry.id)
  const [row]=data.prepare('SELECT * FROM thank_yous').all()
  assert.equal(row.state,'failed')
  assert.ok(!JSON.stringify(row).includes(info.email))
})

test('a verified Open Mic pass registers below the cutoff without a public score or club prize',async t=>{
  const {env,data,run}=practice(t)
  const leader=(await register(env,{...info,...run()})).player
  for(let i=0;i<10;i++) await submit(env,{...run(leader,1,100),name:'Leader '+i})
  const before=await board(env,1)
  assert.equal(before.rows.length,10)
  env.RESEND_API_KEY='test-only'
  env.GOAT_ALERT_EMAIL='office@example.test'
  const form={...info,agree:undefined,email:'new@example.test',notice:rules.registrationNotice,
    scoreEmailShown:true,emailUpdates:false}
  // Neither client-supplied tips nor client-supplied stars qualify a failed shift.
  await assert.rejects(register(env,{...form,...run(),stars:3,tips:9999}),/last spot/)
  const played=run(null,1,'first-star')
  assert.equal((await submit(env,{...played,player:leader})).entry,null)
  const {player}=await register(env,{...form,...played})
  const deliveries=[]
  const send=async (_url,options)=>{
    deliveries.push(JSON.parse(options.body))
    return Response.json({id:'ok'})
  }
  let id
  for(let i=0;i<2;i++){
    assert.equal((await register(env,{...form,...played})).player,player)
    await notifySignup(env,player,{send})
    const {entry,clubCode,rows}=await submit(env,{...played,player,name:'Hidden Player'})
    assert.equal(entry.distinction,'private')
    assert.ok(entry.tips>=new Shift(1,1).target && entry.tips<170)
    assert.ok(entry.tips<before.rows.at(-1).tips)
    assert.equal(entry.level,1)
    assert.equal(clubCode,null)
    assert.deepEqual(rows,before.rows)
    if(i) assert.equal(entry.id,id)
    id=entry.id
    await thankPlayer(env,id,{send})
  }
  assert.equal(await sharedEntry(env,id),null)
  assert.deepEqual(await board(env,1),before)
  assert.equal(data.prepare('SELECT COUNT(*) AS n FROM announcements').get().n,0)
  assert.equal(data.prepare('SELECT COUNT(*) AS n FROM awards').get().n,0)
  const {registrations}=await registrationPage(env)
  assert.equal(registrations.length,2)
  const first=registrations.find(person=>person.email===form.email)
  assert.equal(first.updates,'No')
  assert.equal(first.scores.length,1)
  assert.equal(first.scores[0].alias,'Hidden Player')
  assert.equal(deliveries.length,2)
  assert.equal(deliveries[0].to[0],env.GOAT_ALERT_EMAIL)
  const receipt=deliveries[1]
  assert.equal(receipt.to[0],form.email)
  assert.ok(receipt.text.includes(rules.money(first.scores[0].tips)))
  assert.match(receipt.text,/saved privately/)
  assert.doesNotMatch(receipt.text+receipt.html,/\?score=|GL600-|Rank earned|#11\b/)
})
