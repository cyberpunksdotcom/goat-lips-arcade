// Separate online score service. Keep all personal data behind the desk.
import { createHmac, createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { Buffer } from 'node:buffer'
import rules from './records.cjs'
import { GameError, screenName, tickets, verifyRun, opaque } from './rules.mjs'

// Keep the original owner-only practice entries out of every public query.
export const challenge = Object.freeze({ id:'public-practice', goal:600, level:1, prize:'' })
export const options = { challenge, quickStart:true, clientCards:true, deviceScores:true,
  verifiedJoin:true, shareQuery:true, shareGame:true }
const season = challenge.id
const fields = 'public_id AS id, nickname AS name, level, tips, served, streak, place, distinction, created'
const leaders = 'SELECT '+fields+' FROM scores WHERE season=? AND level=? ORDER BY tips DESC, seq ASC LIMIT 10'
const winner = 'SELECT '+fields+' FROM scores WHERE public_id=(SELECT score FROM awards WHERE season=?)'

function privateKeys(env) {
  const raw = Buffer.from(env.GOAT_KEY || '', 'base64')
  if (raw.length !== 32) throw new GameError('The house board is temporarily unavailable.',503)
  const derive = purpose => createHmac('sha256', raw).update('goat-phone-v1:' + purpose).digest()
  return {
    playerId: token => derive('player:' + token).toString('hex'),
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
  db.prepare(winner).bind(season)
]
function summarize([records,prizes]) {
  return {rows:records.results, challenge:{...challenge,winner:prizes.results[0] || null}}
}
export async function board(env,level) {
  if (!rules.validLevel(level)) throw new GameError('Unknown shift.')
  return summarize(await env.DB.batch(queries(env.DB,level)))
}
export async function sharedEntry(env,id) {
  if (typeof id!=='string' || !/^[\w-]{24}$/.test(id)) return null
  return env.DB.prepare('SELECT '+fields+' FROM scores WHERE season=? AND public_id=?')
    .bind(season,id).first()
}
export function start(env,level) {
  return privateKeys(env).ticket.start(level)
}
export async function register(env,details) {
  const {contact,error} = rules.registration(details)
  if (error) throw new GameError(error)
  const keys = privateKeys(env)
  const proof = keys.ticket.read(details.ticket)
  const { level, tips } = verifyRun(proof, details)
  // One registration per completed game, including after a lost reply.
  const player = createHmac('sha256',keys.box).update('entry:'+proof.run).digest('base64url').slice(0,24)
  const id = keys.playerId(player)
  const encoded = seal(keys.box,id,contact)
  const [_,accepted] = await env.DB.batch([
    env.DB.prepare(`INSERT INTO players(id,season,contact,created,notice)
        SELECT ?,?,?,?,? WHERE (SELECT COUNT(*) FROM (SELECT 1 FROM scores
          WHERE season=? AND level=? AND tips>=? LIMIT 10))<10
        ON CONFLICT(id) DO NOTHING`)
      .bind(id,season,encoded,Date.now(),'public-game-contact-v1',season,level,tips),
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
  const name = screenName(input.name)
  const {level,tips,served,streak} = verifyRun(proof,input)
  const id = opaque(), now = Date.now()
  const eligible = Number(!!challenge.prize && level===challenge.level && tips>=challenge.goal)
  // One D1 transaction checks eligibility, ranks against the current leaders,
  // inserts at most one score per ticket and preserves the earliest tied finish.
  const insert = db.prepare(`
   INSERT INTO scores(public_id,run_id,season,player,nickname,level,tips,served,streak,place,distinction,created)
   SELECT ?,?,?,?,?,?,?,?,?, place,
     CASE WHEN ?=1 AND NOT EXISTS (SELECT 1 FROM awards WHERE season=?) THEN 'prize'
       WHEN place=1 AND EXISTS (SELECT 1 FROM scores WHERE season=? AND level=?) THEN 'record'
       ELSE '' END, ?
   FROM (SELECT COUNT(*)+1 AS place FROM
     (SELECT 1 FROM scores WHERE season=? AND level=? AND tips>=? LIMIT 10))
   WHERE place<=10 AND EXISTS(SELECT 1 FROM players WHERE id=? AND season=?)
   ON CONFLICT(run_id) DO NOTHING`).bind(id,proof.run,season,player,name,level,tips,served,streak,
      eligible,season,season,level,now,season,level,tips,player,season)
  const statements = [insert]
  if (challenge.prize) {
    statements.push(
      db.prepare(`INSERT INTO awards(season,score,goal,prize)
        SELECT season,public_id,?,? FROM scores WHERE public_id=? AND distinction='prize'
        ON CONFLICT(season) DO NOTHING`).bind(challenge.goal,challenge.prize,id),
      db.prepare(`INSERT INTO announcements(score,season,kind,created)
        SELECT public_id,season,distinction,created FROM scores WHERE public_id=?
        AND distinction IN ('prize','record') AND EXISTS(SELECT 1 FROM awards WHERE season=?)
        ON CONFLICT(score) DO NOTHING`).bind(id,season)
    )
  }
  const results = await db.batch([...statements,
    db.prepare('SELECT 1 FROM players WHERE id=? AND season=?').bind(player,season),
    db.prepare('SELECT '+fields+', player FROM scores WHERE run_id=? AND season=?').bind(proof.run,season),
    ...queries(db,level)])
  const [authorized,saved,top,prizes] = results.slice(-4)
  if (!authorized.results.length) throw invalid()
  const entry = saved.results[0] || null
  if (entry && entry.player!==player) throw new GameError('This shift has already been saved.',409)
  if (entry) delete entry.player
  return {entry, ...summarize([top,prizes])}
}

/** Owner-only CSV for the selected board.
 * @param {any} env
 * @param {'practice'|'public-practice'} selected
 */
export async function privateExport(env,selected=season) {
  const {box} = privateKeys(env)
  const {results} = await env.DB.prepare(`SELECT p.id,p.contact,p.created,p.notice,
      (SELECT MAX(tips) FROM scores WHERE player=p.id AND season=p.season) AS best
    FROM players p WHERE p.season=? ORDER BY p.created`).bind(selected).all()
  const rows = [['Name','Email','Phone','Visit answer','Joined UTC','Best tips','Consent version']]
  for (const row of results) {
    const c = unseal(box,row.id,row.contact)
    rows.push([c.name,c.email,c.phone,rules.visits[c.visit],new Date(row.created).toISOString(),row.best,row.notice])
  }
  const csv = value => {
    const s = String(value ?? '').replaceAll('"','""')
    return '"' + (/^\s*[=+@-]/.test(s) ? "'" : '') + s + '"'
  }
  return '\ufeff'+rows.map(row=>row.map(csv).join(',')).join('\r\n')+'\r\n'
}
