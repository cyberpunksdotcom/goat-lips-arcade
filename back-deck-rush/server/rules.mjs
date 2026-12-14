import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { RegExpMatcher, englishDataset, englishRecommendedTransformers } from 'obscenity'
import GoatShift from '../src/shift.js'
import rules from '../src/records.js'

const matcher = new RegExpMatcher({ ...englishDataset.build(), ...englishRecommendedTransformers })
const { fps, validLevel } = rules
export const opaque = () => randomBytes(18).toString('base64url')

export class GameError extends Error {
  constructor(message, status = 400) {
    super(message)
    this.status = status
  }
}

export function screenName(alias) {
  const { name, error } = rules.checkAlias(alias)
  if (error) throw new GameError(error)
  if (matcher.hasMatch(name) || matcher.hasMatch(name.replace(/[ _’'-]/g, ''))) {
    throw new GameError('Keep it friendly. Choose a different nickname.')
  }
  return name
}

// A signed starting ticket lets the server issue a fresh seed without writing
// abandoned games to the database. Only a completed game can reserve a spot.
export function tickets(secret, season, now = Date.now) {
  const sign = data => createHmac('sha256', secret).update('goat-run-v1:' + season + ':' + data).digest()
  function start(level) {
    if (!validLevel(level)) throw new GameError('Unknown shift.')
    const seed = randomBytes(4).readInt32LE(0)
    const raw = [level, seed, now(), opaque(), 'v2'].join('.')
    return { seed, ticket: raw + '.' + sign(raw).toString('base64url') }
  }
  function read(ticket) {
    const err = new GameError('That game ticket expired. Please start a new shift.', 409)
    if (typeof ticket !== 'string' || ticket.length > 144) throw err
    const fields = ticket.split('.')
    // Existing signed games can finish under their original rules for up
    // to 24 hours. Only the signed ticket can select the old penalties.
    const version = fields.length === 5 ? 1 : 2
    if (version === 2 && (fields.length !== 6 || fields[4] !== 'v2')) throw err
    const mac = Buffer.from(fields.pop(), 'base64url')
    if (mac.length !== 32 || !timingSafeEqual(sign(fields.join('.')), mac)) throw err
    const [level, seed, created, run] = fields
    const elapsed = now() - Number(created)
    if (elapsed < 0 || elapsed > 86400000) throw err
    return { run, level: Number(level), seed: Number(seed), elapsed, version }
  }
  return { start, read }
}

export function verifyRun(ticket, { moves, ticks }) {
  const invalid = () => { throw new GameError('That run could not be verified. Please try another shift.', 422) }
  const { level, seed, elapsed } = ticket
  const shift = new GoatShift(level, seed, ticket.version)
  const maxTime = shift.duration || 3600
  if (!Number.isSafeInteger(ticks) || ticks < 1 || ticks > fps * maxTime ||
      ticks * 1000 / fps > elapsed + 900 || !Array.isArray(moves) ||
      !moves.length || moves.length > 24000 || moves[0]?.[0] !== 0) invalid()
  const replay = new rules.RecordedShift(shift)
  for (const move of moves) {
    if (!Array.isArray(move) || move.length !== 2) invalid()
    const [tick, item] = move
    if (!Number.isInteger(tick) || tick < replay.ticks || tick >= ticks ||
        !Number.isInteger(item) || item < 0 || item >= shift.menuSize) invalid()
    replay.step(tick - replay.ticks)
    if (shift.done || shift.cooldown > 0 || !shift.slots.some(Boolean) ||
        (replay.moves.length === 0 && !shift.slots.some(s => s?.items.includes(item)))) invalid()
    replay.pick(item)
  }
  replay.step(ticks - replay.ticks)
  if (!shift.done || replay.ticks !== ticks || shift.tips < 1) invalid()
  return { level, tips: shift.tips, served: shift.served, streak: shift.bestStreak, stars: shift.stars, ticks: replay.ticks }
}
