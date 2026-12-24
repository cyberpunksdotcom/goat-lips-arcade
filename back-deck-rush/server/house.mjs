import { DatabaseSync } from 'node:sqlite'
import { randomBytes, createCipheriv, createDecipheriv, createHash, hkdfSync } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { GameError, opaque, scoreNickname, tickets, verifyRun } from './rules.mjs'
import rules from '../src/records.js'

// A server-side key is never included in the game assets, SQLite or an export.
// For a local install, create it once next to the database with owner-only access.
function loadKey(directory, configured) {
  if (configured) {
    const key = Buffer.from(configured, 'base64')
    if (key.length !== 32) throw Error('GOAT_KEY must hold 32 base64-encoded random bytes')
    return key
  }
  const file = join(directory, 'private.key')
  try { writeFileSync(file, randomBytes(32), { flag: 'wx', mode: 0o600 }) }
  catch (err) { if (err.code !== 'EEXIST') throw err }
  const key = readFileSync(file)
  if (key.length !== 32) throw Error('The local key has an unexpected size')
  return key
}
function contactBox(key) {
  const secret = Buffer.from(hkdfSync('sha256', key, '', 'goat-private-contacts-v1', 32))
  function seal(id, info) {
    const iv = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', secret, iv)
    cipher.setAAD(Buffer.from(id))
    const data = Buffer.concat([cipher.update(JSON.stringify(info), 'utf8'), cipher.final()])
    return Buffer.concat([iv, cipher.getAuthTag(), data])
  }
  function open(id, blob) {
    const decipher = createDecipheriv('aes-256-gcm', secret, blob.subarray(0, 12))
    decipher.setAAD(Buffer.from(id))
    decipher.setAuthTag(blob.subarray(12, 28))
    return JSON.parse(Buffer.concat([decipher.update(blob.subarray(28)), decipher.final()]).toString())
  }
  return { seal, open }
}

const digest = value => createHash('sha256').update(value).digest('hex')
const publicFields = 'public_id AS id, nickname AS name, level, tips, served, streak, place, distinction, created'
const defaultChallenge = { id: 'practice', level: 1, goal: 600, prize: '' }

export function openHouse({ directory, key, now = Date.now, challenge = defaultChallenge }) {
  if (!rules.validLevel(challenge.level) || !Number.isSafeInteger(challenge.goal) || challenge.goal < 1 ||
      !/^[a-zA-Z0-9_-]{1,48}$/.test(challenge.id) || typeof challenge.prize !== 'string' || challenge.prize.length > 120)
    throw Error('Check the challenge ID, shift, target and prize.')
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  const secret = loadKey(directory, key)
  const box = contactBox(secret)
  const ticket = tickets(secret, challenge.id, now)
  const db = new DatabaseSync(join(directory, 'house.sqlite'))
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS house (
      key_id TEXT NOT NULL PRIMARY KEY
    );
    CREATE TABLE IF NOT EXISTS players (
      id TEXT NOT NULL PRIMARY KEY,
      contact BLOB NOT NULL,
      created INTEGER NOT NULL,
      notice TEXT NOT NULL,
      season TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS scores (
      seq INTEGER PRIMARY KEY,
      public_id TEXT UNIQUE NOT NULL,
      run_id TEXT UNIQUE NOT NULL,
      season TEXT NOT NULL,
      player TEXT REFERENCES players(id) ON DELETE SET NULL,
      nickname TEXT NOT NULL,
      level INTEGER NOT NULL,
      tips INTEGER NOT NULL,
      served INTEGER NOT NULL,
      streak INTEGER NOT NULL,
      place INTEGER NOT NULL,
      distinction TEXT NOT NULL,
      created INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS by_score ON scores (season, level, tips DESC, seq ASC);
    CREATE INDEX IF NOT EXISTS by_player ON scores (player, season);
    CREATE TABLE IF NOT EXISTS winners (
      season TEXT PRIMARY KEY,
      score TEXT UNIQUE NOT NULL REFERENCES scores(public_id),
      goal INTEGER NOT NULL,
      prize TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS announcements (
      score TEXT PRIMARY KEY REFERENCES scores(public_id),
      season TEXT NOT NULL,
      kind TEXT NOT NULL,
      state TEXT NOT NULL DEFAULT 'queued',
      attempts INTEGER NOT NULL DEFAULT 0,
      next_at INTEGER NOT NULL DEFAULT 0,
      post_id TEXT,
      detail TEXT
    );
  `)
  const keyId = digest(secret)
  const previous = db.prepare('SELECT key_id FROM house LIMIT 1').get()
  if (previous && previous.key_id !== keyId) {
    db.close()
    throw Error('The configured key does not match this database. Restore the original key.')
  }
  if (!previous) db.prepare('INSERT INTO house VALUES (?)').run(keyId)

  function atomic(fn) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = fn()
      db.exec('COMMIT')
      return result
    } catch (err) {
      db.exec('ROLLBACK')
      throw err
    }
  }

  const season = challenge.id
  // Keep registrations from a rehearsal out of a later live contest, even
  // when a player joined but didn't save a score. Preserve prior local saves.
  if (!db.prepare("PRAGMA table_info(players)").all().some(col => col.name === 'season')) {
    atomic(() => {
      db.exec("ALTER TABLE players ADD COLUMN season TEXT NOT NULL DEFAULT 'practice'")
      db.exec(`UPDATE players SET season=COALESCE(
        (SELECT season FROM scores WHERE scores.player=players.id ORDER BY seq LIMIT 1), 'practice')`)
    })
  }
  db.exec('CREATE INDEX IF NOT EXISTS by_registration ON players (season, created)')
  const leaders = db.prepare(`SELECT ${publicFields} FROM scores
    WHERE season=? AND level=? ORDER BY tips DESC, seq ASC LIMIT 10`)
  const getScore = db.prepare(`SELECT ${publicFields} FROM scores WHERE public_id=?`)
  const getWinner = db.prepare('SELECT score FROM winners WHERE season=?')
  function board(level) {
    if (!rules.validLevel(level)) throw new GameError('Unknown shift.')
    const winnerId = getWinner.get(season)?.score
    const winner = winnerId ? getScore.get(winnerId) : null
    return { rows: leaders.all(season, level), challenge: { ...challenge, winner } }
  }
  function register(data) {
    const { contact, error } = rules.registration(data)
    if (error) throw new GameError(error)
    const player = opaque()
    const id = digest(player)
    db.prepare('INSERT INTO players (id,contact,created,notice,season) VALUES (?,?,?,?,?)')
      .run(id, box.seal(id, contact), now(), data.notice ?? 'game-contact-v1', season)
    return { player }
  }
  function submit(data) {
    const proof = ticket.read(data.ticket)
    const player = typeof data.player === 'string' ? digest(data.player) : ''
    if (!db.prepare('SELECT 1 FROM players WHERE id=? AND season=?').get(player,season)) {
      throw new GameError('Please enter your player details again.', 401)
    }
    const nickname = scoreNickname(data, season)
    const find = db.prepare('SELECT public_id, player FROM scores WHERE run_id=?')
    function existing(hit) {
      if (hit.player !== player) throw new GameError('This shift is already on the board.', 409)
      const entry = getScore.get(hit.public_id)
      return { entry, ...board(entry.level) }
    }
    const prior = find.get(proof.run)
    if (prior) return existing(prior)
    const result = verifyRun(proof, data)
    const { level, tips, served, streak } = result
    // A qualifying name may have been typed while another guest finished.
    // Recheck under the same lock as the win, score and outgoing post.
    return atomic(() => {
      const hit = find.get(proof.run)
      if (hit) return existing(hit)
      const top = leaders.all(season, level)
      const place = rules.rank(top, tips)
      if (!place) return { entry: null, ...board(level) }
      const claimed = getWinner.get(season)
      const wins = challenge.prize && !claimed && level === challenge.level && tips >= challenge.goal
      const record = place === 1 && top.length > 0 && tips > top[0].tips
      const distinction = wins ? 'prize' : record ? 'record' : ''
      const id = opaque()
      db.prepare(`INSERT INTO scores
        (public_id, run_id, season, player, nickname, level, tips, served, streak, place, distinction, created)
        VALUES (?,?,?,?,${nickname.sql},?,?,?,?,?,?,?)`)
        .run(id, proof.run, season, player, ...nickname.values, level, tips, served, streak, place, distinction, now())
      if (wins) db.prepare('INSERT INTO winners VALUES (?,?,?,?)').run(season, id, challenge.goal, challenge.prize)
      if (wins || (claimed && record)) {
        db.prepare('INSERT INTO announcements (score,season,kind) VALUES (?,?,?)').run(id, season, distinction)
      }
      return { entry: getScore.get(id), ...board(level) }
    })
  }

  // Only the local operator command can open a contact. HTTP routes never return these objects.
  function* contacts({ winner = false } = {}) {
    const records = db.prepare(`SELECT p.id, p.contact, p.created, p.notice, w.score AS winner,
        (SELECT MAX(tips) FROM scores WHERE player=p.id AND season=?) AS best
      FROM players p LEFT JOIN scores s ON s.player=p.id AND s.public_id IN
        (SELECT score FROM winners WHERE season=?) LEFT JOIN winners w ON s.public_id=w.score
      WHERE p.season=? AND (?=0 OR w.score IS NOT NULL) ORDER BY p.created`)
    for (const row of records.iterate(season, season, season, +winner)) {
      const info = box.open(row.id, row.contact)
      yield { ...info, visit: rules.visits[info.visit], joined: new Date(row.created).toISOString(),
        best: row.best, winner: row.winner, notice: row.notice }
    }
  }
  function forgetBefore(timestamp) {
    return db.prepare('DELETE FROM players WHERE season=? AND created < ?').run(season, timestamp).changes
  }
  function pending() {
    return db.prepare(`SELECT score, kind, state, attempts, next_at, post_id, detail FROM announcements
      WHERE season=? ORDER BY rowid`).all(season)
  }
  function takePost() {
    return atomic(() => {
      const row = db.prepare(`SELECT score,kind,state,next_at FROM announcements
        WHERE season=? AND state <> 'sent' AND state <> 'skipped' ORDER BY rowid LIMIT 1`).get(season)
      if (!row || row.state !== 'queued' || row.next_at > now()) return null
      db.prepare(`UPDATE announcements SET state='sending', attempts=attempts+1 WHERE score=?`).run(row.score)
      const prize = db.prepare('SELECT goal,prize FROM winners WHERE score=?').get(row.score)
      return { ...row, entry: getScore.get(row.score), prize }
    })
  }
  function markPost(score, state, detail = '', postId = null, delay = 0) {
    if (!['queued','review','sent','skipped'].includes(state)) throw Error('Bad announcement status')
    return db.prepare(`UPDATE announcements SET state=?,detail=?,post_id=?,next_at=?
      WHERE score=? AND season=? AND state NOT IN ('sent','skipped')`)
      .run(state, detail, postId, now() + delay, score, season).changes
  }
  return { board, score: id => getScore.get(id), start: ticket.start, register, submit,
    contacts, forgetBefore, pending, takePost, markPost, close: () => db.close() }
}
