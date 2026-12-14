import { createServer } from 'node:http'
import { readFileSync, readdirSync } from 'node:fs'
import { extname, join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { root } from './options.mjs'
import { openHouse } from './house.mjs'
import { GameError } from './rules.mjs'
import { cardPNG, scorePage } from './cards.mjs'
import { publisher } from './facebook.mjs'

const mime = { '.css':'text/css', '.js':'text/javascript', '.svg':'image/svg+xml',
  '.webp':'image/webp', '.woff2':'font/woff2', '.txt':'text/plain' }
const utf8 = list => list + '; charset=utf-8'
const bundleFiles = () => {
  // Serve only the game's authored client and asset files. In particular the
  // database, key, environment, operator tool and private contacts are never static files.
  const publicFiles = new Map()
  for (const dir of ['src','assets/art','assets/fonts','assets']) {
    for (const file of readdirSync(join(root, dir))) {
      const type = mime[extname(file)]
      if (type && /^[a-z0-9_-]+\.[a-z0-9]+$/i.test(file))
        publicFiles.set('/' + dir + '/' + file, { type, data: readFileSync(join(root, dir, file)) })
    }
  }
  return publicFiles
}

async function readJSON(req) {
  if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json')
    throw new GameError('Expected JSON.', 415)
  const chunks = []
  let length = 0
  const max = req.url === '/api/score' ? 320000 : 4096
  for await (const chunk of req) {
    length += chunk.length
    if (length > max) throw new GameError('Request is too large.', 413)
    chunks.push(chunk)
  }
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed
  } catch { /* invalid payload */ }
  throw new GameError('Could not read that entry.')
}

export function gameServer(config, { send } = {}) {
  const house = openHouse(config)
  const posts = publisher(house, config, send)
  const origin = config.origin || ''
  const files = bundleFiles()
  const page = readFileSync(join(root, 'index.html'), 'utf8')
  const cards = new Map()
  const traffic = new Map()
  function checkTraffic(req) {
    const now = Date.now()
    const key = req.socket.remoteAddress
    if (traffic.size > 512) for (const [ip, t] of traffic) if (t.until <= now) traffic.delete(ip)
    let record = traffic.get(key)
    if (!record || record.until <= now) {
      record = { until: now + 60000, writes: 0 }
      traffic.set(key, record)
    }
    if (++record.writes > 300) throw new GameError('Try again in a minute.', 429)
  }

  async function handle(req, res) {
    const headers = res.setHeader.bind(res)
    headers('Cache-Control','no-store')
    headers('X-Content-Type-Options','nosniff')
    headers('Referrer-Policy','no-referrer')
    headers('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
      "img-src 'self' blob: data:; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'")
    const reply = (status, type, body) => {
      res.statusCode = status
      headers('Content-Type', type)
      if (type.startsWith('text/') && body.length > 900) {
        headers('Vary','Accept-Encoding')
        if (/\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
          body = gzipSync(body)
          headers('Content-Encoding','gzip')
        }
      }
      headers('Content-Length', Buffer.byteLength(body))
      res.end(req.method === 'HEAD' ? undefined : body)
    }
    const json = (data, code = 200) => reply(code, utf8('application/json'), JSON.stringify(data))
    const html = content => reply(200, utf8('text/html'), content)
    try {
      const path = req.url.split('?')[0]
      if (req.method === 'POST') {
        if (req.headers['sec-fetch-site'] === 'cross-site' ||
            (req.headers.origin && req.headers.origin !== origin && req.headers.origin !== 'http://' + req.headers.host))
          throw new GameError('Please submit from the game.', 403)
        checkTraffic(req)
        const data = await readJSON(req)
        if (path === '/api/player') return json(house.register(data), 201)
        if (path === '/api/run') return json(house.start(data.level), 201)
        if (path === '/api/score') {
          const result = house.submit(data)
          posts.drain()
          return json(result)
        }
        throw new GameError('Unknown request.', 404)
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') throw new GameError('Unsupported request.', 405)
      if (path === '/' || path === '/index.html') {
        const info = { origin, challenge: house.board(config.challenge.level).challenge }
        const settings = JSON.stringify(info).replaceAll('<', '\\u003c')
        return html(page.replace('</head>', () =>
          '<script type="application/json" id="house-settings">' + settings + '</script>\n</head>'))
      }
      const board = path.match(/^\/api\/board\/([1-4])$/)
      if (board) return json(house.board(Number(board[1])))
      const match = path.match(/^\/s\/([A-Za-z0-9_-]{24})(\.png)?$/)
      if (match) {
        const entry = house.score(match[1])
        if (!entry) throw new GameError('Score unavailable.', 404)
        if (!match[2]) return html(scorePage(entry, origin))
        // Keep a bounded cache of rendered cards. Social crawlers can request a preview repeatedly.
        if (!cards.has(entry.id)) {
          if (cards.size >= 16) cards.delete(cards.keys().next().value)
          cards.set(entry.id, cardPNG(entry))
        }
        let card
        try { card = await cards.get(entry.id) }
        catch (err) { cards.delete(entry.id); throw err }
        headers('Cache-Control', 'public, max-age=86400')
        return reply(200, 'image/png', card)
      }
      if (files.has(path)) {
        const { type, data } = files.get(path)
        headers('Cache-Control', 'no-cache')
        return reply(200, type.startsWith('text/') ? utf8(type) : type, data)
      }
      throw new GameError('Page not found.', 404)
    } catch (err) {
      if (err instanceof GameError) return json({ error: err.message }, err.status)
      // Never log request bodies, tokens, names, or the Facebook API's response.
      console.error('Game request failed', err.code || err.name)
      return json({ error: 'We couldn’t save that right now. Please try again.' }, 500)
    }
  }

  const server = createServer({ requestTimeout: 20000 }, handle)
  return {
    house,
    listen(port = config.port, host = config.host) {
      return new Promise((resolve, reject) => {
        server.once('error', reject)
        server.listen(port, host, () => {
          server.off('error', reject)
          resolve(server.address())
        })
      })
    },
    async close() {
      if (server.listening) await new Promise(resolve => server.close(resolve))
      await posts.stop()
      house.close()
    },
  }
}
