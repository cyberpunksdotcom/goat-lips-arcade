// Separate online score service. Keep all personal data behind the desk.
import { createHmac, createCipheriv, createDecipheriv, randomBytes, timingSafeEqual } from 'node:crypto'
import { Buffer } from 'node:buffer'
import rules from './records.cjs'
import { GameError, scoreNickname, tickets, verifyRun, opaque } from './rules.mjs'
import { canSend, receiptNotice, sendReceipt, sendSignupAlert } from './thanks.mjs'

// Keep the running public board and its original signed tickets. Only new,
// verified Encore entries can join this contest. Old scores have a null club.
export const season = 'public-practice'
export const challenge = rules.club
const scoreNotice = rules.registrationNotice + '+score-receipt-v1'
export const options = { challenge, shirtOffer:true, quickStart:true, clientCards:true, deviceScores:true,
  verifiedJoin:true, shareQuery:true, shareGame:true }
const fields = 'public_id AS id, nickname AS name, level, tips, served, streak, place, distinction, created'
const leaders = "SELECT "+fields+" FROM scores WHERE season=? AND level=? AND distinction<>'private' ORDER BY tips DESC, seq ASC LIMIT 10"
const winner = 'SELECT '+fields+' FROM scores WHERE public_id=(SELECT score FROM awards WHERE season=?)'
const isOpen = 'NOT EXISTS(SELECT 1 FROM club_contests WHERE id=? AND closes_at<=?)'
const dateFormat = new Intl.DateTimeFormat('sv-SE',{ timeZone:'America/Chicago',year:'numeric',
  month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23' })
export const localClosing = stamp => stamp ? dateFormat.format(stamp).replace(' ','T') : ''

// Only accept unambiguous Pensacola wall-clock times, including at the two
// daylight-saving transitions. No dependency on the owner's browser time zone.
export async function setClosing(env, value) {
  let cutoff = null
  const now = Date.now()
  if (value !== '') {
    if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value)) throw new GameError('Choose a closing date and time.')
    const wall = Date.parse(value + ':00Z')
    const matches = [5,6].map(h=>wall+h*3600000).filter(v=>Number.isFinite(v)&&localClosing(v)===value)
    if (matches.length !== 1 || matches[0]<=now)
      throw new GameError('Choose a future Pensacola time outside the clock change.')
    cutoff = matches[0]
  }
  const row = await env.DB.prepare(`INSERT INTO club_contests(id,closes_at) VALUES(?,?)
    ON CONFLICT(id) DO UPDATE SET closes_at=excluded.closes_at
    WHERE club_contests.closes_at IS NULL OR club_contests.closes_at>?
    RETURNING id`).bind(challenge.id,cutoff,now).first()
  if (!row) throw new GameError('The contest has already closed.',409)
}

function privateKeys(env) {
  const raw = Buffer.from(env.GOAT_KEY || '', 'base64')
  if (raw.length !== 32) throw new GameError('The house board is temporarily unavailable.',503)
  const derive = purpose => createHmac('sha256', raw).update('goat-phone-v1:' + purpose).digest()
  return {
    playerId: token => derive('player:' + token).toString('hex'),
    recipientId: email => derive('thanks:' + email.trim().toLowerCase()).toString('hex'),
    box: derive('contact'),
    ticket: tickets(derive('run'), season)
  }
}
function seal(key, id, value) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm',key,iv)
  cipher.setAAD(Buffer.from(id))
  const body = Buffer.concat([cipher.update(JSON.stringify(value),'utf8'), cipher.final()])
  return Buffer.concat([iv,cipher.getAuthTag(),body]).toString('base64')
}
function unseal(key,id,encoded) {
  const data = Buffer.from(encoded,'base64')
  const cipher = createDecipheriv('aes-256-gcm',key,data.subarray(0,12))
  cipher.setAAD(Buffer.from(id))
  cipher.setAuthTag(data.subarray(12,28))
  return JSON.parse(Buffer.concat([cipher.update(data.subarray(28)),cipher.final()]).toString('utf8'))
}
const queries = (db,level) => [
  db.prepare(leaders).bind(season,level),
  db.prepare(winner).bind(challenge.id),
  db.prepare('SELECT closes_at FROM club_contests WHERE id=?').bind(challenge.id),
  db.prepare('SELECT '+fields+' FROM scores WHERE club=? ORDER BY tips DESC,seq ASC LIMIT 1').bind(challenge.id)
]
function summarize([records,prizes,settings,leaders]) {
  const closesAt = settings.results[0]?.closes_at ?? null
  const closed = closesAt !== null && closesAt<=Date.now()
  const champion = closed ? leaders.results[0] || null : null
  return {rows:records.results, challenge:{...challenge,closesAt,closed,champion,winner:prizes.results[0] || null}}
}
export async function board(env,level) {
  if (!rules.validLevel(level)) throw new GameError('Unknown shift.')
  return summarize(await env.DB.batch(queries(env.DB,level)))
}
export async function sharedEntry(env,id) {
  if (typeof id!=='string' || !/^[\w-]{24}$/.test(id)) return null
  return env.DB.prepare("SELECT "+fields+" FROM scores WHERE season=? AND public_id=? AND distinction<>'private'")
    .bind(season,id).first()
}
export function start(env,level) {
  return { ...privateKeys(env).ticket.start(level), thankYou: canSend(env) }
}
// The server replay determines whether Open Mic unlocked Pub Jam. Tie the
// private save to the registration made for this exact run, even on a retry.
const registrationToken = (keys,run) => createHmac('sha256',keys.box).update('entry:'+run).digest('base64url').slice(0,24)
const passedOpenMic = (proof,stars) => proof.version >= 2 && proof.level === 1 && stars > 0
export async function register(env,details) {
  const {contact,error} = rules.registration(details)
  if (error) throw new GameError(error)
  const keys = privateKeys(env)
  const proof = keys.ticket.read(details.ticket)
  const { level, tips, stars } = verifyRun(proof, details)
  // One registration per completed game, including after a lost reply.
  const player = registrationToken(keys,proof.run)
  const id = keys.playerId(player)
  const encoded = seal(keys.box,id,contact)
  // The new form discloses the one-time score email separately from the
  // player's private preference for occasional restaurant email.
  const current = details.notice === rules.registrationNotice
  const notice = current
    ? (details.scoreEmailShown === true && canSend(env) ? scoreNotice : rules.registrationNotice)
    : (details.thankYou === true && canSend(env) ? receiptNotice : 'public-600-contact-v1')
  const clubEntry = proof.version>=2 && level===challenge.level && tips>=challenge.goal
  const now = Date.now()
  const [_,accepted] = await env.DB.batch([
    env.DB.prepare(`INSERT INTO players(id,season,contact,created,notice)
        SELECT ?,?,?,?,? WHERE ?=1 OR (?=1 AND ${isOpen}) OR (SELECT COUNT(*) FROM (SELECT 1 FROM scores
          WHERE season=? AND level=? AND distinction<>'private' AND tips>=? LIMIT 10))<10
        ON CONFLICT(id) DO NOTHING`)
      .bind(id,season,encoded,now,notice,Number(current && passedOpenMic(proof,stars)),Number(clubEntry),
        challenge.id,now,season,level,tips),
    env.DB.prepare('SELECT 1 FROM players WHERE season=? AND id=?').bind(season,id)
  ])
  if (!accepted.results.length)
    throw new GameError('Another player took the last spot. Try another shift!',409)
  return {player}
}
export async function submit(env,input) {
  const db = env.DB, keys = privateKeys(env)
  const proof = keys.ticket.read(input.ticket)
  const invalid = () => new GameError('Please enter your player details again.',401)
  if (typeof input.player!=='string' || !/^[a-zA-Z0-9_-]{24}$/.test(input.player)) throw invalid()
  const player = keys.playerId(input.player)
  const nickname = scoreNickname(input,season)
  const {level,tips,served,streak,stars} = verifyRun(proof,input)
  const personal = passedOpenMic(proof,stars) && input.player===registrationToken(keys,proof.run)
  const id = opaque(), now = Date.now()
  const encore = proof.version>=2 && level===challenge.level
  const eligible = Number(encore && tips>=challenge.goal)
  const code = eligible ? 'GL600-' + randomBytes(9).toString('hex').toUpperCase() : null
  // One D1 transaction checks eligibility, ranks against the current leaders,
  // inserts at most one score per ticket and preserves the earliest tied finish.
  const insert = db.prepare(`
   INSERT INTO scores(public_id,run_id,season,player,nickname,level,tips,served,streak,place,distinction,created,club,club_code)
   SELECT ?,?,?,?,${nickname.sql},?,?,?,?, place,
     CASE WHEN place>10 AND ?=1 THEN 'private'
       WHEN active AND ?=1 AND NOT EXISTS (SELECT 1 FROM awards WHERE season=?) THEN 'prize'
       WHEN place=1 AND EXISTS (SELECT 1 FROM scores WHERE season=? AND level=?) THEN 'record'
       ELSE '' END, ?, CASE WHEN active THEN ? END, CASE WHEN active THEN ? END
   FROM (SELECT COUNT(*)+1 AS place, (?=1 AND ${isOpen}) AS active FROM
     scores WHERE season=? AND level=? AND distinction<>'private' AND tips>=?)
   WHERE (place<=10 OR (active AND ?=1) OR ?=1) AND EXISTS(SELECT 1 FROM players WHERE id=? AND season=?)
   ON CONFLICT(run_id) DO NOTHING`).bind(id,proof.run,season,player,...nickname.values,level,tips,served,streak,
      Number(personal),eligible,challenge.id,season,level,now,challenge.id,code,Number(encore),challenge.id,now,
      season,level,tips,eligible,Number(personal),player,season)
  const statements = [insert]
  if (challenge.prize) {
    statements.push(
      db.prepare(`INSERT INTO awards(season,score,goal,prize)
        SELECT club,public_id,?,? FROM scores WHERE public_id=? AND distinction='prize'
        ON CONFLICT(season) DO NOTHING`).bind(challenge.goal,challenge.prize,id),
      db.prepare(`INSERT INTO announcements(score,season,kind,created)
        SELECT public_id,club,distinction,created FROM scores WHERE public_id=? AND club=?
        AND distinction IN ('prize','record') AND EXISTS(SELECT 1 FROM awards WHERE season=?)
        ON CONFLICT(score) DO NOTHING`).bind(id,challenge.id,challenge.id)
    )
  }
  const results = await db.batch([...statements,
    db.prepare('SELECT 1 FROM players WHERE id=? AND season=?').bind(player,season),
    db.prepare('SELECT '+fields+', player, club_code FROM scores WHERE run_id=? AND season=?').bind(proof.run,season),
    ...queries(db,level)])
  const [authorized,saved,...standings] = results.slice(-6)
  if (!authorized.results.length) throw invalid()
  const entry = saved.results[0] || null
  if (entry && entry.player!==player) throw new GameError('This shift has already been saved.',409)
  const clubCode = entry?.club_code || null
  if (entry) { delete entry.player; delete entry.club_code }
  return {entry, clubCode, ...summarize(standings)}
}

// Store checkout gets a yes/no answer. A public score URL cannot reveal a
// code, let someone look up an email address, or grant the member price.
export async function clubDiscount(env, input) {
  const code = String(input.code||'').trim().toUpperCase()
  const email = String(input.email||'').trim().toLowerCase()
  if (!/^GL600-[0-9A-F]{18}$/.test(code) || !email || email.length>254) return 0
  const record = await env.DB.prepare(`SELECT p.id,p.contact FROM scores s
    JOIN players p ON s.player=p.id AND s.season=p.season
    WHERE s.club_code=? AND s.club=? AND s.level=? AND s.tips>=?`)
    .bind(code,challenge.id,challenge.level,challenge.goal).first()
  if (!record) return 0
  const owner = unseal(privateKeys(env).box,record.id,record.contact)
  return owner.email.trim().toLowerCase()===email ? challenge.discount : 0
}

export async function notifySignup(env, playerToken, delivery = {}) {
  const email = env.GOAT_ALERT_EMAIL?.trim()
  if (!canSend(env) || !email || !playerToken) return
  const id = privateKeys(env).playerId(playerToken)
  // Only fresh form submissions under this notice can trigger staff mail.
  const claim = await env.DB.prepare(`INSERT INTO signup_alerts(player,created)
    SELECT id,? FROM players WHERE id=? AND season=? AND notice IN (?,?,?,?)
    ON CONFLICT DO NOTHING RETURNING player`)
    .bind(Date.now(),id,season,receiptNotice,'public-600-contact-v1',rules.registrationNotice,scoreNotice).first()
  if (!claim) return
  const state = await sendSignupAlert(env.RESEND_API_KEY,email,id,delivery)
  await env.DB.prepare('UPDATE signup_alerts SET state=? WHERE player=?').bind(state,id).run()
  return state
}

// A unique database claim prevents simultaneous Stripe deliveries from
// sending duplicate orders. Only the separate shop backend has this key.
export async function orderHandoff(env,authorization,input) {
  const key = env.GOAT_SHOP_KEY || ''
  const received = Buffer.from(authorization || '')
  const expected = Buffer.from('Bearer '+key)
  if (key.length < 32 || received.length!==expected.length || !timingSafeEqual(received,expected))
    throw new GameError('Unavailable.',403)
  const { reference, action } = input
  if (typeof reference!=='string' || !/^GL-[a-f0-9]{32}$/.test(reference))
    throw new GameError('Unknown order.')
  if (action==='claim') {
    const inserted = await env.DB.prepare(`INSERT INTO shop_handoffs(reference,created)
      VALUES(?,?) ON CONFLICT DO NOTHING RETURNING reference`).bind(reference,Date.now()).first()
    if (inserted) return {state:'claimed'}
  } else if (action==='queued' || action==='review') {
    await env.DB.prepare(`UPDATE shop_handoffs SET state=? WHERE reference=? AND state<>'queued'`)
      .bind(action,reference).run()
  } else throw new GameError('Unsupported action.')
  const order = await env.DB.prepare('SELECT state FROM shop_handoffs WHERE reference=?').bind(reference).first()
  if (!order) throw new GameError('Unknown order.',404)
  return order
}

// Called only with an accepted score ID, never with a client-provided
// address or score total. The unique digest also covers a second signup.
export async function thankPlayer(env, scoreId, delivery = {}) {
  if (!canSend(env) || !scoreId) return
  const db = env.DB
  const record = await db.prepare(`SELECT s.public_id AS id,s.level,s.tips,s.served,s.streak,s.place,s.club_code AS clubCode,
      s.distinction,p.id AS player,p.contact
      FROM scores s JOIN players p ON s.player=p.id AND s.season=p.season
      WHERE s.public_id=? AND s.season=? AND p.notice IN (?,?)
        AND s.seq=(SELECT MIN(seq) FROM scores WHERE player=p.id AND season=p.season)`)
    .bind(scoreId,season,receiptNotice,scoreNotice).first()
  if (!record) return
  const keys = privateKeys(env)
  const {email} = unseal(keys.box,record.player,record.contact)
  const recipient = keys.recipientId(email)
  const claimed = await db.prepare(`INSERT INTO thank_yous(recipient,score,created) VALUES(?,?,?)
    ON CONFLICT DO NOTHING RETURNING score`).bind(recipient,scoreId,Date.now()).first()
  if (!claimed) return
  const state = await sendReceipt(env.RESEND_API_KEY, email, record, delivery)
  await db.prepare('UPDATE thank_yous SET state=? WHERE recipient=?').bind(state,recipient).run()
  return state
}

// Used by the signed-in desk only. One row per registration, with all the
// public nicknames and scores that belong to that particular submission.
export async function registrationPage(env,selected=season,page=1) {
  const {box} = privateKeys(env)
  const limit=25
  const offset=(Number.isSafeInteger(page) && page>0 && page<=100000 ? page-1 : 0)*limit
  const {results}=await env.DB.prepare(`SELECT p.id,p.contact,p.created,
    (SELECT state FROM signup_alerts WHERE player=p.id) AS alert,
    (SELECT state FROM thank_yous t JOIN scores s ON t.score=s.public_id WHERE s.player=p.id AND s.season=p.season LIMIT 1) AS receipt,
    (SELECT json_group_array(json_object('alias',nickname,'level',level,'tips',tips,'served',served))
      FROM (SELECT nickname,level,tips,served FROM scores WHERE player=p.id AND season=p.season ORDER BY seq)) AS played
    FROM players p WHERE p.season=? ORDER BY p.created DESC,p.id DESC LIMIT ? OFFSET ?`)
    .bind(selected,limit+1,offset).all()
  const registrations=results.slice(0,limit).map(row=>{
    const contact=unseal(box,row.id,row.contact)
    return {
      registered:row.created,name:contact.name,email:contact.email,phone:contact.phone,
      visit:rules.visits[contact.visit],shirtSize:contact.shirtSize||'',updates:rules.emailPreference(contact),
      alert:row.alert,receipt:row.receipt,
      scores:JSON.parse(row.played).map(s=>({alias:s.alias,shift:rules.shifts[s.level-1],tips:s.tips,served:s.served}))
    }
  })
  return {registrations,page:offset/limit+1,more:results.length>limit}
}

/** Owner-only CSV for the selected board.
 * @param {any} env
 * @param {'practice'|'public-practice'} selected
 */
export async function privateExport(env,selected=season) {
  const {box} = privateKeys(env)
  const {results} = await env.DB.prepare(`SELECT p.id,p.contact,p.created,p.notice,
      (SELECT MAX(tips) FROM scores WHERE player=p.id AND season=p.season) AS best,
      s.nickname,s.tips AS encore,s.club_code AS code,
      EXISTS(SELECT 1 FROM scores WHERE player=p.id AND club=? AND distinction='prize') AS first_shirt,
      (s.public_id=(SELECT public_id FROM scores WHERE club=? ORDER BY tips DESC, seq ASC LIMIT 1)
        AND EXISTS(SELECT 1 FROM club_contests WHERE id=? AND closes_at<=?)) AS champion
    FROM players p LEFT JOIN scores s ON s.seq=(SELECT seq FROM scores WHERE player=p.id
      AND season=p.season AND club=? ORDER BY tips DESC,seq ASC LIMIT 1)
    WHERE p.season=? ORDER BY p.created`)
    .bind(challenge.id,challenge.id,challenge.id,Date.now(),challenge.id,selected).all()
  const rows = [['Name','Email','Phone','Visit answer','Joined UTC','Best tips','Registration notice','T-shirt size',
    'Encore nickname','Contest Encore best','First to $600 shirt','600 Club discount','Private club code','High-score shirt at close',
    'Occasional emails']]
  for (const row of results) {
    const c = unseal(box,row.id,row.contact)
    rows.push([c.name,c.email,c.phone,rules.visits[c.visit],new Date(row.created).toISOString(),row.best,row.notice,c.shirtSize,
      row.nickname,row.encore,row.first_shirt?'Yes':'',row.code?'20%':'',row.code,row.champion?'Yes':'',rules.emailPreference(c)])
  }
  const csv = value => {
    const s = String(value ?? '').replaceAll('"','""')
    return '"' + (/^\s*[=+@-]/.test(s) ? "'" : '') + s + '"'
  }
  return '\ufeff'+rows.map(row=>row.map(csv).join(',')).join('\r\n')+'\r\n'
}
