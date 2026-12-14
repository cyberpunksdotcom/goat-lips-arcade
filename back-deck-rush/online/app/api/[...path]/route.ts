import { env, waitUntil } from 'cloudflare:workers'
import { board, clubDiscount, notifySignup, orderHandoff, register, start, submit, thankPlayer } from '../../../server/house.mjs'
import { GameError } from '../../../server/rules.mjs'
import banner from '../../../server/back-deck.jpg?inline'

export const dynamic = 'force-dynamic'
const headers = { 'Cache-Control':'private, no-store', 'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'no-referrer' }
const json = (data: unknown, status=200) => Response.json(data, {status,headers})
async function body(req: Request,max: number) {
  if (req.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json')
    throw new GameError('Expected JSON.',415)
  if (Number(req.headers.get('content-length'))>max) throw new GameError('Entry too large.',413)
  const reader = req.body?.getReader()
  if (!reader) throw new GameError('Missing entry.')
  const decoder = new TextDecoder()
  let bytes = 0, text = ''
  for (;;) {
    const {done,value} = await reader.read()
    if (done) break
    bytes+=value.byteLength
    if (bytes>max) {await reader.cancel();throw new GameError('Entry too large.',413)}
    text+=decoder.decode(value,{stream:true})
  }
  try {
    const item = JSON.parse(text+decoder.decode())
    if (item && typeof item==='object' && !Array.isArray(item)) return item
  } catch { /* malformed input */ }
  throw new GameError('Could not read the entry.')
}
async function route(req: Request) {
  try {
    const url = new URL(req.url)
    const pathname = url.pathname
    const match=pathname.match(/^\/api\/board\/([1-4])$/)
    if (req.method==='GET' && match) return json(await board(env,Number(match[1])))
    if (req.method==='POST') {
      const origin=req.headers.get('origin')
      if (req.headers.get('sec-fetch-site')==='cross-site' || (origin && origin!==url.origin))
        throw new GameError('Please use the game to submit your score.',403)
      if (pathname==='/api/run') return json(start(env,(await body(req,256)).level),201)
      if (pathname==='/api/club') return json({discount:await clubDiscount(env,await body(req,1024))})
      if (pathname==='/api/shop') return json(await orderHandoff(env,req.headers.get('authorization'),await body(req,256)))
      if (pathname==='/api/player') {
        const data = await register(env,await body(req,320000))
        if (env.GOAT_ALERT_EMAIL && env.RESEND_API_KEY)
          waitUntil(notifySignup(env,data.player).catch(()=>console.error('Could not process a signup alert.')))
        return json(data,201)
      }
      if (pathname==='/api/score') {
        const result = await submit(env,await body(req,320000))
        if (result.entry && env.RESEND_API_KEY) {
          waitUntil(thankPlayer(env,result.entry.id,{banner}).catch(() => {
            console.error('Could not process a score thank-you.')
          }))
        }
        return json(result)
      }
    }
    return json({error:'Unknown request.'},404)
  } catch (err) {
    if (err instanceof GameError) return json({error:err.message},err.status)
    console.error('Score request unavailable', err instanceof Error ? err.name : 'Error')
    return json({error:'Please try again shortly.'},503)
  }
}
export const GET = route
export const POST = route
