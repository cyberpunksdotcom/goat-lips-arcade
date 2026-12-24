import { screenName } from './rules.mjs'
import rules from '../src/records.js'
const { shifts, money } = rules

// Recheck the public name just before posting. The job never sees a contact record.
export function announcement(job, origin) {
  const { entry, prize } = job
  const name = screenName(entry.name)
  if (name === null) throw new Error('Review the saved nickname before posting.')
  const shift = shifts[entry.level - 1]
  const opener = prize
    ? `${name} was first to hit ${money(prize.goal)} in ${shift} and wins ${prize.prize}!`
    : `A new ${shift} record at Goat Lips! ${name} just took the #1 spot.`
  const score = `${money(entry.tips)} in tips, ${entry.served} guests served and a best streak of ${entry.streak}.`
  return {
    message: `${opener}\n\n${score}\n\nCan you beat that in Back Deck Rush? Play at Goat Lips in Pensacola!`,
    link: origin + '/s/' + entry.id,
  }
}

// A confirmed rejection can be retried. A lost connection after sending might
// mean Facebook published it, so hold that job for a check to avoid a double post.
export async function deliverOne(house, { facebook, origin }, send = fetch) {
  if (!facebook?.enabled) return false
  const job = house.takePost()
  if (!job) return false
  let body
  try { body = new URLSearchParams(announcement(job, origin)) }
  catch { house.markPost(job.score, 'review', 'Check display name'); return false }
  const url = `https://graph.facebook.com/${facebook.version}/${facebook.page}/feed`
  try {
    const response = await send(url, {
      method: 'POST', headers: { Authorization: 'Bearer ' + facebook.token },
      body, signal: AbortSignal.timeout(12000), redirect: 'error',
    })
    const data = await response.json()
    if (response.ok && typeof data?.id === 'string' && data.id) {
      house.markPost(job.score, 'sent', '', data.id)
      return true
    }
    const code = Number(data?.error?.code)
    const limited = response.status === 429 || [4,17,32,613].includes(code)
    house.markPost(job.score, limited ? 'queued' : 'review',
      'HTTP ' + response.status + (Number.isInteger(code) ? ' · Meta ' + code : ''), null, limited ? 300000 : 0)
  } catch {
    house.markPost(job.score, 'review', 'Delivery unconfirmed. Check the Page before retrying.')
  }
  return false
}

export function publisher(house, config, send) {
  let current = null, closed = false
  function drain() {
    if (closed || !config.facebook?.enabled || current) return
    current = (async () => {
      while (!closed && await deliverOne(house, config, send)) { /* deliver in score order */ }
    })().catch(() => console.error('Could not check the Page queue.'))
      .finally(() => { current = null })
  }
  const retry = config.facebook?.enabled ? setInterval(drain, 30000) : null
  retry?.unref()
  drain()
  return { drain, async stop() { closed = true; clearInterval(retry); await current } }
}
