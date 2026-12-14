import { gameServer } from './http.mjs'
import { options } from './options.mjs'
import { execFile } from 'node:child_process'

const config = options()
const app = gameServer(config)
try {
  const address = await app.listen()
  console.log('Goat Lips Back Deck Rush at ' + (config.origin || 'http://' + address.address + ':' + address.port))
  console.log('Scores saved in ' + config.directory)
  console.log(config.challenge.prize ? 'Prize challenge enabled.' : 'Practice challenge. No prize is offered.')
  console.log(config.facebook.enabled ? 'Page posting enabled.' : 'Page posting off.')
  if (process.env.GOAT_OPEN === '1' && process.platform === 'darwin') {
    const link = config.origin || 'http://127.0.0.1:' + address.port
    execFile('/usr/bin/open', [link], error => { if (error) console.log('Open ' + link) })
  }
} catch (err) {
  await app.close()
  throw err
}
for (const signal of ['SIGTERM','SIGINT']) process.once(signal, () => app.close())
